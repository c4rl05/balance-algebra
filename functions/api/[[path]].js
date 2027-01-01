// The shared copy of the progress (Cloudflare Pages Function + D1). One learner per site.
//   GET  /api/status    → { claimed }
//   POST /api/claim     → { code }         only while nobody holds the code
//   GET  /api/progress  → { rev, data }    needs the code
//   PUT  /api/progress  { rev, data }      needs the code; 409 if someone else saved first
// Only a hash of the code is stored, so it can't be read back. See the README for replacing a lost one.

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // no I, L, O, 0 or 1
const MAX_BYTES = 500000;

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
});

function newCode() {
  let s = '';
  while (s.length < 12) {
    for (const b of crypto.getRandomValues(new Uint8Array(24))) {
      if (b < 248 && s.length < 12) s += ALPHABET[b % 31];   // 248 = 8 × 31, so every letter is equally likely
    }
  }
  return s;
}

async function hash(code) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('balance-algebra:' + code));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function onRequest({ request, env, params }) {
  const route = request.method + ' ' + [].concat(params.path || []).join('/');
  try {
    if (route === 'GET status') {
      const row = await env.DB.prepare('SELECT code_hash FROM progress WHERE id = 1').first();
      return json({ claimed: !!(row && row.code_hash) });
    }

    if (route === 'POST claim') {
      const origin = request.headers.get('origin');
      if (origin && origin !== new URL(request.url).origin) return json({ error: 'origin' }, 403);
      const code = newCode();
      // Any progress already there is kept: replacing a lost code must not lose his record.
      const r = await env.DB.prepare(
        'INSERT INTO progress (id, code_hash, rev, data, updated) VALUES (1, ?1, 0, NULL, ?2) ' +
        'ON CONFLICT (id) DO UPDATE SET code_hash = excluded.code_hash WHERE progress.code_hash IS NULL'
      ).bind(await hash(code), Date.now()).run();
      return r.meta.changes ? json({ code }) : json({ error: 'claimed' }, 409);
    }

    if (route === 'GET progress' || route === 'PUT progress') {
      const code = request.headers.get('x-family-code') || '';
      if (!/^[A-Z0-9]{12}$/.test(code)) return json({ error: 'code' }, 401);
      const h = await hash(code);
      const row = await env.DB.prepare('SELECT rev, data FROM progress WHERE id = 1 AND code_hash = ?1').bind(h).first();
      if (!row) return json({ error: 'code' }, 401);
      if (request.method === 'GET') return json({ rev: row.rev, data: row.data ? JSON.parse(row.data) : null });

      const text = await request.text();
      if (text.length > MAX_BYTES) return json({ error: 'size' }, 413);
      let body;
      try { body = JSON.parse(text); } catch (e) { return json({ error: 'json' }, 400); }
      if (!body || !Number.isInteger(body.rev) || !body.data || typeof body.data.skills !== 'object') return json({ error: 'shape' }, 400);
      const r = await env.DB.prepare(
        'UPDATE progress SET data = ?1, rev = rev + 1, updated = ?2 WHERE id = 1 AND code_hash = ?3 AND rev = ?4'
      ).bind(JSON.stringify(body.data), Date.now(), h, body.rev).run();
      return r.meta.changes ? json({ rev: body.rev + 1 }) : json({ error: 'rev' }, 409);
    }
    return json({ error: 'not found' }, 404);
  } catch (e) {
    console.error(e);
    return json({ error: 'server' }, 503);
  }
}
