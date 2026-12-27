// Las salas de la oficina y sus muebles. Para añadir o renombrar uno, cámbialo aquí:
// la clave (primer valor) es la que guardan las tareas, así que no la cambies si ya tiene tareas.
export const ROOMS = [
  { id: 'urg', n: '0', t: 'Urgente', c: 'var(--red)', cls: 'r0' },
  { id: 'gen', n: '1', t: 'General', c: 'var(--blue)', cls: 'r1', it: [
    ['tareas', 'Mis tareas', 'list'], ['finanzas', 'Finanzas', 'wallet'], ['logros', 'Logros del año', 'trophy']] },
  { id: 'nut', n: '2', t: 'NutriFit', c: 'var(--green)', cls: 'r2', it: [
    ['nutricion', 'Nutrición', 'apple'], ['gym', 'Gym y deporte', 'dumbbell'], ['medidas', 'Medidas y stats', 'ruler'],
    ['extras', 'Consumos extra', 'glass']] },
  { id: 'job', n: '3', t: 'Trabajo', c: 'var(--violet)', cls: 'r3', it: [
    ['trabajo', 'Cómo va el trabajo', 'brief'], ['formacion', 'Formación', 'spark'], ['linkedin', 'Recomendador LinkedIn', 'radar']] },
  { id: 'inv', n: '4', t: 'Inversión', c: 'var(--amber)', cls: 'r4', it: [
    ['patrimonio', 'Patrimonio', 'building'], ['bolsa', 'Bolsa y cripto', 'chart'], ['bot', 'Bot de trading', 'bot']] },
  { id: 'per', n: '5', t: 'Personal', c: 'var(--rose)', cls: 'r5', it: [
    ['cercadillo', 'Web de Cercadillo', 'globe'], ['proyectos', 'Proyectos', 'puzzle'], ['ocio', 'Ocio', 'ball'], ['otros', 'Otros', 'box']] },
  { id: 'hom', n: '6', t: 'Home', c: 'var(--teal)', cls: 'r6', it: [
    ['agenda', 'Agenda y eventos', 'cal'], ['menu', 'Menú', 'pot'], ['compra', 'Compra', 'cart'], ['luz', 'Luz', 'bolt']] },
];
// Muebles que solo se enseñan cuando tienen algo dentro
export const OCULTOS = ['hom/luz'];

// Muebles que ya no existen → dónde están ahora sus tareas. No borres entradas: hay tareas guardadas con las claves antiguas.
const MOVIDOS = {
  'gen/dia': 'gen/tareas', 'gen/semana': 'gen/tareas', 'gen/mes': 'gen/tareas',
  'gen/activos': 'inv/patrimonio', 'inv/inmo': 'inv/patrimonio', 'inv/coches': 'inv/patrimonio', 'inv/cripto': 'inv/bolsa',
  'job/ingles': 'job/formacion', 'job/it': 'job/formacion', 'job/ia': 'job/formacion',
  'otr/otros': 'per/otros', 'nut/salud': 'nut/gym',
};
/** La tarea en su mueble actual (sin cambiar lo guardado) */
export function enSuSitio(t) {
  const a = MOVIDOS[`${t.room}/${t.item}`]; if (!a) return t;
  const [room, item] = a.split('/'); return { ...t, room, item };
}

export const FREQ = { diaria: 'Diaria', semanal: 'Semanal', mensual: 'Mensual', unica: 'Única' };

const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function weekKey(d = new Date()) { // semana ISO, p. ej. 2026-W51
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  t.setDate(t.getDate() + 3 - ((t.getDay() + 6) % 7));
  const w1 = new Date(t.getFullYear(), 0, 4);
  const w = 1 + Math.round(((t - w1) / 864e5 - 3 + ((w1.getDay() + 6) % 7)) / 7);
  return `${t.getFullYear()}-W${pad(w)}`;
}
export const monthKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const periodKey = (f, d = new Date()) => (f === 'diaria' ? dayKey(d) : f === 'semanal' ? weekKey(d) : f === 'mensual' ? monthKey(d) : 'x');

/** ¿Está hecha en su periodo actual? Las únicas, si se marcaron; las demás, si se hicieron este día/semana/mes. */
export const isDone = (t, d = new Date()) => (t.f === 'unica' ? !!t.ok : (t.done || []).includes(periodKey(t.f, d)));
/** Las que cuentan para los porcentajes: todas menos las que aún no se pueden dar por cumplidas ni por falladas */
export const cuentan = (list) => list.filter((t) => !t.espera);
export const pct = (list) => { const xs = cuentan(list); return xs.length ? Math.round((100 * xs.filter((t) => isDone(t)).length) / xs.length) : 0; };
/** ¿Existía ya esta rutina el día [k] (AAAA-MM-DD)? */
export const existia = (t, k) => !t.creado || dayKey(new Date(t.creado)) <= k;
export const mondayOf = (d = new Date()) => { const m = new Date(d); m.setHours(0, 0, 0, 0); m.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return m; };
