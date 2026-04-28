// ===== Profile page =====
const params = new URLSearchParams(location.search);
const userId = params.get('id');
let me = null;
const socket = io();

const $ = (s) => document.querySelector(s);
const esc = (s) => (s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const toast = (msg) => { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2200); };
const timeAgo = (d) => {
  const s = Math.floor((Date.now() - new Date(d)) / 1000);
  if (s < 60) return s + 's'; if (s < 3600) return Math.floor(s/60)+'m';
  if (s < 86400) return Math.floor(s/3600)+'h'; return Math.floor(s/86400)+'d';
};

async function init() {
  const r = await fetch('/auth/me');
  if (!r.ok) { location.href = '/login.html'; return; }
  me = await r.json();
  $('#meAvatarImg').src = me.avatar;
  if (!userId) { location.href = '/profile.html?id=' + me.id; return; }
  await Promise.all([loadProfile(), loadPosts()]);
}

async function loadProfile() {
  const r = await fetch('/api/users/' + userId);
  const u = await r.json();
  let actionHtml = '';
  if (u.isMe) {
    actionHtml = `<button class="btn btn-ghost" id="editBtn">Edit profile</button>`;
  } else if (u.isFriend) {
    actionHtml = `<button class="btn btn-ghost" id="unfriendBtn">✓ Friends</button>`;
  } else if (u.requestSent) {
    actionHtml = `<button class="btn btn-ghost" disabled>Request sent</button>`;
  } else if (u.requestReceived) {
    actionHtml = `<button class="btn btn-primary" id="acceptBtn">Accept request</button>`;
  } else {
    actionHtml = `<button class="btn btn-primary" id="addBtn">+ Add friend</button>`;
  }

  $('#profileHeader').innerHTML = `
    <div class="av-wrap">
      <img src="${esc(u.avatar)}" id="profAvatar">
      ${u.isMe ? `<label class="av-edit" title="Change photo">📷<input type="file" id="avFile" accept="image/*" hidden></label>` : ''}
    </div>
    <h2>${esc(u.name)}</h2>
    <p class="bio">${esc(u.bio) || 'No bio yet.'}</p>
    <div class="profile-stats">
      <div><strong>${u.friendCount}</strong><span>Friends</span></div>
      <div><strong>${u.privacy === 'public' ? '🌍' : '🔒'}</strong><span>${u.privacy}</span></div>
    </div>
    <div class="profile-actions">${actionHtml}</div>
  `;

  if (u.isMe) {
    $('#avFile').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      const fd = new FormData(); fd.append('avatar', f);
      const r = await fetch('/api/users/me/avatar', { method: 'POST', body: fd });
      const j = await r.json();
      if (j.avatar) { $('#profAvatar').src = j.avatar; toast('Avatar updated ✦'); }
    };
    $('#editBtn').onclick = () => location.href = '/?settings=1';
  }
  if (!u.isMe && !u.isFriend && !u.requestSent && !u.requestReceived) {
    $('#addBtn').onclick = async () => {
      const r = await fetch(`/api/users/${userId}/request`, { method: 'POST' });
      if (r.ok) { toast('Request sent ✦'); loadProfile(); }
    };
  }
  if (u.requestReceived) {
    $('#acceptBtn').onclick = async () => {
      await fetch(`/api/users/${userId}/respond`, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ action: 'accept' }) });
      toast('Friend added ✦'); loadProfile();
    };
  }
  if (u.isFriend) {
    $('#unfriendBtn').onclick = async () => {
      if (!confirm('Remove this friend?')) return;
      await fetch(`/api/users/${userId}/unfriend`, { method: 'POST' });
      loadProfile();
    };
  }
}

async function loadPosts() {
  const r = await fetch('/api/posts/user/' + userId);
  const posts = await r.json();
  $('#profilePosts').innerHTML = posts.length
    ? posts.map(renderPost).join('')
    : '<div class="card empty"><div class="ico">📭</div><p>No posts to show</p></div>';
  bindPostEvents();
}

function renderPost(p) {
  const liked = p.likes.some(id => id === me.id);
  return `<article class="post" data-id="${p._id}">
    <div class="post-head">
      <img src="${esc(p.user.avatar)}">
      <div class="who"><strong>${esc(p.user.name)}</strong><span>${timeAgo(p.createdAt)} · ${p.privacy === 'friends' ? '👥' : '🌍'}</span></div>
    </div>
    ${p.text ? `<div class="post-text">${esc(p.text)}</div>` : ''}
    ${p.media ? `<div class="post-media">${p.mediaType === 'video' ? `<video src="${esc(p.media)}" controls></video>` : `<img src="${esc(p.media)}">`}</div>` : ''}
    <div class="post-actions">
      <button class="like-btn ${liked ? 'liked' : ''}" data-id="${p._id}"><span>${liked ? '❤️' : '🤍'}</span> <span class="like-count">${p.likes.length}</span></button>
      <button>💬 ${p.comments.length}</button>
    </div>
  </article>`;
}

function bindPostEvents() {
  document.querySelectorAll('.like-btn').forEach(b => b.onclick = async () => {
    const r = await fetch(`/api/posts/${b.dataset.id}/like`, { method: 'POST' });
    const j = await r.json();
    b.classList.toggle('liked', j.liked);
    b.querySelector('span').textContent = j.liked ? '❤️' : '🤍';
    b.querySelector('.like-count').textContent = j.count;
  });
}

$('#logoutBtn').onclick = async () => { await fetch('/auth/logout', { method: 'POST' }); location.href = '/login.html'; };
$('#meAvatar').onclick = () => location.href = '/profile.html?id=' + me.id;

init();
