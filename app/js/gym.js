// Sala NutriFit → Gym y deporte: entrenos de Hevy y anillos del Apple Watch, leídos del Worker de la oficina.
// Hevy avisa al Worker al guardar un entreno (o se lee al pulsar «Traer de Hevy»); el Watch lo manda un Atajo de iOS.
import { settings } from './store.js';
import { dayKey, mondayOf } from './rooms.js';

const K = 'oficina.gym.v1';
export let gym = (() => { try { return JSON.parse(localStorage.getItem(K)); } catch { return null; } })();
const save = (g) => { gym = g; try { localStorage.setItem(K, JSON.stringify(g)); } catch { /* sin espacio */ } };

async function api(method, path, body) {
  if (!settings.servidor || !settings.token) throw new Error('Configura el servidor de la oficina en Ajustes');
  const r = await fetch(`${settings.servidor.replace(/\/+$/, '')}/api/${path}`, {
    method, cache: 'no-store',
    headers: { 'X-Oficina': settings.token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
  return j;
}
export const load = async () => { save(await api('GET', 'gym')); return gym; };
export const traerHevy = async () => { save(await api('POST', 'gym/hevy')); return gym; };
export const guardarObjetivos = async (o) => { save(await api('PUT', 'gym/objetivos', o)); return gym; };

// ---------- cálculos ----------
const isWarm = (s) => s[4] === 'w';
export const volumen = (w) => w.ej.reduce((a, e) => a + e.s.reduce((b, s) => b + (isWarm(s) ? 0 : (s[0] || 0) * (s[1] || 0)), 0), 0);
export const minutos = (w) => Math.max(0, Math.round((new Date(w.fin) - new Date(w.ini)) / 60000));
export const series = (w) => w.ej.reduce((a, e) => a + e.s.filter((s) => !isWarm(s)).length, 0);
const e1rm = (kg, r) => (kg && r ? kg * (1 + Math.min(r, 12) / 30) : 0); // Epley, fiable hasta ~12 reps
export const dia = (w) => dayKey(new Date(w.ini));

/** La mejor serie de un ejercicio en un entreno (por 1RM estimado), como texto */
export function mejorSerie(e) {
  let best = null;
  for (const s of e.s) {
    if (isWarm(s)) continue;
    if (s[0] && s[1]) { if (!best || e1rm(s[0], s[1]) > best.v) best = { v: e1rm(s[0], s[1]), t: `${fmt(s[0])} kg × ${s[1]}` }; }
    else if (!best && s[1]) best = { v: 0, t: `${s[1]} reps` };
    else if (!best && s[2]) best = { v: 0, t: `${Math.round(s[2] / 60)} min` };
  }
  return best ? best.t : '';
}

export function semana(entrenos, d = new Date()) {
  const lun = mondayOf(d); const lunPas = new Date(lun); lunPas.setDate(lun.getDate() - 7);
  const esta = entrenos.filter((w) => new Date(w.ini) >= lun);
  // La semana pasada hasta el mismo momento, para comparar igual con igual a mitad de semana
  const tope = new Date(d.getTime() - 7 * 864e5);
  const pasada = entrenos.filter((w) => new Date(w.ini) >= lunPas && new Date(w.ini) < tope);
  return {
    n: esta.length, vol: esta.reduce((a, w) => a + volumen(w), 0), min: esta.reduce((a, w) => a + minutos(w), 0),
    volPas: pasada.reduce((a, w) => a + volumen(w), 0), nPas: pasada.length,
  };
}

/** Récords: mejor 1RM estimado de cada ejercicio entrenado en las últimas 4 semanas; «nuevo» si es de las 2 últimas */
export function records(entrenos, n = 6) {
  const now = Date.now(); const m = new Map();
  for (const w of entrenos) {
    const t = new Date(w.ini).getTime();
    for (const e of w.ej) for (const s of e.s) {
      if (isWarm(s)) continue; const v = e1rm(s[0], s[1]); if (!v) continue;
      const k = e.tpl || e.n; const o = m.get(k) || { n: e.n, v: 0, cuando: 0, ultimo: 0 };
      if (v > o.v) Object.assign(o, { v, cuando: t, serie: `${fmt(s[0])} kg × ${s[1]}` });
      o.ultimo = Math.max(o.ultimo, t); m.set(k, o);
    }
  }
  return [...m.values()].filter((o) => now - o.ultimo < 28 * 864e5)
    .map((o) => ({ ...o, nuevo: now - o.cuando < 14 * 864e5 })).sort((a, b) => b.v - a.v).slice(0, n);
}

export const fmt = (x, d = 1) => Number(x || 0).toLocaleString('es-ES', { maximumFractionDigits: d });
export const ultimos7 = (d = new Date()) => [...Array(7)].map((_, i) => { const x = new Date(d); x.setDate(d.getDate() - 6 + i); return x; });

// ---------- Plan semanal y progresión (A + C) ----------
export const MUSC = {
  chest: 'Pecho', shoulders: 'Hombros', triceps: 'Tríceps', biceps: 'Bíceps', forearms: 'Antebrazos', lats: 'Dorsales',
  upper_back: 'Espalda alta', lower_back: 'Lumbares', traps: 'Trapecio', abdominals: 'Abdomen', quadriceps: 'Cuádriceps',
  hamstrings: 'Isquios', glutes: 'Glúteos', calves: 'Gemelos', abductors: 'Abductores', adductors: 'Aductores',
  neck: 'Cuello', cardio: 'Cardio', full_body: 'Cuerpo entero', other: 'Otros',
};
const working = (e) => e.s.filter((s) => !isWarm(s));
const lastDone = (entrenos) => { const m = {}; for (const w of entrenos) if (w.r && (!m[w.r] || w.ini > m[w.r])) m[w.r] = w.ini; return m; };

/** Carpeta activa (la de la rutina del último entreno) y sus rutinas, en orden de rotación */
export function plan(g) {
  const rut = g.rutinas || []; if (!rut.length) return null;
  const ent = g.entrenos || []; const ld = lastDone(ent);
  const ultimo = ent.find((w) => w.r && rut.some((r) => r.id === w.r));
  const folder = ultimo ? rut.find((r) => r.id === ultimo.r).f : rut[0].f;
  const lista = rut.filter((r) => r.f === folder).sort((a, b) => (a.t > b.t ? 1 : -1));
  // Toca la rutina que hace más tiempo que no haces (las nunca hechas, primero)
  const orden = [...lista].sort((a, b) => (ld[a.id] || '') > (ld[b.id] || '') ? 1 : (ld[a.id] || '') < (ld[b.id] || '') ? -1 : 0);
  const objetivo = lista.length >= 2 && lista.length <= 7 ? lista.length : null;
  return { carpeta: g.carpetas?.[folder]?.t || (folder == null ? 'Rutinas' : 'Carpeta'), lista, toca: orden[0], ld, objetivo };
}

/** Consejo de progresión para un ejercicio de rutina, mirando la última vez que lo hiciste */
export function consejo(re, entrenos) {
  const prev = entrenos.find((w) => w.ej.some((e) => e.tpl === re.tpl && working(e).length));
  if (!prev) return { txt: 'Primera vez: busca un peso cómodo', k: 'new' };
  const e = prev.ej.find((x) => x.tpl === re.tpl); const ws = working(e).filter((s) => s[1]);
  if (!ws.length) return null;
  const kg = Math.max(...ws.map((s) => s[0] || 0)); const top = ws.filter((s) => (s[0] || 0) === kg);
  const rs = working(re); const fin = Math.max(0, ...rs.map((s) => s[3] || s[1] || 0)); const ini = Math.min(...rs.map((s) => s[2] || s[1] || 99));
  const minReps = Math.min(...top.map((s) => s[1]));
  const ult = `${kg ? `${fmt(kg)} kg × ` : ''}${top.map((s) => s[1]).join('/')}`;
  if (!kg) return fin && minReps >= fin ? { txt: `Última: ${ult}. Añade lastre o más reps`, k: 'up' } : { txt: `Última: ${ult}`, k: 'eq' };
  const paso = kg < 20 ? 1 : 2.5;
  if (fin && minReps >= fin) return { txt: `Última: ${ult}. Sube a ${fmt(kg + paso)} kg`, k: 'up' };
  if (ini < 99 && minReps < ini) return { txt: `Última: ${ult}. Mantén ${fmt(kg)} kg hasta llegar a ${ini} reps`, k: 'down' };
  return { txt: `Última: ${ult}. Mismo peso, busca +1 rep`, k: 'eq' };
}

/** Series efectivas por grupo muscular en una semana (principal 1, secundarios 0,5) */
export function seriesMusculo(entrenos, musculos, desde, hasta) {
  const m = {};
  for (const w of entrenos) {
    const t = new Date(w.ini); if (t < desde || t >= hasta) continue;
    for (const e of w.ej) {
      const n = working(e).length; const g = musculos[e.tpl]; if (!n || !g) continue;
      m[g[0]] = (m[g[0]] || 0) + n; for (const s of g.slice(1)) m[s] = (m[s] || 0) + n / 2;
    }
  }
  return Object.entries(m).filter(([k]) => k !== 'cardio' && k !== 'other').sort((a, b) => b[1] - a[1]);
}

/** Progresión de los ejercicios principales: mejor 1RM estimado por semana, 12 semanas */
export function progresion(entrenos, n = 6) {
  const lun = mondayOf(); const semanas = 12; const cuenta = {}; const datos = {};
  for (const w of entrenos) {
    const wk = Math.floor((lun - mondayOf(new Date(w.ini))) / (7 * 864e5)); if (wk < 0 || wk >= semanas) continue;
    for (const e of w.ej) {
      const k = e.tpl || e.n; let best = 0;
      for (const s of working(e)) best = Math.max(best, e1rm(s[0], s[1]));
      if (!best) continue;
      cuenta[k] = (cuenta[k] || 0) + 1;
      const d = datos[k] || (datos[k] = { n: e.n, w: Array(semanas).fill(0) }); d.w[semanas - 1 - wk] = Math.max(d.w[semanas - 1 - wk], best);
    }
  }
  return Object.keys(cuenta).sort((a, b) => cuenta[b] - cuenta[a]).slice(0, n).map((k) => {
    const d = datos[k]; const rec = Math.max(...d.w.slice(-2)); const ant = Math.max(...d.w.slice(-8, -4));
    const vals = d.w.filter(Boolean); const cambio = rec && ant ? Math.round((100 * (rec - ant)) / ant) : null;
    const semSin = (() => { const maxAll = Math.max(...d.w); const i = d.w.lastIndexOf(maxAll); return semanas - 1 - i; })();
    const estado = cambio == null ? 'nuevo' : cambio >= 2 ? 'sube' : cambio <= -3 ? 'baja' : semSin >= 3 ? 'estancado' : 'estable';
    return { n: d.n, w: d.w, actual: vals[vals.length - 1] || 0, cambio, estado };
  });
}

/** Racha: semanas seguidas (hasta la pasada) cumpliendo el objetivo de entrenos */
export function racha(entrenos, objetivo) {
  let n = 0; const lun = mondayOf();
  for (let i = 1; i < 52; i++) {
    const a = new Date(lun); a.setDate(lun.getDate() - 7 * i); const b = new Date(a); b.setDate(a.getDate() + 7);
    if (entrenos.filter((w) => new Date(w.ini) >= a && new Date(w.ini) < b).length >= objetivo) n++; else break;
  }
  return n;
}
