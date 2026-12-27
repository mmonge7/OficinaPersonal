// Sala NutriFit → Consumos extra: lo que se sale del plan (alcohol, caprichos, cafeína) y los suplementos.
// Cada toque guarda un registro {id, f: fecha, h: hora, tipo, act}. Se guarda en el dispositivo y se junta
// con el Worker (/api/extras) igual que las tareas: gana la versión más reciente de cada registro.
import { settings } from './store.js';
import { dayKey, weekKey, mondayOf } from './rooms.js';

// [clave, nombre, grupo, kcal, euros, extra] · extra = UBE (alcohol, 1 UBE = 10 g) o mg de cafeína
export const TIPOS = [
  ['cana', 'Caña', 'alcohol', 100, 2.5, 1], ['tercio', 'Tercio o pinta', 'alcohol', 150, 3.5, 1.5],
  ['vino', 'Copa de vino', 'alcohol', 120, 3.5, 1], ['copa', 'Copa o cubata', 'alcohol', 230, 9, 2], ['chupito', 'Chupito', 'alcohol', 70, 3, 1],
  ['dulce', 'Dulce o bollería', 'capricho', 350, 2.5], ['snack', 'Chocolate o snack', 'capricho', 250, 1.5],
  ['rapida', 'Comida rápida', 'capricho', 900, 11], ['fuera', 'Comida fuera', 'capricho', 1000, 20], ['refresco', 'Refresco azucarado', 'capricho', 140, 2],
  ['cafe', 'Café solo', 'cafeina', 5, 1.4, 80], ['cafeleche', 'Café con leche', 'cafeina', 70, 1.8, 80],
  ['energetica', 'Bebida energética', 'cafeina', 110, 2, 80], ['te', 'Té o mate', 'cafeina', 2, 1.5, 40],
  ['creatina', 'Creatina', 'sup', 0, 0.25], ['proteina', 'Proteína', 'sup', 120, 0.9], ['vitaminas', 'Vitaminas', 'sup', 0, 0.2],
];
export const T = Object.fromEntries(TIPOS.map((t) => [t[0], t]));
export const GRUPOS = { alcohol: 'Alcohol', capricho: 'Caprichos', cafeina: 'Cafeína', sup: 'Suplementos' };
export const CONF_DEF = { ube: 10, caprichos: 3, cafes: 4, tarde: 17, gastoMes: 0 };

const K = 'oficina.extras.v1';
const now = () => new Date().toISOString();
const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export let ex = (() => { try { return JSON.parse(localStorage.getItem(K)) || { items: [] }; } catch { return { items: [] }; } })();
const save = () => { try { localStorage.setItem(K, JSON.stringify(ex)); } catch { /* sin espacio */ } };

export const conf = () => ({ ...CONF_DEF, ...(ex.conf || {}) });
export const vivos = () => ex.items.filter((x) => !x.borrado && T[x.tipo]);
const hora = (d = new Date()) => d.toTimeString().slice(0, 5);

export function anadir(tipo, f = dayKey()) { const x = { id: id(), f, h: f === dayKey() ? hora() : '', tipo, act: now() }; ex.items.push(x); save(); pronto(); return x; }
export function quitar(idx) { const x = ex.items.find((i) => i.id === idx); if (!x) return; x.borrado = true; x.act = now(); save(); pronto(); }
/** Suplemento del día: si está, lo quita; si no, lo apunta */
export function alternar(tipo, f = dayKey()) { const x = vivos().find((i) => i.tipo === tipo && i.f === f); if (x) quitar(x.id); else anadir(tipo, f); }
export function guardarConf(c) { ex.conf = { ...conf(), ...c, act: now() }; save(); pronto(); }

export const copia = () => ({ items: ex.items, conf: ex.conf || null });
/** Junta una copia de seguridad con lo que hay: gana la versión más reciente de cada registro */
export function importar(c) {
  ex = { items: merge(ex.items, c.items || []), conf: c.conf && (!ex.conf || (c.conf.act || '') > (ex.conf.act || '')) ? c.conf : ex.conf };
  save(); pronto();
}

// ---------- sincronización ----------
function merge(a = [], b = []) { const m = new Map(); for (const t of [...a, ...b]) { const o = m.get(t.id); if (!o || (t.act || '') > (o.act || '')) m.set(t.id, t); } return [...m.values()]; }
let timer = null; let oyente = () => {};
export const onSync = (fn) => { oyente = fn; };
function pronto() { clearTimeout(timer); timer = setTimeout(() => sync().catch(() => {}), 800); }
export async function sync() {
  if (!settings.servidor || !settings.token) return;
  const r = await fetch(`${settings.servidor.replace(/\/+$/, '')}/api/extras`, {
    method: 'PUT', cache: 'no-store', headers: { 'X-Oficina': settings.token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: ex.items, conf: ex.conf || null }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
  ex = { items: merge(ex.items, j.items || []), conf: j.conf && (!ex.conf || (j.conf.act || '') >= (ex.conf.act || '')) ? j.conf : ex.conf };
  save(); oyente();
}

// ---------- cuentas ----------
// kcal y precio de cada tipo: los tuyos si los cambiaste en «Topes y precios», si no los de la tabla
export const kc = (tipo) => ex.conf?.precios?.[tipo]?.[0] ?? T[tipo][3];
export const eu = (tipo) => ex.conf?.precios?.[tipo]?.[1] ?? T[tipo][4];
const suma = (xs, f) => xs.reduce((a, x) => a + (f(x) || 0), 0);
export const kcal = (xs) => suma(xs.filter((x) => T[x.tipo][2] !== 'sup'), (x) => kc(x.tipo));
export const euros = (xs) => suma(xs, (x) => eu(x.tipo));
export const ube = (xs) => suma(xs.filter((x) => T[x.tipo][2] === 'alcohol'), (x) => T[x.tipo][5]);
export const de = (xs, g) => xs.filter((x) => T[x.tipo][2] === g);
export const tarde = (x) => T[x.tipo][2] === 'cafeina' && x.h && Number(x.h.slice(0, 2)) >= conf().tarde;
/** Suplementos que tomas: los apuntados alguna vez en las últimas 2 semanas */
export function misSups() { const lim = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10); return [...new Set(vivos().filter((x) => T[x.tipo][2] === 'sup' && x.f >= lim).map((x) => x.tipo))]; }
export const delDia = (k = dayKey()) => vivos().filter((x) => x.f === k);
export const deSemana = (wk = weekKey()) => vivos().filter((x) => weekKey(new Date(`${x.f}T12:00`)) === wk);
export const delMes = (m = dayKey().slice(0, 7)) => vivos().filter((x) => x.f.slice(0, 7) === m);

/** Últimas n semanas (lunes a domingo), de la más antigua a la actual */
export function semanas(n = 8) {
  const lun = mondayOf(new Date());
  return [...Array(n)].map((_, i) => { const d = new Date(lun); d.setDate(lun.getDate() - 7 * (n - 1 - i)); const wk = weekKey(d); const xs = deSemana(wk); const fin = new Date(d); fin.setDate(d.getDate() + 6);
    return { wk, ini: dayKey(d), fin: dayKey(fin), xs, kcal: kcal(xs), ube: ube(xs), caprichos: de(xs, 'capricho').length, euros: euros(xs) }; });
}
