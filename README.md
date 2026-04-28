# ✦ Pulse — Social Network Platform

A modern, full-stack social networking app built with **Node.js, Express, MongoDB, Socket.io** and a vanilla **HTML/CSS/JS** frontend. Instagram/LinkedIn-inspired UI with gradient accents.

## ✨ Features

- 🔐 **Auth** — Email/password signup & login + Google OAuth
- 👤 **Profiles** — Avatar upload, bio, privacy settings (public / friends-only)
- 📝 **Posts** — Text + image/video uploads (up to 50MB)
- ❤️ **Likes & Comments** — With realtime updates
- 👥 **Friend system** — Send / accept / reject requests, unfriend
- 🔔 **Realtime notifications** — via Socket.io (likes, comments, friend requests)
- 🔍 **User search**
- 🔒 **Privacy** — Posts visible to public or friends only

## 🚀 Setup

### 1. Prerequisites
- **Node.js 18+**
- **MongoDB** running locally (`mongod`) OR a free MongoDB Atlas cluster

### 2. Install
```bash
npm install
cp .env.example .env
```

### 3. Configure `.env`
```
PORT=3000
MONGO_URI=mongodb://127.0.0.1:27017/pulse_social
SESSION_SECRET=any_long_random_string_here
GOOGLE_CLIENT_ID=         # optional
GOOGLE_CLIENT_SECRET=     # optional
```

### 4. (Optional) Google OAuth
1. Go to https://console.cloud.google.com/apis/credentials
2. Create OAuth 2.0 Client ID → Web application
3. Authorized redirect URI: `http://localhost:3000/auth/google/callback`
4. Paste the client ID/secret into `.env`

If you skip this, the "Continue with Google" button will fail — email signup still works.

### 5. Run
```bash
npm start
```
Open **http://localhost:3000**

## 📁 Project Structure
```
pulse-social/
├── server.js              # Express + Socket.io entry
├── config/passport.js     # Auth strategies
├── middleware/auth.js
├── models/                # User, Post, Notification (Mongoose)
├── routes/                # auth, users, posts, notifications
└── public/                # HTML, CSS, JS, uploads
    ├── index.html         # Feed
    ├── login.html / signup.html
    ├── profile.html
    ├── css/style.css
    └── js/app.js, profile.js
```

## 🧪 Try it out
1. Sign up two accounts (in two different browsers/incognito windows)
2. Search for the other user → send friend request
3. Accept on the other side → realtime notification fires
4. Post a photo, like, comment — both windows update live

## 📝 Notes
- Uploads are saved to `public/uploads/`. For production, swap to S3/Cloudinary.
- Sessions persist in MongoDB via `connect-mongo`.
- For production, set `cookie.secure = true` and serve over HTTPS.

Enjoy! ✦
