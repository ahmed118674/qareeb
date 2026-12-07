// طبقة البيانات: كل الكلام اللي بيتكلم مع التخزين بيتكتب هنا وبس.
// فيه نسختين:
//   1) نسخة تجريبية بتخزن على المتصفح (localStorage) — بتشتغل من غير أي حساب.
//   2) نسخة Supabase — بتشتغل لما تحط اللينك والمفتاح في config.js.
// الصفحات (app.js) بتكلم نفس الدوال، فمش بتفرق معاها أنهي نسخة شغالة.

import { CONFIG } from './config.js';

const STORE = 'qareeb.v1';
const SESSION = 'qareeb.session.v1';

export const DEMO = !CONFIG.supabase.url || !CONFIG.supabase.anonKey;

const now = () => new Date().toISOString();
const uid = (p) => `${p}-${Math.random().toString(36).slice(2, 9)}`;
const pub = (u) =>
  u ? { id: u.id, name: u.name, email: u.email, year: u.year, reason: u.reason, interests: u.interests || [], faculty: u.faculty, visible: u.visible !== false } : null;

// نسبة التوافق: نفس السبب + نفس السنة + اهتمامات مشتركة.
// مفيش ذكاء اصطناعي هنا، دي حسبة بسيطة وثابتة تقدر تشرحها لأي حد.
export function compatOf(me, other) {
  if (!me || !other) return 0;
  let score = 52;
  if (other.reason === me.reason) score += 14;
  if (other.year === me.year) score += 8;
  const shared = (other.interests || []).filter((i) => (me.interests || []).includes(i)).length;
  score += Math.min(shared, 3) * 8;
  return Math.min(97, score);
}

/* ==================== 1) الوضع التجريبي: البيانات على المتصفح ==================== */

function seedState() {
  const t = (m) => new Date(Date.now() - m * 60000).toISOString();
  const base = { password: '123456', faculty: CONFIG.facultyScope };
  const users = [
    { id: 'u-me', name: 'أحمد ربيع', email: 'ahmed@example.com', year: 'الفرقة الرابعة', reason: 'project',
      interests: ['Flutter', 'ذكاء اصطناعي', 'ستارت أب'], near: 'قريب جدًا', createdAt: t(600), ...base },
    { id: 'u-mariam', name: 'مريم عبد الرحمن', email: 'mariam@example.com', year: 'الفرقة التالتة', reason: 'project',
      interests: ['UI/UX', 'Web', 'ستارت أب'], near: 'قريب', createdAt: t(500), ...base },
    { id: 'u-youssef', name: 'يوسف شعبان', email: 'youssef@example.com', year: 'الفرقة الرابعة', reason: 'project',
      interests: ['Flutter', 'Data', 'مسابقات'], near: 'في نفس الكلية', createdAt: t(400), ...base },
    { id: 'u-nour', name: 'نور هشام', email: 'nour@example.com', year: 'الفرقة التانية', reason: 'project',
      interests: ['بايثون', 'ذكاء اصطناعي', 'قراءة'], near: 'قريب', createdAt: t(300), ...base },
    { id: 'u-karim', name: 'كريم فتحي', email: 'karim@example.com', year: 'الفرقة الرابعة', reason: 'project',
      interests: ['جافاسكريبت', 'Web', 'ستارت أب'], near: 'قريب جدًا', createdAt: t(200), ...base },
    { id: 'u-salma', name: 'سلمى منصور', email: 'salma@example.com', year: 'الفرقة الأولى', reason: 'study',
      interests: ['بايثون', 'قراءة'], near: 'في نفس الكلية', createdAt: t(150), ...base },
    { id: 'u-tarek', name: 'طارق عبد الله', email: 'tarek@example.com', year: 'الفرقة التالتة', reason: 'meet',
      interests: ['روبوتات', 'مسابقات'], near: 'قريب', createdAt: t(120), ...base },
  ];
  const waves = [
    { id: 'w-1', fromId: 'u-mariam', toId: 'u-me', status: 'pending', createdAt: t(90) },
    { id: 'w-2', fromId: 'u-me', toId: 'u-youssef', status: 'accepted', createdAt: t(80) },
    { id: 'w-3', fromId: 'u-me', toId: 'u-karim', status: 'pending', createdAt: t(30) },
  ];
  const messages = [
    { id: 'm-1', waveId: 'w-2', fromId: 'u-youssef', text: 'أهلاً أحمد، شفت إنك بتشتغل على تطبيقات موبايل؟', createdAt: t(60) },
    { id: 'm-2', waveId: 'w-2', fromId: 'u-me', text: 'أيوه، Flutter. وانت بتشتغل على إيه؟', createdAt: t(55) },
    { id: 'm-3', waveId: 'w-2', fromId: 'u-youssef', text: 'معايا فكرة تطبيق للمذاكرة وعايز حد يشتغل معايا عليه. نتقابل في الكلية بكرة؟', createdAt: t(50) },
  ];
  return { users, waves, messages };
}

const lsRead = () => {
  try {
    return JSON.parse(localStorage.getItem(STORE));
  } catch {
    return null;
  }
};
const lsWrite = (s) => localStorage.setItem(STORE, JSON.stringify(s));

function state() {
  let s = lsRead();
  if (!s) {
    s = seedState();
    lsWrite(s);
  }
  return s;
}
const sessionId = () => localStorage.getItem(SESSION);
const setSession = (id) => (id ? localStorage.setItem(SESSION, id) : localStorage.removeItem(SESSION));

function meOf(s) {
  const id = sessionId();
  const me = id ? s.users.find((u) => u.id === id) : null;
  if (!me) throw new Error('لازم تدخل الأول');
  return me;
}

const localApi = {
  isDemo: true,

  async currentUser() {
    const s = state();
    return pub(s.users.find((u) => u.id === sessionId()) || null);
  },

  async signUp({ name, email, password, year, reason, interests }) {
    const s = state();
    const mail = String(email || '').trim().toLowerCase();
    if (s.users.some((u) => u.email === mail)) throw new Error('الإيميل ده معمول بيه حساب قبل كده');
    const user = {
      id: uid('u'), name: String(name).trim(), email: mail, password, year, reason,
      interests: interests || [], near: 'في نفس الكلية', faculty: CONFIG.facultyScope, visible: true, createdAt: now(),
    };
    s.users.push(user);
    lsWrite(s);
    setSession(user.id);
    return { user: pub(user), session: { demo: true } };
  },

  async resendConfirmation() {
    // النسخة التجريبية مش بتبعت إيميلات
  },

  async hasSession() {
    return true;
  },

  async signIn({ email, password }) {
    const s = state();
    const mail = String(email || '').trim().toLowerCase();
    const user = s.users.find((u) => u.email === mail && u.password === password);
    if (!user) throw new Error('الإيميل أو كلمة السر مش مظبوطين');
    setSession(user.id);
    return pub(user);
  },

  async demoSignIn() {
    setSession('u-me');
    return pub(state().users.find((u) => u.id === 'u-me'));
  },

  async signOut() {
    setSession(null);
  },

  onAuthChange() {},

  async markOnboarded() {},

  async verifyRecovery() {
    throw new Error('لينك الاسترجاع بيشتغل على النسخة الحقيقية بس');
  },

  async resetPassword() {
    throw new Error('استرجاع كلمة السر بيشتغل على النسخة الحقيقية بس');
  },

  async updatePassword() {
    throw new Error('تغيير كلمة السر بيشتغل على النسخة الحقيقية بس');
  },

  async updateProfile({ name, year, reason, interests, visible }) {
    const s = state();
    const me = meOf(s);
    Object.assign(me, {
      name: name ?? me.name, year: year ?? me.year,
      reason: reason ?? me.reason, interests: interests ?? me.interests,
    });
    if (typeof visible === 'boolean') me.visible = visible;
    lsWrite(s);
    return pub(me);
  },

  async listDiscover() {
    const s = state();
    const me = meOf(s);
    return s.users
      .filter((u) => u.id !== me.id && u.faculty === me.faculty && u.reason === me.reason && u.visible !== false)
      .map((u) => {
        const w = s.waves.find((x) => (x.fromId === me.id && x.toId === u.id) || (x.fromId === u.id && x.toId === me.id));
        let link = 'none';
        if (w) {
          if (w.status === 'accepted') link = 'connected';
          else if (w.status === 'pending') link = w.fromId === me.id ? 'sent' : 'incoming';
          else if (w.status === 'declined') link = w.fromId === me.id ? 'declined' : 'none';
        }
        return { ...pub(u), near: u.near || 'في نفس الكلية', compat: compatOf(me, u), link, waveId: w ? w.id : null };
      })
      .sort((a, b) => b.compat - a.compat);
  },

  async listConnections() {
    const s = state();
    const me = meOf(s);
    const byId = (id) => pub(s.users.find((u) => u.id === id));
    const incoming = s.waves.filter((w) => w.toId === me.id && w.status === 'pending')
      .map((w) => ({ id: w.id, user: byId(w.fromId), createdAt: w.createdAt }));
    const outgoing = s.waves.filter((w) => w.fromId === me.id && w.status === 'pending')
      .map((w) => ({ id: w.id, user: byId(w.toId), createdAt: w.createdAt }));
    const connected = s.waves.filter((w) => w.status === 'accepted' && (w.fromId === me.id || w.toId === me.id))
      .map((w) => ({ id: w.id, user: byId(w.fromId === me.id ? w.toId : w.fromId), createdAt: w.createdAt }));
    return { incoming, outgoing, connected };
  },

  async listChats() {
    const s = state();
    const me = meOf(s);
    const byId = (id) => pub(s.users.find((u) => u.id === id));
    return s.waves
      .filter((w) => w.status === 'accepted' && (w.fromId === me.id || w.toId === me.id))
      .map((w) => {
        const msgs = s.messages.filter((m) => m.waveId === w.id);
        const last = msgs[msgs.length - 1];
        return {
          id: w.id, user: byId(w.fromId === me.id ? w.toId : w.fromId),
          lastMessage: last ? last.text : '', lastAt: last ? last.createdAt : w.createdAt,
          unread: msgs.filter((m) => m.fromId !== me.id && !m.seen).length,
        };
      })
      .sort((a, b) => new Date(b.lastAt) - new Date(a.lastAt));
  },

  async blocks() {
    return [];
  },

  async uploadAvatar() {
    throw new Error('الصور على النسخة الحقيقية بس');
  },

  async removeAvatar() {},

  async block() {},

  async unblock() {},

  async listBlocked() {
    return [];
  },

  async report() {},

  async sendWave(toId) {
    const s = state();
    const me = meOf(s);
    const exists = s.waves.some((w) => (w.fromId === me.id && w.toId === toId) || (w.fromId === toId && w.toId === me.id));
    if (exists) return;
    s.waves.push({ id: uid('w'), fromId: me.id, toId, status: 'pending', createdAt: now() });
    lsWrite(s);
  },

  async respondWave(waveId, accept) {
    const s = state();
    const me = meOf(s);
    const w = s.waves.find((x) => x.id === waveId && x.toId === me.id);
    if (!w) throw new Error('الطلب ده مش موجود');
    w.status = accept ? 'accepted' : 'declined';
    lsWrite(s);
  },

  async getChat(waveId) {
    const s = state();
    const me = meOf(s);
    const w = s.waves.find((x) => x.id === waveId);
    if (!w || w.status !== 'accepted' || (w.fromId !== me.id && w.toId !== me.id)) return null;
    const other = pub(s.users.find((u) => u.id === (w.fromId === me.id ? w.toId : w.fromId)));
    const messages = s.messages
      .filter((m) => m.waveId === waveId && !(s.messageHides || []).some((h) => h.messageId === m.id && h.userId === me.id))
      .map((m) => ({ id: m.id, text: m.deleted ? '' : m.text, mine: m.fromId === me.id, createdAt: m.createdAt, seen: !!m.seen, deleted: !!m.deleted }));
    const ids = messages.map((m) => m.id);
    const reactions = (s.reactions || []).filter((r) => ids.indexOf(r.messageId) >= 0);
    return { id: w.id, user: other, messages, reactions };
  },

  async sendMessage(waveId, text) {
    const s = state();
    const me = meOf(s);
    const w = s.waves.find((x) => x.id === waveId);
    if (!w || w.status !== 'accepted') throw new Error('الشات مش مفتوح');
    const m = { id: uid('m'), waveId, fromId: me.id, text, createdAt: now(), seen: false };
    s.messages.push(m);
    lsWrite(s);
    return { id: m.id, text: m.text, mine: true, createdAt: m.createdAt, seen: false };
  },

  async sessionToken() {
    return null;
  },

  async savePushSub() {
    throw new Error('الإشعارات على النسخة الحقيقية بس');
  },

  async markSeen(waveId) {
    const s = state();
    const me = meOf(s);
    s.messages.forEach((m) => {
      if (m.waveId === waveId && m.fromId !== me.id) m.seen = true;
    });
    lsWrite(s);
  },

  async deleteMessage(messageId, forEveryone) {
    const s = state();
    const me = meOf(s);
    if (forEveryone) {
      const m = s.messages.find((x) => x.id === messageId && x.fromId === me.id);
      if (m) m.deleted = true;
    } else {
      s.messageHides = s.messageHides || [];
      s.messageHides.push({ messageId, userId: me.id });
    }
    lsWrite(s);
  },

  async hideChat(waveId) {
    const s = state();
    const me = meOf(s);
    s.chatHides = s.chatHides || [];
    s.chatHides.push({ waveId, userId: me.id, at: now() });
    lsWrite(s);
  },

  async setReaction(messageId, emoji) {
    const s = state();
    const me = meOf(s);
    s.reactions = (s.reactions || []).filter((r) => !(r.messageId === messageId && r.userId === me.id));
    s.reactions.push({ messageId, userId: me.id, emoji });
    lsWrite(s);
  },

  async clearReaction(messageId) {
    const s = state();
    const me = meOf(s);
    s.reactions = (s.reactions || []).filter((r) => !(r.messageId === messageId && r.userId === me.id));
    lsWrite(s);
  },

  openChatChannel() {
    return null;
  },

  sendChatEvent() {},

  closeChatChannel() {},

  async badges() {
    const s = state();
    const id = sessionId();
    const mine = s.waves.filter((w) => w.status === 'accepted' && (w.fromId === id || w.toId === id)).map((w) => w.id);
    const unread = s.messages.filter((m) => mine.indexOf(m.waveId) >= 0 && m.fromId !== id && !m.seen).length;
    return { waves: s.waves.filter((w) => w.toId === id && w.status === 'pending').length, unread };
  },
};

/* ==================== 2) الوضع الحقيقي: Supabase ==================== */

let client = null;
if (!DEMO) {
  const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
  client = createClient(CONFIG.supabase.url, CONFIG.supabase.anonKey);
}

let cachedProfile = null;
let cachedProfileId = null;

function clearProfileCache() {
  cachedProfile = null;
  cachedProfileId = null;
}

async function myProfile(force = false) {
  const { data: s } = await client.auth.getSession();
  const u = s && s.session ? s.session.user : null;
  if (!u) return null;
  if (!force && cachedProfile && cachedProfileId === u.id) return cachedProfile;
  const { data, error } = await client.from('profiles').select('*').eq('id', u.id).single();
  if (error) throw error;
  cachedProfile = data;
  cachedProfileId = u.id;
  return data;
}

const supabaseApi = {
  isDemo: false,

  async currentUser() {
    let p;
    try {
      p = await myProfile();
    } catch (ex) {
      // جلسة قديمة لحساب اتمسح أو بروفايله مش موجود: بنجرب مرة كمان، وبعدين نقفل الجلسة
      // بدل ما التطبيق يفضل يرمي أخطاء ويقف على شاشة مش عارف يدخلها
      if (!ex || ex.code !== 'PGRST116') throw ex;
      await new Promise((r) => setTimeout(r, 700));
      try {
        p = await myProfile(true);
      } catch (e2) {
        try {
          await client.auth.signOut();
        } catch (e3) {}
        clearProfileCache();
        return null;
      }
    }
    return p ? { id: p.id, name: p.name, email: p.email, year: p.year, reason: p.reason, interests: p.interests || [], faculty: p.faculty, onboarded: p.onboarded !== false, visible: p.visible !== false, avatar: p.avatar_url || '', isAdmin: p.is_admin === true, status: p.status || 'approved' } : null;
  },

  async signUp({ name, email, password, year, reason, interests }) {
    const { data, error } = await client.auth.signUp({
      email: String(email).trim().toLowerCase(),
      password,
      options: { data: { name, year, reason, interests, faculty: CONFIG.facultyScope } },
    });
    if (error) throw error;
    // سوبابيز مابترجعش خطأ لو الإيميل معمول له حساب — بترجع مستخدم من غير identities
    if (data && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      const e = new Error('EMAIL_TAKEN');
      e.code = 'EMAIL_TAKEN';
      throw e;
    }
    return { user: data.user, session: data.session };
  },

  async resendConfirmation(email) {
    const { error } = await client.auth.resend({ type: 'signup', email: String(email).trim().toLowerCase() });
    if (error) throw error;
  },

  async hasSession() {
    const { data } = await client.auth.getSession();
    return !!(data && data.session);
  },

  async signIn({ email, password }) {
    const { data, error } = await client.auth.signInWithPassword({ email: String(email).trim().toLowerCase(), password });
    if (error) {
      if (/banned/i.test(String(error.message || '')) || error.code === 'user_banned') throw new Error('ACCOUNT_REMOVED');
      throw error;
    }
    clearProfileCache();
    return data.user;
  },

  async signOut() {
    await client.auth.signOut();
    clearProfileCache();
  },

  // بيراقب تغيّر حالة الدخول (دخول، خروج، لينك استرجاع) عشان الشاشات تتحدث لوحدها.
  onAuthChange(cb) {
    client.auth.onAuthStateChange((event) => cb(event));
  },

  // بعت لينك استرجاع كلمة السر على الإيميل.
  async resetPassword(email) {
    const { error } = await client.auth.resetPasswordForEmail(String(email).trim().toLowerCase(), {
      redirectTo: location.origin + '/',
    });
    if (error) throw error;
  },

  // بيسجل إن صاحب الحساب شاف المقدمة خلاص، عشان متظهرلوش تاني.
  async markOnboarded() {
    const p = await myProfile();
    if (!p) return;
    await client.from('profiles').update({ onboarded: true }).eq('id', p.id);
  },

  // بيتحقق من التوكن اللي في لينك الاسترجاع ويفتح جلسة.
  async verifyRecovery(tokenHash) {
    const { data, error } = await client.auth.verifyOtp({ type: 'recovery', token_hash: tokenHash });
    if (error) throw error;
    return data;
  },

  // بعد ما يفتح لينك الاسترجاع، بيحط كلمة سر جديدة.
  async updatePassword(password) {
    const { error } = await client.auth.updateUser({ password });
    if (error) throw error;
  },

  async updateProfile({ name, year, reason, interests, visible }) {
    const p = await myProfile();
    const patch = { name, year, reason, interests };
    if (typeof visible === 'boolean') patch.visible = visible;
    const clean = {};
    Object.keys(patch).forEach((k) => { if (patch[k] !== undefined) clean[k] = patch[k]; });
    const { error } = await client.from('profiles').update(clean).eq('id', p.id);
    if (error) throw error;
    cachedProfile = Object.assign({}, p, clean);
    cachedProfileId = p.id;
  },

  // الاستوري: صورة أو كلام، وبتختفي لوحدها بعد ٢٤ ساعة
  async uploadStory(blob, caption) {
    const me = await myProfile();
    let mediaUrl = null;
    if (blob) {
      const path = me.id + '/' + Date.now() + '.jpg';
      const { error } = await client.storage.from('stories').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '3600' });
      if (error) throw error;
      mediaUrl = client.storage.from('stories').getPublicUrl(path).data.publicUrl;
    }
    const text = String(caption || '').trim().slice(0, 200);
    if (!mediaUrl && !text) throw new Error('EMPTY_STORY');
    const { data: row, error: e2 } = await client
      .from('stories')
      .insert({ user_id: me.id, media_url: mediaUrl, caption: text || null })
      .select('id')
      .single();
    if (e2) throw e2;
    return row.id;
  },

  // بترجع استوري واحدة لكل حد (الأحدث)، أنا الأول وبعدين اللي متوصل بيهم
  async listStories() {
    const me = await myProfile();
    const { data, error } = await client
      .from('stories')
      .select('id,user_id,media_url,caption,created_at,expires_at')
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false });
    if (error) throw error;
    const { data: hides } = await client.from('story_hides').select('story_id');
    const hidden = new Set((hides || []).map((h) => h.story_id));
    const { data: views } = await client.from('story_views').select('story_id,viewer_id,viewed_at');
    const { data: likes } = await client.from('story_likes').select('story_id,user_id');
    const likeRows = likes || [];
    const viewRows = views || [];
    const likerIds = [...new Set(likeRows.map((l) => l.user_id))];
    const { data: likerPeople } = likerIds.length
      ? await client.from('profiles').select('id,name').in('id', likerIds)
      : { data: [] };
    const likerName = {};
    (likerPeople || []).forEach((p) => { likerName[p.id] = p.name || 'حد'; });
    const seenIds = new Set(viewRows.filter((v) => v.viewer_id === me.id).map((v) => v.story_id));
    const rows = (data || []).filter((s) => !hidden.has(s.id));
    const ids = [...new Set(rows.map((s) => s.user_id).concat(viewRows.map((v) => v.viewer_id)))];
    const { data: people } = ids.length
      ? await client.from('profiles').select('id,name,avatar_url').in('id', ids)
      : { data: [] };
    const byId = {};
    (people || []).forEach((p) => { byId[p.id] = p; });
    const out = [];
    for (const s of rows) {
      const p = byId[s.user_id] || { id: s.user_id, name: '؟', avatar_url: '' };
      out.push({
        id: s.id,
        mine: s.user_id === me.id,
        url: s.media_url || null,
        caption: s.caption || '',
        seen: seenIds.has(s.id),
        likes: likeRows.filter((l) => l.story_id === s.id).length,
        likerNames: likeRows.filter((l) => l.story_id === s.id).map((l) => likerName[l.user_id] || 'حد'),
        liked: likeRows.some((l) => l.story_id === s.id && l.user_id === me.id),
        viewers: viewRows
          .filter((v) => v.story_id === s.id)
          .map((v) => ({ id: v.viewer_id, name: (byId[v.viewer_id] || {}).name || '', at: v.viewed_at })),
        createdAt: s.created_at,
        user: { id: p.id, name: p.name, avatar: p.avatar_url || '' },
      });
    }
    return out.sort((a, b) => (a.mine ? -1 : b.mine ? 1 : 0));
  },

  async deleteStory(story) {
    const me = await myProfile();
    const marker = '/object/public/stories/';
    const i = String(story && story.url || '').indexOf(marker);
    if (i >= 0) {
      const path = decodeURIComponent(story.url.slice(i + marker.length).split('?')[0]);
      await client.storage.from('stories').remove([path]);
    }
    const { error } = await client.from('stories').delete().eq('id', story.id).eq('user_id', me.id);
    if (error) throw error;
  },

  async viewStory(storyId) {
    const me = await myProfile();
    const { error } = await client.from('story_views').insert({ story_id: storyId, viewer_id: me.id });
    if (error && error.code !== '23505') throw error;
  },

  // الإدارة: لأحمد بس (الحماية في الداتابيز نفسها)
  async adminListUsers() {
    const { data, error } = await client.rpc('admin_list_users');
    if (error) throw error;
    return data || [];
  },

  async adminReports() {
    const { data, error } = await client.rpc('admin_reports');
    if (error) throw error;
    return data || [];
  },

  async touchPresence() {
    const { error } = await client.rpc('touch_presence');
    if (error) throw error;
  },

  async adminSetStatus(id, status) {
    const { data, error } = await client.rpc('admin_set_status', { target: id, new_status: status });
    if (error) throw error;
    return data;
  },

  async adminRestoreAccount(id) {
    const { data, error } = await client.rpc('admin_restore_account', { target: id });
    if (error) throw error;
    return data;
  },

  async deleteMyAccount() {
    const { data, error } = await client.rpc('delete_my_account');
    if (error) throw error;
    return data;
  },

  async likeStory(storyId) {
    const me = await myProfile();
    const { error } = await client.from('story_likes').insert({ story_id: storyId, user_id: me.id });
    if (error && error.code !== '23505') throw error;
  },

  async unlikeStory(storyId) {
    const me = await myProfile();
    const { error } = await client.from('story_likes').delete().eq('story_id', storyId).eq('user_id', me.id);
    if (error) throw error;
  },

  async adminRemoveAccount(id) {
    const { data, error } = await client.rpc('admin_remove_account', { target: id });
    if (error) throw error;
    return data;
  },

  async hideStory(storyId) {
    const me = await myProfile();
    const { error } = await client.from('story_hides').insert({ story_id: storyId, user_id: me.id });
    if (error && error.code !== '23505') throw error;
  },

  async listDiscover() {
    const me = await myProfile();
    const { data: people, error } = await client
      .from('profiles').select('id,name,year,reason,interests,faculty,avatar_url,last_seen_at')
      .eq('faculty', me.faculty).eq('reason', me.reason).eq('visible', true).neq('id', me.id).is('deleted_at', null);
    if (error) throw error;
    const blocked = await this.blocks();
    const { data: waves } = await client.from('waves').select('id,from_id,to_id,status').or(`from_id.eq.${me.id},to_id.eq.${me.id}`);
    return (people || [])
      .filter((u) => blocked.indexOf(u.id) < 0)
      .map((u) => {
        const w = (waves || []).find((x) => (x.from_id === me.id && x.to_id === u.id) || (x.from_id === u.id && x.to_id === me.id));
        let link = 'none';
        if (w) {
          if (w.status === 'accepted') link = 'connected';
          else if (w.status === 'pending') link = w.from_id === me.id ? 'sent' : 'incoming';
          else if (w.status === 'declined') link = w.from_id === me.id ? 'declined' : 'none';
        }
        return { ...u, avatar: u.avatar_url || '', lastSeen: u.last_seen_at || null, near: 'في نفس الكلية', compat: compatOf(me, u), link, waveId: w ? w.id : null };
      })
      .sort((a, b) => b.compat - a.compat);
  },

  async listConnections() {
    const me = await myProfile();
    const { data: waves, error } = await client.from('waves').select('id,from_id,to_id,status,created_at').or(`from_id.eq.${me.id},to_id.eq.${me.id}`);
    if (error) throw error;
    const ids = [...new Set((waves || []).flatMap((w) => [w.from_id, w.to_id]))];
    const { data: people } = await client.from('profiles').select('id,name,year,reason,interests,avatar_url,last_seen_at').in('id', ids);
    const byId = (id) => {
      const p = (people || []).find((x) => x.id === id);
      return p ? { ...p, avatar: p.avatar_url || '', lastSeen: p.last_seen_at || null } : { name: '؟' };
    };
    const blocked = await this.blocks();
    const otherOf = (w) => (w.from_id === me.id ? w.to_id : w.from_id);
    const keep = (w) => blocked.indexOf(otherOf(w)) < 0;
    return {
      incoming: (waves || []).filter((w) => w.to_id === me.id && w.status === 'pending' && keep(w)).map((w) => ({ id: w.id, user: byId(w.from_id), createdAt: w.created_at })),
      outgoing: (waves || []).filter((w) => w.from_id === me.id && w.status === 'pending' && keep(w)).map((w) => ({ id: w.id, user: byId(w.to_id), createdAt: w.created_at })),
      connected: (waves || []).filter((w) => w.status === 'accepted' && keep(w)).map((w) => ({ id: w.id, user: byId(otherOf(w)), createdAt: w.created_at })),
    };
  },

  async listChats() {
    const { connected } = await this.listConnections();
    const chats = [];
    const me = await myProfile();
    // عدد الرسايل اللي لسه متقريتش في كل شات
    const { data: unseen } = await client.from('messages').select('wave_id').eq('seen', false).neq('from_id', me.id);
    const counts = {};
    (unseen || []).forEach((m) => {
      counts[m.wave_id] = (counts[m.wave_id] || 0) + 1;
    });
    const { data: hides } = await client.from('chat_hides').select('wave_id,hidden_at');
    const hiddenAt = {};
    (hides || []).forEach((h) => {
      hiddenAt[h.wave_id] = h.hidden_at;
    });
    for (const w of connected) {
      const { data: msgs } = await client.from('messages').select('text,created_at,deleted_at').eq('wave_id', w.id).order('created_at', { ascending: false }).limit(1);
      const last = msgs && msgs[0];
      const lastAt = last ? last.created_at : w.createdAt;
      if (hiddenAt[w.id] && new Date(lastAt) <= new Date(hiddenAt[w.id])) continue;
      const preview = last ? (last.deleted_at ? 'اتحذفت الرسالة' : last.text) : '';
      chats.push({ id: w.id, user: w.user, lastMessage: preview, lastAt, unread: counts[w.id] || 0 });
    }
    return chats.sort((a, b) => new Date(b.lastAt) - new Date(a.lastAt));
  },

  // اللي حظرتهم أو اللي حظروني — بيختفوا من كل القوايم
  async blocks() {
    const me = await myProfile();
    const { data } = await client.from('blocks').select('blocker_id,blocked_id');
    const ids = [];
    (data || []).forEach((b) => {
      if (b.blocker_id === me.id) ids.push(b.blocked_id);
      else ids.push(b.blocker_id);
    });
    return ids;
  },

  async block(userId) {
    const me = await myProfile();
    const { error } = await client.from('blocks').insert({ blocker_id: me.id, blocked_id: userId });
    if (error && !/duplicate|unique/i.test(String(error.message))) throw error;
    const { data: ws } = await client.from('waves').select('id').or(`from_id.eq.${me.id},to_id.eq.${me.id}`);
    const ids = (ws || []).map((w) => w.id);
    if (ids.length) await client.from('messages').update({ seen: true }).in('wave_id', ids).eq('from_id', userId).eq('seen', false);
  },

  async unblock(userId) {
    const me = await myProfile();
    const { error } = await client.from('blocks').delete().eq('blocker_id', me.id).eq('blocked_id', userId);
    if (error) throw error;
  },

  async listBlocked() {
    const me = await myProfile();
    const { data } = await client.from('blocks').select('blocked_id').eq('blocker_id', me.id);
    const ids = (data || []).map((r) => r.blocked_id);
    if (!ids.length) return [];
    const { data: ppl } = await client.from('profiles').select('id,name,year').in('id', ids);
    return ppl || [];
  },

  async report(userId, reason, note) {
    const me = await myProfile();
    const { error } = await client.from('reports').insert({ reporter_id: me.id, reported_id: userId, reason, note: note || null });
    if (error) throw error;
  },

  // الصورة: بنصغّرها في المتصفح الأول، وبعدين بنرفعها في فولدر صاحب الحساب
  async uploadAvatar(blob) {
    const me = await myProfile();
    const path = me.id + '/avatar.jpg';
    const { error } = await client.storage.from('avatars').upload(path, blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '3600' });
    if (error) throw error;
    const { data } = client.storage.from('avatars').getPublicUrl(path);
    const url = data.publicUrl + '?v=' + Date.now();
    const { error: e2 } = await client.from('profiles').update({ avatar_url: url }).eq('id', me.id);
    if (e2) throw e2;
    cachedProfile = Object.assign({}, me, { avatar_url: url });
    return url;
  },

  async removeAvatar() {
    const me = await myProfile();
    const { error: e0 } = await client.storage.from('avatars').remove([me.id + '/avatar.jpg']);
    if (e0) throw e0;
    const { error } = await client.from('profiles').update({ avatar_url: null }).eq('id', me.id);
    if (error) throw error;
    cachedProfile = Object.assign({}, me, { avatar_url: null });
  },

  async sendWave(toId) {
    const me = await myProfile();
    const { data, error } = await client
      .from('waves').insert({ from_id: me.id, to_id: toId, status: 'pending' }).select('id').single();
    if (error) throw error;
    return data.id;
  },

  async respondWave(waveId, accept) {
    const { error } = await client.from('waves').update({ status: accept ? 'accepted' : 'declined' }).eq('id', waveId);
    if (error) throw error;
  },

  async getChat(waveId) {
    const me = await myProfile();
    const { data: w, error } = await client.from('waves').select('*').eq('id', waveId).single();
    if (error || !w || w.status !== 'accepted') return null;
    if (w.from_id !== me.id && w.to_id !== me.id) return null;
    const otherId = w.from_id === me.id ? w.to_id : w.from_id;
    const blocked = await this.blocks();
    if (blocked.indexOf(otherId) >= 0) return null;
    const { data: other } = await client.from('profiles').select('id,name,year,reason,interests,avatar_url,last_seen_at').eq('id', otherId).single();
    const { data: msgs } = await client.from('messages').select('id,from_id,text,created_at,seen,deleted_at').eq('wave_id', waveId).order('created_at');
    const { data: hiddenRows } = await client.from('message_hides').select('message_id');
    const hiddenSet = {};
    (hiddenRows || []).forEach((h) => {
      hiddenSet[h.message_id] = true;
    });
    const visible = (msgs || []).filter((m) => !hiddenSet[m.id]);
    const ids = visible.map((m) => m.id);
    let reactions = [];
    if (ids.length) {
      const { data: rs } = await client.from('reactions').select('message_id,user_id,emoji').in('message_id', ids);
      reactions = (rs || []).map((r) => ({ messageId: r.message_id, userId: r.user_id, emoji: r.emoji }));
    }
    return {
      id: w.id, user: other ? { ...other, avatar: other.avatar_url || '', lastSeen: other.last_seen_at || null } : null,
      messages: visible.map((m) => ({ id: m.id, text: m.deleted_at ? '' : m.text, mine: m.from_id === me.id, createdAt: m.created_at, seen: !!m.seen, deleted: !!m.deleted_at })),
      reactions,
    };
  },

  async sendMessage(waveId, text) {
    const me = await myProfile();
    const { data, error } = await client
      .from('messages').insert({ wave_id: waveId, from_id: me.id, text })
      .select('id,text,created_at,seen').single();
    if (error) throw error;
    return { id: data.id, text: data.text, mine: true, createdAt: data.created_at, seen: !!data.seen };
  },

  // بنعلّم رسايل الطرف التاني إنها اتقريت. أعمدة الـRLS بتسمح باللي بيقرا بس.
  async markSeen(waveId) {
    const me = await myProfile();
    const { error } = await client
      .from('messages').update({ seen: true })
      .eq('wave_id', waveId).neq('from_id', me.id).eq('seen', false);
    if (error) throw error;
  },

  // حذف للطرفين (المرسل بس) أو حذف من عندي بس
  async deleteMessage(messageId, forEveryone) {
    const me = await myProfile();
    if (forEveryone) {
      const { error } = await client
        .from('messages').update({ deleted_at: new Date().toISOString() })
        .eq('id', messageId).eq('from_id', me.id);
      if (error) throw error;
      return;
    }
    const { error } = await client.from('message_hides').upsert({ message_id: messageId, user_id: me.id }, { onConflict: 'message_id,user_id' });
    if (error) throw error;
  },

  // حذف المحادثة من عندي: بتختفي من قايمتي، وترجع لو وصلت رسالة جديدة
  async hideChat(waveId) {
    const me = await myProfile();
    const { error } = await client.from('chat_hides').upsert({ wave_id: waveId, user_id: me.id, hidden_at: new Date().toISOString() }, { onConflict: 'wave_id,user_id' });
    if (error) throw error;
  },

  // ريأكشن واحد لكل واحد على الرسالة. نفس الإيموجي تاني = بيتشال.
  async setReaction(messageId, emoji) {
    const me = await myProfile();
    const { error } = await client
      .from('reactions')
      .upsert({ message_id: messageId, user_id: me.id, emoji }, { onConflict: 'message_id,user_id' });
    if (error) throw error;
  },

  async clearReaction(messageId) {
    const me = await myProfile();
    const { error } = await client.from('reactions').delete().eq('message_id', messageId).eq('user_id', me.id);
    if (error) throw error;
  },

  // قناة الشات للكتابة والقراءة. لو الريالتايم مش متاح بترجع null والشات بيفضل شغال عادي.
  openChatChannel(waveId, onEvent) {
    try {
      if (!client || !client.channel) return null;
      const ch = client.channel('chat:' + waveId, { config: { broadcast: { self: false } } });
      ch.on('broadcast', { event: 'typing' }, (msg) => onEvent('typing', (msg && msg.payload) || {}));
      ch.on('broadcast', { event: 'read' }, (msg) => onEvent('read', (msg && msg.payload) || {}));
      ch.on('broadcast', { event: 'react' }, (msg) => onEvent('react', (msg && msg.payload) || {}));
      ch.on('broadcast', { event: 'delete' }, (msg) => onEvent('delete', (msg && msg.payload) || {}));
      ch.subscribe(() => {});
      return ch;
    } catch (e) {
      return null;
    }
  },

  sendChatEvent(ch, event, payload) {
    try {
      if (!ch) return;
      ch.send({ type: 'broadcast', event, payload });
    } catch (e) {}
  },

  closeChatChannel(ch) {
    try {
      if (ch && client && client.removeChannel) client.removeChannel(ch);
    } catch (e) {}
  },

  async sessionToken() {
    const { data } = await client.auth.getSession();
    return data && data.session ? data.session.access_token : null;
  },

  async savePushSub({ endpoint, p256dh, auth }) {
    const { error } = await client.rpc('save_push_sub', { p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth });
    if (error) throw error;
  },

  async badges() {
    const me = await myProfile();
    const { count } = await client.from('waves').select('id', { count: 'exact', head: true }).eq('to_id', me.id).eq('status', 'pending');
    const { data: unseen } = await client.from('messages').select('wave_id,created_at').eq('seen', false).neq('from_id', me.id);
    // محادثة اتحذفت من عندي ولسه فيها رسايل قديمة مش المفروض تتحسب في العداد
    const { data: hides } = await client.from('chat_hides').select('wave_id,hidden_at');
    const hiddenAt = {};
    (hides || []).forEach((h) => {
      hiddenAt[h.wave_id] = h.hidden_at;
    });
    const unread = (unseen || []).filter((m) => !hiddenAt[m.wave_id] || new Date(m.created_at) > new Date(hiddenAt[m.wave_id])).length;
    return { waves: count || 0, unread };
  },
};

export const DB = DEMO ? localApi : supabaseApi;
