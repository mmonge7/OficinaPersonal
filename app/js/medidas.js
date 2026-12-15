// Sala NutriFit → Medidas y stats: mediciones de la báscula (Renpho), guardadas en el Worker de la oficina.
// Llegan por el Atajo de iOS (desde Salud), por el CSV que exporta Renpho o pegadas a mano.
import { settings } from './store.js';

const K = 'oficina.medidas.v1';
export let med = (() => { try { return JSON.parse(localStorage.getItem(K)); } catch { return null; } })();
const save = (m) => { med = m; try { localStorage.setItem(K, JSON.stringify(m)); } catch { /* sin espacio */ } };

async function api(method, body) {
  if (!settings.servidor || !settings.token) throw new Error('Configura el servidor de la oficina en Ajustes');
  const r = await fetch(`${settings.servidor.replace(/\/+$/, '')}/api/medidas`, {
    method, cache: 'no-store',
    headers: { 'X-Oficina': settings.token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
  return j;
}
export const load = async () => { save(await api('GET')); return med; };
export const enviar = async (lista) => { const j = await api('POST', { dias: lista }); await load(); return j; };
export const borrar = async (fecha) => { await api('POST', { borrar: fecha }); await load(); };

// [clave, nombre, unidad, qué es mejor, decimales]
export const METRICAS = [
  ['peso', 'Peso', 'kg', null, 1], ['imc', 'IMC', '', null, 1],
  ['grasa', 'Grasa corporal', '%', 'down', 1], ['grasaKg', 'Masa grasa', 'kg', 'down', 2],
  ['subcut', 'Grasa subcutánea', '%', 'down', 1], ['visceral', 'Grasa visceral', '', 'down', 0],
  ['musculo', 'Músculo', '%', 'up', 1], ['musculoKg', 'Masa muscular', 'kg', 'up', 2],
  ['esq', 'Músculo esquelético', '%', 'up', 1], ['esqKg', 'Masa muscular esquelética', 'kg', 'up', 2],
  ['hueso', 'Hueso', '%', null, 1], ['huesoKg', 'Masa ósea', 'kg', null, 2],
  ['magra', 'Peso sin grasa', 'kg', 'up', 2], ['edadMet', 'Edad metabólica', 'años', 'down', 0],
  ['tmb', 'Metabolismo basal', 'kcal', 'up', 0], ['agua', 'Agua corporal', '%', 'up', 1],
  ['aguaKg', 'Masa de agua', 'kg', null, 2], ['prot', 'Proteína', '%', 'up', 1], ['protKg', 'Masa proteica', 'kg', null, 2],
];

/** Mediciones en orden de fecha: [{fecha, peso, …}] */
export const serie = () => Object.entries(med?.dias || {}).map(([fecha, d]) => ({ fecha, ...d })).sort((a, b) => (a.fecha > b.fecha ? 1 : -1));

// ---------- importar el CSV de Renpho (en español o en inglés) ----------
const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
function campo(h) {
  const t = norm(h); const kg = /kg|masa|mass|lb/.test(t); const has = (...w) => w.some((x) => t.includes(x));
  if (has('fecha', 'date', 'time', 'hora', 'medicion')) return 'fecha';
  if (has('esquel', 'skeletal')) return kg ? 'esqKg' : 'esq';
  if (has('subcut')) return 'subcut';
  if (has('visceral')) return 'visceral';
  if (has('metab') && has('edad', 'age')) return 'edadMet';
  if (has('bmr', 'tmb', 'basal')) return 'tmb';
  if (has('bmi', 'imc')) return 'imc';
  if (has('sin grasa', 'fat-free', 'fat free', 'lean', 'magra', 'libre de grasa')) return 'magra';
  if (has('grasa', 'fat')) return kg ? 'grasaKg' : 'grasa';
  if (has('musc')) return kg ? 'musculoKg' : 'musculo';
  if (has('ose', 'bone', 'hueso')) return kg ? 'huesoKg' : 'hueso';
  if (has('agua', 'water')) return kg ? 'aguaKg' : 'agua';
  if (has('prote')) return kg ? 'protKg' : 'prot';
  if (has('peso', 'weight')) return 'peso';
  return null;
}
const pad = (n) => String(n).padStart(2, '0');
function fecha(v) {
  const s = String(v).trim(); let m;
  if ((m = s.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T,]+(\d{1,2}):(\d{2}))?/))) return [`${m[1]}-${pad(m[2])}-${pad(m[3])}`, m[4] ? `${pad(m[4])}:${m[5]}` : null];
  if ((m = s.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:[ T,]+(\d{1,2}):(\d{2}))?/))) {
    let [d, mo] = [+m[1], +m[2]]; if (mo > 12) [d, mo] = [mo, d]; // día/mes salvo que no cuadre
    return [`${m[3]}-${pad(mo)}-${pad(d)}`, m[4] ? `${pad(m[4])}:${m[5]}` : null];
  }
  const t = Date.parse(s); if (!Number.isNaN(t)) { const x = new Date(t); return [`${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`, `${pad(x.getHours())}:${pad(x.getMinutes())}`]; }
  return [null, null];
}
function filas(txt) {
  const sep = (txt.split('\n')[0].match(/;/g) || []).length > (txt.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const out = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i];
    if (q) { if (c === '"' && txt[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true; else if (c === sep) { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); out.push(row); row = []; cell = ''; } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); out.push(row); }
  return out.filter((r) => r.some((x) => x.trim()));
}
/** Convierte el texto pegado (CSV de Renpho o JSON) en una lista de mediciones */
export function parsear(txt) {
  const t = String(txt || '').trim(); if (!t) throw new Error('No hay nada que importar');
  if (t[0] === '{' || t[0] === '[') { const j = JSON.parse(t); return Array.isArray(j) ? j : Array.isArray(j.dias) ? j.dias : [j]; }
  const [cab, ...rs] = filas(t); const cols = cab.map(campo);
  if (!cols.includes('fecha') || cols.filter(Boolean).length < 2) throw new Error('No reconozco las columnas del CSV');
  const lista = [];
  for (const r of rs) {
    const o = {}; cols.forEach((k, i) => { if (!k || r[i] == null || r[i] === '' || r[i] === '--') return; if (k === 'fecha') { const [f, h] = fecha(r[i]); o.fecha = f; if (h) o.hora = h; } else o[k] = String(r[i]).replace(/[^\d,.-]/g, ''); });
    if (o.fecha && Object.keys(o).length > 1) lista.push({ ...o, fuente: 'renpho-csv' });
  }
  if (!lista.length) throw new Error('El CSV no trae mediciones');
  // Si hay varias mediciones el mismo día, la última manda
  const m = new Map(); for (const o of lista.sort((a, b) => ((a.fecha + (a.hora || '')) > (b.fecha + (b.hora || '')) ? 1 : -1))) m.set(o.fecha, { ...(m.get(o.fecha) || {}), ...o });
  return [...m.values()];
}
