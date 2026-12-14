/**
 * Sincronización de la «Oficina de vida»: un Worker de Cloudflare (gratis) con un espacio KV.
 *
 *   GET  /api/datos               → {tasks: [...], act}
 *   PUT  /api/datos {tasks}       → junta lo que manda el dispositivo con lo guardado (gana la versión más reciente
 *                                   de cada tarea, por su campo «act») y devuelve el resultado: {tasks, act}
 *   GET  /api/estado              → {ok, tareas, hevy}
 *
 * Gym y deporte:
 *   GET  /api/gym                 → {entrenos, salud, objetivos, hevy}  (lo que pinta la sala)
 *   POST /api/gym/hevy            → trae ya de Hevy los entrenos nuevos (además de la lectura automática diaria)
 *   PUT  /api/gym/objetivos {...} → guarda tus objetivos (kcal, ejercicio, pie, pasos, gymSemana)
 *   POST /api/salud {...}         → lo manda el Atajo de iOS con los datos del Apple Watch de un día:
 *                                   {fecha:"2026-12-14", kcal, ejercicio, pie, pasos, fc, peso}
 *
 * Configuración (Cloudflare → tu Worker → Settings → Variables and Secrets):
 *   APP_TOKEN (secreto) mínimo 24 caracteres; cada petición lo trae en la cabecera X-Oficina
 *   ORIGENES  (texto)   la web de la app, p. ej. https://mmonge7.github.io
 *   HEVY_KEY  (secreto) tu clave de la API de Hevy (hevy.com → Settings → Developer, requiere Hevy Pro)
 * Un espacio KV enlazado con el nombre de variable OFICINA.
 * Y un disparador Cron (Settings → Triggers → Cron) para leer Hevy una vez al día, p. ej. «0 5 * * *».
 */
const MAX_BODY = 2_000_000;
const TOMB_DAYS = 60;
const HEVY = 'https://api.hevyapp.com/v1';
const HEVY_PAGES_PER_RUN = 25; // páginas de 10 entrenos por lectura; si hay más, sigue en la siguiente
const SALUD_DAYS = 400;
const TZ = 'Europe/Madrid';
const OBJ_DEF = { kcal: 500, ejercicio: 30, pie: 12, pasos: 8000, gymSemana: 3 };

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
    const m = request.method;
    const readBody = async () => {
      const raw = await request.text();
      if (raw.length > MAX_BODY) throw new HttpError(413, 'Demasiados datos');
      try { return JSON.parse(raw); } catch { throw new HttpError(400, 'JSON no válido'); }
    };
    try {
      if (m === 'GET' && path === '/api/estado') {
        const stored = (await env.OFICINA.get('datos', 'json')) || { tasks: [] };
        const gym = await getGym(env);
        return reply(200, { ok: true, tareas: stored.tasks.filter((t) => !t.borrado).length, hevy: hevyInfo(env, gym) });
      }
      if (m === 'GET' && path === '/api/datos') return reply(200, (await env.OFICINA.get('datos', 'json')) || { tasks: [] });
      if (m === 'PUT' && path === '/api/datos') {
        const body = await readBody();
        if (!Array.isArray(body.tasks)) return reply(400, { error: 'Falta «tasks»' });
        const stored = (await env.OFICINA.get('datos', 'json')) || { tasks: [] };
        const tasks = merge(stored.tasks, body.tasks.filter(valid));
        const out = { tasks, act: new Date().toISOString() };
        // Copia del día anterior por si algo sale mal (se puede recuperar desde el panel de KV)
        const day = out.act.slice(0, 10);
        if (stored.act && stored.act.slice(0, 10) !== day) await env.OFICINA.put(`copia-${stored.act.slice(0, 10)}`, JSON.stringify(stored), { expirationTtl: 30 * 86400 });
        await env.OFICINA.put('datos', JSON.stringify(out));
        return reply(200, out);
      }

      // ---------- Gym y deporte ----------
      if (m === 'GET' && path === '/api/gym') return reply(200, await gymView(env));
      if (m === 'POST' && path === '/api/gym/hevy') {
        if (!env.HEVY_KEY) return reply(400, { error: 'Falta HEVY_KEY en el Worker' });
        await syncHevy(env);
        return reply(200, await gymView(env));
      }
      if (m === 'PUT' && path === '/api/gym/objetivos') {
        const body = await readBody();
        const o = { ...OBJ_DEF, ...((await env.OFICINA.get('objetivos', 'json')) || {}) };
        for (const k of Object.keys(OBJ_DEF)) { const v = num(body[k]); if (v != null && v >= 0 && v < 100000) o[k] = v; }
        await env.OFICINA.put('objetivos', JSON.stringify(o));
        return reply(200, await gymView(env));
      }
      if (m === 'POST' && path === '/api/salud') {
        const body = await readBody();
        const dias = Array.isArray(body) ? body : Array.isArray(body.dias) ? body.dias : [body];
        const salud = (await env.OFICINA.get('salud', 'json')) || { dias: {} };
        let n = 0;
        for (const d of dias.slice(0, 31)) {
          const fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(d?.fecha || '').trim()) ? String(d.fecha).trim() : hoyLocal();
          const row = { ...(salud.dias[fecha] || {}) };
          for (const k of ['kcal', 'ejercicio', 'pie', 'pasos', 'fc', 'peso', 'distancia']) { const v = num(d?.[k]); if (v != null) row[k] = Math.round(v * 10) / 10; }
          row.act = new Date().toISOString();
          salud.dias[fecha] = row; n++;
        }
        const keys = Object.keys(salud.dias).sort();
        for (const k of keys.slice(0, Math.max(0, keys.length - SALUD_DAYS))) delete salud.dias[k];
        await env.OFICINA.put('salud', JSON.stringify(salud));
        return reply(200, { ok: true, dias: n });
      }
      return reply(404, { error: 'No existe' });
    } catch (e) {
      return reply(e.status || 500, { error: e.message || 'Error' });
    }
  },

  // Lectura automática de Hevy (disparador Cron del Worker, una vez al día)
  async scheduled(event, env, ctx) {
    if (env.HEVY_KEY && env.OFICINA) ctx.waitUntil(syncHevy(env).catch(() => {}));
  },
};

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

// ---------- Hevy ----------
async function getGym(env) { return (await env.OFICINA.get('gym', 'json')) || { entrenos: {}, since: null, cursor: null }; }
const hevyInfo = (env, g) => ({ configurado: !!env.HEVY_KEY, ultima: g.ultima || null, error: g.error || null, pendiente: !!g.cursor });

async function gymView(env) {
  const [g, salud, obj] = await Promise.all([getGym(env), env.OFICINA.get('salud', 'json'), env.OFICINA.get('objetivos', 'json')]);
  const entrenos = Object.values(g.entrenos).sort((a, b) => (b.ini > a.ini ? 1 : -1));
  return { entrenos, salud: (salud || { dias: {} }).dias, objetivos: { ...OBJ_DEF, ...(obj || {}) }, hevy: hevyInfo(env, g) };
}

/**
 * Trae los cambios de Hevy con /workouts/events?since=… (entrenos nuevos, editados y borrados).
 * La primera vez trae todo el historial; si es muy largo, lo hace en varias tandas (cursor).
 */
async function syncHevy(env) {
  const g = await getGym(env);
  const started = new Date().toISOString();
  const cur = g.cursor || { since: g.since || '1970-01-01T00:00:00Z', page: 1, started };
  try {
    let page = cur.page; let fin = false;
    for (let i = 0; i < HEVY_PAGES_PER_RUN; i++) {
      const r = await fetch(`${HEVY}/workouts/events?page=${page}&pageSize=10&since=${encodeURIComponent(cur.since)}`, {
        headers: { 'api-key': env.HEVY_KEY, accept: 'application/json' },
      });
      if (r.status === 404) { fin = true; break; } // sin eventos
      if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? 'Hevy rechaza la clave (HEVY_KEY)' : `Hevy respondió ${r.status}`);
      const j = await r.json();
      const pages = j.page_count || 0;
      for (const ev of j.events || []) {
        if (ev.type === 'deleted' && ev.id) delete g.entrenos[ev.id];
        else if (ev.workout?.id) g.entrenos[ev.workout.id] = compact(ev.workout);
      }
      if (page >= pages) { fin = true; break; }
      page++;
    }
    if (!fin) g.cursor = { ...cur, page };
    else { g.cursor = null; g.since = cur.started; }
    g.ultima = started; g.error = null;
  } catch (e) {
    g.error = e.message; g.ultima = started;
  }
  await env.OFICINA.put('gym', JSON.stringify(g));
  return g;
}

// Guarda lo justo de cada entreno: series como [kg, reps, segundos, metros, tipo]
function compact(w) {
  return {
    id: w.id, t: String(w.title || 'Entreno').slice(0, 80), ini: w.start_time, fin: w.end_time,
    ej: (w.exercises || []).map((e) => ({
      n: String(e.title || '').slice(0, 80), tpl: e.exercise_template_id || null,
      s: (e.sets || []).map((s) => [s.weight_kg ?? null, s.reps ?? null, s.duration_seconds ?? null, s.distance_meters ?? null, (s.type || 'normal')[0]]),
    })),
  };
}

// ---------- utilidades ----------
function num(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let t = String(v).replace(/\s/g, '');
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, ''); // 9.876 → 9876 (miles a la española)
  const n = Number(t.replace(',', '.').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : null;
}
function hoyLocal() { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }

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
  return { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Access-Control-Allow-Headers': 'X-Oficina, Content-Type', 'Access-Control-Allow-Methods': 'GET, PUT, POST, OPTIONS', 'Access-Control-Max-Age': '86400' };
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
