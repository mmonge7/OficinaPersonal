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
  const t = norm(h); const kg = !t.includes('%') && /kg|masa|mass|lb/.test(t); const has = (...w) => w.some((x) => t.includes(x));
  // Objetivos y recomendaciones de Renpho: no son mediciones y pisarían el peso o la grasa reales
  if (has('optim', 'ideal', 'objetivo', 'target', 'goal', 'control') || (has('nivel', 'level') && !has('visceral'))) return null;
  if (has('fecha', 'date', 'time', 'hora', 'medicion')) return 'fecha'; // Renpho los manda juntos o en dos columnas (Date y Time)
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
const MESES = { ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12 };
/** Lee una celda de fecha, de hora o de ambas: [fecha o null, hora o null]. mdy: el archivo pone el mes delante */
function fecha(v, mdy = false) {
  const s = norm(v).trim(); let m; let hora = null; let f = null;
  if ((m = s.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?/))) {
    let h = +m[1]; if (m[3]) h = (h % 12) + (m[3] === 'p' ? 12 : 0);
    if (h < 24 && +m[2] < 60) hora = `${pad(h)}:${m[2]}`;
  }
  const poner = (a, mo, d) => { if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) f = `${a < 100 ? 2000 + +a : a}-${pad(+mo)}-${pad(+d)}`; };
  if ((m = s.match(/(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})/))) poner(m[1], m[2], m[3]);
  else if ((m = s.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/))) {
    let [d, mo] = mdy ? [+m[2], +m[1]] : [+m[1], +m[2]]; if (mo > 12) [d, mo] = [mo, d]; // día/mes salvo que no cuadre
    poner(m[3], mo, d);
  } else if ((m = s.match(/(\d{1,2})[\s-]+(?:de\s+)?([a-z]{3})[a-z]*\.?,?[\s-]+(?:de\s+)?(\d{4})/)) && MESES[m[2]]) poner(m[3], MESES[m[2]], m[1]); // 30 dic 2026
  else if ((m = s.match(/([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/)) && MESES[m[1]]) poner(m[3], MESES[m[1]], m[2]); // Dec 30, 2026
  return [f, hora];
}
/** Número de una celda: «75,3», «75.3 kg», «1,650» kcal */
function numero(v, k, cab) {
  let s = String(v).replace(/[^\d,.-]/g, ''); if (!/\d/.test(s)) return null;
  if (k === 'tmb' && /^\d{1,3}[.,]\d{3}$/.test(s)) s = s.replace(/[.,]/, '');
  else if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else s = s.replace(',', '.');
  const n = Number(s); if (!Number.isFinite(n)) return null;
  return /\blbs?\b/.test(`${norm(cab)} ${norm(v).replace(/[\d.,]/g, ' ')}`) ? Math.round(n * 45.359237) / 100 : n; // libras a kg
}
function filas(txt) {
  // Separador: el que deja reconocer más columnas en alguna de las primeras filas
  const cuenta = (c) => Math.max(...txt.split('\n').slice(0, 10).map((l) => l.split(c).filter(campo).length));
  const sep = [',', ';', '\t'].reduce((a, c) => (cuenta(c) > cuenta(a) ? c : a));
  const out = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i];
    if (q) { if (c === '"' && txt[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true; else if (c === sep) { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); out.push(row); row = []; cell = ''; } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); out.push(row); }
  return out.filter((r) => r.some((x) => x.trim()));
}
/** Lee el archivo elegido aunque no venga en UTF-8 (UTF-16 o Windows) */
export async function leerArchivo(f) {
  const b = new Uint8Array(await f.arrayBuffer());
  if (b[0] === 0x50 && b[1] === 0x4b) throw new Error('Es un archivo de Excel o ZIP, no un CSV. Ábrelo y guárdalo como CSV');
  if ((b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff)) return new TextDecoder(b[0] === 0xff ? 'utf-16le' : 'utf-16be').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
}
/** Convierte el texto pegado (CSV de Renpho o JSON) en una lista de mediciones */
export function parsear(txt) {
  const t = String(txt || '').trim(); if (!t) throw new Error('No hay nada que importar');
  if (t[0] === '{' || t[0] === '[') { const j = JSON.parse(t); return Array.isArray(j) ? j : Array.isArray(j.dias) ? j.dias : [j]; }
  const todas = filas(t);
  // La cabecera puede no ser la primera fila (título, usuario…)
  const iCab = todas.slice(0, 10).findIndex((r) => { const c = r.map(campo); return c.includes('fecha') && c.some((k) => k && k !== 'fecha'); });
  if (iCab < 0) throw new Error(`No reconozco las columnas del CSV (${(todas[0] || []).slice(0, 6).join(', ').slice(0, 120)})`);
  const cab = todas[iCab]; const rs = todas.slice(iCab + 1); const cols = cab.map(campo);
  if (!rs.length) throw new Error('El CSV solo trae la cabecera, sin ninguna medición. Al exportar en Renpho, elige un rango de fechas que tenga mediciones');
  const mdy = rs.some((r) => cols.some((k, i) => { const m = k === 'fecha' && String(r[i] ?? '').match(/^\s*(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/); return m && +m[1] <= 12 && +m[2] > 12; }));
  const lista = [];
  for (const r of rs) {
    const o = {};
    cols.forEach((k, i) => {
      if (!k || r[i] == null || !r[i].trim()) return;
      if (k === 'fecha') { const [f, h] = fecha(r[i], mdy); if (f && !o.fecha) o.fecha = f; if (h && !o.hora) o.hora = h; return; }
      const n = numero(r[i], k, cab[i]); if (n != null && o[k] == null) o[k] = n;
    });
    if (o.fecha && METRICAS.some(([k]) => o[k] != null)) lista.push({ ...o, fuente: 'renpho-csv' });
  }
  if (!lista.length) {
    const i = cols.indexOf('fecha');
    throw new Error(`No entiendo las mediciones del CSV (${rs.length} filas; la columna «${cab[i].trim()}» trae «${String(rs[0][i] ?? '').trim().slice(0, 40)}»)`);
  }
  // Si hay varias mediciones el mismo día, la última manda
  const m = new Map(); for (const o of lista.sort((a, b) => ((a.fecha + (a.hora || '')) > (b.fecha + (b.hora || '')) ? 1 : -1))) m.set(o.fecha, { ...(m.get(o.fecha) || {}), ...o });
  return [...m.values()];
}
