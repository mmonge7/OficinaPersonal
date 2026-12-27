// Plan de la nutricionista, tal como lo guarda Casa en su Worker (/api/dieta). Aquí solo se lee.
// El formato y los cálculos son los de Casa (app/js/data/diet.js en DashboardFamiliar): si cambian allí, cámbialos aquí.
//   plan = { inicio, fin, personas: [{ id, nombre, tupper: [dias], semana: { lunes: { desayuno: toma, … } } }] }
//   toma = { plato, ingredientes: [{ ingrediente, cantidad, cantidad_max?, unidad }], postre?, tupper?, libre?, nota? }
//        | { tipo: 'elegir', opciones: [...] } | { tipo: 'vacio' }
export const DIAS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];
export const NOMBRE_DIA = { lunes: 'Lunes', martes: 'Martes', miercoles: 'Miércoles', jueves: 'Jueves', viernes: 'Viernes', sabado: 'Sábado', domingo: 'Domingo' };
export const TOMAS = { desayuno: 'Desayuno', media_manana: 'Media mañana', comida: 'Comida', merienda: 'Merienda', cena: 'Cena', precama: 'Pre cama' };
// Hasta qué hora «toca» cada toma
export const HASTA = [['desayuno', 10.5], ['media_manana', 13.5], ['comida', 16.5], ['merienda', 19.5], ['cena', 22.5], ['precama', 24]];

export const diaSemana = (d = new Date()) => DIAS[(d.getDay() + 6) % 7];
export const vacia = (t) => !t || t.tipo === 'vacio';
export const nombreToma = (t) => (t.tipo === 'elegir' ? 'A elegir' : t.plato || 'Sin nombre');

/** Lo que le toca ahora a una persona: la toma de esta hora o, si no tiene, la siguiente de hoy. null si ya no queda nada. */
export function tocaAhora(persona, now = new Date()) {
  const hh = now.getHours() + now.getMinutes() / 60;
  const i = HASTA.findIndex(([, h]) => hh < h);
  for (const [k] of HASTA.slice(i)) { const t = persona?.semana?.[diaSemana(now)]?.[k]; if (!vacia(t)) return { k, toma: t }; }
  return null;
}

const CORTA = { 'cucharada sopera': 'cda.', cucharada: 'cda.', cucharadita: 'cdta.' };
const PLURAL = { 'ración': 'raciones', 'cda.': 'cdas.', 'cdta.': 'cdtas.', loncha: 'lonchas', rebanada: 'rebanadas', pieza: 'piezas', lata: 'latas' };
/** «180 g», «2–3 ud», «a voluntad»… */
export function cantidad(x) {
  if (x.cantidad == null) return x.unidad || '';
  const big = x.cantidad >= 1000 && { g: 'kg', ml: 'l' }[x.unidad]; const div = big ? 1000 : 1;
  const n = (v) => (v / div).toLocaleString('es-ES', { maximumFractionDigits: 2 });
  const max = x.cantidad_max ?? x.cantidad; const u = big || CORTA[x.unidad] || x.unidad;
  return `${n(x.cantidad)}${max !== x.cantidad ? `–${n(max)}` : ''}${u ? ` ${(max > 1 && PLURAL[u]) || u}` : ''}`;
}

/** ¿Lleva esta persona la comida en tupper el día [dia]? */
export const llevaTupper = (p, dia) => (p.tupper || []).includes(dia) || !!p.semana?.[dia]?.comida?.tupper;

/** Días que quedan del ciclo (0 = acaba hoy; null si el plan no indica el final) */
export function diasDeCiclo(plan, now = new Date()) {
  if (!plan?.fin) return null;
  return Math.round((new Date(`${plan.fin}T12:00`) - new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12)) / 864e5);
}
