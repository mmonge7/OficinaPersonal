// Sala NutriFit → Gym y deporte: entrenos de Hevy y anillos del Apple Watch, leídos del Worker de la oficina.
// Hevy lo lee el Worker una vez al día (o al pulsar «Traer de Hevy»); el Watch lo manda un Atajo de iOS.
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
