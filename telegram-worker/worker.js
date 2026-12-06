// Cloudflare Worker: 홈페이지 문의 → 텔레그램 알림 중계
// 환경 변수(Secrets): BOT_TOKEN, CHAT_ID   선택: ALLOWED_ORIGIN (예: https://eezu1010-crypto.github.io)
export default {
  async fetch(req, env) {
    const cors = {
      'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };
    const json = (o, status = 200) =>
      new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405);

    let d;
    try { d = await req.json(); } catch { return json({ ok: false, error: 'bad json' }, 400); }

    if (d.website) return json({ ok: true }); // 스팸봇용 숨은 칸이 채워지면 무시

    const clip = (x, n) => String(x ?? '').trim().slice(0, n);
    const f = {
      name: clip(d.name, 60), tel: clip(d.tel, 30), country: clip(d.country, 60),
      kg: clip(d.kg, 10), item: clip(d.item, 120), text: clip(d.text, 1500), lang: clip(d.lang, 5),
    };
    if (!f.name || !f.tel || !f.text) return json({ ok: false, error: 'missing' }, 400);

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

    const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: env.CHAT_ID, text: msg }),
    });
    return json({ ok: r.ok }, r.ok ? 200 : 502);
  },
};
