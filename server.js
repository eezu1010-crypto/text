// Railway용 서버: 홈페이지를 보여주고, 문의를 텔레그램으로 전달합니다.
// Railway 환경변수: TELEGRAM_BOT_TOKEN(또는 BOT_TOKEN), TELEGRAM_CHAT_ID(또는 CHAT_ID)
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const pick = (...names) => names.map(n => process.env[n]).find(v => v && v.trim())?.trim();
const BOT_TOKEN = pick('TELEGRAM_BOT_TOKEN', 'TELEGRAM_TOKEN', 'BOT_TOKEN', 'TOKEN');
const CHAT_ID = pick('TELEGRAM_CHAT_ID', 'CHAT_ID', 'TELEGRAM_CHATID', 'CHATID');

const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/admin': ['admin.html', 'text/html; charset=utf-8'],
  '/admin.html': ['admin.html', 'text/html; charset=utf-8'],
  '/config.js': ['config.js', 'text/javascript; charset=utf-8'],
};

// 같은 사람이 짧은 시간에 너무 많이 보내지 못하게 (1분에 5번)
const hits = new Map();
const limited = ip => {
  const now = Date.now(), arr = (hits.get(ip) || []).filter(t => now - t < 60000);
  arr.push(now); hits.set(ip, arr);
  return arr.length > 5;
};

const send = (res, status, obj) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
};

async function inquiry(req, res) {
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  if (limited(ip)) return send(res, 429, { ok: false, error: 'too many' });

  let raw = '';
  for await (const c of req) { raw += c; if (raw.length > 10000) return send(res, 413, { ok: false }); }
  let d; try { d = JSON.parse(raw); } catch { return send(res, 400, { ok: false, error: 'bad json' }); }
  if (d.website) return send(res, 200, { ok: true }); // 스팸봇용 숨은 칸

  const clip = (x, n) => String(x ?? '').trim().slice(0, n);
  const f = { name: clip(d.name, 60), tel: clip(d.tel, 30), country: clip(d.country, 60),
    kg: clip(d.kg, 10), item: clip(d.item, 120), text: clip(d.text, 1500), lang: clip(d.lang, 5) };
  if (!f.name || !f.tel || !f.text) return send(res, 400, { ok: false, error: 'missing' });
  if (!BOT_TOKEN || !CHAT_ID) return send(res, 500, { ok: false, error: 'not configured' });

  const msg = [
    '📦 새 문의가 접수되었습니다',
    `이름: ${f.name}`,
    `연락처: ${f.tel}`,
    `도착 국가: ${f.country}`,
    f.kg && `예상 무게: ${f.kg} kg`,
    f.item && `물품: ${f.item}`,
    `내용: ${f.text}`,
    f.lang && `(작성 언어: ${f.lang === 'ru' ? '러시아어' : '한국어'})`,
  ].filter(Boolean).join('\n');

  try {
    const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: CHAT_ID, text: msg }),
    });
    if (!r.ok) console.error('telegram error', r.status, await r.text());
    send(res, r.ok ? 200 : 502, { ok: r.ok });
  } catch (e) {
    console.error('telegram fetch failed', e);
    send(res, 502, { ok: false });
  }
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/inquiry') {
    if (req.method === 'POST') return inquiry(req, res);
    return send(res, 405, { ok: false, error: 'method' });
  }
  if (url.pathname === '/health') return send(res, 200, { ok: true, telegram: !!(BOT_TOKEN && CHAT_ID) });
  const file = FILES[url.pathname];
  if (!file || req.method !== 'GET') { res.writeHead(404); return res.end('Not found'); }
  fs.readFile(path.join(__dirname, file[0]), (err, buf) => {
    if (err) { res.writeHead(500); return res.end('error'); }
    res.writeHead(200, { 'Content-Type': file[1] });
    res.end(buf);
  });
}).listen(PORT, () => {
  console.log(`listening on ${PORT}, telegram ${BOT_TOKEN && CHAT_ID ? 'ready' : 'NOT configured'}`);
});
