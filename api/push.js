const webpush = require('web-push');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });

  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return res.status(401).json({ error: 'no token' });

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch (e) {
      body = {};
    }
  }
  const waveId = body && body.waveId;
  const kind = (body && body.kind) === 'wave' ? 'wave' : 'message';
  if (!waveId) return res.status(400).json({ error: 'no wave' });

  const url = process.env.SUPABASE_URL;
  const anon = process.env.SUPABASE_ANON_KEY;
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || 'mailto:noreply@qareeb.app';
  if (!url || !anon || !pub || !priv) return res.status(500).json({ error: 'config' });

  const r = await fetch(url + '/rest/v1/rpc/push_targets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anon, Authorization: 'Bearer ' + token },
    body: JSON.stringify({ p_wave: waveId }),
  });
  if (!r.ok) return res.status(403).json({ error: 'not allowed' });
  const rows = await r.json();
  if (!Array.isArray(rows) || !rows.length) return res.status(200).json({ sent: 0 });

  webpush.setVapidDetails(subject, pub, priv);
  const first = rows[0];
  const title = kind === 'wave' ? 'واصلك Wave من ' + (first.from_name || 'حد') : first.from_name || 'قريب';
  const text = kind === 'wave' ? 'افتح قريب وشوف مين' : first.preview || 'رسالة جديدة';
  const payload = JSON.stringify({
    title: title,
    body: text,
    url: kind === 'wave' ? '/#/connections' : '/#/chat/' + waveId,
    tag: 'qareeb-' + waveId,
  });

  let sent = 0;
  await Promise.all(
    rows.map(async (row) => {
      try {
        await webpush.sendNotification({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, payload);
        sent++;
      } catch (e) {
        // 404/410 يعني الاشتراك اتشال من على الجهاز، بنتجاهله
      }
    })
  );
  return res.status(200).json({ sent: sent });
};
