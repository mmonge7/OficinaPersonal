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
 *   POST /api/hevy/aviso          → lo llama Hevy al guardar un entreno (webhook); cabecera Authorization = APP_TOKEN
 *   PUT  /api/gym/objetivos {...} → guarda tus objetivos (kcal, ejercicio, pie, pasos, gymSemana)
 *   GET  /api/medidas             → {dias: {fecha: {peso, imc, grasa, …}}} (báscula Renpho)
 *   POST /api/medidas {...}       → una medición o una lista (Atajo, CSV de Renpho, capturas); {borrar:"fecha"} borra un día
 *   GET  /api/extras              → {items: [...], conf, act} (Consumos extra: alcohol, caprichos, cafeína, suplementos)
 *   PUT  /api/extras {items, conf}→ junta por «act» como las tareas y devuelve el resultado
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
const HEVY_PAGES_PER_RUN = 20; // páginas de 10 entrenos por lectura; si hay más, sigue en la siguiente
const SALUD_DAYS = 400;
const TZ = 'Europe/Madrid';
const OBJ_DEF = { kcal: 500, ejercicio: 30, pie: 12, pasos: 10000, gymSemana: 3 };
// Métricas de la báscula (Renpho): peso, imc, % y kg de grasa, grasa subcutánea %, visceral, músculo % y kg,
// músculo esquelético % y kg, hueso % y kg, peso sin grasa, edad metabólica, TMB, agua % y kg, proteína % y kg
const MED_CAMPOS = ['peso', 'imc', 'grasa', 'grasaKg', 'subcut', 'visceral', 'musculo', 'musculoKg', 'esq', 'esqKg', 'hueso', 'huesoKg', 'magra', 'edadMet', 'tmb', 'agua', 'aguaKg', 'prot', 'protKg'];
const GYM_V = 2; // sube si cambia lo que se guarda de cada entreno: fuerza a releer todo el historial

export default {
  async fetch(request, env, ctx) {
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const reply = (code, data) => new Response(JSON.stringify(data), {
      status: code, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors },
    });
    if (!env.APP_TOKEN || env.APP_TOKEN.length < 24) return reply(500, { error: 'Falta APP_TOKEN (mínimo 24 caracteres) en el Worker' });
    if (!env.OFICINA) return reply(500, { error: 'Falta el espacio KV OFICINA en el Worker' });
    // Aviso de Hevy al guardar un entreno (hevy.com/settings?developer → URL + token de autorización = tu APP_TOKEN)
    if (request.method === 'POST' && new URL(request.url).pathname.replace(/\/+$/, '') === '/api/hevy/aviso') {
      const auth = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
      if (!safeEqual(auth, env.APP_TOKEN)) return reply(403, { error: 'Token no válido' });
      if (env.HEVY_KEY) ctx.waitUntil(syncHevy(env).catch(() => {})); // Hevy pide responder en menos de 5 s
      return reply(200, { ok: true });
    }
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
      // ---------- Medidas y stats (báscula Renpho) ----------
      if (m === 'GET' && path === '/api/medidas') return reply(200, (await env.OFICINA.get('medidas', 'json')) || { dias: {} });
      if (m === 'POST' && path === '/api/medidas') {
        const body = await readBody();
        const lista = Array.isArray(body) ? body : Array.isArray(body.dias) ? body.dias : [body];
        const med = (await env.OFICINA.get('medidas', 'json')) || { dias: {} };
        let n = 0;
        for (const d of lista.slice(0, 3000)) {
          const fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(d?.fecha || '').trim()) ? String(d.fecha).trim() : hoyLocal();
          const row = { ...(med.dias[fecha] || {}) }; let algo = false;
          for (const k of MED_CAMPOS) { const v = num(d?.[k]); if (v != null && v >= 0 && v < 10000) { row[k] = Math.round(v * 100) / 100; algo = true; } }
          if (!algo) continue;
          if (typeof d.hora === 'string' && /^\d{1,2}:\d{2}/.test(d.hora)) row.hora = d.hora.slice(0, 5);
          row.fuente = String(d.fuente || row.fuente || 'renpho').slice(0, 20); row.act = new Date().toISOString();
          med.dias[fecha] = row; n++;
        }
        if (body.borrar && /^\d{4}-\d{2}-\d{2}$/.test(body.borrar)) { delete med.dias[body.borrar]; n++; }
        await env.OFICINA.put('medidas', JSON.stringify(med));
        return reply(200, { ok: true, dias: n, total: Object.keys(med.dias).length });
      }
      // ---------- Consumos extra ----------
      if (m === 'GET' && path === '/api/extras') return reply(200, (await env.OFICINA.get('extras', 'json')) || { items: [] });
      if (m === 'PUT' && path === '/api/extras') {
        const body = await readBody();
        if (!Array.isArray(body.items)) return reply(400, { error: 'Falta «items»' });
        const st = (await env.OFICINA.get('extras', 'json')) || { items: [] };
        const ok = (x) => valid(x) && /^\d{4}-\d{2}-\d{2}$/.test(x.f || '') && typeof x.tipo === 'string' && x.tipo.length <= 30;
        const limite = new Date(Date.now() - 800 * 864e5).toISOString().slice(0, 10);
        const items = merge(st.items, body.items.filter(ok)).filter((x) => x.f >= limite);
        const c = body.conf && typeof body.conf === 'object' && typeof body.conf.act === 'string' ? body.conf : null;
        const conf = c && (!st.conf || c.act > (st.conf.act || '')) ? c : st.conf;
        const out = { items, conf, act: new Date().toISOString() };
        await env.OFICINA.put('extras', JSON.stringify(out));
        return reply(200, out);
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
          // Objetivos de los anillos de Apple, si el Atajo los manda (objKcal, objEjercicio, objPie, objPasos)
          const o = {}; for (const [k, c] of [['objKcal', 'kcal'], ['objEjercicio', 'ejercicio'], ['objPie', 'pie'], ['objPasos', 'pasos']]) { const v = num(d?.[k]); if (v != null && v > 0 && v < 100000) o[c] = v; }
          if (Object.keys(o).length) await env.OFICINA.put('objetivos', JSON.stringify({ ...OBJ_DEF, ...((await env.OFICINA.get('objetivos', 'json')) || {}), ...o }));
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
async function getGym(env) {
  const g = (await env.OFICINA.get('gym', 'json')) || {};
  if (g.v !== GYM_V) return { v: GYM_V, entrenos: {}, since: null, cursor: null, ultima: g.ultima || null };
  return g;
}
const hevyInfo = (env, g) => ({ configurado: !!env.HEVY_KEY, ultima: g.ultima || null, error: g.error || null, pendiente: !!g.cursor });

async function gymView(env) {
  const [g, salud, obj, extra] = await Promise.all([getGym(env), env.OFICINA.get('salud', 'json'), env.OFICINA.get('objetivos', 'json'), env.OFICINA.get('hevyextra', 'json')]);
  const entrenos = Object.values(g.entrenos).sort((a, b) => (b.ini > a.ini ? 1 : -1));
  const x = extra || {};
  return {
    entrenos, salud: (salud || { dias: {} }).dias, objetivos: { ...OBJ_DEF, ...(obj || {}) }, hevy: hevyInfo(env, g),
    rutinas: x.rutinas || [], carpetas: x.carpetas || {}, musculos: x.musculos || {}, medidas: x.medidas || [],
  };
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
  if (!g.error) await syncExtras(env, g).catch((e) => { g.error = `Hevy (rutinas): ${e.message}`; });
  return g;
}

const hevyGet = async (env, path) => {
  const r = await fetch(`${HEVY}${path}`, { headers: { 'api-key': env.HEVY_KEY, accept: 'application/json' } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Hevy respondió ${r.status}`);
  return r.json();
};
async function allPages(env, path, key, size, max) {
  const out = [];
  for (let p = 1; p <= max; p++) {
    const j = await hevyGet(env, `${path}?page=${p}&pageSize=${size}`); if (!j) break;
    out.push(...(j[key] || [])); if (p >= (j.page_count || 0)) break;
  }
  return out;
}

/**
 * Rutinas (con series y repes objetivo), carpetas, grupo muscular de cada ejercicio y medidas corporales.
 * Las rutinas y medidas se leen en cada lectura; los grupos musculares, una vez por semana.
 */
async function syncExtras(env, g) {
  const x = (await env.OFICINA.get('hevyextra', 'json')) || {};
  const [rut, carp, med] = await Promise.all([
    allPages(env, '/routines', 'routines', 10, 6), allPages(env, '/routine_folders', 'routine_folders', 10, 2), allPages(env, '/body_measurements', 'body_measurements', 10, 2),
  ]);
  x.rutinas = rut.map((r) => ({
    id: r.id, t: String(r.title || '').slice(0, 80), f: r.folder_id ?? null, act: r.updated_at,
    ej: (r.exercises || []).map((e) => ({
      n: String(e.title || '').slice(0, 80), tpl: e.exercise_template_id || null, rest: e.rest_seconds ?? null,
      s: (e.sets || []).map((s) => [s.weight_kg ?? null, s.reps ?? null, s.rep_range?.start ?? null, s.rep_range?.end ?? null, (s.type || 'normal')[0]]),
    })),
  }));
  x.carpetas = Object.fromEntries(carp.map((c) => [c.id, { t: c.title, i: c.index }]));
  x.medidas = med.map((m) => ({ fecha: m.date, peso: m.weight_kg ?? null, grasa: m.fat_percent ?? null, magra: m.lean_mass_kg ?? null, cintura: m.waist ?? null }))
    .filter((m) => m.peso != null || m.grasa != null || m.cintura != null).sort((a, b) => (a.fecha > b.fecha ? 1 : -1));
  // Grupos musculares: solo de los ejercicios que usas, refrescado cada 7 días o si aparece uno nuevo
  const usados = new Set([...Object.values(g.entrenos).flatMap((w) => w.ej.map((e) => e.tpl)), ...x.rutinas.flatMap((r) => r.ej.map((e) => e.tpl))].filter(Boolean));
  x.musculos = x.musculos || {};
  const falta = [...usados].some((t) => !x.musculos[t]);
  if (falta || !x.musculosAct || Date.now() - new Date(x.musculosAct) > 7 * 864e5) {
    const tpls = await allPages(env, '/exercise_templates', 'exercise_templates', 100, 15);
    const m = {}; for (const t of tpls) if (usados.has(t.id)) m[t.id] = [t.primary_muscle_group || 'other', ...(t.secondary_muscle_groups || [])];
    x.musculos = m; x.musculosAct = new Date().toISOString();
  }
  await env.OFICINA.put('hevyextra', JSON.stringify(x));
}

// Guarda lo justo de cada entreno: series como [kg, reps, segundos, metros, tipo]
function compact(w) {
  return {
    id: w.id, t: String(w.title || 'Entreno').slice(0, 80), ini: w.start_time, fin: w.end_time, r: w.routine_id || null,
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
