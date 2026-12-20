const J = (o, s = 200, c = 'no-store') =>
  new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': c } });
const EMOJI = ['🔥', '👏', '😂', '😮', '💪'];
const day = () => new Date().toISOString().slice(0, 10);
const blank = () => ({ c: {}, f: [], t: 0, d: '', td: 0 });
async function load(env) { try { return JSON.parse(await env.KV.get('g1')) || blank(); } catch (e) { return blank(); } }
const save = (env, g) => env.KV.put('g1', JSON.stringify(g));
const clean = (n) => String(n || '').replace(/[^A-Za-z ]/g, '').trim().slice(0, 20) || 'Player';

function view(g) {
  // Smoothed average: pulls small samples toward 250 so tiny countries can't spike to #1.
  const rows = Object.entries(g.c)
    .map(([c, v]) => ({ c, n: v.n, avg: (v.sum + 250 * 20) / (v.n + 20) }))
    .sort((a, b) => b.avg - a.avg)
    .slice(0, 50);
  const now = Date.now();
  const active = new Set(g.f.filter((e) => now - e.t < 6e5).map((e) => e.n)).size;
  return { live: true, rows, feed: g.f.slice(-20).reverse(), total: g.t, today: g.d === day() ? g.td : 0, active };
}

export async function onRequest(context) {
  const { request, env, params } = context;
  const a = params.action;

  if (a === 'country') return J({ country: (request.cf && request.cf.country) || null });
  if (a === 'health') return J({ functions: true, kv: !!env.KV });

  // Everything below needs the KV binding named "KV".
  if (!env.KV) {
    return a === 'score' || a === 'react'
      ? J({ ok: false }, 503)
      : J({ live: false, rows: [], feed: [], total: 0, today: 0, active: 0, rival: null });
  }

  const url = new URL(request.url);

  if (a === 'live') {
    const cache = caches.default;
    const key = new Request(url.origin + '/api/live');
    const hit = await cache.match(key);
    if (hit) return hit;
    const res = J(view(await load(env)), 200, 'public, max-age=5');
    context.waitUntil(cache.put(key, res.clone()));
    return res;
  }

  if (a === 'board') return J(view(await load(env)));

  if (a === 'rival') {
    const mine = (url.searchParams.get('c') || '').toUpperCase();
    const g = await load(env);
    const p = g.f.filter((e) => e.k === 'p' && e.c !== mine);
    if (!p.length) return J({ rival: null });
    const e = p[Math.floor(Math.random() * p.length)];
    return J({ rival: { c: e.c, s: e.s, n: e.n, t: e.t } });
  }

  if (request.method === 'POST' && (a === 'score' || a === 'react')) {
    let b;
    try { b = await request.json(); } catch (e) { return J({ ok: false }, 400); }
    const c = String(b.country || '').toUpperCase();
    if (!/^[A-Z]{2}$/.test(c)) return J({ ok: false }, 400);
    const n = clean(b.name);
    const g = await load(env);
    const t = Date.now();
    if (a === 'score') {
      const s = Number(b.score);
      if (!Number.isInteger(s) || s < 0 || s > 500) return J({ ok: false }, 400);
      const v = g.c[c] || (g.c[c] = { n: 0, sum: 0 });
      v.n++; v.sum += s;
      if (g.d !== day()) { g.d = day(); g.td = 0; }
      g.t++; g.td++;
      g.f.push({ t, k: 'p', c, s, n });
    } else {
      if (!EMOJI.includes(b.emoji)) return J({ ok: false }, 400);
      g.f.push({ t, k: 'r', c, n, e: b.emoji });
    }
    g.f = g.f.slice(-40);
    await save(env, g);
    return J({ ok: true });
  }

  return J({ error: 'not found' }, 404);
}
