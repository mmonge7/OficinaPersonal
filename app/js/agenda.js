// Agenda de Casa: calendarios de iCloud o Google que sirve su Worker, más los eventos creados desde Casa.
// Misma lectura que Casa (app/js/data/calendar.js y events.js en DashboardFamiliar). Aquí solo se lee.
import ICAL from '../vendor/ical.min.js';

const MAX_REP = 20000; // tope por evento repetido (evita bucles con reglas raras)
const TIPOS_DEF = [['comun', 'Común', '#2E8B6A'], ['personal', 'Personal', '#3B6FD8'], ['trabajo', 'Trabajo', '#7A5AC8'], ['otro', 'Otro', '#D98A1E']].map(([id, nombre, color]) => ({ id, nombre, color }));
const norm = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const slug = (s) => norm(s).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const hex = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : '#6b7585');

/** Eventos de un calendario entre dos fechas, con las repeticiones y sus excepciones ya resueltas */
export function leerIcs(texto, cal, desde, hasta) {
  const root = new ICAL.Component(ICAL.parse(texto));
  for (const tz of root.getAllSubcomponents('vtimezone')) { try { ICAL.TimezoneService.register(tz); } catch { /* ya registrada */ } }
  const maestros = new Map(); const excepciones = []; const sueltos = [];
  for (const ve of root.getAllSubcomponents('vevent')) {
    const ev = new ICAL.Event(ve);
    if (ve.hasProperty('recurrence-id')) excepciones.push(ev); else maestros.set(ev.uid, ev);
  }
  for (const ex of excepciones) { const m = maestros.get(ex.uid); if (m) m.relateException(ex); else sueltos.push(ex); }
  const out = [];
  const push = (it, ini, fin) => {
    if (fin <= desde || ini >= hasta) return;
    const c = it.component;
    if (String(c.getFirstPropertyValue('status') || '').toUpperCase() === 'CANCELLED') return;
    out.push({
      uid: it.uid, titulo: it.summary || '(sin título)', ini, fin, todoElDia: it.startDate.isDate, lugar: it.location || '', cal,
      categorias: c.getAllProperties('categories').flatMap((p) => p.getValues()).map(String), tipoId: String(c.getFirstPropertyValue('x-casa-tipo') || ''),
    });
  };
  for (const ev of [...maestros.values(), ...sueltos]) {
    if (!ev.startDate) continue;
    if (!ev.isRecurring()) {
      const ini = ev.startDate.toJSDate();
      push(ev, ini, ev.endDate ? ev.endDate.toJSDate() : new Date(+ini + (ev.startDate.isDate ? 864e5 : 36e5)));
      continue;
    }
    const it = ev.iterator(); let next; let n = 0;
    while ((next = it.next()) && n++ < MAX_REP) {
      if (next.toJSDate() >= hasta) break;
      const d = ev.getOccurrenceDetails(next);
      push(d.item, d.startDate.toJSDate(), d.endDate.toJSDate());
    }
  }
  return out;
}

function tipoDe(ev, clave, tipos, cfg) {
  const id = (x) => tipos.find((t) => t.id === x);
  if (cfg.eventos?.[ev.uid]) return id(cfg.eventos[ev.uid]);
  return id(ev.tipoId) || ev.categorias.map((c) => tipos.find((t) => norm(t.nombre) === norm(c) || t.id === norm(c))).find(Boolean) || id(cfg.porCalendario?.[clave]);
}

/** Los próximos 7 días, contando hoy: { desde, eventos: [{titulo, ini, fin, todoElDia, lugar, cal, tipo, color}], avisos } */
export async function cargarAgenda(casa) {
  const desde = new Date(); desde.setHours(0, 0, 0, 0);
  const hasta = new Date(desde); hasta.setDate(desde.getDate() + 7);
  const [cals, cfg, app] = await Promise.all([casa('calendarios'), casa('tipos').catch(() => ({})), casa('eventos').catch(() => ({}))]);
  const avisos = []; const eventos = [];
  await Promise.all(cals.map(async (c) => {
    try { eventos.push(...leerIcs(await casa(`ics/${encodeURIComponent(c.clave)}`, 'text'), { clave: c.clave, nombre: c.nombre, color: c.color }, desde, hasta)); } catch { avisos.push(c.nombre); }
  }));
  if (cals.length && avisos.length === cals.length) throw new Error('Casa no pudo leer los calendarios');
  // Los creados desde Casa llegan aparte, al día: sustituyen a su copia del calendario público, que va con retraso
  const ocultos = new Set([...(app.borrados || []), ...(app.eventos || []).map((e) => e.uid)]);
  const todos = eventos.filter((e) => !ocultos.has(e.uid));
  for (const e of app.eventos || []) {
    const c = cals.find((x) => slug(x.nombre) === slug(e.destino.nombre));
    try { todos.push(...leerIcs(e.ics, { clave: c?.clave || '', nombre: e.destino.nombre, color: c?.color || e.destino.color }, desde, hasta).map((x) => ({ ...x, tipoId: e.tipo || x.tipoId }))); } catch { avisos.push(e.destino.nombre); }
  }
  const tipos = cfg.tipos?.length ? cfg.tipos : TIPOS_DEF;
  return {
    desde: +desde, avisos: [...new Set(avisos)], hayCalendarios: cals.length > 0 || !!app.eventos?.length,
    eventos: todos.map((e) => {
      const t = tipoDe(e, e.cal.clave, tipos, cfg);
      return { titulo: e.titulo, ini: +e.ini, fin: +e.fin, todoElDia: e.todoElDia, lugar: e.lugar, cal: e.cal.nombre, tipo: t?.nombre || '', color: hex(t?.color || cfg.colores?.[e.cal.clave] || e.cal.color) };
    }).sort((a, b) => a.ini - b.ini || b.todoElDia - a.todoElDia),
  };
}
