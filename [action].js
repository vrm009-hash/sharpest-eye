const json = (o, s = 200) =>
  new Response(JSON.stringify(o), {
    status: s,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

export async function onRequest({ request, env, params }) {
  const a = params.action;

  if (a === 'country') {
    return json({ country: (request.cf && request.cf.country) || null });
  }

  // Everything below needs the optional KV binding named "KV".
  if (!env.KV) return json({ rows: [], live: false }, a === 'board' ? 200 : 503);

  if (a === 'score' && request.method === 'POST') {
    let b;
    try { b = await request.json(); } catch (e) { return json({ ok: false }, 400); }
    const c = String(b.country || '').toUpperCase();
    const s = Number(b.score);
    if (!/^[A-Z]{2}$/.test(c) || !Number.isInteger(s) || s < 0 || s > 500) {
      return json({ ok: false }, 400);
    }
    const key = 'c:' + c;
    const cur = JSON.parse((await env.KV.get(key)) || '{"n":0,"sum":0}');
    cur.n += 1;
    cur.sum += s;
    await env.KV.put(key, JSON.stringify(cur));
    return json({ ok: true });
  }

  if (a === 'board') {
    const list = await env.KV.list({ prefix: 'c:' });
    const rows = await Promise.all(
      list.keys.map(async (k) => {
        const v = JSON.parse(await env.KV.get(k.name));
        // Smoothed average: pulls small samples toward 250 so tiny countries can't spike to #1.
        return { c: k.name.slice(2), n: v.n, avg: (v.sum + 250 * 20) / (v.n + 20) };
      })
    );
    rows.sort((x, y) => y.avg - x.avg);
    return json({ rows: rows.slice(0, 50), live: true });
  }

  return json({ error: 'not found' }, 404);
}
