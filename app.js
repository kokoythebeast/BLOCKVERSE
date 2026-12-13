(() => {
'use strict';

/* =====================================================================
   Helpers
   ===================================================================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// localStorage with in-memory fallback (in case storage is blocked)
const mem = {};
const store = {
  get(k, s = false) { try { return (s ? sessionStorage : localStorage).getItem(k); } catch { return mem[(s ? 's:' : 'l:') + k] ?? null; } },
  set(k, v, s = false) { try { (s ? sessionStorage : localStorage).setItem(k, v); } catch { mem[(s ? 's:' : 'l:') + k] = v; } },
  del(k, s = false) { try { (s ? sessionStorage : localStorage).removeItem(k); } catch { delete mem[(s ? 's:' : 'l:') + k]; } }
};
const readJSON = (k, d) => { try { const v = JSON.parse(store.get(k)); return v == null ? d : v; } catch { return d; } };

// Demo-only hash (NOT real security – this is a front-end-only demo)
function hash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + s.length;
}

function toast(msg, type = '') {
  const el = document.createElement('div');
  el.className = 'toast-item ' + type;
  el.textContent = msg;
  $('#toast').appendChild(el);
  setTimeout(() => el.remove(), 2800);
}

/* =====================================================================
   Data
   ===================================================================== */
const COLORS = ['#4f9dff', '#ff5c6c', '#2ecc71', '#ffb020', '#b16cff', '#ff7ac8', '#1fd1c9', '#f4f4f4'];

const GAMES = [
  { id: 'coin',  name: 'Coin Rush',   icon: '🪙', desc: 'Grab as many coins as you can before time runs out.', duration: 30, hazards: 0, value: 2 },
  { id: 'lava',  name: 'Lava Dash',   icon: '🌋', desc: 'Collect coins and dodge the sliding lava blocks!',     duration: 35, hazards: 5, value: 3 },
  { id: 'chaos', name: 'Chaos Arena', icon: '⚡', desc: 'Wild and fast. Lots of hazards, big rewards.',         duration: 40, hazards: 9, value: 5 }
];

const SHOP = [
  { id: 'cap',    type: 'hat',   name: 'Red Cap',       price: 50,  icon: '🧢', desc: 'A classic cap.' },
  { id: 'wizard', type: 'hat',   name: 'Wizard Hat',    price: 150, icon: '🧙', desc: 'Pointy and mysterious.' },
  { id: 'crown',  type: 'hat',   name: 'Golden Crown',  price: 200, icon: '👑', desc: 'For lobby royalty.' },
  { id: 'gold',   type: 'skin',  name: 'Gold Outfit',   price: 120, icon: '🥇', desc: 'Shiny gold look.', color: '#ffc107' },
  { id: 'neon',   type: 'skin',  name: 'Neon Outfit',   price: 90,  icon: '💚', desc: 'Glowing neon green.', color: '#00e676' },
  { id: 'trail',  type: 'trail', name: 'Sparkle Trail', price: 100, icon: '✨', desc: 'Leave sparkles as you move.' }
];

const defaults = () => ({
  coins: 100, xp: 0, level: 1, playtime: 0, games: 0, wins: 0,
  color: COLORS[0], hat: null, trail: false, owned: [],
  friends: ['Alex_Builder', 'NovaFox', 'PixelPanda'],
  lastReward: '', streak: 0, display: '',
  settings: { sound: true, theme: 'dark' }
});

/* =====================================================================
   State
   ===================================================================== */
let users = readJSON('bv_users', {});
let session = null;      // { key, guest }
let guestData = null;
let invited = [];        // friends invited who will appear in the next lobby

const D = () => session ? (session.guest ? guestData : users[session.key].data) : null;
const userName = () => session.guest ? session.key : users[session.key].name;
const shownName = () => (D().display || userName());
function persist() { if (session && !session.guest) store.set('bv_users', JSON.stringify(users)); }

/* =====================================================================
   Sound
   ===================================================================== */
let actx = null;
function beep(freq = 520, dur = .07, type = 'square', vol = .04) {
  const d = D();
  if (!d || !d.settings.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.value = freq; g.gain.value = vol;
    o.connect(g); g.connect(actx.destination);
    o.start(); o.stop(actx.currentTime + dur);
  } catch { /* ignore */ }
}
document.addEventListener('click', e => { if (e.target.closest('button')) beep(440, .04); });

/* =====================================================================
   Views / pages / modal
   ===================================================================== */
function showView(id) {
  $$('.view').forEach(v => v.classList.toggle('active', v.id === id));
  window.scrollTo(0, 0);
}
function showPage(name) {
  $$('.page').forEach(p => p.classList.toggle('active', p.id === 'page-' + name));
  $$('.nav-btn[data-page]').forEach(b => b.classList.toggle('active', b.dataset.page === name));
  $('#sidebar').classList.remove('open');
  renderAll();
}
function applyTheme() {
  const d = D();
  document.documentElement.dataset.theme = d ? d.settings.theme : 'dark';
}
function openModal(title, html, buttons = []) {
  $('#modalTitle').textContent = title;
  $('#modalBody').innerHTML = html;
  const f = $('#modalFooter');
  f.innerHTML = '';
  buttons.forEach(b => {
    const el = document.createElement('button');
    el.className = 'btn ' + (b.cls || '');
    el.textContent = b.text;
    el.onclick = () => { const r = b.onClick ? b.onClick() : undefined; if (r !== false) closeModal(); };
    f.appendChild(el);
  });
  $('#modal').classList.remove('hidden');
  const i = $('#modalBody input');
  if (i) i.focus();
}
function closeModal() { $('#modal').classList.add('hidden'); }
function confirmDlg(title, msg, okText, cb) {
  openModal(title, `<p>${esc(msg)}</p>`, [
    { text: 'Cancel', cls: 'ghost' },
    { text: okText, cls: 'danger', onClick: () => { cb(); } }
  ]);
}
$('#modalClose').onclick = closeModal;
$('#modal').addEventListener('mousedown', e => { if (e.target.id === 'modal') closeModal(); });
window.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

/* =====================================================================
   Authentication
   ===================================================================== */
const authMsg = (t, type = 'bad') => { const m = $('#authMsg'); m.textContent = t; m.className = 'auth-msg ' + type; };

function setAuthTab(tab) {
  const login = tab === 'login';
  $('#tabLogin').classList.toggle('active', login);
  $('#tabSignup').classList.toggle('active', !login);
  $('#loginForm').classList.toggle('hidden', !login);
  $('#signupForm').classList.toggle('hidden', login);
  authMsg('');
}
$('#tabLogin').onclick = () => setAuthTab('login');
$('#tabSignup').onclick = () => setAuthTab('signup');

$$('.eye').forEach(b => b.addEventListener('click', () => {
  const i = document.getElementById(b.dataset.target);
  i.type = i.type === 'password' ? 'text' : 'password';
  b.textContent = i.type === 'password' ? '👁' : '🙈';
}));

$('#signPass').addEventListener('input', e => {
  const v = e.target.value;
  let s = 0;
  if (v.length >= 6) s++;
  if (v.length >= 10) s++;
  if (/[A-Z]/.test(v) && /[a-z]/.test(v)) s++;
  if (/\d/.test(v) && /[^A-Za-z0-9]/.test(v)) s++;
  const bar = $('#strengthBar');
  bar.style.width = (v ? Math.max(1, s) * 25 : 0) + '%';
  bar.style.background = ['#ff5c6c', '#ff5c6c', '#ffb020', '#2ecc71', '#2ecc71'][s];
});

function startSession(key, guest, remember) {
  session = { key, guest };
  if (guest) {
    guestData = defaults();
  } else {
    const u = users[key];
    const base = defaults();
    u.data = Object.assign(base, u.data);
    u.data.settings = Object.assign(defaults().settings, u.data.settings);
    store.del('bv_session'); store.del('bv_session', true);
    store.set('bv_session', key, !remember);
    persist();
  }
  applyTheme();
  showView('view-dash');
  showPage('home');
  toast(guest ? `Playing as ${key} (progress isn't saved)` : `Welcome back, ${shownName()}!`, 'good');
}

$('#loginForm').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('#loginUser').value.trim();
  const pass = $('#loginPass').value;
  if (!name || !pass) return authMsg('Enter your username and password.');
  const key = name.toLowerCase();
  const u = users[key];
  if (!u || u.pass !== hash(pass)) return authMsg('Wrong username or password.');
  authMsg('');
  startSession(key, false, $('#rememberMe').checked);
  $('#loginPass').value = '';
});

$('#signupForm').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('#signUser').value.trim();
  const email = $('#signEmail').value.trim();
  const p1 = $('#signPass').value, p2 = $('#signPass2').value;
  if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) return authMsg('Username: 3-16 letters, numbers or underscores.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return authMsg('Enter a valid email address.');
  if (p1.length < 6) return authMsg('Password must be at least 6 characters.');
  if (p1 !== p2) return authMsg("Passwords don't match.");
  const key = name.toLowerCase();
  if (users[key]) return authMsg('That username is taken.');
  users[key] = { name, email: email.toLowerCase(), pass: hash(p1), data: defaults() };
  store.set('bv_users', JSON.stringify(users));
  e.target.reset();
  $('#strengthBar').style.width = '0';
  authMsg('');
  startSession(key, false, true);
});

$('#guestBtn').onclick = () => startSession('Guest' + Math.floor(1000 + Math.random() * 9000), true, false);

$('#forgotLink').onclick = () => {
  openModal('Reset password', `
    <label>Username<input id="fpUser" type="text"></label>
    <label>Email on the account<input id="fpEmail" type="email"></label>
    <label>New password<input id="fpPass" type="password" autocomplete="new-password"></label>`, [
    { text: 'Cancel', cls: 'ghost' },
    { text: 'Reset password', cls: 'primary', onClick: () => {
      const key = $('#fpUser').value.trim().toLowerCase();
      const mail = $('#fpEmail').value.trim().toLowerCase();
      const np = $('#fpPass').value;
      const u = users[key];
      if (!u || u.email !== mail) { toast('Username and email do not match.', 'bad'); return false; }
      if (np.length < 6) { toast('New password needs 6+ characters.', 'bad'); return false; }
      u.pass = hash(np);
      store.set('bv_users', JSON.stringify(users));
      toast('Password updated. You can log in now.', 'good');
    } }
  ]);
};

function logout() {
  stopLobby();
  store.del('bv_session'); store.del('bv_session', true);
  session = null; guestData = null; invited = [];
  document.documentElement.dataset.theme = 'dark';
  $('#loginForm').reset();
  setAuthTab('login');
  showView('view-auth');
}
$('#logoutBtn').onclick = logout;

/* =====================================================================
   Avatar drawing (shared by dashboard + lobby)
   ===================================================================== */
function drawChar(c, x, y, s, color, hat, bounce = 0) {
  const legH = 10 * s, h = 14 * s, head = 16 * s, w = 18 * s;
  c.save();
  c.translate(x, y);
  c.fillStyle = 'rgba(0,0,0,.28)';
  c.beginPath(); c.ellipse(0, 0, 12 * s, 5 * s, 0, 0, Math.PI * 2); c.fill();
  c.translate(0, -bounce);
  c.fillStyle = '#3b4a6b';
  c.fillRect(-8 * s, -legH, 7 * s, legH);
  c.fillRect(1 * s, -legH, 7 * s, legH);
  c.fillStyle = color;
  c.fillRect(-w / 2, -legH - h, w, h);
  c.fillRect(-w / 2 - 5 * s, -legH - h, 5 * s, h - 2 * s);
  c.fillRect(w / 2, -legH - h, 5 * s, h - 2 * s);
  const top = -legH - h - head;
  c.fillStyle = '#ffd9a0';
  c.fillRect(-head / 2, top, head, head);
  c.fillStyle = '#222';
  c.fillRect(-5 * s, top + 6 * s, 3 * s, 3 * s);
  c.fillRect(2 * s, top + 6 * s, 3 * s, 3 * s);
  c.fillRect(-4 * s, top + 11 * s, 8 * s, 1.5 * s);
  if (hat === 'cap') {
    c.fillStyle = '#e53935';
    c.fillRect(-head / 2, top - 5 * s, head, 6 * s);
    c.fillRect(-head / 2, top, head + 6 * s, 2.5 * s);
  } else if (hat === 'crown') {
    c.fillStyle = '#ffc107';
    c.fillRect(-head / 2, top - 6 * s, head, 6 * s);
    for (let i = 0; i < 3; i++) c.fillRect(-head / 2 + i * 6 * s, top - 11 * s, 4 * s, 5 * s);
  } else if (hat === 'wizard') {
    c.fillStyle = '#7e57c2';
    c.beginPath();
    c.moveTo(-head / 2 - 3 * s, top + 1 * s);
    c.lineTo(head / 2 + 3 * s, top + 1 * s);
    c.lineTo(2 * s, top - 22 * s);
    c.closePath(); c.fill();
    c.fillStyle = '#ffd54f';
    c.fillRect(-head / 2 - 3 * s, top - 2 * s, head + 6 * s, 3 * s);
  }
  c.restore();
}

/* =====================================================================
   Dashboard rendering
   ===================================================================== */
function renderAll() {
  const d = D();
  if (!d) return;
  // top bar
  $('#topCoins').textContent = d.coins;
  $('#topLevel').textContent = d.level;
  $('#topName').textContent = shownName();
  const tc = $('#topAvatar').getContext('2d');
  tc.clearRect(0, 0, 48, 56);
  drawChar(tc, 24, 52, .8, d.color, d.hat);

  renderHome(); renderGames(); renderFriends(); renderShop(); renderSettings();
  $('#lobbyCoins').textContent = d.coins;
}

const today = () => new Date().toLocaleDateString('en-CA');
const yesterday = () => new Date(Date.now() - 864e5).toLocaleDateString('en-CA');

function renderHome() {
  const d = D();
  $('#homeWelcome').textContent = `Welcome, ${shownName()} 👋`;
  $('#statLevel').textContent = d.level;
  $('#statCoins').textContent = d.coins;
  $('#statGames').textContent = d.games;
  $('#statWins').textContent = d.wins;
  const mins = Math.floor(d.playtime / 60);
  $('#statTime').textContent = mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
  const need = d.level * 100;
  $('#xpFill').style.width = (d.xp / need * 100) + '%';
  $('#xpText').textContent = `${d.xp} / ${need} XP to level ${d.level + 1}`;

  const claimed = d.lastReward === today();
  const streak = claimed ? d.streak : (d.lastReward === yesterday() ? d.streak + 1 : 1);
  const reward = 50 + Math.min(streak, 7) * 10;
  $('#dailyBtn').disabled = claimed;
  $('#dailyBtn').textContent = claimed ? 'Claimed ✓' : `Claim 🪙 ${reward}`;
  $('#dailyText').textContent = claimed
    ? `Come back tomorrow! Current streak: ${d.streak} day${d.streak === 1 ? '' : 's'}.`
    : `Streak bonus grows each day you log in (day ${streak}).`;

  const ac = $('#avatarCanvas').getContext('2d');
  ac.clearRect(0, 0, 200, 210);
  drawChar(ac, 100, 195, 3, d.color, d.hat);

  $('#swatches').innerHTML = COLORS.map(c =>
    `<button class="swatch ${d.color === c ? 'sel' : ''}" data-color="${c}" style="background:${c}" aria-label="Colour ${c}" type="button"></button>`).join('');
}

function addXP(n) {
  const d = D();
  d.xp += n;
  while (d.xp >= d.level * 100) {
    d.xp -= d.level * 100;
    d.level++;
    d.coins += 25;
    toast(`Level up! You are now level ${d.level} (+25 🪙)`, 'good');
    beep(880, .15, 'triangle');
  }
}

$('#dailyBtn').onclick = () => {
  const d = D();
  if (d.lastReward === today()) return;
  d.streak = d.lastReward === yesterday() ? d.streak + 1 : 1;
  const reward = 50 + Math.min(d.streak, 7) * 10;
  d.coins += reward;
  d.lastReward = today();
  addXP(15);
  persist(); renderAll();
  toast(`Daily reward claimed: +${reward} 🪙`, 'good');
};
$('#quickPlayBtn').onclick = () => enterLobby('coin');
$('#navLobby').onclick = () => enterLobby('coin');
$('#swatches').addEventListener('click', e => {
  const b = e.target.closest('.swatch');
  if (!b) return;
  D().color = b.dataset.color;
  persist(); renderAll();
});

/* ----- games ----- */
function renderGames() {
  $('#gameGrid').innerHTML = GAMES.map(g => `
    <div class="card item-card">
      <div class="icon">${g.icon}</div>
      <h3>${g.name}</h3>
      <p>${g.desc}</p>
      <p class="tiny">⏱ ${g.duration}s · 🪙 ${g.value} per point</p>
      <button class="btn primary" data-game="${g.id}" type="button">Play</button>
    </div>`).join('');
}
$('#gameGrid').addEventListener('click', e => {
  const b = e.target.closest('[data-game]');
  if (b) enterLobby(b.dataset.game);
});

/* ----- friends ----- */
const isOnline = name => parseInt(hash(name + 'x'), 36) % 3 !== 0;
function renderFriends() {
  const d = D();
  $('#friendCount').textContent = `(${d.friends.length})`;
  if (!d.friends.length) {
    $('#friendList').innerHTML = '<p class="muted">No friends yet. Add someone above!</p>';
    return;
  }
  $('#friendList').innerHTML = d.friends.map(f => {
    const on = isOnline(f);
    const col = COLORS[parseInt(hash(f), 36) % COLORS.length];
    return `<div class="row-item">
      <div class="avatar" style="background:${col}">${esc(f[0].toUpperCase())}</div>
      <div class="grow"><strong>${esc(f)}</strong><div class="status"><span class="dot ${on ? 'on' : ''}"></span>${on ? 'Online' : 'Offline'}</div></div>
      <button class="btn small primary" data-invite="${esc(f)}" ${on ? '' : 'disabled'} type="button">${invited.includes(f) ? 'Invited ✓' : 'Invite'}</button>
      <button class="btn small danger" data-remove="${esc(f)}" type="button">Remove</button>
    </div>`;
  }).join('');
}
$('#friendForm').addEventListener('submit', e => {
  e.preventDefault();
  const d = D();
  const name = $('#friendInput').value.trim();
  if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) return toast('Usernames are 3-16 letters, numbers or _', 'bad');
  if (name.toLowerCase() === userName().toLowerCase()) return toast("You can't add yourself.", 'bad');
  if (d.friends.some(f => f.toLowerCase() === name.toLowerCase())) return toast('Already your friend.', 'bad');
  if (d.friends.length >= 20) return toast('Friend list is full (20).', 'bad');
  d.friends.push(name);
  $('#friendInput').value = '';
  persist(); renderAll();
  toast(`${name} added to friends`, 'good');
});
$('#friendList').addEventListener('click', e => {
  const inv = e.target.closest('[data-invite]');
  const rem = e.target.closest('[data-remove]');
  if (inv) {
    const n = inv.dataset.invite;
    if (!invited.includes(n)) {
      invited.push(n);
      toast(`Invite sent to ${n}`);
      setTimeout(() => { if (session) toast(`${n} will join you in your next lobby!`, 'good'); }, 1000);
      renderFriends();
    } else toast(`${n} is already invited.`);
  }
  if (rem) {
    const n = rem.dataset.remove;
    const d = D();
    d.friends = d.friends.filter(f => f !== n);
    invited = invited.filter(f => f !== n);
    persist(); renderAll();
    toast(`${n} removed`);
  }
});

/* ----- shop ----- */
function itemState(it) {
  const d = D();
  const owned = d.owned.includes(it.id);
  let equipped = false;
  if (it.type === 'hat') equipped = d.hat === it.id;
  if (it.type === 'skin') equipped = d.color === it.color;
  if (it.type === 'trail') equipped = d.trail;
  return { owned, equipped };
}
function renderShop() {
  const d = D();
  $('#shopCoins').textContent = d.coins;
  $('#shopGrid').innerHTML = SHOP.map(it => {
    const { owned, equipped } = itemState(it);
    let btn;
    if (!owned) btn = `<button class="btn primary" data-buy="${it.id}" ${d.coins < it.price ? 'disabled' : ''} type="button">Buy · 🪙 ${it.price}</button>`;
    else btn = `<button class="btn ${equipped ? '' : 'primary'}" data-equip="${it.id}" type="button">${equipped ? 'Unequip' : 'Equip'}</button>`;
    return `<div class="card item-card"><div class="icon">${it.icon}</div><h3>${it.name}</h3><p>${it.desc}</p>${btn}</div>`;
  }).join('');
}
$('#shopGrid').addEventListener('click', e => {
  const d = D();
  const buy = e.target.closest('[data-buy]');
  const eq = e.target.closest('[data-equip]');
  if (buy) {
    const it = SHOP.find(i => i.id === buy.dataset.buy);
    if (d.coins < it.price) return toast('Not enough coins.', 'bad');
    d.coins -= it.price;
    d.owned.push(it.id);
    toast(`Bought ${it.name}!`, 'good');
    beep(700, .12, 'triangle');
  }
  if (eq) {
    const it = SHOP.find(i => i.id === eq.dataset.equip);
    const { equipped } = itemState(it);
    if (it.type === 'hat') d.hat = equipped ? null : it.id;
    if (it.type === 'skin') d.color = equipped ? COLORS[0] : it.color;
    if (it.type === 'trail') d.trail = !equipped;
  }
  persist(); renderAll();
});

/* ----- settings ----- */
function renderSettings() {
  const d = D();
  if (document.activeElement !== $('#displayInput')) $('#displayInput').value = d.display || userName();
  $('#soundToggle').checked = d.settings.sound;
  $('#themeToggle').checked = d.settings.theme === 'light';
  $('#passForm').classList.toggle('hidden', session.guest);
  $('#settingsGuestNote').classList.toggle('hidden', !session.guest);
  $('#deleteBtn').classList.toggle('hidden', session.guest);
}
$('#displayForm').addEventListener('submit', e => {
  e.preventDefault();
  const v = $('#displayInput').value.trim();
  if (v.length < 2) return toast('Name must be at least 2 characters.', 'bad');
  D().display = v;
  persist(); renderAll();
  toast('Display name saved', 'good');
});
$('#passForm').addEventListener('submit', e => {
  e.preventDefault();
  const u = users[session.key];
  const o = $('#oldPass').value, n = $('#newPass').value;
  if (u.pass !== hash(o)) return toast('Current password is wrong.', 'bad');
  if (n.length < 6) return toast('New password needs 6+ characters.', 'bad');
  u.pass = hash(n);
  persist();
  e.target.reset();
  toast('Password changed', 'good');
});
$('#soundToggle').onchange = e => { D().settings.sound = e.target.checked; persist(); if (e.target.checked) beep(); };
$('#themeToggle').onchange = e => { D().settings.theme = e.target.checked ? 'light' : 'dark'; persist(); applyTheme(); };
$('#resetBtn').onclick = () => confirmDlg('Reset progress?', 'This resets coins, level, items and friends. Your account stays.', 'Reset', () => {
  const d = D();
  const keep = { display: d.display, settings: d.settings };
  Object.assign(d, defaults(), keep);
  persist(); renderAll();
  toast('Progress reset');
});
$('#deleteBtn').onclick = () => confirmDlg('Delete account?', 'Your account and all progress will be permanently removed from this browser.', 'Delete', () => {
  delete users[session.key];
  store.set('bv_users', JSON.stringify(users));
  logout();
  toast('Account deleted');
});

/* nav */
$$('.nav-btn[data-page]').forEach(b => b.addEventListener('click', () => showPage(b.dataset.page)));
$('#menuBtn').onclick = () => $('#sidebar').classList.toggle('open');

/* playtime tracker */
let tick = 0;
setInterval(() => {
  if (!session || document.hidden) return;
  const d = D();
  d.playtime++;
  if (++tick % 10 === 0) { persist(); if ($('#view-dash').classList.contains('active')) renderHome(); }
}, 1000);

/* =====================================================================
   LOBBY + MINI-GAME
   ===================================================================== */
const W = 960, H = 540;
const MIN_X = 26, MAX_X = W - 26, MIN_Y = 140, MAX_Y = H - 16;
const FOUNT = { x: W / 2, y: 330, r: 46 };
const BOT_NAMES = ['Tux', 'BloxMaster', 'Zara', 'Mango', 'Rex_77', 'Pixel', 'Luna', 'Ninja_K', 'Bolt', 'Echo', 'Sky', 'Waffles'];
const BOT_LINES = ['hi everyone!', 'gg', 'who is ready?', "let's gooo", 'nice hat!', 'this lobby is fun', "I'm going for first place", 'coins coins coins', 'lol', 'anyone seen the lava blocks?', 'good luck all'];

const canvas = $('#game');
const ctx = canvas.getContext('2d');
const L = {
  running: false, raf: 0, last: 0, token: 0,
  game: GAMES[0], server: 1, phase: 'lobby',
  players: [], me: null, coins: [], hazards: [], particles: [],
  keys: {}, sprint: false, readyT: 0, cd: 0, timer: 0,
  chatT: 8, listT: 0, t: 0
};

function makeChar(name, color, hat, isBot) {
  const p = randomSpot();
  return { name, color, hat, isBot, x: p.x, y: p.y, tx: p.x, ty: p.y, wait: rand(0, 2), skill: rand(.2, 1),
           emote: '', emoteT: 0, bubble: '', bubbleT: 0, score: 0, ready: false, readyAt: rand(.3, 1.7), inv: 0, face: 1, step: 0 };
}
function randomSpot() {
  for (let i = 0; i < 30; i++) {
    const x = rand(MIN_X + 20, MAX_X - 20), y = rand(MIN_Y + 20, MAX_Y - 10);
    if (Math.hypot(x - FOUNT.x, (y - FOUNT.y) * 1.2) > FOUNT.r + 40) return { x, y };
  }
  return { x: 200, y: 450 };
}

function setupServer(n) {
  const d = D();
  L.server = n;
  L.token++;
  L.phase = 'lobby';
  L.coins = []; L.hazards = []; L.particles = [];
  L.me = makeChar(shownName(), d.color, d.hat, false);
  L.me.x = W / 2; L.me.y = 470;
  const botCount = [5, 7, 3][n - 1];
  const names = [...invited];
  const pool = BOT_NAMES.filter(b => !names.includes(b)).sort(() => Math.random() - .5);
  while (names.length < botCount) names.push(pool.pop());
  const bots = names.slice(0, 7).map(nm => makeChar(nm, pick(COLORS), pick([null, null, 'cap', 'crown', 'wizard']), true));
  L.players = [L.me, ...bots];
  $('#serverSelect').value = String(n);
  updateReadyBtn();
  renderPlayerList();
}

function enterLobby(gameId) {
  L.game = GAMES.find(g => g.id === gameId) || GAMES[0];
  $('#gameSelect').innerHTML = GAMES.map(g => `<option value="${g.id}">${g.icon} ${g.name}</option>`).join('');
  $('#gameSelect').value = L.game.id;
  $('#chatLog').innerHTML = '';
  showView('view-lobby');
  updateGameHeader();
  setupServer(L.server || 1);
  addChat(null, `Welcome to ${L.game.name}! Press "Ready Up" to start a round.`);
  $('#lobbyCoins').textContent = D().coins;
  L.keys = {}; L.sprint = false; $('#sprintBtn').textContent = '🏃 Sprint: off';
  L.running = true;
  L.last = performance.now();
  cancelAnimationFrame(L.raf);
  L.raf = requestAnimationFrame(loop);
}
function stopLobby() {
  L.running = false;
  cancelAnimationFrame(L.raf);
  L.token++;
}
function leaveLobby() {
  stopLobby();
  closeModal();
  showView('view-dash');
  showPage('games');
}
function updateGameHeader() {
  $('#lobbyGameIcon').textContent = L.game.icon;
  $('#lobbyGameName').textContent = L.game.name;
}

/* ---- lobby UI wiring ---- */
$('#lobbyBack').onclick = leaveLobby;
$('#leaveBtn').onclick = leaveLobby;
$('#serverSelect').onchange = e => {
  if (L.phase !== 'lobby') { toast("Can't switch servers during a round.", 'bad'); e.target.value = String(L.server); return; }
  setupServer(parseInt(e.target.value, 10));
  $('#chatLog').innerHTML = '';
  addChat(null, `Joined Server ${L.server}.`);
  toast(`Joined Server ${L.server}`, 'good');
};
$('#gameSelect').onchange = e => {
  if (L.phase !== 'lobby') { toast("Can't change game during a round.", 'bad'); e.target.value = L.game.id; return; }
  L.game = GAMES.find(g => g.id === e.target.value);
  updateGameHeader();
  addChat(null, `Game changed to ${L.game.name}.`);
};
$('#readyBtn').onclick = () => {
  if (L.phase === 'lobby') startReady();
  else if (L.phase === 'ready' || L.phase === 'countdown') cancelReady();
};
$('#sprintBtn').onclick = () => {
  L.sprint = !L.sprint;
  $('#sprintBtn').textContent = '🏃 Sprint: ' + (L.sprint ? 'on' : 'off');
};
$$('.emote').forEach(b => b.addEventListener('click', () => doEmote(L.me, b.dataset.emote)));

const EMOTES = { wave: '👋', dance: '💃', laugh: '😂' };
function doEmote(p, kind) {
  if (!p) return;
  p.emote = kind; p.emoteT = 2;
  p.bubble = EMOTES[kind]; p.bubbleT = 2;
  beep(660, .08, 'triangle');
}

$('#chatForm').addEventListener('submit', e => {
  e.preventDefault();
  const inp = $('#chatInput');
  const text = inp.value.trim();
  inp.value = '';
  if (!text || !L.me) return;
  if (text[0] === '/') {
    const cmd = text.slice(1).toLowerCase();
    if (EMOTES[cmd]) return doEmote(L.me, cmd);
    return addChat(null, 'Commands: /wave /dance /laugh');
  }
  addChat(L.me.name, text, true);
  L.me.bubble = text; L.me.bubbleT = 3;
  botReply(text);
});

function addChat(name, text, mine = false) {
  const log = $('#chatLog');
  const div = document.createElement('div');
  if (!name) { div.className = 'sys'; div.textContent = text; }
  else {
    div.className = mine ? 'mine' : '';
    const b = document.createElement('b'); b.textContent = name + ': ';
    div.append(b, document.createTextNode(text));
  }
  log.appendChild(div);
  while (log.children.length > 60) log.firstChild.remove();
  log.scrollTop = log.scrollHeight;
}
function botSay(bot, text) {
  bot.bubble = text; bot.bubbleT = 3;
  addChat(bot.name, text);
}
function botReply(text) {
  const tok = L.token;
  const bots = L.players.filter(p => p.isBot);
  if (!bots.length) return;
  const bot = pick(bots);
  let r;
  if (/\b(hi|hello|hey|yo)\b/i.test(text)) r = 'hey! 👋';
  else if (/gg/i.test(text)) r = 'gg wp';
  else if (/ready|start|play/i.test(text)) r = 'ready when you are!';
  else if (/\?$/.test(text)) r = pick(['not sure!', 'probably yes', 'good question', 'no idea lol']);
  else r = pick(BOT_LINES);
  setTimeout(() => { if (L.running && tok === L.token) botSay(bot, r); }, rand(800, 2000));
}

/* ---- input ---- */
const KEYMAP = { w: 'up', arrowup: 'up', s: 'down', arrowdown: 'down', a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right' };
window.addEventListener('keydown', e => {
  if (!$('#view-lobby').classList.contains('active')) return;
  const typing = e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT';
  if (e.key === 'Enter' && !typing) { e.preventDefault(); $('#chatInput').focus(); return; }
  if (e.key === 'Escape' && typing) { e.target.blur(); return; }
  if (typing) return;
  const k = KEYMAP[e.key.toLowerCase()];
  if (k) { L.keys[k] = true; e.preventDefault(); }
  if (e.key === 'Shift') L.keys.shift = true;
});
window.addEventListener('keyup', e => {
  const k = KEYMAP[e.key.toLowerCase()];
  if (k) L.keys[k] = false;
  if (e.key === 'Shift') L.keys.shift = false;
});
window.addEventListener('blur', () => { L.keys = {}; });
$$('.dbtn').forEach(b => {
  const dir = b.dataset.dir;
  const on = e => { e.preventDefault(); L.keys[dir] = true; b.classList.add('held'); };
  const off = () => { L.keys[dir] = false; b.classList.remove('held'); };
  b.addEventListener('pointerdown', on);
  b.addEventListener('pointerup', off);
  b.addEventListener('pointerleave', off);
  b.addEventListener('pointercancel', off);
});

/* ---- round flow ---- */
function updateReadyBtn() {
  const b = $('#readyBtn');
  if (L.phase === 'lobby') { b.textContent = 'Ready Up ▶'; b.disabled = false; }
  else if (L.phase === 'ready' || L.phase === 'countdown') { b.textContent = 'Cancel ✕'; b.disabled = false; }
  else { b.textContent = 'Round in progress…'; b.disabled = true; }
}
function startReady() {
  L.phase = 'ready'; L.readyT = 0;
  L.me.ready = true;
  L.players.forEach(p => { if (p.isBot) p.ready = false; });
  updateReadyBtn(); renderPlayerList();
  addChat(null, 'You are ready. Waiting for other players…');
}
function cancelReady() {
  L.phase = 'lobby';
  L.players.forEach(p => p.ready = false);
  updateReadyBtn(); renderPlayerList();
  addChat(null, 'Round cancelled.');
}
function startGame() {
  const g = L.game;
  L.phase = 'playing';
  L.timer = g.duration;
  L.coins = []; L.particles = [];
  L.players.forEach(p => { p.score = 0; p.ready = false; p.inv = 0; const s = randomSpot(); p.x = s.x; p.y = s.y; p.tx = p.x; p.ty = p.y; });
  L.hazards = [];
  for (let i = 0; i < g.hazards; i++) {
    const a = rand(0, Math.PI * 2), sp = rand(70, 130) + g.hazards * 5;
    const s = randomSpot();
    L.hazards.push({ x: s.x, y: s.y - 20, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, s: 30 });
  }
  while (L.coins.length < 7) spawnCoin();
  updateReadyBtn();
  addChat(null, `GO! Collect coins for ${g.duration} seconds!`);
  beep(880, .2, 'triangle');
}
function spawnCoin() {
  const s = randomSpot();
  L.coins.push({ x: s.x, y: s.y - 18, ph: rand(0, 6) });
}
function endGame() {
  L.phase = 'lobby';
  const d = D(), g = L.game;
  const ranked = [...L.players].sort((a, b) => b.score - a.score || (a === L.me ? -1 : 1));
  const rank = ranked.indexOf(L.me) + 1;
  const reward = L.me.score * g.value + (rank === 1 ? 25 : 0);
  d.coins += reward;
  d.games++;
  if (rank === 1) d.wins++;
  addXP(20 + L.me.score * 3 + (rank === 1 ? 20 : 0));
  persist();
  $('#lobbyCoins').textContent = d.coins;
  renderAll();
  L.players.forEach(p => { p.ready = false; p.inv = 0; });
  updateReadyBtn(); renderPlayerList();
  beep(rank === 1 ? 988 : 330, .3, 'triangle');
  const rows = ranked.map((p, i) => `<tr class="${p === L.me ? 'me' : ''}"><td>${i + 1}</td><td>${esc(p.name)}</td><td>${p.score}</td></tr>`).join('');
  openModal(rank === 1 ? '🏆 You won!' : `Round over: you placed #${rank}`,
    `<table><tr><th>#</th><th>Player</th><th>Score</th></tr>${rows}</table>
     <p>Reward: <strong>🪙 ${reward}</strong>${rank === 1 ? ' (includes +25 winner bonus)' : ''}</p>`, [
    { text: 'Back to lobby', cls: 'ghost' },
    { text: 'Play again', cls: 'primary', onClick: () => { setTimeout(startReady, 50); } }
  ]);
}

/* ---- simulation ---- */
function moveChar(c, dx, dy, speed, dt) {
  const len = Math.hypot(dx, dy);
  if (len > 0) {
    dx /= len; dy /= len;
    c.x += dx * speed * dt; c.y += dy * speed * dt;
    if (dx) c.face = dx > 0 ? 1 : -1;
    c.step += dt * 10;
  }
  c.x = clamp(c.x, MIN_X, MAX_X);
  c.y = clamp(c.y, MIN_Y, MAX_Y);
  // fountain collision
  const fx = c.x - FOUNT.x, fy = (c.y - FOUNT.y) * 1.3;
  const dist = Math.hypot(fx, fy);
  if (dist < FOUNT.r + 8) {
    const k = (FOUNT.r + 8) / (dist || 1);
    c.x = FOUNT.x + fx * k;
    c.y = FOUNT.y + (fy * k) / 1.3;
  }
  return len > 0;
}

function hitHazard(c) {
  if (c.inv > 0) return;
  for (const h of L.hazards) {
    if (Math.abs(c.x - h.x) < h.s / 2 + 10 && Math.abs(c.y - 18 - h.y) < h.s / 2 + 18) {
      c.score = Math.max(0, c.score - 2);
      c.inv = 1.4;
      const a = Math.atan2(c.y - h.y, c.x - h.x);
      c.x = clamp(c.x + Math.cos(a) * 40, MIN_X, MAX_X);
      c.y = clamp(c.y + Math.sin(a) * 40, MIN_Y, MAX_Y);
      if (c === L.me) { beep(150, .2, 'sawtooth', .06); toast('Ouch! −2 points', 'bad'); }
      return;
    }
  }
}

function update(dt) {
  L.t += dt;
  const me = L.me;

  // timers
  L.players.forEach(p => {
    if (p.bubbleT > 0) p.bubbleT -= dt;
    if (p.emoteT > 0) p.emoteT -= dt; else p.emote = '';
    if (p.inv > 0) p.inv -= dt;
  });

  // player movement
  const k = L.keys;
  const dx = (k.right ? 1 : 0) - (k.left ? 1 : 0);
  const dy = (k.down ? 1 : 0) - (k.up ? 1 : 0);
  const speed = (L.sprint || k.shift) ? 270 : 175;
  const moved = moveChar(me, dx, dy, speed, dt);
  if (moved && D().trail && Math.random() < .6) L.particles.push({ x: me.x + rand(-8, 8), y: me.y - rand(0, 20), life: .6, c: pick(['#fff', '#ffe082', '#80d8ff']) });
  L.particles.forEach(p => p.life -= dt);
  L.particles = L.particles.filter(p => p.life > 0);

  // bots
  for (const b of L.players) {
    if (!b.isBot) continue;
    if (L.phase === 'playing' && L.coins.length) {
      let best = null, bd = 1e9;
      for (const c of L.coins) { const d2 = Math.hypot(c.x - b.x, c.y - 18 - b.y); if (d2 < bd) { bd = d2; best = c; } }
      let vx = best.x - b.x, vy = best.y - 18 - b.y;
      const l = Math.hypot(vx, vy) || 1; vx /= l; vy /= l;
      for (const h of L.hazards) {
        const hx = b.x - h.x, hy = b.y - 18 - h.y, hd = Math.hypot(hx, hy);
        if (hd < 80 + b.skill * 30) { vx += (hx / hd) * 1.6; vy += (hy / hd) * 1.6; }
      }
      moveChar(b, vx, vy, 95 + b.skill * 55, dt);
    } else if (L.phase !== 'playing') {
      b.wait -= dt;
      if (b.wait <= 0 && Math.hypot(b.tx - b.x, b.ty - b.y) < 6) {
        const s = randomSpot(); b.tx = s.x; b.ty = s.y; b.wait = rand(1, 4);
      }
      if (Math.hypot(b.tx - b.x, b.ty - b.y) > 6) moveChar(b, b.tx - b.x, b.ty - b.y, 70, dt);
      if (Math.random() < dt * .02) doEmote(b, pick(['wave', 'dance', 'laugh']));
    }
  }

  // phases
  if (L.phase === 'ready') {
    L.readyT += dt;
    L.players.forEach(p => { if (p.isBot && L.readyT > p.readyAt) p.ready = true; });
    if (L.readyT >= 2) { L.phase = 'countdown'; L.cd = 3; updateReadyBtn(); }
  } else if (L.phase === 'countdown') {
    const before = Math.ceil(L.cd);
    L.cd -= dt;
    if (Math.ceil(L.cd) !== before && L.cd > 0) beep(520, .1);
    if (L.cd <= 0) startGame();
  } else if (L.phase === 'playing') {
    L.timer -= dt;
    for (const h of L.hazards) {
      h.x += h.vx * dt; h.y += h.vy * dt;
      if (h.x < MIN_X || h.x > MAX_X) { h.vx *= -1; h.x = clamp(h.x, MIN_X, MAX_X); }
      if (h.y < MIN_Y - 10 || h.y > MAX_Y - 20) { h.vy *= -1; h.y = clamp(h.y, MIN_Y - 10, MAX_Y - 20); }
    }
    for (const p of L.players) {
      hitHazard(p);
      for (let i = L.coins.length - 1; i >= 0; i--) {
        const c = L.coins[i];
        if (Math.hypot(c.x - p.x, c.y - (p.y - 18)) < 24) {
          L.coins.splice(i, 1);
          p.score++;
          if (p === me) beep(1040, .06, 'triangle');
        }
      }
    }
    while (L.coins.length < 7) spawnCoin();
    if (L.timer <= 0) endGame();
  }

  // chat from bots
  L.chatT -= dt;
  if (L.chatT <= 0 && L.phase !== 'playing') {
    L.chatT = rand(8, 16);
    const bots = L.players.filter(p => p.isBot);
    if (bots.length) botSay(pick(bots), pick(BOT_LINES));
  }

  L.listT -= dt;
  if (L.listT <= 0) { L.listT = .3; renderPlayerList(); }
}

function renderPlayerList() {
  if (!L.players.length) return;
  const list = L.phase === 'playing' ? [...L.players].sort((a, b) => b.score - a.score) : L.players;
  $('#playerCount').textContent = L.players.length;
  $('#playerList').innerHTML = list.map(p => `
    <li class="${p === L.me ? 'me' : ''}"><span class="sw" style="background:${p.color}"></span>${esc(p.name)}${p === L.me ? ' (you)' : ''}
    ${L.phase === 'playing' ? `<span class="pts">${p.score}</span>` : (p.ready ? '<span class="pts">✔ ready</span>' : '')}</li>`).join('');
}

/* ---- drawing ---- */
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function drawScene() {
  // floor
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#2b3770'); g.addColorStop(1, '#1a2146');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (let j = 0; j < 12; j++) for (let i = 0; i < 17; i++) {
    if ((i + j) % 2) { ctx.fillStyle = 'rgba(255,255,255,.04)'; ctx.fillRect(i * 60, 110 + j * 45, 60, 45); }
  }
  // back wall
  ctx.fillStyle = '#0f1430'; ctx.fillRect(0, 0, W, 110);
  ctx.fillStyle = '#4f9dff'; ctx.fillRect(0, 106, W, 4);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
  ctx.font = '800 34px system-ui, sans-serif';
  ctx.fillText(`${L.game.icon} ${L.game.name.toUpperCase()}`, W / 2, 62);
  ctx.font = '600 14px system-ui, sans-serif'; ctx.fillStyle = '#9fb0ff';
  ctx.fillText(`Server ${L.server}`, W / 2, 88);
  // blocky trees
  [[60, 170], [W - 60, 170], [60, 480], [W - 60, 480]].forEach(([x, y]) => {
    ctx.fillStyle = '#5b3a1e'; ctx.fillRect(x - 6, y, 12, 26);
    ctx.fillStyle = '#2e9b4f'; ctx.fillRect(x - 22, y - 30, 44, 34);
    ctx.fillStyle = '#3cc063'; ctx.fillRect(x - 14, y - 44, 28, 18);
  });
  // fountain
  ctx.fillStyle = '#8d96bd'; ctx.beginPath(); ctx.ellipse(FOUNT.x, FOUNT.y, FOUNT.r + 8, (FOUNT.r + 8) / 1.3, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#35a7ff'; ctx.beginPath(); ctx.ellipse(FOUNT.x, FOUNT.y, FOUNT.r, FOUNT.r / 1.3, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const r = ((L.t * 20 + i * 14) % 42);
    ctx.globalAlpha = 1 - r / 42;
    ctx.beginPath(); ctx.ellipse(FOUNT.x, FOUNT.y, r, r / 1.3, 0, 0, 7); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#cfd8ff'; ctx.fillRect(FOUNT.x - 5, FOUNT.y - 34, 10, 30);
}
function drawBubble(text, x, y) {
  ctx.font = '600 15px system-ui, sans-serif';
  const w = Math.min(220, ctx.measureText(text).width + 18);
  ctx.fillStyle = '#fff'; rr(x - w / 2, y - 26, w, 26, 8); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x - 5, y); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 7); ctx.fill();
  ctx.fillStyle = '#111'; ctx.textAlign = 'center';
  ctx.fillText(text.length > 28 ? text.slice(0, 27) + '…' : text, x, y - 8);
}
function drawPlayers() {
  const sorted = [...L.players].sort((a, b) => a.y - b.y);
  for (const p of sorted) {
    if (p === L.me) {
      ctx.strokeStyle = '#ffc83d'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, 17, 7, 0, 0, 7); ctx.stroke();
    }
    let bounce = 0;
    if (p.emote === 'dance' || p.emote === 'laugh') bounce = Math.abs(Math.sin(L.t * 10)) * 8;
    else bounce = Math.abs(Math.sin(p.step)) * 2;
    if (p.inv > 0 && Math.floor(p.inv * 10) % 2) ctx.globalAlpha = .4;
    ctx.save();
    ctx.translate(p.x, p.y);
    if (p.emote === 'dance') ctx.rotate(Math.sin(L.t * 12) * .12);
    ctx.translate(-p.x, -p.y);
    drawChar(ctx, p.x, p.y, 1, p.color, p.hat, bounce);
    if (p.emote === 'wave') {
      ctx.fillStyle = p.color; ctx.fillRect(p.x + 9, p.y - 46 - Math.abs(Math.sin(L.t * 14)) * 6, 5, 14);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    // name tag
    ctx.font = '700 12px system-ui, sans-serif'; ctx.textAlign = 'center';
    const label = p.name + (p.ready ? ' ✔' : '');
    const w = ctx.measureText(label).width + 12;
    ctx.fillStyle = 'rgba(0,0,0,.55)'; rr(p.x - w / 2, p.y + 8, w, 17, 6); ctx.fill();
    ctx.fillStyle = p === L.me ? '#ffd966' : '#fff';
    ctx.fillText(label, p.x, p.y + 21);
    if (p.bubbleT > 0 && p.bubble) drawBubble(p.bubble, p.x, p.y - (p.hat === 'wizard' ? 78 : 62));
  }
}
function drawGameObjects() {
  for (const p of L.particles) {
    ctx.globalAlpha = Math.max(0, p.life / .6);
    ctx.fillStyle = p.c; ctx.fillRect(p.x, p.y, 5, 5);
  }
  ctx.globalAlpha = 1;
  for (const c of L.coins) {
    const y = c.y + Math.sin(L.t * 4 + c.ph) * 3;
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(c.x, c.y + 14, 8, 3, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffc83d'; ctx.beginPath(); ctx.arc(c.x, y, 10, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffe58a'; ctx.beginPath(); ctx.arc(c.x - 2, y - 2, 5, 0, 7); ctx.fill();
  }
  for (const h of L.hazards) {
    ctx.shadowColor = '#ff3d3d'; ctx.shadowBlur = 14;
    ctx.fillStyle = '#e53935'; ctx.fillRect(h.x - h.s / 2, h.y - h.s / 2, h.s, h.s);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ff8a65'; ctx.fillRect(h.x - h.s / 2 + 4, h.y - h.s / 2 + 4, h.s - 8, h.s - 8);
    ctx.fillStyle = '#b71c1c'; ctx.font = '800 18px system-ui'; ctx.textAlign = 'center'; ctx.fillText('!', h.x, h.y + 7);
  }
}
function drawHUD() {
  ctx.textAlign = 'center';
  if (L.phase === 'playing') {
    ctx.fillStyle = 'rgba(0,0,0,.55)'; rr(W / 2 - 60, 118, 120, 34, 10); ctx.fill();
    ctx.fillStyle = L.timer < 6 ? '#ff6b6b' : '#fff'; ctx.font = '800 22px system-ui';
    ctx.fillText(`⏱ ${Math.max(0, Math.ceil(L.timer))}s`, W / 2, 142);
    ctx.fillStyle = 'rgba(0,0,0,.55)'; rr(16, 118, 130, 34, 10); ctx.fill();
    ctx.fillStyle = '#ffc83d'; ctx.font = '800 18px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`Score: ${L.me.score}`, 28, 141);
  } else if (L.phase === 'countdown') {
    ctx.fillStyle = '#fff'; ctx.font = '900 120px system-ui';
    ctx.shadowColor = '#000'; ctx.shadowBlur = 20;
    ctx.fillText(String(Math.max(1, Math.ceil(L.cd))), W / 2, 280);
    ctx.shadowBlur = 0;
  } else if (L.phase === 'ready') {
    ctx.fillStyle = 'rgba(0,0,0,.55)'; rr(W / 2 - 120, 118, 240, 34, 10); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '700 16px system-ui';
    ctx.fillText('Waiting for players…', W / 2, 141);
  }
}
function draw() {
  drawScene();
  drawGameObjects();
  drawPlayers();
  drawHUD();
}

function loop(now) {
  if (!L.running) return;
  const dt = clamp((now - L.last) / 1000, 0, .05);
  L.last = now;
  update(dt);
  draw();
  L.raf = requestAnimationFrame(loop);
}

/* =====================================================================
   Boot: auto-login if "remember me" session exists
   ===================================================================== */
(function boot() {
  const remembered = store.get('bv_session');
  const temp = store.get('bv_session', true);
  const key = remembered || temp;
  if (key && users[key]) {
    startSession(key, false, !!remembered);
  }
})();

})();