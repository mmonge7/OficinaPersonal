/**
 * Sincronización de la «Oficina de vida»: un Worker de Cloudflare (gratis) con un espacio KV.
 *
 *   GET /api/datos            → {tasks: [...], act}
 *   PUT /api/datos {tasks}    → junta lo que manda el dispositivo con lo guardado (gana la versión más reciente
 *                               de cada tarea, por su campo «act») y devuelve el resultado: {tasks, act}
 *   GET /api/estado           → {ok, tareas}
 *
 * Configuración (Cloudflare → tu Worker → Settings → Variables and Secrets):
 *   APP_TOKEN (secreto) mínimo 24 caracteres; cada petición lo trae en la cabecera X-Oficina
 *   ORIGENES  (texto)   la web de la app, p. ej. https://mmonge7.github.io
 * Y un espacio KV enlazado con el nombre de variable OFICINA.
 */
const MAX_BODY = 2_000_000;
const TOMB_DAYS = 60;

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const reply = (code, data) => new Response(JSON.stringify(data), {
      status: code, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors },
    });
    if (!env.APP_TOKEN || env.APP_TOKEN.length < 24) return reply(500, { error: 'Falta APP_TOKEN (mínimo 24 caracteres) en el Worker' });
    if (!env.OFICINA) return reply(500, { error: 'Falta el espacio KV OFICINA en el Worker' });
    if (!safeEqual(request.headers.get('X-Oficina') || '', env.APP_TOKEN)) {
      await new Promise((r) => setTimeout(r, 500));
      return reply(403, { error: 'Token no válido' });
    }
    const path = new URL(request.url).pathname.replace(/\/+$/, '');
    try {
      const stored = (await env.OFICINA.get('datos', 'json')) || { tasks: [] };
      if (request.method === 'GET' && path === '/api/estado') return reply(200, { ok: true, tareas: stored.tasks.filter((t) => !t.borrado).length });
      if (request.method === 'GET' && path === '/api/datos') return reply(200, stored);
      if (request.method === 'PUT' && path === '/api/datos') {
        const raw = await request.text();
        if (raw.length > MAX_BODY) return reply(413, { error: 'Demasiados datos' });
        let body; try { body = JSON.parse(raw); } catch { return reply(400, { error: 'JSON no válido' }); }
        if (!Array.isArray(body.tasks)) return reply(400, { error: 'Falta «tasks»' });
        const tasks = merge(stored.tasks, body.tasks.filter(valid));
        const out = { tasks, act: new Date().toISOString() };
        // Copia del día anterior por si algo sale mal (se puede recuperar desde el panel de KV)
        const day = out.act.slice(0, 10);
        if (stored.act && stored.act.slice(0, 10) !== day) await env.OFICINA.put(`copia-${stored.act.slice(0, 10)}`, JSON.stringify(stored), { expirationTtl: 30 * 86400 });
        await env.OFICINA.put('datos', JSON.stringify(out));
        return reply(200, out);
      }
      return reply(404, { error: 'No existe' });
    } catch (e) {
      return reply(500, { error: e.message || 'Error' });
    }
  },
};

function valid(t) { return t && typeof t.id === 'string' && t.id.length <= 40 && typeof t.act === 'string'; }

function merge(a = [], b = []) {
  const m = new Map();
  for (const t of [...a, ...b]) { const o = m.get(t.id); if (!o || (t.act || '') > (o.act || '')) m.set(t.id, t); }
  const limit = new Date(Date.now() - TOMB_DAYS * 864e5).toISOString();
  return [...m.values()].filter((t) => !t.borrado || t.act > limit);
}

function corsHeaders(request, env) {
  const origin = (request.headers.get('Origin') || '').replace(/\/+$/, '');
  const allowed = (env.ORIGENES || '').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
  if (!origin || !(allowed.includes(origin) || allowed.includes('*'))) return {};
  return { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Access-Control-Allow-Headers': 'X-Oficina, Content-Type', 'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS', 'Access-Control-Max-Age': '86400' };
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
