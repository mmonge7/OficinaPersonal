// Las salas de la oficina y sus muebles. Para añadir o renombrar uno, cámbialo aquí:
// la clave (primer valor) es la que guardan las tareas, así que no la cambies si ya tiene tareas.
export const ROOMS = [
  { id: 'urg', n: '0', t: 'Urgente', c: 'var(--red)', cls: 'r0' },
  { id: 'gen', n: '1', t: 'General', c: 'var(--blue)', cls: 'r1', it: [
    ['activos', 'Activos', 'home'], ['dia', 'Día', 'sun'], ['semana', 'Semana', 'week'], ['mes', 'Mes', 'month'],
    ['logros', 'Logros del año', 'trophy'], ['finanzas', 'Finanzas', 'wallet']] },
  { id: 'nut', n: '2', t: 'NutriFit', c: 'var(--green)', cls: 'r2', it: [
    ['nutricion', 'Nutrición', 'apple'], ['gym', 'Gym y deporte', 'dumbbell'], ['medidas', 'Medidas y stats', 'ruler'],
    ['salud', 'Salud', 'heart'], ['extras', 'Consumos extra', 'glass']] },
  { id: 'job', n: '3', t: 'Trabajo', c: 'var(--violet)', cls: 'r3', it: [
    ['trabajo', 'Cómo va el trabajo', 'brief'], ['ingles', 'Inglés', 'chat'], ['it', 'Tecnologías IT', 'chip'],
    ['ia', 'Formación en IA', 'spark'], ['linkedin', 'Recomendador LinkedIn', 'radar']] },
  { id: 'inv', n: '4', t: 'Inversión', c: 'var(--amber)', cls: 'r4', it: [
    ['bolsa', 'Bolsa', 'chart'], ['inmo', 'Inmobiliario y patrimonio', 'building'], ['coches', 'Coches', 'car'],
    ['cripto', 'Bitcoin y cripto', 'coin'], ['bot', 'Bot de trading', 'bot']] },
  { id: 'per', n: '5', t: 'Personal', c: 'var(--rose)', cls: 'r5', it: [
    ['cercadillo', 'Web de Cercadillo', 'globe'], ['proyectos', 'Proyectos', 'puzzle'], ['ocio', 'Ocio y deporte', 'ball']] },
  { id: 'hom', n: '6', t: 'Home', c: 'var(--teal)', cls: 'r6', it: [
    ['agenda', 'Agenda y eventos', 'cal'], ['menu', 'Menú', 'pot'], ['compra', 'Compra y tareas', 'cart'], ['luz', 'Luz', 'bolt']] },
  { id: 'otr', n: '7', t: 'Otros', c: 'var(--slate)', cls: 'r7', it: [['otros', 'Otros', 'box']] },
];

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
export const pct = (list) => (list.length ? Math.round((100 * list.filter((t) => isDone(t)).length) / list.length) : 0);
export const mondayOf = (d = new Date()) => { const m = new Date(d); m.setHours(0, 0, 0, 0); m.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return m; };
