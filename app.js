import { CONFIG } from './config.js';
import { DB } from './db.js';

const app = document.getElementById('app');
let poll = null;
let pollTab = null;
let chatCh = null;
let chatsCache = null;
let connCache = null;
let chatCache = { id: null, html: null };
let discoverCache = null;
// أي شاشة بتعمل poll لازم تقفل اللي قبلها، وإلا الأول يفضل شغال في الخلفية
// ويرمي أخطاء على شاشة تانية (ده اللي كان بيخلي "مش قادرين نحدّث" تظهر جوه الشات)
function startPoll(fn, ms) {
  if (poll) {
    clearInterval(poll);
    poll = null;
  }
  poll = setInterval(fn, ms);
  return poll;
}
function clearScreenCaches() {
  chatsCache = null;
  connCache = null;
  discoverCache = null;
  chatCache = { id: null, html: null };
}

// رقم الرسايل اللي لسه متقريتش على تاب "رسايل"
async function paintTabBadges() {
  try {
    const b = (await DB.badges()) || {};
    const n = b.unread || 0;
    app.querySelectorAll('.tabbar a[href="#/messages"]').forEach((a) => {
      let el = a.querySelector('.badge');
      if (!n) {
        if (el) el.remove();
        return;
      }
      if (!el) {
        el = document.createElement('i');
        el.className = 'badge';
        a.appendChild(el);
      }
      el.textContent = n > 99 ? '99+' : String(n);
    });
    // نقطة على تاب "اتصالات" لما يكون في Wave واصلة لسه محتاجة رد
    const w = b.waves || 0;
    app.querySelectorAll('.tabbar a[href="#/connections"]').forEach((a) => {
      let dot = a.querySelector('.dot');
      if (!w) { if (dot) dot.remove(); return; }
      if (!dot) {
        dot = document.createElement('i');
        dot.className = 'dot';
        const ic = a.querySelector('svg');
        if (ic && ic.nextSibling) a.insertBefore(dot, ic.nextSibling);
        else a.appendChild(dot);
      }
    });
  } catch (e) {}
}

/* ============================ أدوات صغيرة ============================ */

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initial = (n) => String(n || '؟').trim()[0] || '؟';

// الأفاتار: صورة لو موجودة، وإلا دايرة الحرف
const avatarHtml = (name, url, cls = '') =>
  url
    ? `<div class="avatar ${cls} has-photo"><span class="avatar-ini">${esc(initial(name))}</span><img src="${esc(url)}" alt="" loading="lazy" onerror="this.remove();this.parentNode.classList.remove('has-photo')" /></div>`
    : `<div class="avatar ${cls}">${esc(initial(name))}</div>`;

// بنصغّر الصورة في المتصفح قبل الرفع، عشان صورة موبايل ١٢ ميجا متبقاش صفحة بطيئة
function openCropper(blob, opts) {
  const o = opts || {};
  const ratio = o.ratio || 1;
  const round = !!o.round;
  const outW = o.outW || 512;
  const outH = Math.round(outW * ratio);
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const wrap = document.createElement('div');
    wrap.className = 'crop-view';
    wrap.innerHTML = `<div class="crop-card">
      <div class="crop-head">
        <div class="grow"><div class="name">ظبط الصورة</div><div class="sub">اسحبها بإيدك، وكبّرها بالصوابع أو بالشريط</div></div>
      </div>
      <div class="crop-stage${round ? ' crop-round' : ''}" id="crop-stage"><img id="crop-img" alt="" src="${url}" /></div>
      <input type="range" id="crop-zoom" class="crop-range" min="1" max="4" step="0.01" value="1" aria-label="تكبير" />
      <div class="crop-actions">
        <button type="button" class="btn btn-ghost btn-sm" id="crop-cancel">إلغاء</button>
        <button type="button" class="btn btn-primary btn-sm" id="crop-ok">تمام</button>
      </div>
    </div>`;
    document.body.appendChild(wrap);
    const stage = wrap.querySelector('#crop-stage');
    stage.style.aspectRatio = '1 / ' + ratio;
    const img = wrap.querySelector('#crop-img');
    const range = wrap.querySelector('#crop-zoom');
    const okBtn = wrap.querySelector('#crop-ok');
    let nw = 0, nh = 0, zoom = 1, x = 0, y = 0;
    const done = (v) => {
      URL.revokeObjectURL(url);
      wrap.remove();
      resolve(v);
    };
    const stageSize = () => ({ w: stage.clientWidth, h: stage.clientHeight });
    const clamp = () => {
      const { w, h } = stageSize();
      const k = Math.max(w / (nw || 1), h / (nh || 1)) * zoom;
      const mx = Math.max(0, (nw * k - w) / 2);
      const my = Math.max(0, (nh * k - h) / 2);
      x = Math.min(mx, Math.max(-mx, x));
      y = Math.min(my, Math.max(-my, y));
    };
    const draw = () => {
      if (!nw || !nh) return;
      const { w, h } = stageSize();
      const k = Math.max(w / nw, h / nh) * zoom;
      img.style.width = nw * k + 'px';
      img.style.height = nh * k + 'px';
      img.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px)`;
    };
    img.addEventListener('load', () => {
      nw = img.naturalWidth || 1;
      nh = img.naturalHeight || 1;
      draw();
    });
    if (img.complete && img.naturalWidth) {
      nw = img.naturalWidth;
      nh = img.naturalHeight;
      draw();
    }
    const pointers = new Map();
    let startDist = 0, startZoom = 1, lastMid = null;
    stage.addEventListener('pointerdown', (e) => {
      stage.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        startDist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        startZoom = zoom;
        lastMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      }
    });
    stage.addEventListener('pointermove', (e) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (pointers.size === 1) {
        x += dx;
        y += dy;
      } else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        zoom = Math.min(4, Math.max(1, startZoom * (dist / startDist)));
        range.value = String(zoom);
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        if (lastMid) {
          x += mid.x - lastMid.x;
          y += mid.y - lastMid.y;
        }
        lastMid = mid;
      }
      clamp();
      draw();
    });
    const release = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) lastMid = null;
    };
    stage.addEventListener('pointerup', release);
    stage.addEventListener('pointercancel', release);
    stage.addEventListener('wheel', (e) => {
      e.preventDefault();
      zoom = Math.min(4, Math.max(1, zoom - e.deltaY / 500));
      range.value = String(zoom);
      clamp();
      draw();
    }, { passive: false });
    range.addEventListener('input', () => {
      zoom = Number(range.value) || 1;
      clamp();
      draw();
    });
    wrap.querySelector('#crop-cancel').addEventListener('click', () => done(null));
    okBtn.addEventListener('click', () => {
      if (!nw || !nh) return done(null);
      const r = img.getBoundingClientRect();
      const st = stage.getBoundingClientRect();
      if (!r.width || !st.width) return done(null);
      const kx = nw / r.width;
      const ky = nh / r.height;
      const c = document.createElement('canvas');
      c.width = outW;
      c.height = outH;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, (st.left - r.left) * kx, (st.top - r.top) * ky, st.width * kx, st.height * ky, 0, 0, outW, outH);
      c.toBlob((b) => done(b), 'image/jpeg', 0.9);
    });
  });
}

async function shrinkImage(file, max = 800, quality = 0.82) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  if (bmp.close) bmp.close();
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', quality));
  if (!blob) throw new Error('encode failed');
  return blob;
}
const reasonOf = (id) => CONFIG.reasons.find((r) => r.id === id) || { label: id, icon: 'link' };
const go = (hash) => {
  if (location.hash === hash) render();
  else location.hash = hash;
};

// أي طلب بيتعلق أكتر من كده بنعتبره فشل، عشان الشاشة متفضلش فاضية للأبد
const withTimeout = (p, ms = 8000) =>
  Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

const ONLINE_MS = 150000;
function presenceHtml(p) {
  const iso = p && p.lastSeen;
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (!t || isNaN(t)) return '';
  if (Date.now() - t < ONLINE_MS) return `<span class="presence on"><span class="dot"></span>نشط الآن</span>`;
  return `<span class="presence">كان نشط ${timeAgo(iso)}</span>`;
}

let presenceTimer = null;
function startPresence() {
  const beat = () => {
    try {
      DB.touchPresence().catch(() => {});
    } catch (e) {}
  };
  beat();
  if (presenceTimer) clearInterval(presenceTimer);
  presenceTimer = setInterval(beat, 60000);
  if (!window.__presenceBound) {
    window.__presenceBound = true;
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) beat();
    });
    window.addEventListener('focus', beat);
  }
}

function timeAgo(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'دلوقتي';
  if (s < 3600) {
    const m = Math.floor(s / 60);
    return m === 1 ? 'من دقيقة' : m === 2 ? 'من دقيقتين' : `من ${m} دقايق`;
  }
  if (s < 86400) {
    const h = Math.floor(s / 3600);
    return h === 1 ? 'من ساعة' : h === 2 ? 'من ساعتين' : `من ${h} ساعات`;
  }
  const d = Math.floor(s / 86400);
  if (d === 1) return 'امبارح';
  if (d === 2) return 'من يومين';
  return d <= 10 ? `من ${d} أيام` : `من ${d} يوم`;
}
// رسايل سوبابيز بتيجي بالإنجليزي. بنحوّلها لعربي عشان مفيش حد يشوف إنجليزي في التطبيق.
function authErr(ex, fallback) {
  const m = String((ex && ex.message) || '');
  if (/EMAIL_TAKEN/i.test(m)) return 'الإيميل ده معمول له حساب قبل كده. سجل دخول بدل ما تعمل حساب جديد.';
  if (/ACCOUNT_REMOVED|banned/i.test(m)) return 'الحساب ده اتشال من التطبيق ومش هينفع تدخل بيه. لو في مشكلة كلم الدعم.';
  if (/invalid login credentials/i.test(m)) return 'الإيميل أو كلمة السر مش مظبوطين. لو مش فاكر كلمة السر اضغط «نسيت كلمة السر؟» تحت.';
  if (/email not confirmed/i.test(m)) return 'لازم تأكد إيميلك الأول من اللينك اللي بعتناه.';
  if (/already registered|already exists|user already/i.test(m)) return 'الإيميل ده معمول له حساب قبل كده. سجل دخول.';
  if (/is invalid|invalid format|unable to validate email/i.test(m)) return 'الإيميل ده مش مظبوط. اتأكد منه وجرب تاني.';
  if (/rate limit|too many|security purposes/i.test(m)) return 'محاولات كتير في وقت قصير. جرب بعد شوية.';
  if (/failed to fetch|network|load failed|timeout/i.test(m)) return 'في مشكلة في النت. اتأكد من الاتصال وجرب تاني.';
  if (/at least 6|password should be/i.test(m)) return 'كلمة السر لازم ٦ حروف على الأقل.';
  return fallback;
}

const studentsLabel = (n) => (n === 1 ? 'طالب واحد' : n === 2 ? 'طالبين' : n <= 10 ? `${n} طلاب` : `${n} طالب`);
const clock = (iso) => new Date(iso).toLocaleTimeString('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit' });
const greeting = () => {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return 'صباح الخير';
  return 'مساء الخير';
};

/* ============================ الأيقونات ============================ */

const P = {
  compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5 5-2z"/>',
  users: '<path d="M16 19v-1.5a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4V19"/><circle cx="9" cy="7.5" r="3.5"/><path d="M22 19v-1.5a4 4 0 0 0-3-3.87"/><path d="M16 4.13a4 4 0 0 1 0 7.75"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12z"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  wave: '<path d="M2 12c2.5-4.5 5-4.5 7.5 0s5 4.5 7.5 0"/>',
  back: '<path d="M9 6l6 6-6 6"/>',
  send: '<path d="M4 12L20 4l-3 8 3 8-16-8z"/>',
  book: '<path d="M4 4h6a3 3 0 0 1 3 3v13a2.5 2.5 0 0 0-2.5-2.5H4z"/><path d="M20 4h-6a3 3 0 0 0-3 3v13a2.5 2.5 0 0 1 2.5-2.5H20z"/>',
  code: '<path d="M12 3l8 4.5-8 4.5-8-4.5L12 3z"/><path d="M4 12l8 4.5 8-4.5"/><path d="M4 16.5L12 21l8-4.5"/>',
  link: '<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
  pin: '<path d="M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/>',
  handshake: '<path d="M3 12l3-3 3 3 3-3 3 3 3-3 3 3"/><path d="M6 12v4a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-4"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  x: '<path d="M18 6L6 18"/><path d="M6 6l12 12"/>',
  camera: '<path d="M4 8.5h3l1.8-2h6.4l1.8 2h3v10.5H4z"/><circle cx="12" cy="13.5" r="3.4"/>',
  hand: '<path d="M7 11.5V6a1.5 1.5 0 0 1 3 0v5"/><path d="M10 11V4.5a1.5 1.5 0 0 1 3 0V11"/><path d="M13 11V5.5a1.5 1.5 0 0 1 3 0V12"/><path d="M16 9.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.5a6 6 0 0 1-6-6v-3.5a1.5 1.5 0 0 1 3 0"/>',
};
const svg = (name, cls = 'ic') => `<svg class="${cls}" viewBox="0 0 24 24">${P[name] || ''}</svg>`;

/* علامة أحمد (AR) — نفس الملف اللي على بورتفوليو */
const brand = (cls = '') =>
  `<span class="brandmark ${cls}"><img class="mark mark-light" src="./logo.svg" alt="" /><img class="mark mark-dark" src="./logo-dark.svg" alt="" /></span>`;

/* ============================ الوضع الليلي ============================ */

const THEME_KEY = 'qareeb.theme';
function applyTheme() {
  const q = new URLSearchParams(location.search).get('theme');
  if (q === 'dark' || q === 'light') localStorage.setItem(THEME_KEY, q);
  const saved = localStorage.getItem(THEME_KEY);
  const dark = saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  return dark;
}
const isDark = () => document.documentElement.dataset.theme === 'dark';
function setTheme(dark) {
  localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light');
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
applyTheme();

function fitViewport() {
  const h = Math.min(window.visualViewport ? window.visualViewport.height : window.innerHeight, window.innerHeight);
  if (h) document.documentElement.style.setProperty('--app-h', Math.round(h) + 'px');
}
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', fitViewport);
  window.visualViewport.addEventListener('scroll', fitViewport);
}
window.addEventListener('resize', fitViewport);
window.addEventListener('orientationchange', fitViewport);
fitViewport();

/* ============================ مكونات مشتركة ============================ */

function tabbar(active, badges = {}) {
  return `<nav class="tabbar">
    ${CONFIG.tabs
      .map(
        (t) => `<a href="${t.href}" class="${active === t.id ? 'on' : ''}">${svg(t.icon)}${
          t.id === 'connections' && badges.waves ? '<i class="dot"></i>' : ''
        }${t.id === 'messages' && badges.unread ? `<i class="badge">${badges.unread > 99 ? '99+' : badges.unread}</i>` : ''}<span>${t.label}</span></a>`
      )
      .join('')}
  </nav>`;
}

const offlineBar = () =>
  navigator.onLine
    ? ''
    : `<div class="alert alert-offline" style="margin:0 16px 12px;border-radius:12px">
         <span>${svg('refresh')}</span><span>انت مش متصل بالإنترنت. هنحاول تاني أول ما الشبكة ترجع.</span>
       </div>`;

// بنغيّر شريط "مش متصل" في مكانه بس. مش بنعيد رسم الشاشة، عشان الكلام اللي في خانة الكتابة ميضيعش.
function refreshOffline() {
  const screen = app.querySelector('.screen');
  if (!screen) return;
  const bar = screen.querySelector('.alert-offline');
  if (navigator.onLine) {
    if (bar) bar.remove();
    return;
  }
  if (bar) return;
  const host = screen.querySelector('.appbar') || screen.firstElementChild;
  const el = document.createElement('div');
  el.className = 'alert alert-offline';
  el.style.cssText = 'margin:0 16px 12px;border-radius:12px';
  el.innerHTML = `<span>${svg('refresh')}</span><span>انت مش متصل بالإنترنت. هنحاول تاني أول ما الشبكة ترجع.</span>`;
  if (host && host.parentNode) host.parentNode.insertBefore(el, host.nextSibling);
  else screen.prepend(el);
}

const demoBadge = () => (DB.isDemo ? `<span class="badge-demo">نسخة تجريبية</span>` : '');

function emptyState({ icon = 'users', title, text, cta, href }) {
  return `<div class="empty">
    <div class="art">${svg(icon, 'ic-lg')}</div>
    <h3>${esc(title)}</h3>
    <p>${esc(text)}</p>
    ${cta ? `<a class="btn btn-primary" href="${href}">${esc(cta)}</a>` : ''}
  </div>`;
}

const chatSkeleton = () =>
  `<div class="screen chat"><div class="chat-head"><a class="btn-icon" href="#/messages">${svg('back')}</a><div class="avatar sm"></div><div class="grow"><div class="name"></div><div class="sub"></div></div></div><div class="msgs"></div><div class="composer"><textarea rows="1" placeholder="اكتب رسالة…" autocomplete="off"></textarea><button type="button" aria-label="ابعت">${svg('send')}</button></div></div>`;

// مفيش كروت تحميل نابضة خلاص: الشاشة بتتعرض فاضية والمحتوى بيملا مكانه
const skeletons = () => '';
const skeletonRows = () => '';

function errorState(msg, id = 'retry') {
  return `<div class="alert alert-error" style="flex-direction:column">
    <div class="row"><span>${svg('x')}</span><span>${esc(msg || 'حصلت مشكلة في التحميل')}</span></div>
    <button class="btn btn-secondary btn-sm" id="${id}" style="margin-top:8px">جرب تاني</button>
  </div>`;
}

function showErr(host, msg) {
  if (!host) return;
  const p = document.createElement('p');
  p.className = 'error-text';
  p.textContent = msg;
  host.prepend(p);
}

// الشرائح. لو بعتّ رقم في visible، اللي بعده بيتخبى ورا "شوف أكتر" — واللي مختار بيظهر دايمًا.
const CHIPS_VISIBLE = 8;
function chips(list, selected, attr, visible) {
  const sel = selected || [];
  const cut = visible && list.length > visible ? visible : 0;
  const btns = list
    .map(
      (v, i) =>
        `<button type="button" class="chip${cut && i >= cut && !sel.includes(v) ? ' extra' : ''} ${sel.includes(v) ? 'on' : ''}" data-${attr}="${esc(v)}">${esc(v)}</button>`
    )
    .join('');
  if (!cut) return btns;
  return `${btns}<button type="button" class="chip chip-more" data-more aria-expanded="false">شوف أكتر</button>`;
}

// "شوف أكتر / شوف أقل": بيفتح ويقفل الشرائح المخبية من غير إعادة رسم، فالاختيارات بتفضل زي ما هي.
function bindMoreChips(root) {
  root.querySelectorAll('[data-more]').forEach((b) =>
    b.addEventListener('click', () => {
      const box = b.closest('.chips');
      if (!box) return;
      const open = box.classList.toggle('open');
      b.textContent = open ? 'شوف أقل' : 'شوف أكتر';
      b.setAttribute('aria-expanded', open ? 'true' : 'false');
    })
  );
}

/* ============================ الشاشات ============================ */

const ONBOARD = [
  { icon: 'compass', title: 'مين حواليك؟', text: 'انت في كلية فيها آلاف الطلبة. قريب بيوريك اللي حواليك اللي ليهم نفس سببك.' },
  { icon: 'sparkle', title: 'انت هنا ليه؟', text: 'اختار سببك: تذاكر، تتعرف، تعمل مشروع، أو تلاقي حد تشتغل معاه. ونوريك الناس اللي زيك.' },
  { icon: 'wave', title: 'Wave قبل أي كلام', text: 'مفيش رسايل من حد غريب. تبعت Wave، ولو اتقبلت الشات يفتح. بس كده.' },
];

const ONBOARDED_KEY = 'qareeb.onboarded.v1';

async function viewOnboarding(user, match) {
  // اللي داخل بحساب مش محتاج يشوف المقدمة تاني — خصوصًا بعد تأكيد الإيميل.
  if (user) return { html: `<div class="screen"><div class="wrap narrow" style="text-align:center;padding:80px 0"><p class="muted">بنتأكد من حسابك…</p></div></div>`, mount: () => go('#/discover') };
  // اللي شاف المقدمة قبل كده على الجهاز ده، مش محتاج يشوفها تاني.
  if (localStorage.getItem(ONBOARDED_KEY)) return { html: '', mount: () => go('#/login') };
  const step = Number((match && match[1]) || 1) - 1;
  const s = ONBOARD[Math.max(0, Math.min(2, step))];
  const last = step >= 2;
  return {
    html: `<div class="screen onboarding">
      <div class="art">${svg(s.icon, 'ic-lg')}</div>
      <h1>${esc(s.title)}</h1>
      <p>${esc(s.text)}</p>
      <div class="dots">${ONBOARD.map((_, i) => `<i class="${i === step ? 'on' : ''}"></i>`).join('')}</div>
      <div class="stack" style="margin-top:auto">
        <a class="btn btn-primary" href="${last ? '#/signup' : `#/onboarding/${step + 2}`}">${last ? 'يلا نبدأ' : 'التالي'}</a>
        ${last ? '<a class="btn btn-ghost" href="#/login">عندي حساب بالفعل</a>' : ''}
      </div>
    </div>`,
    mount() {
      // آخر خطوة معناها إنه شاف المقدمة خلاص — بنفتكرها على الجهاز.
      if (last) localStorage.setItem(ONBOARDED_KEY, '1');
    },
  };
}

async function viewSignup() {
  let step = 1;
  const data = { name: '', email: '', password: '', year: '', reason: '', interests: [] };

  const stepHtml = () => {
    if (step === 1)
      return `<div class="form">
        <div class="field"><label>اسمك</label><input id="name" autocomplete="name" placeholder="مثال: أحمد ربيع" value="${esc(data.name)}" /></div>
        <div class="field"><label>الإيميل</label><input id="email" type="email" inputmode="email" dir="ltr" placeholder="name@example.com" value="${esc(data.email)}" /></div>
        <div class="field"><label>كلمة السر</label><input id="pass" type="password" dir="ltr" placeholder="٦ حروف على الأقل" value="${esc(data.password)}" /></div>
      </div>`;
    if (step === 2)
      return `<div class="form">
        <div class="field"><label>انت في سنة كام؟</label>
          <div class="chips">${CONFIG.years
            .map((y) => `<button type="button" class="chip ${data.year === y ? 'on' : ''}" data-year="${esc(y)}">${esc(y)}</button>`)
            .join('')}</div>
        </div>
      </div>`;
    return `<div class="form">
      <div class="field"><label>انت هنا ليه؟</label>
        <div class="chips">${CONFIG.reasons
          .map(
            (r) =>
              `<button type="button" class="chip ${data.reason === r.id ? 'on' : ''}" data-reason="${r.id}">${svg(r.icon)} ${esc(r.label)}</button>`
          )
          .join('')}</div>
      </div>
      <div class="field"><label>اهتماماتك (٢ لـ ٤)</label>
        <div class="chips">${chips(CONFIG.interests, data.interests, 'interest', CHIPS_VISIBLE)}</div>
        <p class="hint" style="margin-top:8px">بنستخدمها عشان نحسب نسبة التوافق.</p>
      </div>
    </div>`;
  };

  return {
    html: `<div class="screen"><div class="wrap narrow">
      <div class="appbar">
        <a class="btn-icon" href="${step === 1 ? '#/onboarding/3' : '#'}" id="back">${svg('back')}</a>
        <div class="grow"><h1 style="font-size:20px">حساب جديد</h1><p class="muted">${esc(CONFIG.faculty)}</p></div>
      </div>
      <div class="progress"><i class="${step >= 1 ? 'on' : ''}"></i><i class="${step >= 2 ? 'on' : ''}"></i><i class="${step >= 3 ? 'on' : ''}"></i></div>
      <div id="step">${stepHtml()}</div>
      <p class="error-text" id="err"></p>
      <div class="stack" style="margin-top:16px">
        <button class="btn btn-primary" id="next">${step === 3 ? 'اعمل الحساب' : 'التالي'}</button>
      </div>
      <p class="muted" style="text-align:center;margin-top:16px">عندك حساب؟ <a href="#/login" style="color:var(--primary);font-weight:600">ادخل من هنا</a></p>
    </div></div>`,
    mount() {
      const root = app;
      const bind = () => {
        bindMoreChips(root);
        root.querySelectorAll('[data-year]').forEach((b) =>
          b.addEventListener('click', () => {
            data.year = b.getAttribute('data-year');
            root.querySelectorAll('[data-year]').forEach((x) => x.classList.remove('on'));
            b.classList.add('on');
          })
        );
        root.querySelectorAll('[data-reason]').forEach((b) =>
          b.addEventListener('click', () => {
            data.reason = b.getAttribute('data-reason');
            root.querySelectorAll('[data-reason]').forEach((x) => x.classList.remove('on'));
            b.classList.add('on');
          })
        );
        root.querySelectorAll('[data-interest]').forEach((b) =>
          b.addEventListener('click', () => {
            const v = b.getAttribute('data-interest');
            const i = data.interests.indexOf(v);
            if (i >= 0) {
              data.interests.splice(i, 1);
              b.classList.remove('on');
            } else if (data.interests.length < 4) {
              data.interests.push(v);
              b.classList.add('on');
            }
          })
        );
      };
      bind();
      root.querySelector('#next').addEventListener('click', async () => {
        const err = root.querySelector('#err');
        err.textContent = '';
        if (step === 1) {
          data.name = root.querySelector('#name').value.trim();
          data.email = root.querySelector('#email').value.trim();
          data.password = root.querySelector('#pass').value;
          if (data.name.length < 3) return (err.textContent = 'اكتب اسمك كامل');
          if (!/^\S+@\S+\.\S+$/.test(data.email)) return (err.textContent = 'الإيميل مش مظبوط');
          if (data.password.length < 6) return (err.textContent = 'كلمة السر ٦ حروف على الأقل');
        }
        if (step === 2 && !data.year) return (err.textContent = 'اختار انت في سنة كام');
        if (step === 3) {
          if (!data.reason) return (err.textContent = 'اختار انت هنا ليه');
          if (data.interests.length < 2) return (err.textContent = 'اختار اهتمامين على الأقل');
          try {
            const res = await DB.signUp(data);
            // تأكيد الإيميل مقفول، فالحساب بيفتح على طول. لو رجع من غير جلسة (حالة نادرة) بنبعته يسجل دخول.
            if (res && res.session) return go('#/discover');
            return go('#/login?note=created');
          } catch (ex) {
            const m = String(ex.message || '');
            if (/EMAIL_TAKEN|already registered|already exists/i.test(m)) {
              err.innerHTML = 'الإيميل ده معمول له حساب قبل كده. <a href="#/login?note=exists&email=' + encodeURIComponent(data.email || '') + '" style="color:var(--primary);font-weight:700">ادخل بحسابك</a> بدل ما تعمل حساب جديد.';
              return;
            }
            return (err.textContent = /rate limit/i.test(m)
              ? 'الموقع مش قادر يعمل حسابات جديدة دلوقتي. جرب بعد شوية.'
              : m || 'حصلت مشكلة، جرب تاني');
          }
        }
        step += 1;
        root.querySelector('#step').innerHTML = stepHtml();
        root.querySelector('#next').textContent = step === 3 ? 'اعمل الحساب' : 'التالي';
        root.querySelectorAll('.progress i').forEach((el, i) => el.classList.toggle('on', i < step));
        bind();
      });
      root.querySelector('#back').addEventListener('click', (e) => {
        if (step === 1) return;
        e.preventDefault();
        step -= 1;
        root.querySelector('#step').innerHTML = stepHtml();
        root.querySelector('#next').textContent = 'التالي';
        root.querySelectorAll('.progress i').forEach((el, i) => el.classList.toggle('on', i < step));
        bind();
      });
    },
  };
}

async function viewLogin() {
  const qs = location.hash.split('?')[1] || '';
  const note = /note=created/.test(qs)
    ? 'حسابك اتعمل. سجل دخول وخلاص.'
    : /note=saved/.test(qs)
    ? 'كلمة السر اتغيرت خلاص. سجل دخول بالكلمة الجديدة.'
    : /note=expired/.test(qs)
    ? 'اللينك ده اتستخدم قبل كده أو انتهت صلاحيته. لو حسابك اتأكد خلاص، سجل دخول عادي.'
    : /note=nosession/.test(qs)
    ? 'أكدنا اللينك بس مش عارفين نفتح جلستك. جرب تسجل دخول.'
    : /note=exists/.test(qs)
    ? 'الإيميل ده معمول له حساب قبل كده. اكتب كلمة السر بتاعتك، ولو نسيتها اضغط «نسيت كلمة السر؟».'
    : '';
  const preEmail = decodeURIComponent((/email=([^&]+)/.exec(qs) || [])[1] || '');
  return {
    html: `<div class="screen"><div class="wrap narrow">
      <div class="appbar">${localStorage.getItem(ONBOARDED_KEY) ? '' : `<a class="btn-icon" href="#/onboarding/1">${svg('back')}</a>`}<div class="grow"><h1 style="font-size:20px">ادخل على حسابك</h1></div></div>
      <form class="form" id="f">
        <div class="field"><label>الإيميل</label><input id="email" type="email" dir="ltr" placeholder="name@example.com" value="${esc(preEmail)}" /></div>
        <div class="field"><label>كلمة السر</label><input id="pass" type="password" dir="ltr" /></div>
        <p class="error-text" id="err">${esc(note)}</p>
        <button class="btn btn-primary" type="submit">ادخل</button>
      </form>
      <p class="muted" style="text-align:center;margin-top:16px"><a href="#" id="forgot" style="color:var(--primary);font-weight:600">نسيت كلمة السر؟</a></p>
      <p class="muted" style="text-align:center;margin-top:8px">لسه معندكش حساب؟ <a href="#/signup" style="color:var(--primary);font-weight:600">اعمل واحد</a></p>
    </div></div>`,
    mount() {
      app.querySelector('#forgot').addEventListener('click', async (e) => {
        e.preventDefault();
        const err = app.querySelector('#err');
        err.textContent = '';
        const email = app.querySelector('#email').value.trim();
        if (!email) return (err.textContent = 'اكتب إيميلك الأول في الخانة فوق وبعدين اضغط نسيت كلمة السر');
        try {
          await DB.resetPassword(email);
          err.style.color = 'var(--primary)';
          err.textContent = 'بعتنالك لينك على إيميلك تختار بيه كلمة سر جديدة.';
        } catch (ex) {
          const m = String(ex.message || '');
          err.textContent = /rate limit/i.test(m)
            ? 'الموقع مش بيقدر يبعت إيميلات دلوقتي. جرب تاني بعد شوية.'
            : authErr(ex, 'مش عارفين نبعت اللينك، جرب تاني');
        }
      });
      app.querySelector('#f').addEventListener('submit', async (e) => {
        e.preventDefault();
        const err = app.querySelector('#err');
        err.textContent = '';
        err.style.color = '';
        try {
          await DB.signIn({ email: app.querySelector('#email').value.trim(), password: app.querySelector('#pass').value });
          go('#/discover');
        } catch (ex) {
          err.textContent = authErr(ex, 'مش عارفين ندخلك، جرب تاني');
        }
      });
    },
  };
}

/* ---------- كلمة سر جديدة ---------- */

async function viewReset() {
  return {
    html: `<div class="screen"><div class="wrap narrow">
      <div class="appbar"><a class="btn-icon" href="#/login">${svg('back')}</a><div class="grow"><h1 style="font-size:20px">كلمة سر جديدة</h1></div></div>
      <p class="muted" style="margin:16px 0 4px">اختار كلمة سر جديدة لحسابك، ٦ حروف على الأقل.</p>
      <form class="form" id="f">
        <div class="field"><label>كلمة السر الجديدة</label><input id="p1" type="password" dir="ltr" autocomplete="new-password" placeholder="٦ حروف على الأقل" /></div>
        <div class="field"><label>اكتبها تاني</label><input id="p2" type="password" dir="ltr" autocomplete="new-password" /></div>
        <p class="error-text" id="err"></p>
        <button class="btn btn-primary" type="submit">احفظ كلمة السر</button>
      </form>
      <p class="muted" style="text-align:center;margin-top:16px"><a href="#/login" style="color:var(--primary);font-weight:600">رجوع لتسجيل الدخول</a></p>
    </div></div>`,
    mount() {
      app.querySelector('#f').addEventListener('submit', async (e) => {
        e.preventDefault();
        const err = app.querySelector('#err');
        err.textContent = '';
        const p1 = app.querySelector('#p1').value;
        const p2 = app.querySelector('#p2').value;
        if (p1.length < 6) return (err.textContent = 'كلمة السر لازم ٦ حروف على الأقل');
        if (p1 !== p2) return (err.textContent = 'الكلمتين مش زي بعض');
        try {
          await DB.updatePassword(p1);
          // كلمة السر بتتغير، فالجلسة الحالية مش هتشتغل بعد كده — بنسجل خروج نظيف ونبعته يسجل دخول.
          try {
            await DB.signOut();
            clearScreenCaches();
          } catch (e) {}
          go('#/login?note=saved');
        } catch (ex) {
          const m = String(ex.message || '');
          err.textContent = /different from the old password/i.test(m)
            ? 'كلمة السر الجديدة لازم تكون مختلفة عن القديمة.'
            : /at least|password should be/i.test(m)
            ? 'كلمة السر قصيرة. ٦ حروف على الأقل.'
            : m || 'مش عارفين نحفظ كلمة السر، جرب تاني';
        }
      });
    },
  };
}

/* ---------- اكتشف ---------- */

function personCard(p, user) {
  const reason = reasonOf(p.reason || user.reason);
  const action =
    p.link === 'connected'
      ? `<a class="btn btn-secondary btn-sm" href="#/chat/${p.waveId}">${svg('chat')} افتح الشات</a>`
      : p.link === 'sent'
      ? `<button class="btn btn-secondary btn-sm" disabled>${svg('check')} مستني رد</button>`
      : p.link === 'incoming'
      ? `<a class="btn btn-secondary btn-sm" href="#/connections">${svg('wave')} واصلك Wave</a>`
      : p.link === 'declined'
      ? `<button class="btn btn-secondary btn-sm" disabled>${svg('x')} مرفوض</button>`
      : `<button class="btn btn-primary btn-sm" data-wave="${p.id}">${svg('wave')} ابعت Wave</button>`;

  return `<div class="card person-card">
    <div class="person-top">
      ${avatarHtml(p.name, p.avatar)}
      <div class="grow">
        <div class="name">${esc(p.name)}</div>
        <div class="sub">${esc(p.year)} · ${esc(reason.label)} ${presenceHtml(p)}</div>
        <div class="row" style="gap:8px;margin-top:6px">
          <span class="match">${svg('sparkle')} <span class="num">${p.compat}%</span> توافق</span>
          <span class="near">${svg('pin')} ${esc(p.near)}</span>
        </div>
      </div>
      <button type="button" class="btn-icon person-more" data-more-user="${esc(p.id)}" data-name="${esc(p.name)}" aria-label="خيارات">⋯</button>
    </div>
    <div class="chips" style="margin-top:12px">
      ${(p.interests || []).slice(0, 4).map((i) => `<span class="chip soft">${esc(i)}</span>`).join('')}
    </div>
    <div class="person-actions">${action}</div>
  </div>`;
}

/* ---------- الاستوري ---------- */
let storyList = [];
let storyFileInput = null;

function storyThumb(s) {
  if (s.url) return `<span class="story-img" style="background-image:url('${esc(s.url)}')"></span>`;
  const t = String(s.caption || '').trim();
  return `<span class="story-img story-text-img">${esc(t.slice(0, 24) || 'كلام')}</span>`;
}

function storyGroups(list) {
  const map = new Map();
  (list || []).forEach((s) => {
    const k = s.user && s.user.id ? s.user.id : 'me';
    if (!map.has(k)) map.set(k, { user: s.user, mine: !!s.mine, items: [] });
    map.get(k).items.push(s);
  });
  const groups = [...map.values()];
  groups.forEach((g) => g.items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
  groups.sort((a, b) => (a.mine ? -1 : b.mine ? 1 : new Date(b.items[0].createdAt) - new Date(a.items[0].createdAt)));
  return groups;
}

function storyBarHtml(list) {
  storyList = list || [];
  const groups = storyGroups(storyList);
  const cell = (g) => {
    const seenAll = !g.mine && g.items.every((s) => s.seen);
    const first = g.items[0];
    return `<button type="button" class="story-item" data-story-user="${esc(g.user && g.user.id ? g.user.id : 'me')}">
      <span class="story-ring${seenAll ? ' story-ring-seen' : ''}">${storyThumb(first)}</span>
      <span class="story-name">${esc(g.mine ? 'استوريك' : String((g.user && g.user.name) || '').split(' ')[0])}</span>
    </button>`;
  };
  const add = `<button type="button" class="story-item" id="story-add">
      <span class="story-ring story-add-ring"><span class="story-plus">+</span></span>
      <span class="story-name">استوري</span>
    </button>`;
  return `<div class="story-bar" id="story-bar">${add}${groups.map(cell).join('')}</div>`;
}

function storyOverlay(inner) {
  const el = document.createElement('div');
  el.className = 'story-view';
  el.innerHTML = `<div class="story-card">${inner}</div>`;
  document.body.appendChild(el);
  const close = () => el.remove();
  el.addEventListener('click', (e) => {
    if (e.target === el || (e.target.closest && e.target.closest('[data-close]'))) close();
  });
  return { el, close };
}

function confirmDialog(opts) {
  const { el, close } = storyOverlay(`
    <div class="story-head">
      <div class="grow"><div class="name">${esc(opts.title || 'متأكد؟')}</div></div>
      <button type="button" class="btn-icon" data-close aria-label="قفل">✕</button>
    </div>
    <p class="confirm-body">${esc(opts.body || '')}</p>
    <div class="story-actions">
      <button type="button" class="btn btn-ghost btn-sm" data-close>إلغاء</button>
      <button type="button" class="btn btn-sm btn-danger" id="cd-ok">${esc(opts.okLabel || 'امسح')}</button>
    </div>`);
  const ok = el.querySelector('#cd-ok');
  ok.addEventListener('click', async () => {
    ok.disabled = true;
    ok.textContent = 'بيتنفذ…';
    try {
      await opts.onOk();
      close();
    } catch (e) {
      console.error(e);
      ok.disabled = false;
      ok.textContent = opts.okLabel || 'امسح';
      toast(opts.errText || 'مش قادرين نكمل. جرب تاني.');
    }
  });
}

async function loadAdminPanels(app) {
  const reqSlot = app.querySelector('#admin-requests-slot');
  const usersSlot = app.querySelector('#admin-users-slot');
  const removedSlot = app.querySelector('#admin-removed-slot');
  const reportsSlot = app.querySelector('#admin-reports-slot');
  const empty = (t) => `<div class="list-row"><div class="grow"><div class="muted">${t}</div></div></div>`;
  const row = (u, action) => `<div class="list-row">
      <div class="avatar sm">${esc(initial(u.name))}</div>
      <div class="grow"><div style="font-weight:600">${esc(u.name || '')}${u.is_admin ? ' <span class="chip soft">أدمن</span>' : ''}</div>
      <div class="muted" dir="ltr" style="text-align:right">${esc(u.email || '')}</div></div>
      ${action}
    </div>`;

  if (reqSlot) {
    try {
      const all = await DB.adminListUsers();
      const pending = all.filter((u) => u.status === 'pending' && !u.deleted_at);
      reqSlot.innerHTML = pending.length
        ? pending
            .map((u) =>
              row(
                u,
                `<button class="btn btn-primary btn-sm" data-ok-user="${esc(u.id)}">قبول</button>
                 <button class="btn btn-ghost btn-sm" style="color:var(--error)" data-no-user="${esc(u.id)}">رفض</button>`
              )
            )
            .join('')
        : empty('مفيش طلبات جديدة');
      reqSlot.querySelectorAll('[data-ok-user]').forEach((b) =>
        b.addEventListener('click', async () => {
          b.disabled = true;
          try {
            await DB.adminSetStatus(b.getAttribute('data-ok-user'), 'approved');
            toast('اتقبل');
            render();
          } catch (e) {
            b.disabled = false;
            toast('مش قادرين نقبل الطلب. جرب تاني.');
          }
        })
      );
      reqSlot.querySelectorAll('[data-no-user]').forEach((b) =>
        b.addEventListener('click', async () => {
          b.disabled = true;
          try {
            await DB.adminSetStatus(b.getAttribute('data-no-user'), 'rejected');
            toast('اترفض');
            render();
          } catch (e) {
            b.disabled = false;
            toast('مش قادرين نرفض الطلب. جرب تاني.');
          }
        })
      );

      const active = all.filter((u) => !u.deleted_at && u.status !== 'pending');
      if (usersSlot) {
        usersSlot.innerHTML = active.length
          ? active
              .map((u) =>
                row(
                  u,
                  u.is_admin
                    ? ''
                    : `<button class="btn btn-ghost btn-sm" style="color:var(--error)" data-del-user="${esc(u.id)}" data-name="${esc(u.name || '')}" data-email="${esc(u.email || '')}">شيل</button>`
                )
              )
              .join('')
          : empty('مفيش مستخدمين');
        usersSlot.querySelectorAll('[data-del-user]').forEach((b) =>
          b.addEventListener('click', () => {
            const id = b.getAttribute('data-del-user');
            const name = b.getAttribute('data-name');
            const email = b.getAttribute('data-email');
            confirmDialog({
              title: 'شيل حساب',
              body: `متأكد إنك عايز تشيل «${name}» (${email}) من التطبيق؟\nمش هيعرف يدخل تاني، ومش هيظهر لحد في اكتشف ولا في لستات حد، وكل شاتاته مع الناس التانية هتتشال.\nشاتك انت معاه هيفضل زي ما هو بكل رسايليه.`,
              okLabel: 'شيل الحساب',
              errText: 'الحساب مش اتشال. جرب تاني.',
              onOk: async () => {
                await DB.adminRemoveAccount(id);
                toast('الحساب اتشال');
                render();
              },
            });
          })
        );
      }

      const removed = all.filter((u) => u.deleted_at);
      if (removedSlot) {
        removedSlot.innerHTML = removed.length
          ? removed
              .map((u) => row(u, `<button class="btn btn-secondary btn-sm" data-restore-user="${esc(u.id)}">رجّعه</button>`))
              .join('')
          : empty('مفيش حد مشال');
        removedSlot.querySelectorAll('[data-restore-user]').forEach((b) =>
          b.addEventListener('click', async () => {
            b.disabled = true;
            try {
              await DB.adminRestoreAccount(b.getAttribute('data-restore-user'));
              toast('ات رجّع');
              render();
            } catch (e) {
              b.disabled = false;
              toast('مش قادرين نرجّعه. جرب تاني.');
            }
          })
        );
      }
    } catch (e) {
      console.error(e);
      if (reqSlot) reqSlot.innerHTML = empty('مش قادرين نجيب المستخدمين');
      if (usersSlot) usersSlot.innerHTML = '';
      if (removedSlot) removedSlot.innerHTML = '';
    }
  }

  if (reportsSlot) {
    try {
      const reports = await DB.adminReports();
      reportsSlot.innerHTML = reports.length
        ? reports
            .map(
              (r) => `<div class="list-row"><div class="grow">
          <div style="font-weight:600">${esc(r.reporter_name || '؟')} بلّغ على ${esc(r.reported_name || '؟')}</div>
          <div class="muted">${esc(r.reason || '')}${r.note ? ' · ' + esc(r.note) : ''}</div>
          <div class="muted">${esc(timeAgo(r.created_at))}</div></div></div>`
            )
            .join('')
        : empty('مفيش بلاغات');
    } catch (e) {
      console.error(e);
      reportsSlot.innerHTML = empty('مش قادرين نجيب البلاغات');
    }
  }
}

function openStoryStart() {
  const { el, close } = storyOverlay(`
    <div class="story-head">
      <div class="grow"><div class="name">استوري جديد</div><div class="sub">بتختفي لوحدها بعد ٢٤ ساعة</div></div>
      <button type="button" class="btn-icon" data-close aria-label="قفل">✕</button>
    </div>
    <div class="story-actions" style="justify-content:stretch;margin-top:16px">
      <button type="button" class="btn btn-primary btn-sm grow" id="story-pick-img">صورة</button>
      <button type="button" class="btn btn-ghost btn-sm grow" id="story-pick-text">كلام</button>
    </div>`);
  el.querySelector('#story-pick-img').addEventListener('click', () => { close(); openStoryPicker(); });
  el.querySelector('#story-pick-text').addEventListener('click', () => { close(); openStoryTextComposer(); });
}

function openStoryTextComposer() {
  const { el, close } = storyOverlay(`
    <div class="story-head">
      <div class="grow"><div class="name">استوري بكلام</div><div class="sub">بتختفي لوحدها بعد ٢٤ ساعة</div></div>
      <button type="button" class="btn-icon" data-close aria-label="قفل">✕</button>
    </div>
    <div class="field" style="margin-top:12px"><textarea id="story-text" class="story-text-input" rows="5" maxlength="200" placeholder="اكتب حاجة…"></textarea></div>
    <div class="story-actions"><button type="button" class="btn btn-primary btn-sm" id="story-pub">انشر الاستوري</button></div>`);
  const ta = el.querySelector('#story-text');
  try { ta.focus(); } catch (e) {}
  const pub = el.querySelector('#story-pub');
  pub.addEventListener('click', async () => {
    const text = String(ta.value || '').trim();
    if (!text) { toast('اكتب حاجة الأول'); return; }
    pub.disabled = true;
    pub.textContent = 'بيتنشر…';
    try {
      await DB.uploadStory(null, text);
      close();
      toast('الاستوري اتنشرت');
      render();
    } catch (ex) {
      console.error(ex);
      pub.disabled = false;
      pub.textContent = 'انشر الاستوري';
      toast('الاستوري مرفعتش. اتأكد من النت وجرب تاني.');
    }
  });
}

function openStoryPicker() {
  if (!storyFileInput) {
    storyFileInput = document.createElement('input');
    storyFileInput.type = 'file';
    storyFileInput.accept = 'image/*';
    storyFileInput.style.display = 'none';
    document.body.appendChild(storyFileInput);
    storyFileInput.addEventListener('change', async () => {
      const f = storyFileInput.files && storyFileInput.files[0];
      storyFileInput.value = '';
      if (!f) return;
      try {
        const blob = await shrinkImage(f, 1080, 0.85);
        const cropped = await openCropper(blob, { ratio: 1.25, outW: 1080 });
        if (!cropped) return;
        openStoryComposer(cropped);
      } catch (ex) {
        console.error(ex);
        toast('مش قادرين نقرا الصورة دي. جرب صورة تانية.');
      }
    });
  }
  storyFileInput.click();
}

function openStoryComposer(blob) {
  const url = URL.createObjectURL(blob);
  const { el, close } = storyOverlay(`
    <div class="story-head">
      <div class="grow"><div class="name">استوري جديد</div><div class="sub">بتختفي لوحدها بعد ٢٤ ساعة</div></div>
      <button type="button" class="btn-icon" data-close aria-label="قفل">✕</button>
    </div>
    <div class="story-photo"><img src="${url}" alt="" /></div>
    <div class="field" style="margin-top:12px"><input id="story-cap" type="text" maxlength="120" placeholder="اكتب على الصورة (اختياري)" /></div>
    <div class="story-actions"><button type="button" class="btn btn-primary btn-sm" id="story-pub">انشر الاستوري</button></div>`);
  const pub = el.querySelector('#story-pub');
  pub.addEventListener('click', async () => {
    pub.disabled = true;
    pub.textContent = 'بيتنشر…';
    try {
      await DB.uploadStory(blob, el.querySelector('#story-cap').value);
      close();
      URL.revokeObjectURL(url);
      toast('الاستوري اتنشرت');
      render();
    } catch (ex) {
      console.error(ex);
      pub.disabled = false;
      pub.textContent = 'انشر الاستوري';
      toast('الاستوري مرفعتش. اتأكد من النت وجرب تاني.');
    }
  });
}

function storyLikesHtml(story) {
  const n = story.likes || 0;
  if (!n) return `<div class="story-views muted">مفيش إعجابات لسه</div>`;
  const names = (story.likerNames || []).join('، ');
  return `<div class="story-views"><div style="font-weight:600">❤ ${n} إعجاب</div><div class="muted">${esc(names)}</div></div>`;
}

function storyViewersHtml(story) {
  const list = story.viewers || [];
  if (!list.length) return `<div class="story-views muted">مفيش حد شافها لسه</div>`;
  const names = list.map((v) => v.name || 'حد').join('، ');
  return `<div class="story-views"><div style="font-weight:600">شافها ${list.length}</div><div class="muted">${esc(names)}</div></div>`;
}

function openStoryViewer(items, idx) {
  const list = Array.isArray(items) ? items : [items];
  const at = typeof idx === 'number' ? idx : 0;
  const story = list[at];
  if (!story) return;
  const bars =
    list.length > 1
      ? `<div class="story-bars">${list.map((_, i) => `<span class="story-bar-seg${i <= at ? ' on' : ''}"></span>`).join('')}</div>`
      : '';
  const step =
    list.length > 1
      ? `<div class="story-step">
          <button type="button" class="btn btn-ghost btn-sm" id="story-prev" ${at === 0 ? 'disabled' : ''}>السابق</button>
          <span class="muted">${at + 1} / ${list.length}</span>
          <button type="button" class="btn btn-ghost btn-sm" id="story-next" ${at === list.length - 1 ? 'disabled' : ''}>التالي</button>
        </div>`
      : '';
  const { el, close } = storyOverlay(`
    ${bars}
    <div class="story-head">
      ${avatarHtml(story.user.name, story.user.avatar, 'sm')}
      <div class="grow"><div class="name">${esc(story.mine ? 'استوريك' : story.user.name)}</div><div class="sub">${esc(timeAgo(story.createdAt))}</div></div>
      ${
        story.mine
          ? ''
          : `<button type="button" class="btn-icon" id="story-menu" aria-label="خيارات">⋮</button>`
      }
      <button type="button" class="btn-icon" data-close aria-label="قفل">✕</button>
    </div>
    ${
      story.mine
        ? ''
        : `<div class="story-menu" id="story-menu-box" hidden>
            <button type="button" class="menu-item" id="story-report">إبلاغ</button>
            <button type="button" class="menu-item" id="story-block">بلوك</button>
            <button type="button" class="menu-item" id="story-hide">خبيها</button>
          </div>`
    }
    ${
      story.url
        ? `<div class="story-photo"><img src="${esc(story.url)}" alt="" /></div>${story.caption ? `<div class="story-cap">${esc(story.caption)}</div>` : ''}`
        : `<div class="story-photo story-text-photo"><div class="story-text-big">${esc(story.caption || '')}</div></div>`
    }
    ${story.mine ? storyLikesHtml(story) : ''}
    ${story.mine ? storyViewersHtml(story) : ''}
    ${step}
    <div class="story-actions">
      ${
        story.mine
          ? `<button type="button" class="btn btn-ghost btn-sm" id="story-del">امسح الاستوري</button>`
          : `<button type="button" class="btn btn-ghost btn-sm story-like${story.liked ? ' on' : ''}" id="story-like">❤ <span id="story-like-n">${story.likes || 0}</span></button>`
      }
    </div>`);
  if (!story.mine) {
    story.seen = true;
    try {
      if (DB.viewStory) DB.viewStory(story.id).catch(() => {});
    } catch (e) {}
  }
  let tx = null;
  el.addEventListener('touchstart', (e) => { tx = e.touches && e.touches[0] ? e.touches[0].clientX : null; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (tx == null) return;
    const dx = (e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientX : tx) - tx;
    tx = null;
    if (Math.abs(dx) < 40) return;
    const target = dx < 0 ? Math.min(at + 1, list.length - 1) : Math.max(at - 1, 0);
    if (target === at) return;
    close();
    openStoryViewer(list, target);
  });
  const prev = el.querySelector('#story-prev');
  if (prev)
    prev.addEventListener('click', () => {
      close();
      openStoryViewer(list, at - 1);
    });
  const next = el.querySelector('#story-next');
  if (next)
    next.addEventListener('click', () => {
      close();
      openStoryViewer(list, at + 1);
    });
  const menuBtn = el.querySelector('#story-menu');
  const menuBox = el.querySelector('#story-menu-box');
  if (menuBtn && menuBox) menuBtn.addEventListener('click', () => { menuBox.hidden = !menuBox.hidden; });
  const likeBtn = el.querySelector('#story-like');
  if (likeBtn)
    likeBtn.addEventListener('click', async () => {
      const on = likeBtn.classList.contains('on');
      likeBtn.disabled = true;
      try {
        if (on) await DB.unlikeStory(story.id);
        else await DB.likeStory(story.id);
        story.liked = !on;
        story.likes = Math.max(0, (story.likes || 0) + (on ? -1 : 1));
        likeBtn.classList.toggle('on', !on);
        const n = el.querySelector('#story-like-n');
        if (n) n.textContent = story.likes;
      } catch (e) {
        toast('مش قادرين نسجل الإعجاب. جرب تاني.');
      }
      likeBtn.disabled = false;
    });
  const blockBtn = el.querySelector('#story-block');
  if (blockBtn)
    blockBtn.addEventListener('click', async () => {
      blockBtn.disabled = true;
      try {
        await DB.block(story.user.id);
        close();
        toast('اتحظر');
        render();
      } catch (e) {
        blockBtn.disabled = false;
        toast('مش قادرين نحظر. جرب تاني.');
      }
    });
  const del = el.querySelector('#story-del');
  if (del)
    del.addEventListener('click', async () => {
      del.disabled = true;
      try {
        await DB.deleteStory(story);
        close();
        toast('الاستوري اتمسحت');
        render();
      } catch (ex) {
        console.error(ex);
        del.disabled = false;
        toast('مش قادرين نمسحها دلوقتي. جرب تاني.');
      }
    });
  const hide = el.querySelector('#story-hide');
  if (hide)
    hide.addEventListener('click', async () => {
      hide.disabled = true;
      try {
        await DB.hideStory(story.id);
        close();
        render();
      } catch (ex) {
        console.error(ex);
        hide.disabled = false;
        toast('مش قادرين نخبيها دلوقتي. جرب تاني.');
      }
    });
  const rep = el.querySelector('#story-report');
  if (rep)
    rep.addEventListener('click', async () => {
      rep.disabled = true;
      try {
        await DB.report(story.user.id, 'story', 'بلاغ على استوري');
        close();
        toast('وصلنا البلاغ، شكراً.');
        render();
      } catch (ex) {
        console.error(ex);
        rep.disabled = false;
        toast('البلاغ مابعتش. جرب تاني.');
      }
    });
}

if (typeof document !== 'undefined' && !window.__qareebStoryWire) {
  window.__qareebStoryWire = true;
  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('#story-add')) {
      e.preventDefault();
      openStoryStart();
      return;
    }
    const cell = t.closest('[data-story-user]');
    if (cell) {
      const uid = cell.getAttribute('data-story-user');
      const g = storyGroups(storyList).find((x) => (x.user && x.user.id ? x.user.id : 'me') === uid);
      if (g) openStoryViewer(g.items, 0);
    }
  });
}

async function viewDiscover(user) {
  let stories = [];
  try { stories = await withTimeout(DB.listStories(), 15000); } catch (e) { console.error('stories', e); stories = []; }
  return {
    html: `<div class="screen"><div class="wrap">
      <div class="appbar">
        ${brand()}
        <div class="grow">
          <p class="eyebrow">${greeting()}</p>
          <h1 style="display:flex;align-items:center;gap:8px">${esc(user.name.split(' ')[0])}<svg class="ic ic-lg" viewBox="0 0 24 24" style="stroke:var(--primary);transform:rotate(-12deg)">${P.hand}</svg></h1>
        </div>
        <a class="avatar-link" href="#/profile" aria-label="حسابي">${avatarHtml(user.name, user.avatar, 'sm')}</a>
      </div>
      ${offlineBar()}
      ${storyBarHtml(stories)}
      <div class="card" style="background:var(--primary-light);border-color:transparent;margin-bottom:16px">
        <p class="muted" style="color:var(--primary-dark);font-weight:600">انت هنا عشان ${esc(reasonOf(user.reason).label)}</p>
        <p class="muted" style="margin-top:4px">بنوريك الطلبة في كليتك اللي ليهم نفس السبب.</p>
      </div>
      ${
        installAvailable() && !localStorage.getItem('qareeb_install_asked') && Number(localStorage.getItem('qareeb_visits') || '0') >= 2
          ? `<div class="push-nudge" id="install-nudge"><span>خلي قريب على شاشتك الرئيسية، بتفتحه بضغطة</span><button type="button" class="btn btn-secondary btn-sm" id="install-on">ثبّت</button><button type="button" class="btn-icon" id="install-x" aria-label="قفل">✕</button></div>`
          : ''
      }
      <div class="section-title"><h3>ناس حواليك</h3><span class="muted" id="count"></span></div>
      <div id="slot">${discoverCache || skeletons(3)}</div>
      ${tabbar('discover', { waves: 0 })}
    </div></div>`,
    mount() {
      const nudge = app.querySelector('#install-nudge');
      if (nudge) {
        nudge.querySelector('#install-x').addEventListener('click', () => {
          localStorage.setItem('qareeb_install_asked', '1');
          nudge.remove();
        });
        nudge.querySelector('#install-on').addEventListener('click', async () => {
          const r = await doInstall();
          if (r === 'accepted') localStorage.setItem('qareeb_install_asked', '1');
          if (r !== 'dismissed') nudge.remove();
        });
      }
      // مستمع واحد على الحاوية: القايمة بتترسم من الكاش في أكتر من حالة، فالربط بالعناصر نفسها بيضيع
      const slotEl = app.querySelector('#slot');
      if (slotEl)
        slotEl.addEventListener('click', async (e) => {
          const moreBtn = e.target.closest('[data-more-user]');
          if (moreBtn) {
            openMore(moreBtn.getAttribute('data-more-user'), moreBtn.getAttribute('data-name'));
            return;
          }
          const btn = e.target.closest('[data-wave]');
          if (!btn || btn.disabled) return;
          btn.disabled = true;
          btn.textContent = 'بيتبعت…';
          try {
            const wid = await DB.sendWave(btn.getAttribute('data-wave'));
            if (wid) notifyPeer(wid, 'wave');
            // بنعلّم الكارت على طول: لو التحديث اللي بعده رجع نفس القايمة، الزرار مايفضلش واقف على «بيتبعت…»
            btn.outerHTML = `<button class="btn btn-secondary btn-sm" disabled>${svg('check')} مستني رد</button>`;
            load();
          } catch (ex) {
            btn.disabled = false;
            btn.innerHTML = `${svg('wave')} ابعت Wave`;
            showErr(btn.closest('.person-card') || app.querySelector('#slot'), 'الـWave مابعتش. اتأكد من النت وجرب تاني.');
          }
        });
      const paint = (people) => {
        const slot = app.querySelector('#slot');
        if (!slot) return;
        const html = people.length
          ? `<div class="stack">${people.map((p) => personCard(p, user)).join('')}</div>`
          : emptyState({
              icon: 'users',
              title: 'لسه مفيش حد بنفس سببك',
              text: 'اكتشف بيوريك بس الطلبة اللي اختاروا نفس سببك. غيّر سببك تشوف ناس تانية، وأول ما حد يدخل بنفس سببك هيظهر هنا.',
              cta: 'غيّر سببك',
              href: '#/profile',
            });
        // بنلمس الشاشة بس لو القايمة اتغيرت فعلاً، عشان الضغطة اللي المستخدم فيها ماتضيعش
        if (html === discoverCache) return;
        slot.innerHTML = html;
        discoverCache = html;
      };
      const load = async (quiet = false) => {
        const slot = app.querySelector('#slot');
        if (!slot) return;
        if (!discoverCache) slot.innerHTML = skeletons(3);
        try {
          const people = await withTimeout(DB.listDiscover());
          const count = app.querySelector('#count');
          if (count) count.textContent = people.length ? studentsLabel(people.length) : '';
          paint(people);
        } catch (ex) {
          console.error(ex);
          if (discoverCache) {
            slot.innerHTML = discoverCache;
            if (!quiet) toast('مش قادرين نحدّث دلوقتي. اللي فوق آخر حاجة معروفة.');
            return;
          }
          slot.innerHTML = errorState('مش قادرين نحمّل البيانات دلوقتي. اتأكد من النت وجرب تاني.');
          const r = slot.querySelector('#retry');
          if (r) r.addEventListener('click', () => load());
        }
      };
      load();
      // تحديث هادي كل ٤٥ ثانية: اللي بيدخل جديد بنفس سببك يظهر من غير ما تخرج من الشاشة وترجع
      startPoll(() => {
        if (document.hidden) return;
        const slot = app.querySelector('#slot');
        if (!slot || !discoverCache) return;
        // بنستنى بس لو فيه Wave بيتبعت دلوقتي — زرار «مستني رد» مقفول على الطول ومش معناه انتظار
        if (slot.querySelector('button[data-wave]:disabled')) return;
        load(true);
      }, 45000);

    },
  };
}

/* ---------- اتصالات ---------- */

async function viewConnections() {
  return {
    html: `<div class="screen"><div class="wrap">
      <div class="appbar">${brand()}<div class="grow"><h1 style="font-size:24px">اتصالات</h1><p class="muted">Wave واصلك، واللي بعته، والاتصالات اللي اتقبلت.</p></div></div>
      ${offlineBar()}
      <div id="slot">${connCache || skeletonRows(2)}</div>
      ${tabbar('connections', {})}
    </div></div>`,
    mount() {
      const slot = app.querySelector('#slot');
      if (!slot) return;
      const row = (w, right) => `<div class="list-row">
            <div class="avatar sm">${esc(initial(w.user.name))}</div>
            <div class="grow"><div style="font-weight:600">${esc(w.user.name)}</div>
              <div class="muted">${esc(w.user.year || '')} · ${timeAgo(w.createdAt)}</div></div>
            ${right}
          </div>`;
      const build = ({ incoming, outgoing, connected }) => `
            <div class="section-title" style="margin-top:8px"><h3>واصلة ليك</h3></div>
            ${
              incoming.length
                ? `<div class="list">${incoming
                    .map((w) =>
                      row(
                        w,
                        `<div class="row" style="gap:6px">
                          <button class="btn btn-primary btn-sm" data-accept="${w.id}">اقبل</button>
                          <button class="btn btn-secondary btn-sm" data-decline="${w.id}">رفض</button>
                        </div>`
                      )
                    )
                    .join('')}</div>`
                : emptyState({ icon: 'wave', title: 'مفيش طلبات واصلة', text: 'لما حد يبعتلك Wave هتلاقيه هنا.', cta: 'دور على ناس', href: '#/discover' })
            }
            <div class="section-title"><h3>بعتها</h3></div>
            ${
              outgoing.length
                ? `<div class="list">${outgoing.map((w) => row(w, '<span class="pill pill-pending">مستني رد</span>')).join('')}</div>`
                : `<p class="muted">لسه مبعتش Wave لحد.</p>`
            }
            <div class="section-title"><h3>اتصالات مفتوحة</h3></div>
            ${
              connected.length
                ? `<div class="list">${connected
                    .map((w) => row(w, `<a class="btn btn-secondary btn-sm" href="#/chat/${w.id}">افتح الشات</a>`))
                    .join('')}</div>`
                : `<p class="muted">مفيش اتصالات لسه.</p>`
            }`;
      const bind = () => {
        slot.querySelectorAll('[data-accept]').forEach((b) =>
          b.addEventListener('click', async () => {
            b.disabled = true;
            try {
              await DB.respondWave(b.getAttribute('data-accept'), true);
              load();
            } catch (ex) {
              b.disabled = false;
              showErr(slot, 'مش قادرين نقبل الطلب دلوقتي. جرب تاني.');
            }
          })
        );
        slot.querySelectorAll('[data-decline]').forEach((b) =>
          b.addEventListener('click', async () => {
            b.disabled = true;
            try {
              await DB.respondWave(b.getAttribute('data-decline'), false);
              load();
            } catch (ex) {
              b.disabled = false;
              showErr(slot, 'مش قادرين نرفض الطلب دلوقتي. جرب تاني.');
            }
          })
        );
      };
      // بنغيّر الشاشة بس لو حاجة اتغيرت فعلاً، عشان ضغطة المستخدم ماتضيعش
      const paint = (data) => {
        const html = build(data);
        if (html === connCache) return;
        connCache = html;
        slot.innerHTML = html;
        bind();
      };
      const load = async (quiet = false) => {
        try {
          paint(await withTimeout(DB.listConnections()));
        } catch (ex) {
          console.error(ex);
          if (connCache) {
            if (!quiet) toast('مش قادرين نحدّث دلوقتي. اللي فوق آخر حاجة معروفة.');
            return;
          }
          slot.innerHTML = errorState('مش قادرين نحمّل البيانات دلوقتي. اتأكد من النت وجرب تاني.');
          const r = slot.querySelector('#retry');
          if (r) r.addEventListener('click', () => load());
        }
      };
      load();
      // تحديث هادي: اللي بيبعتلك Wave أو بيقبل اللي بعته بيظهر من غير ما تخرج من الشاشة وترجع
      startPoll(() => {
        if (document.hidden) return;
        if (slot.querySelector('button:disabled')) return;
        load(true);
      }, 15000);
    },
  };
}

/* ---------- رسايل ---------- */

async function viewMessages() {
  return {
    html: `<div class="screen"><div class="wrap">
      <div class="appbar">${brand()}<div class="grow"><h1 style="font-size:24px">رسايل</h1></div></div>
      ${offlineBar()}
      <div id="slot">${chatsCache || skeletonRows(2)}</div>
      ${tabbar('messages', {})}
    </div></div>`,
    mount() {
      const load = async () => {
        const slot = app.querySelector('#slot');
        if (!slot) return;
        try {
          const chats = await withTimeout(DB.listChats());
          const html = chats.length
            ? `<div class="list">${chats
                .map(
                  (c) => `<a class="list-row" href="#/chat/${c.id}">
                    ${avatarHtml(c.user.name, c.user.avatar, 'sm')}
                    <div class="grow">
                      <div style="font-weight:600">${esc(c.user.name)} ${presenceHtml(c.user)}</div>
                      <div class="muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.lastMessage || 'ابدأ الكلام')}</div>
                    </div>
                    ${c.unread ? `<span class="chat-badge">${c.unread > 99 ? '99+' : c.unread}</span>` : ''}
                    <span class="muted">${timeAgo(c.lastAt)}</span>
                  </a>`
                )
                .join('')}</div>`
            : emptyState({
                icon: 'chat',
                title: 'مفيش رسايل لسه',
                text: 'الشات بيفتح بس لما حد يقبل الـWave بتاعك.',
                cta: 'شوف ناس حواليك',
                href: '#/discover',
              });
          // بنغيّر القايمة بس لو حاجة اتغيرت فعلاً
          chatsCache = html;
          if (slot.dataset.html !== html) {
            slot.dataset.html = html;
            slot.innerHTML = html;
          }
          paintTabBadges();
        } catch (ex) {
          console.error(ex);
          if (chatsCache) {
            toast('مش قادرين نحدّث دلوقتي. اللي فوق آخر حاجة معروفة.');
            return;
          }
          slot.innerHTML = errorState('مش قادرين نحمّل البيانات دلوقتي. اتأكد من النت وجرب تاني.');
          const r = slot.querySelector('#retry');
          if (r) r.addEventListener('click', load);
        }
      };
      // ضغطة طويلة (أو كليك يمين) على المحادثة = حذفها من عندي
      const slotEl = app.querySelector('#slot');
      const cSheet = chatSheet();
      let rowTimer = null;
      const openChatMenu = (waveId) => {
        if (!waveId) return;
        cSheet.dataset.wave = waveId;
        cSheet.hidden = false;
      };
      cSheet.onclick = async (e) => {
        const act = e.target.closest('button[data-act]');
        if (!act) return;
        const kind = act.getAttribute('data-act');
        const id = cSheet.dataset.wave;
        cSheet.hidden = true;
        if (kind !== 'del' || !id) return;
        try {
          await DB.hideChat(id);
          load();
        } catch (ex) {
          showErr(slotEl, 'المحادثة ماحذفتش. جرب تاني.');
        }
      };
      const startRowPress = (e) => {
        const row = e.target.closest ? e.target.closest('.list-row') : null;
        if (!row) return;
        const waveId = (row.getAttribute('href') || '').split('/').pop();
        const t = e.touches && e.touches[0];
        const x0 = t ? t.clientX : 0;
        const y0 = t ? t.clientY : 0;
        let moved = false;
        clearTimeout(rowTimer);
        rowTimer = setTimeout(() => {
          if (!moved) openChatMenu(waveId);
        }, 500);
        const mv = (ev) => {
          const p = ev.touches && ev.touches[0];
          if (!p) return;
          if (Math.abs(p.clientX - x0) > 10 || Math.abs(p.clientY - y0) > 10) {
            moved = true;
            clearTimeout(rowTimer);
          }
        };
        const end = () => {
          clearTimeout(rowTimer);
          slotEl.removeEventListener('touchmove', mv);
          slotEl.removeEventListener('touchend', end);
        };
        slotEl.addEventListener('touchmove', mv, { passive: true });
        slotEl.addEventListener('touchend', end, { passive: true });
      };
      slotEl.addEventListener('touchstart', startRowPress, { passive: true });
      slotEl.addEventListener('contextmenu', (e) => {
        const row = e.target.closest ? e.target.closest('.list-row') : null;
        if (!row) return;
        e.preventDefault();
        openChatMenu((row.getAttribute('href') || '').split('/').pop());
      });
      load();
      startPoll(() => {
        if (!document.hidden) load();
      }, 8000);
    },  };
}

/* ---------- شات ---------- */

/* ---------- ريأكشنز الشات ---------- */
const REACT_EMOJIS = ['\u{1F44D}', '\u2764\uFE0F', '\u{1F602}', '\u{1F62E}', '\u{1F622}', '\u{1F64F}'];

// بيكر واحد مشترك على مستوى الصفحة، عشان التنقل بين الشاتات ميسيبش نسخ ورا بعضها
function reactPicker() {
  let p = document.getElementById('react-picker');
  if (p) return p;
  p = document.createElement('div');
  p.id = 'react-picker';
  p.className = 'react-picker';
  p.hidden = true;
  p.innerHTML = REACT_EMOJIS.map((e) => `<button type="button" data-emoji="${e}">${e}</button>`).join('');
  document.body.appendChild(p);
  document.addEventListener('click', (e) => {
    if (p.hidden) return;
    if (p.contains(e.target)) return;
    if (e.target.closest && e.target.closest('.bubble')) return;
    p.hidden = true;
  });
  window.addEventListener('scroll', () => {
    p.hidden = true;
  }, true);
  return p;
}

// منيو الضغطة الطويلة: ريأكشن + حذف
function msgSheet() {
  let s = document.getElementById('msg-sheet');
  if (s) return s;
  s = document.createElement('div');
  s.id = 'msg-sheet';
  s.className = 'msg-sheet';
  s.hidden = true;
  s.innerHTML = `<div class="sheet-card">
    <div class="sheet-emojis">${REACT_EMOJIS.map((e) => `<button type="button" data-emoji="${e}">${e}</button>`).join('')}</div>
    <button type="button" class="sheet-row danger" data-act="all">حذف للطرفين</button>
    <button type="button" class="sheet-row" data-act="me">حذف من عندي بس</button>
    <button type="button" class="sheet-row" data-act="cancel">إلغاء</button>
  </div>`;
  document.body.appendChild(s);
  s.addEventListener('click', (e) => {
    if (e.target === s) s.hidden = true;
  });
  return s;
}

// شيت حذف المحادثة من قايمة رسايل
function chatSheet() {
  let s = document.getElementById('chat-sheet');
  if (s) return s;
  s = document.createElement('div');
  s.id = 'chat-sheet';
  s.className = 'msg-sheet';
  s.hidden = true;
  s.innerHTML = `<div class="sheet-card">
    <p class="muted" style="padding:4px 12px 8px;margin:0">هتتشال من عندك انت بس. اتصالك بيه والنسخة اللي عنده مش بيتأثرو.</p>
    <button type="button" class="sheet-row danger" data-act="del">حذف المحادثة</button>
    <button type="button" class="sheet-row" data-act="cancel">إلغاء</button>
  </div>`;
  document.body.appendChild(s);
  s.addEventListener('click', (e) => {
    if (e.target === s) s.hidden = true;
  });
  return s;
}

// ---------- الحظر والإبلاغ ----------
const REPORT_REASONS = ['مضايقة', 'محتوى غير لائق', 'حساب مزيف', 'حاجة تانية'];

function moreSheet() {
  let s = document.getElementById('more-sheet');
  if (s) return s;
  s = document.createElement('div');
  s.id = 'more-sheet';
  s.className = 'msg-sheet';
  s.hidden = true;
  s.innerHTML = `<div class="sheet-card">
    <button type="button" class="sheet-row danger" data-act="block">حظر الشخص</button>
    <button type="button" class="sheet-row" data-act="report">إبلاغ</button>
    <button type="button" class="sheet-row" data-act="cancel">إلغاء</button>
  </div>`;
  document.body.appendChild(s);
  s.addEventListener('click', (e) => {
    const act = e.target.closest('button[data-act]');
    if (!act) {
      if (e.target === s) s.hidden = true;
      return;
    }
    const kind = act.getAttribute('data-act');
    const id = s.dataset.user;
    s.hidden = true;
    if (!id) return;
    if (kind === 'block') doBlock(id);
    if (kind === 'report') {
      const rs = reportSheet();
      rs.dataset.user = id;
      const title = rs.querySelector('#report-title');
      if (title) title.textContent = 'إبلاغ عن ' + (s.dataset.name || 'الشخص ده');
      rs.hidden = false;
    }
  });
  return s;
}

function reportSheet() {
  let s = document.getElementById('report-sheet');
  if (s) return s;
  s = document.createElement('div');
  s.id = 'report-sheet';
  s.className = 'msg-sheet';
  s.hidden = true;
  s.innerHTML = `<div class="sheet-card" style="padding:14px">
    <p id="report-title" style="margin:0 0 10px;font-weight:700">إبلاغ</p>
    <div class="chips">${REPORT_REASONS.map((r) => `<button type="button" class="chip" data-reason="${esc(r)}">${esc(r)}</button>`).join('')}</div>
    <div class="field" style="margin-top:12px"><label>ملاحظة (اختياري)</label><input id="report-note" maxlength="300" placeholder="اكتب اللي حصل" /></div>
    <p class="error-text" id="report-err" style="margin:6px 0"></p>
    <button type="button" class="btn btn-primary" id="report-send" style="width:100%">ابعت الإبلاغ</button>
  </div>`;
  document.body.appendChild(s);
  s.addEventListener('click', (e) => {
    if (e.target === s) s.hidden = true;
  });
  s.querySelectorAll('[data-reason]').forEach((b) =>
    b.addEventListener('click', () => {
      s.querySelectorAll('[data-reason]').forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      s.dataset.reason = b.getAttribute('data-reason');
    })
  );
  s.querySelector('#report-send').addEventListener('click', async () => {
    const err = s.querySelector('#report-err');
    const btn = s.querySelector('#report-send');
    err.textContent = '';
    const reason = s.dataset.reason;
    if (!reason) return (err.textContent = 'اختار سبب الإبلاغ الأول');
    btn.disabled = true;
    try {
      await DB.report(s.dataset.user, reason, s.querySelector('#report-note').value.trim());
      s.hidden = true;
      s.dataset.reason = '';
      s.querySelector('#report-note').value = '';
      s.querySelectorAll('[data-reason]').forEach((x) => x.classList.remove('on'));
      toast('وصلنا الإبلاغ. شكراً.');
    } catch (e) {
      err.textContent = 'الإبلاغ مابعتش. جرب تاني.';
    } finally {
      btn.disabled = false;
    }
  });
  return s;
}

// رسالة قصيرة تحت الشاشة
function toast(msg) {
  let t = document.getElementById('toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast';
    t.className = 'toast';
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(t.dataset.timer);
  t.dataset.timer = setTimeout(() => t.classList.remove('on'), 2600);
}

function openMore(userId, name) {
  if (!userId) return;
  const s = moreSheet();
  s.dataset.user = userId;
  s.dataset.name = name || '';
  s.hidden = false;
}

// الحظر: بيختفي من كل حاجة عندي وعنده. الرجوع من حسابي.
async function doBlock(userId) {
  try {
    await DB.block(userId);
    toast('اتحظر. تقدر ترجعه من حسابي.');
    if (/^#\/chat\//.test(location.hash)) go('#/messages');
    else render();
  } catch (e) {
    toast('الحظر ماحصلش. جرب تاني.');
  }
}

function showReactPicker(bubbleEl) {
  const p = reactPicker();
  p.dataset.msg = bubbleEl.getAttribute('data-id') || '';
  p.hidden = false;
  const r = bubbleEl.getBoundingClientRect();
  const w = p.offsetWidth;
  const h = p.offsetHeight;
  let top = r.top - h - 8;
  if (top < 72) top = Math.min(r.bottom + 8, window.innerHeight - h - 8);
  let left = r.left + r.width / 2 - w / 2;
  left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
  p.style.top = Math.round(top) + 'px';
  p.style.left = Math.round(left) + 'px';
}

async function viewChat(user, match) {
  const chat = await withTimeout(DB.getChat(match[1]));
  if (!chat) {
    return {
      html: `<div class="screen"><div class="wrap">${emptyState({
        icon: 'chat',
        title: 'الشات ده مش مفتوح',
        text: 'الشات بيفتح بس بعد ما الـWave يتقبل.',
        cta: 'ارجع للاتصالات',
        href: '#/connections',
      })}</div></div>`,
    };
  }
  const other = chat.user || { name: '؟', year: '' };
  const tick = (m) => (m.mine ? `<span class="tick" data-tick="${m.seen ? '1' : '0'}">${m.seen ? '✓✓' : '✓'}</span>` : '');
  const bubble = (m) =>
    `<div class="msg-row ${m.mine ? 'me' : 'them'}" data-msg="${esc(m.id)}"><div class="bubble ${m.mine ? 'me' : 'them'}${m.deleted ? ' deleted' : ''}" data-id="${esc(m.id)}">${m.deleted ? 'اتحذفت الرسالة' : esc(m.text)}<span class="t">${clock(m.createdAt)}${m.deleted ? '' : tick(m)}</span></div><div class="reacts" data-reacts="${esc(m.id)}"></div></div>`;
  const emptyMsgs = `<div class="empty" style="padding-top:40px"><div class="art">${svg('wave', 'ic-lg')}</div><h3>لسه مفيش كلام</h3><p>قول أهلاً وابدأ انت.</p></div>`;
  const paint = (msgs) => (msgs.length ? msgs.map(bubble).join('') : emptyMsgs);

  return {
    html: `<div class="screen chat">
      <div class="chat-head">
        <a class="btn-icon" href="#/messages">${svg('back')}</a>
        ${avatarHtml(other.name, other.avatar, 'sm')}
        <div class="grow"><div class="name">${esc(other.name)}</div><div class="sub">${esc(other.year || '')} ${presenceHtml(other)}<span class="typing" id="typing" hidden>بيكتب…</span></div></div>
        <button type="button" class="btn-icon" id="chat-more" aria-label="خيارات">⋯</button>
      </div>
      ${offlineBar()}
      <div class="msgs" id="msgs">${paint(chat.messages)}</div>
      <p class="error-text" id="send-err" style="margin:0 16px 6px"></p>
      <form class="composer" id="c">
        <textarea id="m" rows="1" placeholder="اكتب رسالة…" autocomplete="off"></textarea>
        <button type="submit" aria-label="ابعت">${svg('send')}</button>
      </form>
    </div>`,
    mount() {
      const list = app.querySelector('#msgs');
      // بنحدّث الكاش من الشاشة نفسها، فأي رسالة جديدة بتظهر فورًا في الزيارة الجاية
      let syncTimer = null;
      const syncChat = () => {
        clearTimeout(syncTimer);
        syncTimer = setTimeout(() => {
          chatCache = { id: match[1], html: app.innerHTML };
        }, 500);
      };
      try {
        new MutationObserver(syncChat).observe(list, { childList: true, subtree: true });
      } catch (e) {}
      const input = app.querySelector('#m');
      // مربع الكتابة بيكبر مع النص لحد ٣ سطور وبعدها بيسكرول جوه نفسه
      const autoGrow = () => {
        input.style.height = 'auto';
        input.style.height = Math.min(input.scrollHeight, 132) + 'px';
      };
      input.addEventListener('input', autoGrow);
      autoGrow();
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          const f = app.querySelector('#c');
          if (f) f.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
        }
      });
      const typingEl = app.querySelector('#typing');
      const me = user.id;
      const chatMore = app.querySelector('#chat-more');
      if (chatMore) chatMore.addEventListener('click', () => openMore(chat.user && chat.user.id, (chat.user || {}).name));
      let shown = chat.messages.slice();
      let busy = false;
      let hideTimer = null;
      let lastTypingSent = 0;
      let lastSeenSent = 0;

      const nearBottom = () => list.scrollHeight - list.scrollTop - list.clientHeight < 90;
      const scrollDown = () => {
        list.scrollTop = list.scrollHeight;
      };
      scrollDown();

      // ---------- ريأكشنز ----------
      let reactions = (chat.reactions || []).slice();
      let pickerHideT = null;
      const picker = reactPicker();

      const mineOn = (msgId) => reactions.find((r) => r.messageId === msgId && r.userId === me) || null;

      // بنغيّر شرايط الريأكشن في مكانها بس، من غير أي إعادة رسم للشات ولا للخانة
      const paintReacts = (msgId) => {
        const box = list.querySelector('.reacts[data-reacts="' + msgId + '"]');
        if (!box) return;
        const rows = reactions.filter((r) => r.messageId === msgId);
        if (!rows.length) {
          box.innerHTML = '';
          return;
        }
        const counts = new Map();
        rows.forEach((r) => counts.set(r.emoji, (counts.get(r.emoji) || 0) + 1));
        const mine = mineOn(msgId);
        box.innerHTML = Array.from(counts.entries())
          .map(
            ([emoji, n]) =>
              `<button type="button" class="react-chip${mine && mine.emoji === emoji ? ' mine' : ''}" data-emoji="${emoji}">${emoji}${n > 1 ? `<span>${n}</span>` : ''}</button>`
          )
          .join('');
      };
      const paintAllReacts = () => shown.forEach((m) => paintReacts(m.id));

      const setLocal = (msgId, userId, emoji) => {
        reactions = reactions.filter((r) => !(r.messageId === msgId && r.userId === userId));
        if (emoji) reactions.push({ messageId: msgId, userId, emoji });
        paintReacts(msgId);
      };

      // بلاصة الرسالة اللي اتحذفت للطرفين
      const paintDeleted = (msgId) => {
        const b = list.querySelector('.bubble[data-id="' + msgId + '"]');
        if (!b || b.classList.contains('deleted')) return;
        const m = shown.find((x) => x.id === msgId) || {};
        b.classList.add('deleted');
        b.innerHTML = 'اتحذفت الرسالة<span class="t">' + clock(m.createdAt || new Date().toISOString()) + '</span>';
      };

      const markDeleted = (msgId) => {
        const m = shown.find((x) => x.id === msgId);
        if (m) {
          m.deleted = true;
          m.text = '';
        }
        reactions = reactions.filter((r) => r.messageId !== msgId);
        const box = list.querySelector('.reacts[data-reacts="' + msgId + '"]');
        if (box) box.innerHTML = '';
        paintDeleted(msgId);
      };

      const deleteMsg = async (msgId, forEveryone) => {
        if (!msgId) return;
        try {
          await DB.deleteMessage(msgId, forEveryone);
          if (forEveryone) {
            markDeleted(msgId);
            if (chatCh) DB.sendChatEvent(chatCh, 'delete', { from: me, id: msgId });
          } else {
            const row = list.querySelector('.msg-row[data-msg="' + msgId + '"]');
            if (row) row.remove();
            shown = shown.filter((x) => x.id !== msgId);
          }
        } catch (e) {
          const p = app.querySelector('#send-err');
          if (p) p.textContent = 'الرسالة ماحذفتش. جرب تاني.';
        }
      };

      const sheet = msgSheet();
      const openMsgMenu = (b) => {
        const id = b.getAttribute('data-id');
        const m = shown.find((x) => x.id === id) || {};
        sheet.dataset.msg = id;
        const allBtn = sheet.querySelector('[data-act="all"]');
        if (allBtn) allBtn.hidden = !m.mine;
        sheet.hidden = false;
        picker.hidden = true;
      };
      sheet.onclick = (e) => {
        const em = e.target.closest('button[data-emoji]');
        if (em) {
          const id = sheet.dataset.msg;
          sheet.hidden = true;
          react(id, em.getAttribute('data-emoji'));
          return;
        }
        const act = e.target.closest('button[data-act]');
        if (!act) return;
        const kind = act.getAttribute('data-act');
        const id = sheet.dataset.msg;
        sheet.hidden = true;
        if (kind === 'cancel' || !id) return;
        deleteMsg(id, kind === 'all');
      };

      const react = async (msgId, emoji) => {
        if (!msgId || !emoji) return;
        const cur = mineOn(msgId);
        const off = !!(cur && cur.emoji === emoji);
        try {
          if (off) await DB.clearReaction(msgId);
          else await DB.setReaction(msgId, emoji);
          setLocal(msgId, me, off ? '' : emoji);
          if (chatCh) DB.sendChatEvent(chatCh, 'react', { from: me, id: msgId, emoji: off ? '' : emoji });
        } catch (e) {
          const p = app.querySelector('#send-err');
          if (p) p.textContent = 'الريأكشن ماحصلش. جرب تاني.';
        }
      };

      // ضغطة طويلة على الموبايل
      let pressT = null;
      list.addEventListener(
        'touchstart',
        (e) => {
          const b = e.target.closest ? e.target.closest('.bubble') : null;
          if (!b) return;
          const t = e.touches && e.touches[0];
          const x0 = t ? t.clientX : 0;
          const y0 = t ? t.clientY : 0;
          let moved = false;
          clearTimeout(pressT);
          pressT = setTimeout(() => {
            if (!moved) openMsgMenu(b);
          }, 420);
          const mv = (ev) => {
            const p = ev.touches && ev.touches[0];
            if (!p) return;
            if (Math.abs(p.clientX - x0) > 10 || Math.abs(p.clientY - y0) > 10) {
              moved = true;
              clearTimeout(pressT);
            }
          };
          const end = () => {
            clearTimeout(pressT);
            list.removeEventListener('touchmove', mv);
            list.removeEventListener('touchend', end);
          };
          list.addEventListener('touchmove', mv, { passive: true });
          list.addEventListener('touchend', end, { passive: true });
        },
        { passive: true }
      );

      // هوفر على الديسكتوب
      list.addEventListener('mouseover', (e) => {
        const b = e.target.closest ? e.target.closest('.bubble') : null;
        if (!b) return;
        clearTimeout(pickerHideT);
        showReactPicker(b);
      });
      list.addEventListener('mouseout', (e) => {
        if (e.target.closest && e.target.closest('.bubble')) {
          clearTimeout(pickerHideT);
          pickerHideT = setTimeout(() => {
            picker.hidden = true;
          }, 350);
        }
      });
      picker.onmouseenter = () => clearTimeout(pickerHideT);
      picker.onmouseleave = () => {
        picker.hidden = true;
      };
      picker.onclick = (e) => {
        const btn = e.target.closest('button[data-emoji]');
        if (!btn) return;
        const id = picker.dataset.msg;
        picker.hidden = true;
        react(id, btn.getAttribute('data-emoji'));
      };
      list.addEventListener('click', (e) => {
        const chip = e.target.closest ? e.target.closest('.react-chip') : null;
        if (!chip) return;
        const row = chip.closest('.msg-row');
        if (!row) return;
        react(row.getAttribute('data-msg'), chip.getAttribute('data-emoji'));
      });
      list.addEventListener('contextmenu', (e) => {
        const b = e.target.closest ? e.target.closest('.bubble') : null;
        if (!b) return;
        e.preventDefault();
        openMsgMenu(b);
      });
      list.addEventListener('scroll', () => {
        picker.hidden = true;
      }, { passive: true });
      paintAllReacts();

      // مؤشر الكتابة: بنغيّر نص عنصر واحد بس، مش بنلمس الشات ولا خانة الكتابة
      const showTyping = (on) => {
        if (!typingEl) return;
        if (!on) {
          clearTimeout(hideTimer);
          typingEl.hidden = true;
          return;
        }
        typingEl.hidden = false;
        clearTimeout(hideTimer);
        hideTimer = setTimeout(() => {
          typingEl.hidden = true;
        }, 3500);
      };

      // علامة "اتقريت" بتتغيّر في مكانها على الرسالة، من غير إعادة رسم
      const syncDeleted = (msgs) => {
        msgs.forEach((m) => {
          if (m.deleted) paintDeleted(m.id);
        });
      };

      const syncTicks = (msgs) => {
        msgs.forEach((m) => {
          if (!m.mine) return;
          const el = list.querySelector('[data-id="' + m.id + '"] .tick');
          if (!el) return;
          const want = m.seen ? '1' : '0';
          if (el.getAttribute('data-tick') !== want) {
            el.setAttribute('data-tick', want);
            el.textContent = m.seen ? '✓✓' : '✓';
          }
        });
      };

      // بنعلّم إننا شوفنا رسايل الطرف التاني (وبنبلّغه بالقراءة لو الريالتايم شغال)
      const markSeen = () => {
        if (!chat.messages) return;
        const now = Date.now();
        if (now - lastSeenSent < 1200) return;
        lastSeenSent = now;
        Promise.resolve(DB.markSeen ? DB.markSeen(chat.id) : null)
          .then(() => {
            if (chatCh) DB.sendChatEvent(chatCh, 'read', { from: me });
          })
          .catch(() => {});
      };

      const apply = (msgs) => {
        const lastShown = shown.length ? shown[shown.length - 1].id : null;
        const lastNew = msgs.length ? msgs[msgs.length - 1].id : null;
        if (msgs.length === shown.length && lastNew === lastShown) {
          syncTicks(msgs);
          syncDeleted(msgs);
          return;
        }
        const grew = shown.length > 0 && msgs.length > shown.length && msgs[shown.length - 1].id === lastShown;
        if (!grew) {
          const stick = nearBottom();
          list.innerHTML = paint(msgs);
          shown = msgs.slice();
          paintAllReacts();
          if (stick) scrollDown();
          syncTicks(msgs);
          syncDeleted(msgs);
          if (msgs.some((m) => !m.mine && !m.seen)) markSeen();
          return;
        }
        const stick = nearBottom();
        const added = msgs.slice(shown.length);
        added.forEach((m) => list.insertAdjacentHTML('beforeend', bubble(m)));
        shown = msgs.slice();
        paintAllReacts();
        if (stick) scrollDown();
        syncTicks(msgs);
        syncDeleted(msgs);
        if (added.some((m) => !m.mine && !m.seen)) markSeen();
      };

      const ch = DB.openChatChannel ? DB.openChatChannel(chat.id, (kind, payload) => {
        if (kind === 'typing') {
          if (!payload || payload.from === me) return;
          showTyping(!payload.stop);
        } else if (kind === 'read') {
          list.querySelectorAll('.tick[data-tick="0"]').forEach((el) => {
            el.setAttribute('data-tick', '1');
            el.textContent = '✓✓';
          });
        } else if (kind === 'react') {
          if (!payload || !payload.id || payload.from === me) return;
          setLocal(payload.id, payload.from, payload.emoji || '');
        } else if (kind === 'delete') {
          if (!payload || !payload.id || payload.from === me) return;
          markDeleted(payload.id);
        }
      }) : null;
      chatCh = ch;

      if (chat.messages.some((m) => !m.mine && !m.seen)) markSeen();

      // تنبيه هادي مرة واحدة، وبس لو هو مستخدم فعلي (بعت قبل كده)
      try {
        if (pushAvailable() && Notification.permission === 'default' && !localStorage.getItem('qareeb_push_asked') && chat.messages.some((m) => m.mine)) {
          const form = app.querySelector('#c');
          const nudge = document.createElement('div');
          nudge.className = 'push-nudge';
          nudge.innerHTML = '<span>فعّل الإشعارات عشان تعرف لو حد رد عليك</span><button type="button" class="btn btn-secondary btn-sm" id="push-on">فعّلها</button><button type="button" class="btn-icon" id="push-x" aria-label="قفل">✕</button>';
          form.parentNode.insertBefore(nudge, form);
          nudge.querySelector('#push-x').addEventListener('click', () => {
            localStorage.setItem('qareeb_push_asked', '1');
            nudge.remove();
          });
          nudge.querySelector('#push-on').addEventListener('click', async () => {
            const r = await enablePush();
            localStorage.setItem('qareeb_push_asked', '1');
            nudge.remove();
            if (r !== 'ok') showErr(form, 'الإشعارات مش متفعلة. جرّب من حسابي.');
          });
        }
      } catch (e) {}

      input.addEventListener('input', () => {
        const now = Date.now();
        if (now - lastTypingSent < 1500) return;
        lastTypingSent = now;
        if (chatCh) DB.sendChatEvent(chatCh, 'typing', { from: me });
      });
      input.addEventListener('blur', () => {
        if (chatCh) DB.sendChatEvent(chatCh, 'typing', { from: me, stop: true });
      });

      app.querySelector('#c').addEventListener('submit', async (e) => {
        e.preventDefault();
        const text = input.value.trim();
        if (!text || busy) return;
        busy = true;
        const wasFocused = document.activeElement === input;
        try {
          const sent = await DB.sendMessage(chat.id, text);
          input.value = '';
          autoGrow();
          const msg = sent || { id: 'local-' + Date.now(), text, mine: true, createdAt: new Date().toISOString(), seen: false };
          apply(shown.concat([msg]));
          scrollDown();
          if (chatCh) DB.sendChatEvent(chatCh, 'typing', { from: me, stop: true });
          notifyPeer(chat.id, 'message');
          const p = app.querySelector('#send-err');
          if (p) p.textContent = '';
        } catch (ex) {
          const p = app.querySelector('#send-err');
          if (p) p.textContent = 'الرسالة مابعتتش. جرب تاني.';
        } finally {
          busy = false;
          if (wasFocused) {
            try {
              input.focus({ preventScroll: true });
            } catch (e2) {
              input.focus();
            }
          }
        }
      });

      // مفيش render() هنا: بنضيف الجديد في القايمة بس، فمفيش فقدان تركيز ولا قفزة سكرول.
      startPoll(async () => {
        if (document.hidden) return;
        try {
          const fresh = await DB.getChat(chat.id);
          if (fresh) {
            apply(fresh.messages);
            if (fresh.reactions) {
              reactions = fresh.reactions.slice();
              paintAllReacts();
            }
          }
        } catch (ex) {}
      }, 5000);
    },
  };
}

/* ---------- حسابي ---------- */

async function viewProfile(user) {
  const dark = isDark();
  return {
    html: `<div class="screen"><div class="wrap">
      <div class="appbar">${brand()}<div class="grow"><h1 style="font-size:24px">حسابي</h1></div>${demoBadge()}</div>
      <div class="card" style="text-align:center;padding:24px">
        <div class="avatar-wrap" style="margin:0 auto 12px">
          ${avatarHtml(user.name, user.avatar, 'lg')}
          <button type="button" class="avatar-badge" id="avatar-btn" aria-label="غيّر الصورة">${svg('camera')}</button>
        </div>
        <h2>${esc(user.name)}</h2>
        ${user.avatar ? `<button type="button" class="btn btn-ghost btn-sm" id="avatar-del">شيل الصورة</button>` : ''}
        <p class="muted">${esc(user.year)} · ${esc(CONFIG.faculty)}</p>
        <div class="row" style="justify-content:center;margin-top:10px">
          <span class="chip soft">${svg(reasonOf(user.reason).icon)} ${esc(reasonOf(user.reason).label)}</span>
        </div>
        <div class="chips" style="justify-content:center;margin-top:12px">
          ${(user.interests || []).map((i) => `<span class="chip soft">${esc(i)}</span>`).join('')}
        </div>
      </div>

      ${
        user.isAdmin
          ? `<div class="section-title"><h3>طلبات التسجيل</h3></div>
      <div class="list" id="admin-requests-slot"><div class="list-row"><div class="grow"><div class="muted">بتتحمّل…</div></div></div></div>
      <div class="section-title"><h3>المستخدمين</h3></div>
      <div class="list" id="admin-users-slot"><div class="list-row"><div class="grow"><div class="muted">بتتحمّل…</div></div></div></div>
      <details class="admin-removed"><summary>المشالين من التطبيق</summary>
        <div class="list" id="admin-removed-slot"><div class="list-row"><div class="grow"><div class="muted">بتتحمّل…</div></div></div></div>
      </details>
      <div class="section-title"><h3>البلاغات</h3></div>
      <div class="list" id="admin-reports-slot"><div class="list-row"><div class="grow"><div class="muted">بتتحمّل…</div></div></div></div>`
          : ''
      }

      <div class="section-title"><h3>المحظورين</h3></div>
      <div class="list" id="blocked-slot"><div class="list-row"><div class="grow"><div class="muted">بتتحمّل…</div></div></div></div>

      <div class="section-title"><h3>الإعدادات</h3></div>
      <div class="list">
        <div class="list-row">
          <div class="grow"><div style="font-weight:600">ظاهر في اكتشف</div><div class="muted">لو قفلته، مش هتظهر لحد</div></div>
          <label class="switch"><input type="checkbox" id="visible" ${user.visible !== false ? 'checked' : ''} /><span></span></label>
        </div>
        <div class="list-row">
          <div class="grow"><div style="font-weight:600">الوضع الليلي</div><div class="muted">مريح للعين بالليل</div></div>
          <label class="switch"><input type="checkbox" id="theme" ${dark ? 'checked' : ''} /><span></span></label>
        </div>
        <div class="list-row">
          <div class="grow"><div style="font-weight:600">نطاق التطبيق</div><div class="muted">${esc(CONFIG.faculty)}</div></div>
        </div>
        ${
          installAvailable()
            ? `<div class="list-row">
          <div class="grow"><div style="font-weight:600">ثبّت قريب على جهازك</div><div class="muted" id="install-note">${esc(installHint())}</div></div>
          <button class="btn btn-secondary btn-sm" type="button" id="install-btn">ثبّت</button>
        </div>`
            : ''
        }
        <div class="list-row">
          <div class="grow"><div style="font-weight:600">الإشعارات</div><div class="muted" id="push-note">${esc(pushNoteText())}</div></div>
          <button class="btn btn-secondary btn-sm" type="button" id="push-btn">${esc(pushBtnText())}</button>
        </div>
      </div>

      <div class="section-title"><h3>تعديل</h3></div>
      <form class="form" id="f">
        <div class="field"><label>الاسم</label><input id="name" value="${esc(user.name)}" /></div>
        <div class="field"><label>السنة</label><div class="chips" id="years">
          ${CONFIG.years.map((y) => `<button type="button" class="chip ${user.year === y ? 'on' : ''}" data-year="${esc(y)}">${esc(y)}</button>`).join('')}
        </div></div>
        <div class="field"><label>سببك</label><div class="chips" id="reasons">
          ${CONFIG.reasons.map((r) => `<button type="button" class="chip ${user.reason === r.id ? 'on' : ''}" data-reason="${r.id}">${esc(r.label)}</button>`).join('')}
        </div></div>
        <div class="field"><label>اهتماماتك</label><div class="chips" id="ints">${chips(CONFIG.interests, user.interests || [], 'interest', CHIPS_VISIBLE)}</div></div>
        <button class="btn btn-primary" type="submit">احفظ</button>
        <p class="muted" id="save-note" style="text-align:center;min-height:18px"></p>
      </form>
      <button class="btn btn-ghost" id="out" style="margin-top:12px;color:var(--error)">تسجيل الخروج</button>
      <button class="btn btn-ghost" id="del-account" style="margin-top:4px;color:var(--error);opacity:.85">حذف حساب</button>
      <div class="credit">${brand('sm')}<span dir="ltr" lang="en">Built by Ahmed Rabea</span></div>
      ${tabbar('profile', {})}
    </div></div>`,
    mount() {
      let year = user.year;
      let reason = user.reason;
      let interests = [...(user.interests || [])];
      bindMoreChips(app);
      const avatarBtn = app.querySelector('#avatar-btn');
      if (avatarBtn) {
        const picker = document.createElement('input');
        picker.type = 'file';
        picker.accept = 'image/*';
        picker.style.display = 'none';
        document.body.appendChild(picker);
        picker.addEventListener('change', async () => {
          const f = picker.files && picker.files[0];
          if (!f) return;
          if (!/^image\//.test(f.type)) return toast('اختار صورة بس (JPG أو PNG).');
          if (f.size > 12 * 1024 * 1024) return toast('الصورة كبيرة أوي. جرب صورة أصغر من ١٢ ميجا.');
          toast('بنجهّز الصورة…');
          try {
            const blob = await shrinkImage(f);
            const cropped = await openCropper(blob, { ratio: 1, round: true, outW: 512 });
            if (!cropped) return;
            await DB.uploadAvatar(cropped);
            toast('الصورة اتغيرت');
            render();
          } catch (e) {
            toast(/image|decode|bitmap|source|unsupported/i.test(String((e && e.message) || '')) ? 'المتصفح مش عارف يفتح الصورة دي. جرب JPG أو PNG.' : 'الصورة ماترفعتش. جرب تاني.');
          } finally {
            picker.value = '';
          }
        });
        avatarBtn.addEventListener('click', () => picker.click());
      }
      const avatarDel = app.querySelector('#avatar-del');
      if (avatarDel)
        avatarDel.addEventListener('click', async () => {
          avatarDel.disabled = true;
          try {
            await DB.removeAvatar();
            toast('الصورة اتشالت');
            render();
          } catch (e) {
            avatarDel.disabled = false;
            toast('مش قادرين نشيل الصورة. جرب تاني.');
          }
        });
      if (user.isAdmin) loadAdminPanels(app);
      (async () => {
        const slot = app.querySelector('#blocked-slot');
        if (!slot) return;
        try {
          const list = await DB.listBlocked();
          if (!list.length) {
            slot.innerHTML = `<div class="list-row"><div class="grow"><div class="muted">مفيش حد محظور</div></div></div>`;
            return;
          }
          slot.innerHTML = list
            .map(
              (p) => `<div class="list-row"><div class="avatar sm">${esc(initial(p.name))}</div>
              <div class="grow"><div style="font-weight:600">${esc(p.name)}</div><div class="muted">${esc(p.year || '')}</div></div>
              <button class="btn btn-secondary btn-sm" data-unblock="${esc(p.id)}">إلغاء الحظر</button></div>`
            )
            .join('');
          slot.querySelectorAll('[data-unblock]').forEach((b) =>
            b.addEventListener('click', async () => {
              b.disabled = true;
              try {
                await DB.unblock(b.getAttribute('data-unblock'));
                render();
              } catch (e) {
                b.disabled = false;
                showErr(slot, 'مش قادرين نلغي الحظر. جرب تاني.');
              }
            })
          );
        } catch (e) {
          slot.innerHTML = '';
        }
      })();
      app.querySelectorAll('[data-year]').forEach((b) =>
        b.addEventListener('click', () => {
          year = b.getAttribute('data-year');
          app.querySelectorAll('[data-year]').forEach((x) => x.classList.remove('on'));
          b.classList.add('on');
        })
      );
      app.querySelectorAll('[data-reason]').forEach((b) =>
        b.addEventListener('click', () => {
          reason = b.getAttribute('data-reason');
          app.querySelectorAll('[data-reason]').forEach((x) => x.classList.remove('on'));
          b.classList.add('on');
        })
      );
      app.querySelectorAll('[data-interest]').forEach((b) =>
        b.addEventListener('click', () => {
          const v = b.getAttribute('data-interest');
          const i = interests.indexOf(v);
          if (i >= 0) {
            interests.splice(i, 1);
            b.classList.remove('on');
          } else if (interests.length < 4) {
            interests.push(v);
            b.classList.add('on');
          }
        })
      );
      app.querySelector('#theme').addEventListener('change', (e) => setTheme(e.target.checked));
      const installBtn = app.querySelector('#install-btn');
      if (installBtn) {
        installBtn.addEventListener('click', async () => {
          installBtn.disabled = true;
          const r = await doInstall();
          installBtn.disabled = false;
          const note = app.querySelector('#install-note');
          if (r === 'accepted') {
            localStorage.setItem('qareeb_install_asked', '1');
            installBtn.textContent = 'اتثبتت';
            if (note) note.textContent = 'التطبيق بقى على شاشتك الرئيسية';
          } else if (r === 'dismissed') {
            installBtn.textContent = 'ثبّت';
          } else if (note) {
            note.textContent = installHint();
          }
        });
      }
      const pushBtn = app.querySelector('#push-btn');
      if (pushBtn) {
        pushBtn.addEventListener('click', async () => {
          pushBtn.disabled = true;
          const r = await enablePush();
          pushBtn.disabled = false;
          const note = app.querySelector('#push-note');
          // الرسالة بتتحدد من حالة الإذن نفسها: لو المستخدم قفل الرسالة من غير ما يوافق،
          // الإذن بيفضل "لسه ماسألناش" ومش صح نقوله إنها مقفولة من إعدادات المتصفح.
          if (note) {
            if (r === 'ok') note.textContent = 'مفعّلة على الجهاز ده';
            else if (typeof Notification !== 'undefined' && Notification.permission === 'denied') note.textContent = 'مقفولة من إعدادات المتصفح';
            else if (r === 'denied') note.textContent = 'محتاج توافق على الإشعارات عشان تشتغل';
            else note.textContent = pushNoteText();
          }
          pushBtn.textContent = r === 'ok' ? 'مفعّلة' : 'فعّل';
        });
      }
      app.querySelector('#visible').addEventListener('change', async (e) => {
        const sw = e.target;
        const want = sw.checked;
        if (sw.dataset.saving === '1') return;
        sw.dataset.saving = '1';
        sw.disabled = true;
        try {
          await DB.updateProfile({ visible: want });
          render();
        } catch (ex) {
          sw.checked = !want;
          sw.disabled = false;
          sw.dataset.saving = '0';
          showErr(e.target.closest('.list-row'), 'مش قادرين نغيّر ده دلوقتي. جرب تاني.');
        }
      });
      app.querySelector('#f').addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = e.target.querySelector('button[type=submit]');
        const note = app.querySelector('#save-note');
        btn.disabled = true;
        if (note) note.textContent = 'بيتحفظ…';
        try {
          await DB.updateProfile({ name: app.querySelector('#name').value.trim() || user.name, year, reason, interests });
          if (note) note.textContent = 'اتحفظ ✓';
          btn.disabled = false;
          setTimeout(render, 800);
        } catch (ex) {
          btn.disabled = false;
          if (note) { note.textContent = 'مش قادرين نحفظ دلوقتي. جرب تاني.'; note.className = 'error-text'; }
        }
      });
      const delAcc = app.querySelector('#del-account');
      if (delAcc)
        delAcc.addEventListener('click', () => {
          confirmDialog({
            title: 'حذف حسابك',
            body: 'ده هيمسح نهائي ومش هينفع نرجّعه:\n• البروفايل بتاعك\n• الاستوريز بتاعتك\n• كل رسايلك وكل الشاتس اللي بينك وبين أي حد\n• الحظر والبلاغات\n• اشتراكات الإشعارات\n• حساب الدخول نفسه',
            okLabel: 'احذف حسابي',
            errText: 'الحساب متمسحش. جرب تاني.',
            onOk: async () => {
              await DB.deleteMyAccount();
              try {
                await DB.signOut();
              } catch (e) {}
              clearScreenCaches();
              go('#/login');
            },
          });
        });
      app.querySelector('#out').addEventListener('click', async () => {
        await DB.signOut();
            clearScreenCaches();
        go('#/onboarding/1');
      });
    },
  };
}

/* ---------- شوف إيميلك ---------- */

async function viewCheckEmail() {
  const q = (location.hash.split('?')[1] || '');
  const email = decodeURIComponent((q.match(/email=([^&]*)/) || [, ''])[1] || '');
  const mailIcon = `<svg class="ic ic-lg" viewBox="0 0 24 24" style="stroke:var(--primary)"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></svg>`;
  return {
    html: `<div class="screen"><div class="wrap narrow">
      <div class="appbar"><a class="btn-icon" href="#/onboarding/1">${svg('back')}</a><div class="grow"><h1 style="font-size:20px">شوف إيميلك</h1></div></div>
      <div class="card" style="text-align:center;padding:24px">
        <div class="avatar lg" style="margin:0 auto 12px">${mailIcon}</div>
        <h2>بعتنالك لينك تأكيد</h2>
        <p class="muted">افتح الإيميل اللي بعتناه على <span dir="ltr" style="font-weight:600">${esc(email)}</span> واضغط على لينك التأكيد، وبعدين ارجع هنا.</p>
        <p class="muted" style="margin-top:8px">مش لاقيه؟ بص في الـSpam.</p>
      </div>
      <div class="stack" style="margin-top:16px">
        <button class="btn btn-primary" id="check">أنا أكدت، جرب تاني</button>
        <button class="btn btn-ghost" id="resend">ابعتهولي تاني</button>
      </div>
      <p class="error-text" id="err"></p>
    </div></div>`,
    mount() {
      const err = app.querySelector('#err');
      app.querySelector('#check').addEventListener('click', async () => {
        err.textContent = '';
        if (await DB.hasSession()) return go('#/discover');
        err.textContent = 'لسه موصلناش تأكيد. افتح اللينك اللي في الإيميل وجرب تاني.';
      });
      app.querySelector('#resend').addEventListener('click', async () => {
        err.textContent = '';
        try {
          await DB.resendConfirmation(email);
          err.style.color = 'var(--primary)';
          err.textContent = 'بعتناه تاني. بص في الإيميل (وفي الـSpam).';
        } catch (ex) {
          err.style.color = '';
          err.textContent = ex.message || 'مش قادرين نبعت تاني دلوقتي، جرب بعد شوية.';
        }
      });
    },
  };
}

/* ============================ الراوتر ============================ */

const routes = [
  { re: /^#\/$/, auth: false, view: viewOnboarding },
  { re: /^#\/onboarding\/([1-3])$/, auth: false, view: viewOnboarding },
  { re: /^#\/signup$/, auth: false, view: viewSignup },
  { re: /^#\/login(\?.*)?$/, auth: false, view: viewLogin },
  { re: /^#\/reset$/, auth: false, view: viewReset },
  { re: /^#\/check-email/, auth: false, view: viewCheckEmail },
  { re: /^#\/discover$/, auth: true, view: viewDiscover },
  { re: /^#\/connections$/, auth: true, view: viewConnections },
  { re: /^#\/messages$/, auth: true, view: viewMessages },
  { re: /^#\/profile$/, auth: true, view: viewProfile },
  { re: /^#\/chat\/([^/]+)$/, auth: true, view: viewChat },
];

/* ---------- رجوع من لينك التأكيد ---------- */
// Supabase بيرجع التوكن في الهاش (#access_token=...)، أو بيرجع خطأ لو اللينك اتستخدم قبل كده.
const AUTH_HASH = /(access_token|refresh_token|error_description|error_code)=/;
const isAuthHash = () => AUTH_HASH.test(location.hash);

async function finishAuthLink() {
  const failed = !/access_token=/.test(location.hash) && /error/.test(location.hash);
  const shell = (msg) =>
    `<div class="screen"><div class="wrap narrow" style="text-align:center;padding:80px 0"><p class="muted">${esc(msg)}</p></div></div>`;

  if (failed) {
    // اللينك بيتستخدم مرة واحدة وبعدها بيبقى منتهي — بنوديه لتسجيل الدخول برسالة واضحة.
    history.replaceState(null, '', location.pathname + location.search);
    return go('#/login?note=expired');
  }

  const wasRecovery = /type=recovery/.test(location.hash);
  app.innerHTML = shell('بنتأكد من حسابك…');
  let user = null;
  for (let i = 0; i < 24 && !user; i++) {
    await new Promise((r) => setTimeout(r, 250));
    try {
      user = await DB.currentUser();
    } catch (e) {}
  }
  history.replaceState(null, '', location.pathname + location.search);
  if (user) return go(wasRecovery ? '#/reset' : '#/discover');
  return go('#/login?note=nosession');
}

/* ---------- لينك الاسترجاع اللي بيدخل على موقعنا نفسه ---------- */
// اللينك بيبقى ?t=<token_hash>&type=recovery على الدومين بتاعنا، فمفيش حاجة بتستهلكه
// غير لما المتصفح بتاعه هو اللي يفتح الصفحة ويشغل الجافاسكريبت.
async function startAuthFromQuery() {
  const q = new URLSearchParams(location.search);
  const t = q.get('t');
  if (!t) return false;
  history.replaceState(null, '', location.pathname + location.hash);
  app.innerHTML = `<div class="screen"><div class="wrap narrow" style="text-align:center;padding:80px 0"><p class="muted">بنتأكد من اللينك…</p></div></div>`;
  try {
    await DB.verifyRecovery(t);
    return go('#/reset'), true;
  } catch (e) {
    return go('#/login?note=expired'), true;
  }
}

function urlB64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

let deferredInstall = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e;
});
window.addEventListener('appinstalled', () => {
  deferredInstall = null;
  localStorage.setItem('qareeb_install_asked', '1');
});

function installAvailable() {
  return !isStandalone();
}

function installHint() {
  if (isIOS()) return 'على الآيفون: زر المشاركة ← «إضافة إلى الشاشة الرئيسية»';
  return 'من قائمة المتصفح (⋮) اختار «تثبيت التطبيق»';
}

async function doInstall() {
  if (!installAvailable()) return 'installed';
  if (deferredInstall && deferredInstall.prompt) {
    try {
      deferredInstall.prompt();
      const res = await deferredInstall.userChoice;
      deferredInstall = null;
      return res && res.outcome === 'accepted' ? 'accepted' : 'dismissed';
    } catch (e) {
      return 'error';
    }
  }
  return isIOS() ? 'ios' : 'manual';
}

function pushAvailable() {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

function isStandalone() {
  return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
}

function isIOS() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function pushNoteText() {
  if (!pushAvailable()) {
    return isIOS() ? 'على الآيفون: زر المشاركة ← «إضافة إلى الشاشة الرئيسية»، وبعدها فعّلها من هنا' : 'المتصفح ده مش بيدعم الإشعارات';
  }
  if (Notification.permission === 'granted') return 'مفعّلة على الجهاز ده';
  if (Notification.permission === 'denied') return 'مقفولة من إعدادات المتصفح';
  return 'عشان تعرف لو حد رد عليك وانت بره التطبيق';
}

function pushBtnText() {
  if (!pushAvailable()) return 'إزاي؟';
  return Notification.permission === 'granted' ? 'مفعّلة' : 'فعّل';
}

// بنطلب الإذن بس لما المستخدم يدوس، وعمرنا ما بنكسر الشات لو فشلت
async function enablePush() {
  if (!pushAvailable()) return isIOS() ? 'ios' : 'unsupported';
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return 'denied';
    const reg = await navigator.serviceWorker.register('./sw.js');
    await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(CONFIG.vapidPublicKey) });
    }
    const j = sub.toJSON();
    await DB.savePushSub({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth });
    return 'ok';
  } catch (e) {
    return 'error';
  }
}

// بنبلّغ سيرفر الإشعارات بعد الإرسال. لو فشل، مفيش أي أثر على الشات.
async function notifyPeer(waveId, kind) {
  try {
    if (!DB.sessionToken) return;
    const token = await DB.sessionToken();
    if (!token) return;
    fetch('/api/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ waveId: waveId, kind: kind }),
      keepalive: true,
    }).catch(() => {});
  } catch (e) {}
}

function accountStateHtml(user) {
  const rejected = user.status === 'rejected';
  const title = rejected ? 'طلبك اترفض' : 'حسابك مستني موافقة';
  const body = rejected
    ? 'معلش، طلب الانضمام بتاعك اترفض. لو في حاجة حصلت بالغلط كلمنا.'
    : 'وصلنا طلبك وهو دلوقتي عند الإدارة. أول ما يتم القبول هتقدر تدخل وتشوف الناس اللي حواليك.';
  return `<div class="screen"><div class="wrap">
    <div class="appbar">${brand()}<div class="grow"><h1 style="font-size:24px">${esc(title)}</h1></div></div>
    <div class="card" style="text-align:center;padding:26px">
      <div class="avatar-wrap" style="margin:0 auto 14px">${avatarHtml(user.name, user.avatar, 'lg')}</div>
      <h2 style="margin-bottom:6px">${esc(user.name || '')}</h2>
      <p class="muted" dir="ltr" style="margin-bottom:14px">${esc(user.email || '')}</p>
      <p style="line-height:1.7">${esc(body)}</p>
    </div>
    <button class="btn btn-ghost" id="state-out" style="margin-top:14px">تسجيل الخروج</button>
    <div class="credit">${brand('sm')}<span dir="ltr" lang="en">Built by Ahmed Rabea</span></div>
  </div></div>`;
}

async function render() {
  if (poll) {
    clearInterval(poll);
    poll = null;
  }
  if (presenceTimer) {
    clearInterval(presenceTimer);
    presenceTimer = null;
  }
  if (pollTab) {
    clearInterval(pollTab);
    pollTab = null;
  }
  if (chatCh) {
    DB.closeChatChannel(chatCh);
    chatCh = null;
  }
  if (await startAuthFromQuery()) return;
  if (isAuthHash()) return finishAuthLink();
  let user = null;
  try {
    user = await DB.currentUser();
  } catch (e) {
    console.error(e);
  }

  if (user && user.status === 'approved') startPresence();

  if (user && user.status && user.status !== 'approved') {
    app.innerHTML = accountStateHtml(user);
    const b = app.querySelector('#state-out');
    if (b)
      b.addEventListener('click', async () => {
        await DB.signOut();
        go('#/login');
      });
    return;
  }

  const hash = location.hash || '#/';
  const route = routes.find((r) => r.re.test(hash)) || routes[0];
  const match = hash.match(route.re) || [];

  if (route.auth && !user) {
    if (DB.isDemo) user = await DB.demoSignIn();
    else return go('#/onboarding/1');
  }

  const chatId = /^#\/chat\//.test(hash) ? hash.replace(/^#\/chat\//, '').split('?')[0] : null;
  if (chatId) app.innerHTML = chatCache.id === chatId && chatCache.html ? chatCache.html : chatSkeleton();
  // أي شاشة بترمي خطأ (نت بطيء أو مشكلة في البيانات) لازم تقول للمستخدم وتديه زر يحاول تاني،
  // بدل ما يفضل واقف على شاشة فاضية
  let out = null;
  let failed = false;
  try {
    out = await route.view(user, match);
  } catch (e) {
    failed = true;
    console.error(e);
    out = {
      html: `<div class="screen"><div class="wrap"><div class="appbar">${brand()}<div class="grow"><h1 style="font-size:24px">حصلت مشكلة</h1></div></div>${errorState(
        'مش قادرين نحمّل الصفحة دي دلوقتي. اتأكد من النت وجرب تاني.'
      )}${chatId ? `<a class="btn btn-ghost" href="#/messages" style="margin-top:8px">ارجع للرسايل</a>` : ''}</div></div>`,
      mount() {
        const r = app.querySelector('#retry');
        if (r) r.addEventListener('click', () => render());
      },
    };
  }
  const sameAsCache = !failed && !!(chatId && chatCache.id === chatId && chatCache.html === out.html);
  if (chatId && out.html && !failed) chatCache = { id: chatId, html: out.html };
  if (!sameAsCache) app.innerHTML = out.html;
  if (out.mount) out.mount();
  paintTabBadges();
  pollTab = setInterval(() => {
    if (!document.hidden) paintTabBadges();
  }, 12000);
}

window.addEventListener('hashchange', render);

// لو Supabase شال التوكن من اللينك قبل ما الشاشة تقرا الهاش، بنعرف من الحدث ده.
if (DB.onAuthChange) {
  DB.onAuthChange((event) => {
    if (event === 'PASSWORD_RECOVERY') {
      if (location.hash !== '#/reset') go('#/reset');
      return;
    }
    if (event === 'SIGNED_IN') {
      const h = location.hash;
      if (!h || h === '#' || h === '#/' || /^#\/onboarding/.test(h) || /^#\/login/.test(h)) go('#/discover');
      else render();
      return;
    }
    render();
  });
}

window.addEventListener('online', refreshOffline);

/* ===== تحديث تلقائي: لو فيه نسخة جديدة على السيرفر، الصفحة بتحدث نفسها ===== */
const BUILD_FILES = ['./app.js', './db.js', './styles.css'];
async function buildSignature() {
  const parts = [];
  for (const f of BUILD_FILES) {
    try {
      const r = await fetch(f, { method: 'HEAD', cache: 'no-store' });
      parts.push((r.headers.get('content-length') || '') + ':' + (r.headers.get('etag') || '') + ':' + (r.headers.get('last-modified') || ''));
    } catch (e) {
      parts.push('err');
    }
  }
  return parts.join('|');
}
let buildSig = null;
let reloadedOnce = false;
async function checkBuild() {
  if (document.hidden || reloadedOnce) return;
  if (/^#\/(signup|login|reset)/.test(location.hash)) return;
  const a = document.activeElement;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') && a.value && a.value.trim()) return;
  const sig = await buildSignature();
  if (!buildSig) { buildSig = sig; return; }
  if (sig !== buildSig) {
    reloadedOnce = true;
    location.reload();
  }
}
setTimeout(checkBuild, 4000);
setInterval(checkBuild, 120000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkBuild(); });
window.addEventListener('focus', checkBuild);

window.addEventListener('offline', refreshOffline);

// بنحسب الزيارة مرة واحدة كل ما الصفحة تفتح، مش كل شاشة.
try {
  localStorage.setItem('qareeb_visits', String(Number(localStorage.getItem('qareeb_visits') || '0') + 1));
} catch (e) {}

render();
