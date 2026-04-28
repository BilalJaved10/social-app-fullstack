// ===== Pulse client app =====
let me = null;
const socket = io();

const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const toast = (msg) => { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2200); };
const timeAgo = (d) => {
  const s = Math.floor((Date.now() - new Date(d)) / 1000);
  if (s < 60) return s + 's';
  if (s < 3600) return Math.floor(s / 60) + 'm';
  if (s < 86400) return Math.floor(s / 3600) + 'h';
  return Math.floor(s / 86400) + 'd';
};
const esc = (s) => (s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const openModal = (id) => $('#' + id).classList.add('show');
const closeModal = (id) => $('#' + id).classList.remove('show');
window.closeModal = closeModal;

// ===== Bootstrap =====
async function loadMe() {
  const r = await fetch('/auth/me');
  if (!r.ok) { location.href = '/login.html'; return; }
  me = await r.json();
  $('#meAvatarImg').src = me.avatar;
  $('#sideAvatar').src = me.avatar;
  $('#composerAvatar').src = me.avatar;
  $('#sideName').textContent = me.name;
  $('#sideBio').textContent = me.bio || 'Welcome to Pulse';
}

// ===== Feed =====
async function loadFeed() {
  const r = await fetch('/api/posts/feed');
  const posts = await r.json();
  $('#feed').innerHTML = posts.length ? posts.map(renderPost).join('') : '<div class="card empty"><div class="ico">📭</div><p>Your feed is empty. Create your first post!</p></div>';
  bindPostEvents();
}

function renderPost(p) {
  const liked = p.likes.some(id => id === me.id);
  const mine = p.user._id === me.id;
  return `
  <article class="post" data-id="${p._id}">
    <div class="post-head">
      <img src="${esc(p.user.avatar)}" onclick="location.href='/profile.html?id=${p.user._id}'">
      <div class="who">
        <strong onclick="location.href='/profile.html?id=${p.user._id}'">${esc(p.user.name)}</strong>
        <span>${timeAgo(p.createdAt)} · ${p.privacy === 'friends' ? '👥' : '🌍'}</span>
      </div>
    </div>
    ${p.text ? `<div class="post-text">${esc(p.text)}</div>` : ''}
    ${p.media ? `<div class="post-media">${p.mediaType === 'video'
      ? `<video src="${esc(p.media)}" controls></video>`
      : `<img src="${esc(p.media)}" loading="lazy">`}</div>` : ''}
    <div class="post-actions">
      <button class="like-btn ${liked ? 'liked' : ''}" data-id="${p._id}">
        <span>${liked ? '❤️' : '🤍'}</span> <span class="like-count">${p.likes.length}</span>
      </button>
      <button class="comment-toggle" data-id="${p._id}">💬 <span>${p.comments.length}</span></button>
      ${mine ? `<button class="del" data-id="${p._id}">🗑️</button>` : ''}
    </div>
    <div class="comments" data-id="${p._id}">
      ${p.comments.map(renderComment).join('')}
      <form class="comment-form" data-id="${p._id}">
        <input placeholder="Write a comment..." maxlength="1000" required>
        <button type="submit">Send</button>
      </form>
    </div>
  </article>`;
}

function renderComment(c) {
  return `<div class="comment">
    <img src="${esc(c.user.avatar)}">
    <div class="comment-bubble"><strong>${esc(c.user.name)}</strong>${esc(c.text)}</div>
  </div>`;
}

function bindPostEvents() {
  $$('.like-btn').forEach(b => b.onclick = async () => {
    const r = await fetch(`/api/posts/${b.dataset.id}/like`, { method: 'POST' });
    const j = await r.json();
    b.classList.toggle('liked', j.liked);
    b.querySelector('span').textContent = j.liked ? '❤️' : '🤍';
    b.querySelector('.like-count').textContent = j.count;
  });
  $$('.del').forEach(b => b.onclick = async () => {
    if (!confirm('Delete this post?')) return;
    await fetch(`/api/posts/${b.dataset.id}`, { method: 'DELETE' });
    document.querySelector(`.post[data-id="${b.dataset.id}"]`)?.remove();
  });
  $$('.comment-form').forEach(f => f.onsubmit = async (e) => {
    e.preventDefault();
    const input = f.querySelector('input');
    const text = input.value.trim();
    if (!text) return;
    const r = await fetch(`/api/posts/${f.dataset.id}/comment`, {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ text })
    });
    if (r.ok) { input.value = ''; }
  });
}

// ===== Composer =====
let pendingFile = null;
$('#composerFile').addEventListener('change', (e) => {
  const f = e.target.files[0]; if (!f) return;
  pendingFile = f;
  const url = URL.createObjectURL(f);
  const isVid = f.type.startsWith('video');
  $('#preview').style.display = 'block';
  $('#preview').innerHTML = (isVid ? `<video src="${url}" controls></video>` : `<img src="${url}">`) + `<button class="remove" onclick="clearPreview()">×</button>`;
});
window.clearPreview = () => { pendingFile = null; $('#composerFile').value = ''; $('#preview').style.display = 'none'; $('#preview').innerHTML = ''; };

const postBtn = $('#postBtn');
postBtn.addEventListener('click', async (e) => {
  e.preventDefault();
  const text = $('#composerText').value.trim();
  if (!text && !pendingFile) return toast('Add some text or media');
  postBtn.disabled = true;
  const oldLabel = postBtn.textContent;
  postBtn.textContent = 'Posting...';
  try {
    const fd = new FormData();
    fd.append('text', text);
    fd.append('privacy', $('#composerPrivacy').value);
    if (pendingFile) fd.append('media', pendingFile);
    const r = await fetch('/api/posts', { method: 'POST', body: fd });
    const j = await r.json().catch(() => ({}));
    if (r.ok) {
      $('#composerText').value = '';
      clearPreview();
      toast('Posted! ✦');
      // Prepend immediately so the user sees their post even if the socket is offline
      const feed = $('#feed');
      const empty = feed.querySelector('.empty');
      if (empty) feed.innerHTML = '';
      if (!feed.querySelector(`.post[data-id="${j._id}"]`)) {
        feed.insertAdjacentHTML('afterbegin', renderPost(j));
        bindPostEvents();
      }
    } else {
      toast(j.error || 'Failed to post');
    }
  } catch (err) {
    console.error(err);
    toast('Network error');
  } finally {
    postBtn.disabled = false;
    postBtn.textContent = oldLabel;
  }
});

// ===== Search =====
let searchTimer;
$('#searchInput').addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  const q = e.target.value.trim();
  if (!q) { $('#searchResults').classList.remove('show'); return; }
  searchTimer = setTimeout(async () => {
    const r = await fetch('/api/users/search?q=' + encodeURIComponent(q));
    const users = await r.json();
    $('#searchResults').innerHTML = users.length
      ? users.map(u => `<div class="search-item" onclick="location.href='/profile.html?id=${u._id}'">
          <img src="${esc(u.avatar)}"><div><strong>${esc(u.name)}</strong><div style="font-size:12px;color:var(--text-muted)">${esc(u.bio || '')}</div></div>
        </div>`).join('')
      : '<div class="empty" style="padding:20px"><p>No users found</p></div>';
    $('#searchResults').classList.add('show');
  }, 250);
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('.search')) $('#searchResults').classList.remove('show');
  if (!e.target.closest('#notifBtn') && !e.target.closest('#notifPanel')) $('#notifPanel').classList.remove('show');
});

// ===== Notifications =====
async function loadNotifs() {
  const r = await fetch('/api/notifications');
  const items = await r.json();
  const unread = items.filter(n => !n.read).length;
  if (unread > 0) { $('#notifBadge').textContent = unread; $('#notifBadge').style.display = 'flex'; }
  else $('#notifBadge').style.display = 'none';
  $('#notifList').innerHTML = items.length
    ? items.map(n => `<div class="notif-item ${n.read ? '' : 'unread'}">
        <img src="${esc(n.from?.avatar || '/uploads/default-avatar.svg')}">
        <div><p>${esc(n.text)}</p><div class="time">${timeAgo(n.createdAt)} ago</div></div>
      </div>`).join('')
    : '<div class="empty"><p>No notifications yet</p></div>';
}
$('#notifBtn').onclick = async () => {
  $('#notifPanel').classList.toggle('show');
  if ($('#notifPanel').classList.contains('show')) {
    await fetch('/api/notifications/read', { method: 'POST' });
    setTimeout(() => { $('#notifBadge').style.display = 'none'; }, 500);
  }
};
socket.on('notification', (n) => {
  toast('🔔 ' + n.text);
  loadNotifs();
  loadFriendsAndRequests();
});

// ===== Realtime feed updates =====
socket.on('newPost', (p) => {
  if (p.privacy === 'public' || p.user._id === me.id) {
    const feed = $('#feed');
    if (feed.querySelector(`.post[data-id="${p._id}"]`)) return; // already added locally
    const empty = feed.querySelector('.empty');
    if (empty) feed.innerHTML = '';
    feed.insertAdjacentHTML('afterbegin', renderPost(p));
    bindPostEvents();
  }
});
socket.on('postUpdate', ({ id, likes }) => {
  const post = document.querySelector(`.post[data-id="${id}"]`);
  if (post) post.querySelector('.like-count').textContent = likes;
});
socket.on('newComment', ({ postId, comment }) => {
  const c = document.querySelector(`.comments[data-id="${postId}"]`);
  if (!c) return;
  const form = c.querySelector('.comment-form');
  form.insertAdjacentHTML('beforebegin', renderComment(comment));
  const btn = document.querySelector(`.comment-toggle[data-id="${postId}"] span`);
  if (btn) btn.textContent = +btn.textContent + 1;
});
socket.on('deletePost', ({ id }) => {
  document.querySelector(`.post[data-id="${id}"]`)?.remove();
});

// ===== Friends sidebar =====
async function loadFriendsAndRequests() {
  const r = await fetch('/api/users/me/full');
  const u = await r.json();
  $('#friendCount').textContent = u.friends.length;
  $('#reqCount').textContent = u.friendRequests.length || '';
  $('#rightReqs').innerHTML = u.friendRequests.length
    ? u.friendRequests.map(f => `<div class="mini-user">
        <img src="${esc(f.avatar)}" onclick="location.href='/profile.html?id=${f._id}'">
        <span class="name" onclick="location.href='/profile.html?id=${f._id}'">${esc(f.name)}</span>
        <div class="acts">
          <button class="accept" onclick="respond('${f._id}','accept')">Accept</button>
          <button class="reject" onclick="respond('${f._id}','reject')">×</button>
        </div></div>`).join('')
    : '<div class="empty"><p>No pending requests</p></div>';
  $('#rightFriends').innerHTML = u.friends.length
    ? u.friends.slice(0, 8).map(f => `<div class="mini-user">
        <img src="${esc(f.avatar)}" onclick="location.href='/profile.html?id=${f._id}'">
        <span class="name" onclick="location.href='/profile.html?id=${f._id}'">${esc(f.name)}</span>
      </div>`).join('')
    : '<div class="empty"><p>Search above to add friends</p></div>';
}
window.respond = async (id, action) => {
  await fetch(`/api/users/${id}/respond`, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ action }) });
  toast(action === 'accept' ? 'Friend added ✦' : 'Request rejected');
  loadFriendsAndRequests();
};

// ===== Settings =====
$('#menuSettings').onclick = () => {
  $('#setName').value = me.name;
  $('#setBio').value = me.bio || '';
  $('#setPrivacy').value = me.privacy || 'public';
  openModal('settingsModal');
};
$('#settingsForm').onsubmit = async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  if (!data.password) delete data.password;
  await fetch('/api/users/me', { method: 'PUT', headers: {'Content-Type':'application/json'}, body: JSON.stringify(data) });
  toast('Saved ✦');
  closeModal('settingsModal');
  await loadMe();
};

// ===== Nav =====
$('#meAvatar').onclick = () => location.href = '/profile.html?id=' + me.id;
$('#menuProfile').onclick = () => location.href = '/profile.html?id=' + me.id;
$('#menuFriends').onclick = () => $('#rightFriends').scrollIntoView({behavior:'smooth'});
$('#menuRequests').onclick = () => $('#rightReqs').scrollIntoView({behavior:'smooth'});
$('#logoutBtn').onclick = async () => {
  await fetch('/auth/logout', { method: 'POST' });
  location.href = '/login.html';
};

// ===== Init =====
(async () => {
  await loadMe();
  await Promise.all([loadFeed(), loadNotifs(), loadFriendsAndRequests()]);
})();
