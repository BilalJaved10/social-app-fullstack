require('dotenv').config();
const express = require('express');
const http = require('http');
const path = require('path');
const mongoose = require('mongoose');
const session = require('express-session');
const MongoStore = require('connect-mongo');
const { Server } = require('socket.io');
const passport = require('./config/passport');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/pulse_social')
  .then(() => console.log('✓ MongoDB connected'))
  .catch(err => console.error('Mongo error:', err.message));

app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));

const sessionMiddleware = session({
  secret: process.env.SESSION_SECRET || 'dev_secret_change_me',
  resave: false,
  saveUninitialized: false,
  store: MongoStore.create({ mongoUrl: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/pulse_social' }),
  cookie: { maxAge: 1000 * 60 * 60 * 24 * 30 }
});
app.use(sessionMiddleware);
app.use(passport.initialize());
app.use(passport.session());

app.use(express.static(path.join(__dirname, 'public')));

app.set('io', io);
app.use('/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/posts', require('./routes/posts'));
app.use('/api/notifications', require('./routes/notifications'));

// JSON error handler (so the client always gets JSON, never HTML 500)
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({ error: err.message || 'Server error' });
});

// Share session with socket.io
io.engine.use(sessionMiddleware);
io.use((socket, next) => {
  const req = socket.request;
  if (req.session?.passport?.user) socket.userId = req.session.passport.user;
  next();
});
io.on('connection', (socket) => {
  if (socket.userId) socket.join('user:' + socket.userId);
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`✓ Pulse running on http://localhost:${PORT}`));
