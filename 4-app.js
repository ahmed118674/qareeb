import { CONFIG } from './config.js';
import { DB } from './db.js';

const app = document.getElementById('app');
let poll = null;

/* ================= أدوات صغيرة ================= */

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initial = (n) => String(n || '؟').trim()[0] || '؟';
const reasonOf = (id) => CONFIG.reasons.find((r) => r.id === id) || { label: id };
const reasonIcon = (id, cls = 'ic') => ic(REASON_ICON[id] || 'link', cls);
const go = (hash) => {
  if (location.hash === hash) render();
  else location.hash = hash;
};

function timeAgo(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'دلوقتي';
  if (s < 3600) return `من ${Math.floor(s / 60)} دقيقة`;
  if (s < 86400) return `من ${Math.floor(s / 3600)} ساعة`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'امبارح' : `من ${d} أيام`;
}
const clock = (iso) =>
  new Date(iso).toLocaleTimeString('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit' });

const PATHS = {
  people:
    '<path d="M17 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9.5" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  wave: '<path d="M2 12c2.5-4.5 5-4.5 7.5 0s5 4.5 7.5 0"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  back: '<path d="M9 6l6 6-6 6"/>',
  send: '<path d="M4 12L20 4l-3 8 3 8-16-8z"/>',
  book: '<path d="M4 4h6a3 3 0 0 1 3 3v13a2.5 2.5 0 0 0-2.5-2.5H4z"/><path d="M20 4h-6a3 3 0 0 0-3 3v13a2.5 2.5 0 0 1 2.5-2.5H20z"/>',
  code: '<path d="M12 3l8 4.5-8 4.5-8-4.5L12 3z"/><path d="M4 12l8 4.5 8-4.5"/><path d="M4 16.5L12 21l8-4.5"/>',
  link: '<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
};
const ic = (name, cls = 'ic') => `<svg class="${cls}" viewBox="0 0 24 24">${PATHS[name] || ''}</svg>`;
const REASON_ICON = { study: 'book', meet: 'people', project: 'code', partner: 'link' };
const ICON = {
  people: `<svg viewBox="0 0 24 24">${PATHS.people}</svg>`,
  wave: `<svg viewBox="0 0 24 24">${PATHS.wave}</svg>`,
  user: `<svg viewBox="0 0 24 24">${PATHS.user}</svg>`,
  back: `<svg viewBox="0 0 24 24">${PATHS.back}</svg>`,
  send: `<svg viewBox="0 0 24 24">${PATHS.send}</svg>`,
};

const demoBar = () => (DB.isDemo ? '<div class="demo">نسخة تجريبية — البيانات على المتصفح بس</div>' : '');

function nav(active, unread = 0) {
  const item = (href, key, label, icon) =>
    `<a href="${href}" class="${active === key ? 'on' : ''}">${icon}<span>${label}</span>${
      key === 'waves' && unread ? '<i class="dot"></i>' : ''
    }</a>`;
  return `<nav class="nav">
    ${item('#/nearby', 'nearby', 'قريبينك', ICON.people)}
    ${item('#/waves', 'waves', 'الطلبات', ICON.wave)}
    ${item('#/profile', 'profile', 'بروفايلي', ICON.user)}
  </nav>`;
}

/* ================= الشاشات ================= */

async function viewLanding() {
  return {
    html: `<div class="screen landing">
      ${demoBar()}
      <div class="landing-body">
      <div class="mark">${ICON.wave}</div>
      <h1>${CONFIG.appName}</h1>
      <p class="tagline">${esc(CONFIG.tagline)}<br>مفيش Feed، مفيش متابعين، مفيش تمرير.</p>
      <ul class="pillars"><li>بروفايل صغير</li><li>انت هنا ليه؟</li><li>Wave قبل أي كلام</li></ul>
      <div class="actions">
        <a class="btn btn-primary" href="#/signup">اعمل حساب</a>
        <a class="btn btn-ghost" href="#/login">عندي حساب بالفعل</a>
      </div>
      <p class="foot">${esc(CONFIG.faculty)}</p>
      </div>
    </div>`,
  };
}

function yearChips(selected) {
  return CONFIG.years
    .map(
      (y) =>
        `<button type="button" class="chip ${selected === y ? 'on' : ''}" data-year="${esc(y)}">${esc(y)}</button>`
    )
    .join('');
}

function reasonChips(selected) {
  return CONFIG.reasons
    .map(
      (r) =>
        `<button type="button" class="chip ${selected === r.id ? 'on' : ''}" data-reason="${r.id}">${ic(
          REASON_ICON[r.id]
        )} ${esc(r.label)}</button>`
    )
    .join('');
}

function chipPicker(root, attr, onPick) {
  root.querySelectorAll(`[data-${attr}]`).forEach((btn) => {
    btn.addEventListener('click', () => {
      root.querySelectorAll(`[data-${attr}]`).forEach((b) => b.classList.remove('on'));
      btn.classList.add('on');
      onPick(btn.getAttribute(`data-${attr}`));
    });
  });
}

async function viewSignup() {
  return {
    html: `<div class="screen">${demoBar()}<div class="wrap">
      <div class="topbar">
        <a class="icon-btn" href="#/">${ICON.back}</a>
        <div class="grow"><h2>حساب جديد</h2><p class="faculty">${esc(CONFIG.faculty)}</p></div>
      </div>
      <form class="form" id="f">
        <div class="field"><label>اسمك</label><input id="name" autocomplete="name" placeholder="مثال: أحمد ربيع" /></div>
        <div class="field"><label>الإيميل</label><input id="email" type="email" inputmode="email" autocomplete="email" placeholder="name@example.com" dir="ltr" /></div>
        <div class="field"><label>كلمة السر</label><input id="pass" type="password" autocomplete="new-password" placeholder="٦ حروف على الأقل" dir="ltr" /></div>
        <div class="field"><label>انت في سنة كام؟</label><div class="chips" id="years">${yearChips('')}</div></div>
        <div class="field"><label>انت هنا ليه؟</label><div class="chips" id="reasons">${reasonChips('')}</div></div>
        <p class="err" id="err"></p>
        <button class="btn btn-primary" type="submit">يلا نبدأ</button>
      </form>
      <p class="alt">عندك حساب؟ <a href="#/login">ادخل من هنا</a></p>
    </div></div>`,
    mount() {
      const root = app;
      let year = '';
      let reason = '';
      chipPicker(root, 'year', (v) => (year = v));
      chipPicker(root, 'reason', (v) => (reason = v));
      root.querySelector('#f').addEventListener('submit', async (e) => {
        e.preventDefault();
        const err = root.querySelector('#err');
        err.textContent = '';
        const name = root.querySelector('#name').value.trim();
        const email = root.querySelector('#email').value.trim();
        const pass = root.querySelector('#pass').value;
        if (name.length < 3) return (err.textContent = 'اكتب اسمك كامل');
        if (!/^\S+@\S+\.\S+$/.test(email)) return (err.textContent = 'الإيميل مش مظبوط');
        if (pass.length < 6) return (err.textContent = 'كلمة السر ٦ حروف على الأقل');
        if (!year) return (err.textContent = 'اختار انت في سنة كام');
        if (!reason) return (err.textContent = 'اختار انت هنا ليه');
        try {
          await DB.signUp({ name, email, password: pass, year, reason });
          go('#/nearby');
        } catch (ex) {
          err.textContent = ex.message || 'حصلت مشكلة، جرب تاني';
        }
      });
    },
  };
}

async function viewLogin() {
  return {
    html: `<div class="screen">${demoBar()}<div class="wrap">
      <div class="topbar">
        <a class="icon-btn" href="#/">${ICON.back}</a>
        <div class="grow"><h2>ادخل على حسابك</h2><p class="faculty">${esc(CONFIG.faculty)}</p></div>
      </div>
      <form class="form" id="f">
        <div class="field"><label>الإيميل</label><input id="email" type="email" inputmode="email" dir="ltr" placeholder="name@example.com" /></div>
        <div class="field"><label>كلمة السر</label><input id="pass" type="password" dir="ltr" /></div>
        <p class="err" id="err"></p>
        <button class="btn btn-primary" type="submit">ادخل</button>
      </form>
      <p class="alt">لسه معندكش حساب؟ <a href="#/signup">اعمل واحد</a></p>
    </div></div>`,
    mount() {
      const root = app;
      root.querySelector('#f').addEventListener('submit', async (e) => {
        e.preventDefault();
        const err = root.querySelector('#err');
        err.textContent = '';
        try {
          await DB.signIn({
            email: root.querySelector('#email').value.trim(),
            password: root.querySelector('#pass').value,
          });
          go('#/nearby');
        } catch (ex) {
          err.textContent = ex.message || 'مش عارفين ندخلك، جرب تاني';
        }
      });
    },
  };
}

async function viewNearby(user) {
  const people = await DB.listNearby();
  const reason = reasonOf(user.reason);
  const unread = await DB.unreadCount();

  const action = (p) => {
    if (p.link === 'connected') return `<a class="mini mini-ghost" href="#/chat/${p.waveId}">الشات</a>`;
    if (p.link === 'sent') return `<span class="mini mini-done">اتبعت ✓</span>`;
    if (p.link === 'incoming') return `<a class="mini mini-ghost" href="#/waves">واردلك</a>`;
    return `<button class="mini" data-wave="${p.id}">${ic('wave')} Wave</button>`;
  };

  const cards = people.length
    ? people
        .map(
          (p) => `<div class="card person">
            <div class="avatar">${esc(initial(p.name))}</div>
            <div class="who">
              <div class="name">${esc(p.name)}</div>
              <div class="meta">${esc(p.year)} · ${reasonIcon(user.reason)} ${esc(reason.label)}</div>
            </div>
            ${action(p)}
          </div>`
        )
        .join('')
    : `<div class="empty">لسه محدش تاني اختار "${esc(reason.label)}".<br>اول ما حد يدخل بنفس السبب هتلاقيه هنا.</div>`;

  return {
    html: `<div class="screen">${demoBar()}<div class="wrap">
      <div class="topbar">
        <div class="grow">
          <p class="eyebrow">انت هنا عشان</p>
          <h2>${reasonIcon(user.reason, 'ic ic-lg')} ${esc(reason.label)}</h2>
          <p class="faculty">${esc(CONFIG.faculty)}</p>
        </div>
        <a class="avatar" href="#/profile">${esc(initial(user.name))}</a>
      </div>
      <p class="hint">${people.length} من الطلبة في كليتك اختاروا نفس سببك</p>
      <div class="list">${cards}</div>
      ${nav('nearby', unread)}
    </div></div>`,
    mount() {
      app.querySelectorAll('[data-wave]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          btn.textContent = 'بيتبعت…';
          try {
            await DB.sendWave(btn.getAttribute('data-wave'));
          } finally {
            render();
          }
        });
      });
    },
  };
}

async function viewWaves(user) {
  const { incoming, outgoing, chats } = await DB.listWaves();
  const unread = await DB.unreadCount();

  const inCards = incoming.length
    ? incoming
        .map(
          (w) => `<div class="card person">
            <div class="avatar">${esc(initial(w.user.name))}</div>
            <div class="who">
              <div class="name">${esc(w.user.name)}</div>
              <div class="meta">${esc(w.user.year || '')} · ${timeAgo(w.createdAt)}</div>
            </div>
            <button class="mini" data-accept="${w.id}">اقبل</button>
            <button class="mini mini-line" data-decline="${w.id}">لأ</button>
          </div>`
        )
        .join('')
    : '<div class="empty">مفيش طلبات واصلة دلوقتي.</div>';

  const outRows = outgoing.length
    ? outgoing
        .map(
          (w) => `<div class="card person">
            <div class="avatar sm">${esc(initial(w.user.name))}</div>
            <div class="who">
              <div class="name">${esc(w.user.name)}</div>
              <div class="meta">مستنيين يرد · ${timeAgo(w.createdAt)}</div>
            </div>
            <span class="mini mini-done">اتبعت ✓</span>
          </div>`
        )
        .join('')
    : '<div class="empty">لسه مبعتش Wave لحد.</div>';

  const chatRows = chats.length
    ? chats
        .map(
          (c) => `<a class="card person" href="#/chat/${c.id}">
            <div class="avatar sm">${esc(initial(c.user.name))}</div>
            <div class="who">
              <div class="name">${esc(c.user.name)}</div>
              <div class="last">${esc(c.lastMessage || 'الشات اتفتح، ابدأ انت')}</div>
            </div>
            <span class="meta">${timeAgo(c.lastAt)}</span>
          </a>`
        )
        .join('')
    : '<div class="empty">مفيش شاتات مفتوحة.</div>';

  return {
    html: `<div class="screen">${demoBar()}<div class="wrap">
      <div class="topbar">
        <div class="grow"><h2>Waves</h2><p class="faculty">Wave معناها: أنا عايز أتعرف عليك</p></div>
        <a class="avatar" href="#/profile">${esc(initial(user.name))}</a>
      </div>
      <p class="sec-title">واصلة ليك ${incoming.length ? `(${incoming.length})` : ''}</p>
      <div class="list">${inCards}</div>
      <p class="sec-title">بعتها</p>
      <div class="list">${outRows}</div>
      <p class="sec-title">الشاتات</p>
      <div class="list">${chatRows}</div>
      ${nav('waves', unread)}
    </div></div>`,
    mount() {
      app.querySelectorAll('[data-accept]').forEach((b) =>
        b.addEventListener('click', async () => {
          await DB.respondWave(b.getAttribute('data-accept'), true);
          render();
        })
      );
      app.querySelectorAll('[data-decline]').forEach((b) =>
        b.addEventListener('click', async () => {
          await DB.respondWave(b.getAttribute('data-decline'), false);
          render();
        })
      );
    },
  };
}

async function viewProfile(user) {
  const unread = await DB.unreadCount();
  return {
    html: `<div class="screen">${demoBar()}<div class="wrap">
      <div class="topbar"><div class="grow"><h2>بروفايلي</h2></div></div>
      <div class="card profile-card">
        <div class="avatar lg">${esc(initial(user.name))}</div>
        <div class="name">${esc(user.name)}</div>
        <div class="year">${esc(user.year)} · ${esc(CONFIG.faculty)}</div>
        <div class="tag">${reasonIcon(user.reason)} هنا عشان ${esc(reasonOf(user.reason).label)}</div>
      </div>
      <p class="sec-title">تعديل</p>
      <form class="form" id="f">
        <div class="field"><label>الاسم</label><input id="name" value="${esc(user.name)}" /></div>
        <div class="field"><label>السنة</label><div class="chips" id="years">${yearChips(user.year)}</div></div>
        <div class="field"><label>انت هنا ليه؟</label><div class="chips" id="reasons">${reasonChips(user.reason)}</div></div>
        <button class="btn btn-primary" type="submit">احفظ</button>
      </form>
      <a class="row-link danger" href="#" id="out">تسجيل الخروج</a>
      ${nav('profile', unread)}
    </div></div>`,
    mount() {
      let year = user.year;
      let reason = user.reason;
      chipPicker(app, 'year', (v) => (year = v));
      chipPicker(app, 'reason', (v) => (reason = v));
      app.querySelector('#f').addEventListener('submit', async (e) => {
        e.preventDefault();
        await DB.updateProfile({ name: app.querySelector('#name').value.trim() || user.name, year, reason });
        render();
      });
      app.querySelector('#out').addEventListener('click', async (e) => {
        e.preventDefault();
        await DB.signOut();
        go('#/');
      });
    },
  };
}

async function viewChat(user, match) {
  const chat = await DB.getChat(match[1]);
  if (!chat) {
    return { html: `<div class="screen"><div class="wrap"><div class="empty">الشات ده مش مفتوح.</div><a class="btn btn-ghost" href="#/waves">ارجع للـWaves</a></div></div>` };
  }
  const paint = () =>
    chat.messages
      .map(
        (m) => `<div class="bubble ${m.mine ? 'me' : 'them'}">${esc(m.text)}<span class="t">${clock(m.createdAt)}</span></div>`
      )
      .join('') || '<div class="empty">لسه مفيش كلام.<br>قول أهلاً وابدأ.</div>';

  return {
    html: `<div class="screen chat">
      ${demoBar()}
      <div class="chat-head">
        <a class="icon-btn" href="#/waves">${ICON.back}</a>
        <div class="avatar sm">${esc(initial(chat.user.name))}</div>
        <div><div class="name">${esc(chat.user.name)}</div><div class="meta">${esc(chat.user.year || '')}</div></div>
      </div>
      <div class="msgs" id="msgs">${paint()}</div>
      <form class="composer" id="c">
        <input id="m" placeholder="اكتب رسالة…" autocomplete="off" />
        <button type="submit" aria-label="ابعت">${ICON.send}</button>
      </form>
    </div>`,
    mount() {
      const list = app.querySelector('#msgs');
      list.scrollTop = list.scrollHeight;
      app.querySelector('#c').addEventListener('submit', async (e) => {
        e.preventDefault();
        const input = app.querySelector('#m');
        const text = input.value.trim();
        if (!text) return;
        input.value = '';
        await DB.sendMessage(chat.id, text);
        render();
      });
      const count = chat.messages.length;
      poll = setInterval(async () => {
        const fresh = await DB.getChat(chat.id);
        if (fresh && fresh.messages.length !== count) render();
      }, 5000);
    },
  };
}

/* ================= الراوتر ================= */

const routes = [
  { re: /^#\/$/, auth: false, view: viewLanding },
  { re: /^#\/signup$/, auth: false, view: viewSignup },
  { re: /^#\/login$/, auth: false, view: viewLogin },
  { re: /^#\/nearby$/, auth: true, view: viewNearby },
  { re: /^#\/waves$/, auth: true, view: viewWaves },
  { re: /^#\/profile$/, auth: true, view: viewProfile },
  { re: /^#\/chat\/([^/]+)$/, auth: true, view: viewChat },
];

async function render() {
  if (poll) {
    clearInterval(poll);
    poll = null;
  }
  let user = null;
  try {
    user = await DB.currentUser();
  } catch (e) {
    console.error(e);
  }

  const hash = location.hash || '#/';
  const route = routes.find((r) => r.re.test(hash)) || routes[0];
  const match = hash.match(route.re) || [];

  if (route.auth && !user) {
    if (DB.isDemo) user = await DB.demoSignIn();
    else return go('#/');
  }
  if (!route.auth && user && hash === '#/') return go('#/nearby');

  const out = await route.view(user, match);
  app.innerHTML = out.html;
  if (out.mount) out.mount();
}

window.addEventListener('hashchange', render);
render();
