const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Post = require('../models/Post');
const Notification = require('../models/Notification');
const { ensureAuth } = require('../middleware/auth');
const router = express.Router();

const uploadDir = path.join(__dirname, '..', 'public', 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, uploadDir),
  filename: (_, file, cb) => cb(null, Date.now() + '-' + Math.round(Math.random() * 1e9) + path.extname(file.originalname))
});
const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image files are allowed'));
  }
});

const avatarUpload = (req, res, next) => {
  upload.single('avatar')(req, res, (err) => {
    if (err) {
      console.error('Avatar upload error:', err);
      return res.status(400).json({ error: err.message || 'Upload failed' });
    }
    next();
  });
};

// Get current user full
router.get('/me/full', ensureAuth, async (req, res) => {
  try {
    const u = await User.findById(req.user._id)
      .populate('friends', 'name avatar')
      .populate('friendRequests', 'name avatar')
      .populate('sentRequests', 'name avatar');
    res.json(u);
  } catch (err) {
    console.error('me/full error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Update profile
router.put('/me', ensureAuth, async (req, res) => {
  try {
    const { name, bio, privacy, password } = req.body;
    const update = {};
    if (name) update.name = name;
    if (typeof bio === 'string') update.bio = bio;
    if (['public', 'friends'].includes(privacy)) update.privacy = privacy;
    if (password && password.length >= 6) update.password = await bcrypt.hash(password, 10);
    await User.findByIdAndUpdate(req.user._id, update);
    res.json({ ok: true });
  } catch (err) {
    console.error('Update profile error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Update avatar
router.post('/me/avatar', ensureAuth, avatarUpload, async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    const url = '/uploads/' + req.file.filename;
    await User.findByIdAndUpdate(req.user._id, { avatar: url });
    res.json({ avatar: url });
  } catch (err) {
    console.error('Avatar save error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Search users
router.get('/search', ensureAuth, async (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    if (!q) return res.json([]);
    const users = await User.find({
      _id: { $ne: req.user._id },
      name: { $regex: q, $options: 'i' }
    }).limit(20).select('name avatar bio');
    res.json(users);
  } catch (err) {
    console.error('Search error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Get user profile
router.get('/:id', ensureAuth, async (req, res) => {
  try {
    const u = await User.findById(req.params.id).select('-password -googleId');
    if (!u) return res.status(404).json({ error: 'Not found' });
    const me = await User.findById(req.user._id);
    const isFriend = me.friends.some(f => f.equals(u._id));
    const requestSent = me.sentRequests.some(f => f.equals(u._id));
    const requestReceived = me.friendRequests.some(f => f.equals(u._id));
    const isMe = u._id.equals(me._id);
    res.json({
      id: u._id, name: u.name, avatar: u.avatar, bio: u.bio,
      privacy: u.privacy, friendCount: u.friends.length,
      isFriend, requestSent, requestReceived, isMe
    });
  } catch (err) {
    console.error('Get user error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Send friend request
router.post('/:id/request', ensureAuth, async (req, res) => {
  try {
    const targetId = req.params.id;
    if (targetId === String(req.user._id)) return res.status(400).json({ error: 'Cannot add yourself' });
    const target = await User.findById(targetId);
    if (!target) return res.status(404).json({ error: 'Not found' });
    const me = await User.findById(req.user._id);
    if (me.friends.some(f => f.equals(target._id))) return res.status(400).json({ error: 'Already friends' });
    if (me.sentRequests.some(f => f.equals(target._id))) return res.status(400).json({ error: 'Already sent' });
    me.sentRequests.push(target._id);
    target.friendRequests.push(me._id);
    await me.save(); await target.save();
    const notif = await Notification.create({
      user: target._id, from: me._id, type: 'friend_request',
      text: `${me.name} sent you a friend request`
    });
    req.app.get('io').to('user:' + String(target._id)).emit('notification', notif);
    res.json({ ok: true });
  } catch (err) {
    console.error('Friend request error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Accept / reject
router.post('/:id/respond', ensureAuth, async (req, res) => {
  try {
    const { action } = req.body;
    const fromId = req.params.id;
    const me = await User.findById(req.user._id);
    const from = await User.findById(fromId);
    if (!from) return res.status(404).json({ error: 'Not found' });
    me.friendRequests = me.friendRequests.filter(f => !f.equals(from._id));
    from.sentRequests = from.sentRequests.filter(f => !f.equals(me._id));
    if (action === 'accept') {
      if (!me.friends.some(f => f.equals(from._id))) me.friends.push(from._id);
      if (!from.friends.some(f => f.equals(me._id))) from.friends.push(me._id);
      const notif = await Notification.create({
        user: from._id, from: me._id, type: 'friend_accept',
        text: `${me.name} accepted your friend request`
      });
      req.app.get('io').to('user:' + String(from._id)).emit('notification', notif);
    }
    await me.save(); await from.save();
    res.json({ ok: true });
  } catch (err) {
    console.error('Respond error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Unfriend
router.post('/:id/unfriend', ensureAuth, async (req, res) => {
  try {
    const me = await User.findById(req.user._id);
    const other = await User.findById(req.params.id);
    if (!other) return res.status(404).json({ error: 'Not found' });
    me.friends = me.friends.filter(f => !f.equals(other._id));
    other.friends = other.friends.filter(f => !f.equals(me._id));
    await me.save(); await other.save();
    res.json({ ok: true });
  } catch (err) {
    console.error('Unfriend error:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
