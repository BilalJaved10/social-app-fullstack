const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const Post = require('../models/Post');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { ensureAuth } = require('../middleware/auth');
const router = express.Router();

const uploadDir = path.join(__dirname, '..', 'public', 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, uploadDir),
  filename: (_, file, cb) => cb(null, Date.now() + '-' + Math.round(Math.random() * 1e9) + path.extname(file.originalname))
});
const upload = multer({ storage, limits: { fileSize: 50 * 1024 * 1024 } });

// Multer wrapper that surfaces errors as JSON instead of HTML 500
const mediaUpload = (req, res, next) => {
  upload.single('media')(req, res, (err) => {
    if (err) {
      console.error('Multer error:', err);
      return res.status(400).json({ error: err.message || 'Upload failed' });
    }
    next();
  });
};

// Create post
router.post('/', ensureAuth, mediaUpload, async (req, res) => {
  try {
    const { text, privacy } = req.body;
    if ((!text || !text.trim()) && !req.file) return res.status(400).json({ error: 'Empty post' });
    let media = '', mediaType = '';
    if (req.file) {
      media = '/uploads/' + req.file.filename;
      mediaType = req.file.mimetype.startsWith('video') ? 'video' : 'image';
    }
    const post = await Post.create({
      user: req.user._id, text: text || '', media, mediaType,
      privacy: privacy === 'friends' ? 'friends' : 'public'
    });
    const populated = await Post.findById(post._id).populate('user', 'name avatar');
    req.app.get('io').emit('newPost', populated);
    res.json(populated);
  } catch (err) {
    console.error('Create post error:', err);
    res.status(500).json({ error: err.message || 'Server error' });
  }
});

// Feed
router.get('/feed', ensureAuth, async (req, res) => {
  try {
    const me = await User.findById(req.user._id);
    const friendIds = me.friends.map(f => f.toString());
    const posts = await Post.find({
      $or: [
        { privacy: 'public' },
        { user: { $in: [...friendIds, me._id] } }
      ]
    })
      .sort('-createdAt')
      .limit(50)
      .populate('user', 'name avatar')
      .populate('comments.user', 'name avatar');
    res.json(posts);
  } catch (err) {
    console.error('Feed error:', err);
    res.status(500).json({ error: err.message });
  }
});

// User's posts
router.get('/user/:id', ensureAuth, async (req, res) => {
  try {
    const me = await User.findById(req.user._id);
    const isFriend = me.friends.some(f => f.equals(req.params.id)) || req.params.id === String(req.user._id);
    const filter = { user: req.params.id };
    if (!isFriend) filter.privacy = 'public';
    const posts = await Post.find(filter).sort('-createdAt')
      .populate('user', 'name avatar')
      .populate('comments.user', 'name avatar');
    res.json(posts);
  } catch (err) {
    console.error('User posts error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Like / unlike
router.post('/:id/like', ensureAuth, async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Not found' });
    const i = post.likes.findIndex(u => u.equals(req.user._id));
    let liked;
    if (i >= 0) { post.likes.splice(i, 1); liked = false; }
    else { post.likes.push(req.user._id); liked = true; }
    await post.save();
    if (liked && !post.user.equals(req.user._id)) {
      const notif = await Notification.create({
        user: post.user, from: req.user._id, type: 'like', post: post._id,
        text: `${req.user.name} liked your post`
      });
      req.app.get('io').to('user:' + String(post.user)).emit('notification', notif);
    }
    req.app.get('io').emit('postUpdate', { id: post._id, likes: post.likes.length });
    res.json({ liked, count: post.likes.length });
  } catch (err) {
    console.error('Like error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Comment
router.post('/:id/comment', ensureAuth, async (req, res) => {
  try {
    const { text } = req.body;
    if (!text || !text.trim()) return res.status(400).json({ error: 'Empty' });
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Not found' });
    post.comments.push({ user: req.user._id, text: text.trim() });
    await post.save();
    const populated = await Post.findById(post._id).populate('comments.user', 'name avatar');
    const newComment = populated.comments[populated.comments.length - 1];
    if (!post.user.equals(req.user._id)) {
      const notif = await Notification.create({
        user: post.user, from: req.user._id, type: 'comment', post: post._id,
        text: `${req.user.name} commented: ${text.trim().slice(0, 60)}`
      });
      req.app.get('io').to('user:' + String(post.user)).emit('notification', notif);
    }
    req.app.get('io').emit('newComment', { postId: post._id, comment: newComment });
    res.json(newComment);
  } catch (err) {
    console.error('Comment error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Delete
router.delete('/:id', ensureAuth, async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Not found' });
    if (!post.user.equals(req.user._id)) return res.status(403).json({ error: 'Forbidden' });
    await post.deleteOne();
    req.app.get('io').emit('deletePost', { id: req.params.id });
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete error:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
