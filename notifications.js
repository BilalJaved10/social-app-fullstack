const express = require('express');
const Notification = require('../models/Notification');
const { ensureAuth } = require('../middleware/auth');
const router = express.Router();

router.get('/', ensureAuth, async (req, res) => {
  const items = await Notification.find({ user: req.user.id })
    .sort('-createdAt').limit(50).populate('from', 'name avatar');
  res.json(items);
});

router.post('/read', ensureAuth, async (req, res) => {
  await Notification.updateMany({ user: req.user.id, read: false }, { read: true });
  res.json({ ok: true });
});

module.exports = router;
