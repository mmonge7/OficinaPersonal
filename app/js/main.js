import { ROOMS, FREQ, isDone, cuentan, existia, dayKey, weekKey, mondayOf } from './rooms.js';
import { svg } from './icons.js';
import * as S from './store.js';
import * as C from './casa.js';
import * as D from './dieta.js';
import * as G from './gym.js';
import * as M from './medidas.js';
import * as X from './extras.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Tareas «virtuales» que salen solas de tus datos: cerrar los anillos (diaria) y los entrenos de la semana (semanal)
function virt() { return [...virtGym(), ...virtExtras()]; }
function virtExtras() {
  const v = []; const sups = X.misSups(); const c = X.conf();
  if (sups.length) {
    const primera = `${X.vivos().filter((x) => sups.includes(x.tipo)).map((x) => x.f).sort()[0]}T12:00`;
    const dias = [...new Set(X.vivos().filter((x) => sups.includes(x.tipo)).map((x) => x.f))].filter((f) => sups.every((t) => X.vivos().some((x) => x.tipo === t && x.f === f)));
    v.push({ id: 'v-sups', room: 'nut', item: 'extras', f: 'diaria', txt: 'Tomar los suplementos', done: dias, virt: true, creado: primera });
  }
  if (X.vivos().some((x) => X.T[x.tipo][2] !== 'sup')) {
    const ok = X.semanas(12).filter((w) => w.ube <= c.ube && w.caprichos <= c.caprichos).map((w) => w.wk);
    // Hasta el domingo no se sabe si la semana acaba dentro de los topes: mientras, ni suma ni resta. Si ya te has pasado, cuenta como fallada
    const wk = weekKey(); const espera = ok.includes(wk) && new Date().getDay() !== 0; if (espera) ok.splice(ok.indexOf(wk), 1);
    v.push({ id: 'v-topes', room: 'nut', item: 'extras', f: 'semanal', txt: 'Extras dentro de tus topes', done: ok, virt: true, espera });
  }
  return v;
}
function virtGym() {
  const g = G.gym; if (!g) return [];
  const o = g.objetivos; const sal = g.salud || {}; const ent = g.entrenos || [];
  const anillos = Object.entries(sal).filter(([, d]) => d.kcal >= o.kcal && d.ejercicio >= o.ejercicio && d.pie >= o.pie).map(([k]) => k);
  const meta = G.plan(g)?.objetivo || o.gymSemana; const porSem = {};
  for (const w of ent) { const k = weekKey(new Date(w.ini)); porSem[k] = (porSem[k] || 0) + 1; }
  return [
    { id: 'v-anillos', room: 'nut', item: 'gym', f: 'diaria', txt: 'Cerrar los 3 anillos', done: anillos, virt: true },
    { id: 'v-gym', room: 'nut', item: 'gym', f: 'semanal', txt: `${meta} entrenos`, done: Object.keys(porSem).filter((k) => porSem[k] >= meta), virt: true },
  ];
}
const all = () => [...S.live(), ...virt()];
const of = (room, item) => all().filter((t) => t.room === room && (!item || t.item === item));
let cur = null; let freq = 'diaria'; let casaDia = null; let nutVista = 'mio'; let gymMsg = ''; const gymOpen = new Set(); let medMsg = ''; let exMsg = ''; let exVer = 0; let medMet = 'peso'; let medRango = 90; let medDel = null;

function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2500); }

function li(t, showF, donde) {
  const done = isDone(t);
  if (t.virt) return `<li class="${done ? 'ok' : ''}"><button class="chk" disabled aria-label="${done ? 'Hecha' : 'Sin hacer'}, se marca sola"></button><span>${esc(t.txt)}</span><span class="tag">${t.espera ? 'En curso' : 'Se marca sola'}</span></li>`;
  const tag = donde ? `<span class="tag">${esc(donde)}</span>` : showF ? `<span class="tag">${FREQ[t.f]}</span>` : '';
  return `<li class="${done ? 'ok' : ''}"><button class="chk" data-tog="${esc(t.id)}" aria-label="${done ? 'Desmarcar' : 'Marcar hecha'}"></button><span>${esc(t.txt)}</span>${tag}<button class="del" data-del="${esc(t.id)}" aria-label="Borrar">×</button></li>`;
}

// ---------- Mis tareas: las de todas las salas, por frecuencia ----------
const todas = () => all();
/** Las que tocan ahora: las repetidas y las únicas sin hacer */
const pendientes = () => todas().filter((t) => t.f !== 'unica' || !t.ok);
function tareasBlock() {
  const xs = todas(); const sitio = (t) => { const r = ROOMS.find((x) => x.id === t.room); const it = r?.it.find((x) => x[0] === t.item); return t.room === 'gen' && t.item === 'tareas' ? '' : [r?.t, it?.[1]].filter(Boolean).join(' · '); };
  const grupo = (f, tit) => {
    const g = xs.filter((t) => t.f === f).sort((a, b) => isDone(a) - isDone(b)); if (!g.length) return '';
    const c = cuentan(g);
    return `<h5 class="tsk">${tit} <small class="hint">${c.filter((t) => isDone(t)).length} de ${c.length}</small></h5><ul class="tasks">${g.map((t) => li(t, false, sitio(t))).join('')}</ul>`;
  };
  return grupo('diaria', 'Hoy') + grupo('semanal', 'Esta semana') + grupo('mensual', 'Este mes') + grupo('unica', 'Una sola vez') || '<p class="empty">Sin tareas todavía. Las que añadas aquí o en cualquier sala aparecerán juntas.</p>';
}

function enlacesBlock(room, item) {
  const xs = S.enlaces(room, item);
  return `${xs.length ? `<ul class="links">${xs.map((t) => `<li><a href="${esc(/^https:/.test(t.url) ? t.url : '#')}" target="_blank" rel="noopener">${esc(t.txt)}</a><button class="del" data-del="${esc(t.id)}" aria-label="Borrar el enlace ${esc(t.txt)}">×</button></li>`).join('')}</ul>` : ''}`;
}
const nuevoEnlace = (room, item) => `<details class="masenl"><summary>Añadir un enlace</summary><form class="add" id="enlF" data-room="${room}" data-item="${item}"><input name="txt" placeholder="Nombre" aria-label="Nombre del enlace" autocomplete="off"><input name="url" type="url" inputmode="url" placeholder="https://…" aria-label="Dirección del enlace" autocomplete="off" required><button>Guardar</button></form></details>`;

function rooms() {
  return ROOMS.map((r) => {
    const extra = r.id === 'gen' ? `<a class="it" href="${C.CASA_URL}" target="_blank" rel="noopener">${svg('home')}<span>Abrir Casa</span><small>Calendario con Esther</small></a>` : '';
    return `<section class="room ${r.cls}" style="--c:${r.c}"><h2><span class="n">${r.n}</span>${r.t}</h2>
    <div class="items">${r.it.map(([k, t, ic]) => { const a = cuentan(k === 'tareas' ? pendientes() : of(r.id, k)); const en = S.enlaces(r.id, k).length; return `<button class="it" data-room="${r.id}" data-item="${k}">${svg(ic)}<span>${t}</span><small>${k === 'medidas' && M.serie().length ? medResumen() : k === 'extras' && X.vivos().length ? exResumen() : k === 'gym' && G.gym ? gymResumen() : casaResumen(k) ? esc(casaResumen(k)) : a.length ? `${a.filter((x) => isDone(x)).length} de ${a.length}` : soloCasa(k) && !C.conectada() ? 'Casa sin conectar' : en ? `${en} ${en === 1 ? 'enlace' : 'enlaces'}` : 'Vacío'}</small></button>`; }).join('')}${extra}</div></section>`;
  }).join('');
}

function ring(p, v, txt) { $(`${p}Ring`).style.setProperty('--p', v); $(`${p}Pct`).textContent = `${v}%`; $(`${p}Txt`).textContent = txt; }

function render() {
  const d = new Date(); const td = dayKey(d);
  $('fecha').textContent = d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  $('plan').innerHTML = rooms();
  const sy = $('sync'); sy.className = `sync ${S.status.state}`; sy.querySelector('span').textContent = S.status.msg;
  // Hoy: rutinas diarias. Semana: rutinas diarias de los días ya pasados + objetivos semanales.
  const daily = all().filter((t) => t.f === 'diaria'); const weekly = cuentan(all().filter((t) => t.f === 'semanal'));
  const dn = daily.filter((t) => isDone(t)).length;
  ring('d', daily.length ? Math.round((100 * dn) / daily.length) : 0, daily.length ? `${dn} de ${daily.length} rutinas` : 'Sin rutinas');
  const mon = mondayOf(d); const days = [...Array(7)].map((_, i) => { const x = new Date(mon); x.setDate(mon.getDate() + i); return dayKey(x); });
  const past = days.filter((k) => k <= td); const wk = weekKey(d);
  const wDone = daily.reduce((s, t) => s + past.filter((k) => existia(t, k) && (t.done || []).includes(k)).length, 0) + weekly.filter((t) => (t.done || []).includes(wk)).length;
  const wTot = daily.reduce((s, t) => s + past.filter((k) => existia(t, k)).length, 0) + weekly.length;
  ring('w', wTot ? Math.round((100 * wDone) / wTot) : 0, wTot ? `${wDone} de ${wTot}` : 'Sin datos');
  $('week').innerHTML = ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((l, i) => { const k = days[i]; const ds = daily.filter((t) => existia(t, k)); const h = ds.length ? Math.round((100 * ds.filter((t) => (t.done || []).includes(k)).length) / ds.length) : 0; return `<div class="day${k === td ? ' now' : ''}" title="${h}%"><div class="col"><i style="height:${h}%"></i></div>${l}</div>`; }).join('');
  // No repintar la ventana mientras escribes en ella (la sincronización llega cada minuto)
  if (cur && !(document.activeElement?.closest?.('#dlg') && document.activeElement.matches('input,textarea'))) drawDlg();
}

// ---------- ventana de cada mueble ----------
const enlaceCasa = (ruta, txt) => `<a href="${C.CASA_URL}${ruta}" target="_blank" rel="noopener">${txt}</a>`;
const hm = (t) => new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
const miPlan = () => { const ps = C.info?.dieta?.personas || []; return ps.length === 1 ? ps[0] : ps.find((p) => p.id === S.settings.casaPersona); };

function casaBlock(item) {
  const que = item === 'nutricion' ? 'dieta' : ['compra', 'agenda'].includes(item) ? item : null;
  if (!que) return '';
  if (!C.conectada()) return `<p class="hint">Conecta Casa en Ajustes para ver aquí ${{ dieta: 'tu plan de la nutricionista', compra: 'lo que falta en la compra', agenda: 'la agenda' }[que]}. ${enlaceCasa('', 'Abrir Casa')}</p>`;
  const i = C.info; // Si Casa no tiene plan de la nutricionista (null), se enseña el menú que se escribe a mano
  const fuente = que === 'dieta' && i?.dieta === null ? 'menu' : que;
  const err = i?.errores?.[fuente]; const hay = i?.[fuente] !== undefined;
  if (!hay) return `<p class="hint">${esc(err || 'Leyendo Casa…')}</p>`;
  const aviso = err ? `<p class="hint">${esc(err)}. Esto es la última copia.</p>` : '';
  return aviso + { dieta: nutricionBlock, compra: compraBlock, agenda: agendaBlock }[que]();
}

function compraBlock() {
  const xs = C.info.compra;
  return `<div class="casa"><div class="ev"><b>${xs.length}</b>${xs.length === 1 ? 'producto' : 'productos'} en la lista</div>${xs.slice(0, 8).map((i) => `<div class="ev"><b></b>${esc(i.producto)}</div>`).join('')}</div>`;
}

// ---------- Menú y nutrición (plan de la nutricionista de Casa) ----------
function diasTabs() {
  const hoy = D.diaSemana(); const sel = casaDia || hoy;
  return `<div class="freq dias" role="group" aria-label="Día de la semana">${D.DIAS.map((d) => `<button type="button" data-cdia="${d}" aria-pressed="${d === sel}" aria-label="${D.NOMBRE_DIA[d]}${d === hoy ? ', hoy' : ''}"${d === hoy ? ' class="now"' : ''}>${D.NOMBRE_DIA[d].slice(0, 3)}</button>`).join('')}</div>`;
}
function cicloAviso() {
  const n = D.diasDeCiclo(C.info.dieta);
  return n != null && n <= 7 ? `<p class="hint aviso">${n < 0 ? 'El ciclo de este plan ya ha terminado: toca pedir el nuevo.' : n === 0 ? 'El ciclo de este plan acaba hoy.' : `El ciclo de este plan acaba en ${n} ${n === 1 ? 'día' : 'días'}.`}</p>` : '';
}
const ingredientes = (xs) => (xs?.length ? `<ul class="ing">${xs.map((x) => `<li><span>${esc(x.ingrediente)}</span><b>${esc(D.cantidad(x))}</b></li>`).join('')}</ul>` : '');
function tomaDetalle(t) {
  if (t.tipo === 'elegir') return ingredientes(t.opciones);
  return `${t.libre ? '<p class="hint">Libre: a tu gusto.</p>' : ingredientes(t.ingredientes)}${Array.isArray(t.postre) && t.postre.length ? `<p class="hint">Postre</p>${ingredientes(t.postre)}` : ''}${t.nota ? `<p class="hint">${esc(t.nota)}</p>` : ''}`;
}

/** Tu plan con cantidades o, a un toque, el menú de todos los de casa */
function nutricionBlock() {
  const plan = C.info.dieta;
  if (!plan) return `${menuBlock()}<p class="hint">Es el menú escrito en Casa. Si cargas allí el plan de la nutricionista, en ${enlaceCasa('#/ajustes', 'los Ajustes de Casa')}, verás aquí tus cantidades.</p>`;
  if (plan.personas.length < 2) return dietaBlock();
  return `<div class="freq" role="group" aria-label="Qué menú ver">${[['mio', 'Mi plan'], ['casa', 'Menú de casa']].map(([k, n]) => `<button type="button" data-nut="${k}" aria-pressed="${k === nutVista}">${n}</button>`).join('')}</div>${nutVista === 'casa' ? menuBlock() : dietaBlock()}`;
}

function dietaBlock() {
  const plan = C.info.dieta;
  const quien = plan.personas.length > 1 ? `<div class="freq" role="group" aria-label="Tu plan">${plan.personas.map((p) => `<button type="button" data-cper="${esc(p.id)}" aria-pressed="${p === miPlan()}">${esc(p.nombre)}</button>`).join('')}</div>` : '';
  const yo = miPlan();
  if (!yo) return `<div class="gcard"><h5>¿Cuál es tu plan?</h5>${quien}<p class="hint">Se recuerda en este dispositivo.</p></div>`;
  const hoy = D.diaSemana(); const dia = casaDia || hoy; const ahora = D.tocaAhora(yo);
  const tomas = Object.entries(D.TOMAS).filter(([k]) => !D.vacia(yo.semana?.[dia]?.[k])).map(([k, n]) => {
    const t = yo.semana[dia][k]; const ya = dia === hoy && ahora?.k === k;
    return `<div class="gcard${ya ? ' hoy' : ''}"><h5><small>${n}</small>${esc(D.nombreToma(t))}${ya ? ' <span class="chip up">Ahora toca</span>' : ''}${k === 'comida' && D.llevaTupper(yo, dia) ? ' <span class="chip eq">Tupper</span>' : ''}</h5>${tomaDetalle(t)}</div>`;
  }).join('');
  return `<div class="gym">${cicloAviso()}${diasTabs()}${tomas || '<p class="hint">Este día no tiene nada pautado.</p>'}${quien}</div>`;
}

function menuBlock() {
  const plan = C.info.dieta;
  if (plan) {
    const dia = casaDia || D.diaSemana(); const tup = plan.personas.filter((p) => D.llevaTupper(p, dia)).map((p) => esc(p.nombre));
    const filas = Object.entries(D.TOMAS).map(([k, n]) => {
      const ps = plan.personas.filter((p) => !D.vacia(p.semana?.[dia]?.[k])); if (!ps.length) return '';
      const platos = ps.map((p) => D.nombreToma(p.semana[dia][k])); const igual = ps.length === plan.personas.length && new Set(platos).size === 1;
      return `<div class="ev"><b>${n}</b><span>${igual ? esc(platos[0]) : ps.map((p, i) => `<small>${esc(p.nombre)}</small> ${esc(platos[i])}`).join('<br>')}</span></div>`;
    }).join('');
    return `${cicloAviso()}${diasTabs()}<div class="casa">${filas || '<p class="hint">Este día no tiene nada pautado.</p>'}</div>${tup.length ? `<p class="hint">Tupper: ${tup.join(' y ')}.</p>` : ''}`;
  }
  // Sin plan: el menú que se escribe a mano en Casa, de hoy a dentro de seis días
  const d0 = new Date(); const dias = [...Array(7)].map((_, i) => { const d = new Date(d0); d.setDate(d0.getDate() + i); return d; });
  return dias.map((d, i) => { const m = C.info.menu?.[dayKey(d)]; if (i && !m) return '';
    return `<div class="casa"><h5 class="tsk">${nombreDia(d, i)}</h5><div class="ev"><b>Comida</b><span>${esc(m?.comida || 'Sin apuntar')}</span></div><div class="ev"><b>Cena</b><span>${esc(m?.cena || 'Sin apuntar')}</span></div></div>`; }).join('');
}

// ---------- Agenda (calendarios de Casa) ----------
const nombreDia = (d, i) => { const t = i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric' }); return t[0].toUpperCase() + t.slice(1); };
const eventosDe = (d) => { const a = new Date(d); a.setHours(0, 0, 0, 0); const b = new Date(a); b.setDate(a.getDate() + 1); return (C.info?.agenda?.eventos || []).filter((e) => e.ini < +b && e.fin > +a); };
function horaDe(e, d) {
  if (e.todoElDia) return 'Todo el día';
  const a = new Date(d); a.setHours(0, 0, 0, 0); const b = new Date(a); b.setDate(a.getDate() + 1);
  if (e.ini < +a) return e.fin >= +b ? 'Todo el día' : `Hasta ${hm(e.fin)}`;
  return hm(e.ini);
}
function agendaBlock() {
  const A = C.info.agenda; const now = Date.now();
  if (!A.hayCalendarios) return `<p class="hint">Casa no tiene calendarios conectados. ${enlaceCasa('#/calendario', 'Abrir Casa')}</p>`;
  const d0 = new Date(); const ult = new Date(A.desde); ult.setDate(ult.getDate() + 6);
  const dias = [...Array(7)].map((_, i) => { const d = new Date(d0); d.setHours(0, 0, 0, 0); d.setDate(d0.getDate() + i); return d; }).filter((d) => d <= ult);
  return `${A.avisos.length ? `<p class="hint aviso">No se pudo leer: ${esc(A.avisos.join(', '))}.</p>` : ''}<div class="ag">${dias.map((d, i) => {
    const es = eventosDe(d);
    return `<section${i ? '' : ' class="now"'}><h5>${nombreDia(d, i)}</h5>${es.length ? `<ul>${es.map((e) => {
      const ya = !e.todoElDia && e.ini <= now && e.fin > now && !i;
      return `<li class="${!e.todoElDia && e.fin <= now ? 'past' : ''}" style="--m:${e.color}"><b>${horaDe(e, d)}</b><div><span>${esc(e.titulo)}</span>${ya ? ' <span class="chip up">Ahora</span>' : ''}<small>${esc([!e.todoElDia && e.ini >= +d ? `hasta ${hm(e.fin)}` : '', e.lugar, e.tipo || e.cal].filter(Boolean).join(' · '))}</small></div></li>`; }).join('')}</ul>` : '<p class="hint">Libre</p>'}</section>`; }).join('')}</div>
  <p class="hint">Para crear o cambiar eventos, ${enlaceCasa('#/calendario', 'abre Casa')}.</p>`;
}

// Muebles que solo enseñan lo de Casa: no se les añaden tareas (las que ya tuvieran se siguen viendo)
const soloCasa = (item) => ['nutricion', 'agenda', 'compra'].includes(item);

/** Resumen de Casa para la ficha de un mueble ('' si no hay nada que contar) */
function casaResumen(item) {
  const i = C.info; if (!i) return '';
  if (item === 'nutricion' && miPlan()) { const t = D.tocaAhora(miPlan()); return t ? `${D.TOMAS[t.k]}: ${D.nombreToma(t.toma)}` : 'Hoy ya no queda nada pautado'; }
  if (item === 'agenda' && i.agenda?.hayCalendarios) {
    const es = eventosDe(new Date()); const now = Date.now(); const e = es.find((x) => !x.todoElDia && x.fin > now) || es.find((x) => x.todoElDia);
    return e ? `${e.todoElDia ? 'Hoy' : e.ini <= now ? 'Ahora' : hm(e.ini)}: ${e.titulo}` : 'Nada más hoy';
  }
  if (item === 'compra' && i.compra) return i.compra.length ? `${i.compra.length} ${i.compra.length === 1 ? 'producto' : 'productos'}` : 'Lista vacía';
  if (item === 'nutricion') { // sin plan propio elegido: el menú de casa
    const k = new Date().getHours() < 16 ? 'comida' : 'cena';
    const platos = i.dieta ? [...new Set(i.dieta.personas.map((p) => p.semana?.[D.diaSemana()]?.[k]).filter((t) => !D.vacia(t)).map(D.nombreToma))].join(' / ') : i.menu?.[dayKey()]?.[k];
    return platos ? `${D.TOMAS[k]}: ${platos}` : '';
  }
  return '';
}

// ---------- Gym y deporte (Hevy + Apple Watch) ----------
function gymResumen() {
  const g = G.gym; const p = G.plan(g); const hoy = dayKey();
  const w = (g.entrenos || []).find((x) => G.dia(x) === hoy);
  const s = G.semana(g.entrenos || []); const meta = p?.objetivo || g.objetivos.gymSemana;
  return w ? `Hoy: ${esc(w.t)} ✓ · ${s.n}/${meta} sem.` : p?.toca ? `Toca: ${esc(p.toca.t)} · ${s.n}/${meta} sem.` : `${s.n} de ${meta} entrenos esta semana`;
}

function meter(lbl, v, meta, ud, c) {
  const p = meta ? Math.min(100, Math.round((100 * (v || 0)) / meta)) : 0;
  return `<div class="meter" style="--m:${c}"><div class="mh"><span>${lbl}</span><b>${v == null ? '—' : G.fmt(v, 0)}<small> / ${G.fmt(meta, 0)} ${ud}</small></b></div><div class="bar"><i style="width:${v == null ? 0 : p}%"></i></div></div>`;
}
const hace = (iso) => { if (!iso) return 'nunca hecha'; const d = Math.round((new Date(dayKey()) - new Date(dayKey(new Date(iso)))) / 864e5); return d === 0 ? 'hecha hoy' : d === 1 ? 'hecha ayer' : `hace ${d} días`; };
function spark(w) {
  const pts = w.map((v, i) => [i, v]).filter(([, v]) => v); if (pts.length < 2) return '<svg class="spk" viewBox="0 0 110 28" aria-hidden="true"></svg>';
  const vs = pts.map(([, v]) => v); const lo = Math.min(...vs); const hi = Math.max(...vs); const y = (v) => 25 - (hi === lo ? 11 : ((v - lo) / (hi - lo)) * 22);
  const d = pts.map(([i, v]) => `${(i * 10).toFixed(0)},${y(v).toFixed(1)}`).join(' '); const [li, lv] = pts[pts.length - 1];
  return `<svg class="spk" viewBox="0 0 110 28" aria-hidden="true"><polyline points="${d}"/><circle cx="${li * 10}" cy="${y(lv).toFixed(1)}" r="2.6"/></svg>`;
}
const ESTADO = { sube: ['Subiendo', 'up'], estable: ['Estable', 'eq'], estancado: ['Estancado', 'down'], baja: ['Bajando', 'down'], nuevo: ['Nuevo', 'eq'] };

function gymBlock() {
  const g = G.gym;
  if (!S.settings.servidor || !S.settings.token) return '<p class="hint">Configura el servidor de la oficina en Ajustes para ver aquí tus entrenos de Hevy y tu actividad del Apple Watch.</p>';
  if (!g) return `<p class="hint">${esc(gymMsg || 'Cargando tus datos de gym…')}</p>`;
  const o = g.objetivos; const ent = g.entrenos || []; const sal = g.salud || {}; const hoy = dayKey();
  const P = G.plan(g); const meta = P?.objetivo || o.gymSemana; const sem = G.semana(ent);
  const hecho = ent.find((w) => G.dia(w) === hoy);

  // 1 · Qué toca hoy
  let hoyCard;
  if (!P) hoyCard = `<div class="gcard"><h5>Hoy</h5><p class="hint">Cuando crees rutinas en Hevy (mejor dentro de una carpeta), aquí verás cuál te toca y cuánto subir en cada ejercicio.</p></div>`;
  else {
    const r = P.toca;
    const ejs = r.ej.map((e) => {
      const ws = e.s.filter((x) => x[4] !== 'w'); const ini = ws[0]?.[2]; const fin = ws[0]?.[3]; const reps = ws[0]?.[1]; const kg = ws.find((x) => x[0])?.[0];
      const obj = `${ws.length} × ${ini && fin ? `${ini}–${fin}` : reps || '?'}${kg ? ` · ${G.fmt(kg)} kg` : ''}`;
      const c = G.consejo(e, ent);
      return `<li><div><b>${esc(e.n)}</b><small>${obj}${e.rest ? ` · descanso ${Math.round(e.rest / 60 * 10) / 10} min` : ''}</small></div>${c ? `<em class="tip-${c.k}">${esc(c.txt)}</em>` : ''}</li>`;
    }).join('');
    hoyCard = `<div class="gcard hoy"><h5>${hecho ? `Hoy ya entrenaste: ${esc(hecho.t)} <span class="chip up">Hecho</span>` : 'Hoy te toca'} <small>${esc(P.carpeta)}</small></h5>
      <div class="toca"><strong>${hecho ? `Próxima: ${esc(r.t)}` : esc(r.t)}</strong><span>${hace(P.ld[r.id])}</span></div>
      <ul class="plan">${ejs}</ul>
      <p class="hint">Rotación: ${P.lista.map((x) => `${esc(x.t)} (${hace(P.ld[x.id])})`).join(' · ')}</p></div>`;
  }

  // 2 · Semana
  const lun = mondayOf(); const dias = [...Array(7)].map((_, i) => { const x = new Date(lun); x.setDate(lun.getDate() + i); return x; });
  const anillo = (k) => { const d = sal[k]; return d && d.kcal >= o.kcal && d.ejercicio >= o.ejercicio && d.pie >= o.pie; };
  const strip = dias.map((x, i) => { const k = dayKey(x); const ws = ent.filter((w) => G.dia(w) === k);
    return `<div class="wd${k === hoy ? ' now' : ''}${k > hoy ? ' fut' : ''}"><b>${'LMXJVSD'[i]}</b><i class="${ws.length ? 'g' : ''}" title="${esc(ws.map((w) => w.t).join(', '))}">${ws.length ? esc(ws[0].t.slice(0, 3)) : ''}</i><i class="r${anillo(k) ? ' on' : ''}" title="Anillos ${anillo(k) ? 'cerrados' : 'sin cerrar'}"></i></div>`; }).join('');
  const rch = G.racha(ent, meta); const dv = sem.volPas ? Math.round((100 * (sem.vol - sem.volPas)) / sem.volPas) : null;
  const semCard = `<div class="gcard"><h5>Esta semana</h5><div class="kpis">
    <div><b>${sem.n}<small>/${meta}</small></b><span>entrenos${P?.objetivo ? ' (uno por rutina)' : ''}</span></div>
    <div><b>${G.fmt(sem.vol / 1000)}<small> t</small></b><span>volumen${dv != null ? ` · <em class="${dv >= 0 ? 'up' : 'down'}">${dv >= 0 ? '+' : ''}${dv}%</em> vs la semana pasada a estas alturas` : ''}</span></div>
    <div><b>${rch}</b><span>${rch === 1 ? 'semana seguida' : 'semanas seguidas'} cumpliendo</span></div></div>
    <div class="wstrip">${strip}</div><p class="hint">Arriba, el entreno de cada día; abajo, punto lleno si cerraste los 3 anillos.</p></div>`;

  // 3 · Series por grupo muscular (objetivo orientativo: 10–20 series efectivas a la semana)
  const fin = new Date(lun); fin.setDate(lun.getDate() + 7); const ini2 = new Date(lun); ini2.setDate(lun.getDate() - 7);
  const sm = G.seriesMusculo(ent, g.musculos || {}, lun, fin); const smPas = Object.fromEntries(G.seriesMusculo(ent, g.musculos || {}, ini2, lun));
  const base = ['chest', 'lats', 'upper_back', 'shoulders', 'quadriceps', 'hamstrings', 'glutes', 'biceps', 'triceps'];
  const filas = [...new Set([...sm.map(([k]) => k), ...base])].slice(0, 12).map((k) => [k, (sm.find(([x]) => x === k) || [k, 0])[1]]);
  const musCard = Object.keys(g.musculos || {}).length ? `<div class="gcard"><h5>Series por grupo muscular <small>esta semana · zona verde 10–20</small></h5><div class="mus">
    ${filas.map(([k, v]) => `<span>${G.MUSC[k] || k}</span><div class="mb"><i class="z"></i><i class="v${v >= 10 ? ' ok' : ''}" style="width:${Math.min(100, (v / 25) * 100)}%"></i></div><em>${G.fmt(v)}${smPas[k] ? `<small> · ${G.fmt(smPas[k])}</small>` : ''}</em>`).join('')}
    </div><p class="hint">Número gris: la semana pasada. Las series de los músculos secundarios cuentan la mitad.</p></div>` : '';

  // 4 · Progresión
  const pr = G.progresion(ent);
  const proCard = pr.length ? `<div class="gcard"><h5>Progresión <small>1RM estimado, últimas 12 semanas</small></h5><ul class="pro">${pr.map((x) => { const [t, c] = ESTADO[x.estado]; return `<li><span>${esc(x.n)}</span>${spark(x.w)}<b>${G.fmt(x.actual, 0)} kg</b><em class="chip ${c}">${t}${x.cambio != null ? ` ${x.cambio >= 0 ? '+' : ''}${x.cambio}%` : ''}</em></li>`; }).join('')}</ul>
    <p class="hint">Compara tus 2 últimas semanas con las de hace un mes. «Estancado»: 3 semanas o más sin superar tu mejor marca.</p></div>` : '';

  // 5 · Apple Watch
  const diasSal = Object.keys(sal).sort(); const kDia = sal[hoy] ? hoy : diasSal[diasSal.length - 1]; const d = kDia ? sal[kDia] : {};
  const cuando = !kDia ? 'Sin datos del reloj todavía' : kDia === hoy ? `Hoy · actualizado ${new Date(d.act).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}` : `Último dato: ${new Date(`${kDia}T12:00`).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' })}`;
  const ks = G.ultimos7().map((x) => dayKey(x)); const diasGym = new Set(ent.map(G.dia));
  const ratio = (k, campo) => (sal[k]?.[campo] != null && o[campo] ? Math.min(1, sal[k][campo] / o[campo]) : 0);
  const fila = (lbl, f, c) => `<span>${lbl}</span>${ks.map((k) => { const v = f(k); return `<i style="--m:${c};--a:${v}" title="${Math.round(v * 100)}%"></i>`; }).join('')}`;
  const watch = `<div class="gcard"><h5>Apple Watch <small>${esc(cuando)}</small></h5>
    ${meter('Moverse', d.kcal, o.kcal, 'kcal', '#fa114f')}${meter('Ejercicio', d.ejercicio, o.ejercicio, 'min', '#92e82a')}${meter('De pie', d.pie, o.pie, 'h', '#1eeaef')}${meter('Pasos', d.pasos, o.pasos, '', '#ff9500')}
    <div class="heat"><span></span>${G.ultimos7().map((x, i) => `<b${ks[i] === hoy ? ' class="now"' : ''}>${'DLMXJVS'[x.getDay()]}</b>`).join('')}
    ${fila('Moverse', (k) => ratio(k, 'kcal'), '#fa114f')}${fila('Ejercicio', (k) => ratio(k, 'ejercicio'), '#92e82a')}${fila('De pie', (k) => ratio(k, 'pie'), '#1eeaef')}${fila('Pasos', (k) => ratio(k, 'pasos'), '#ff9500')}${fila('Gym', (k) => (diasGym.has(k) ? 1 : 0), 'var(--green)')}</div></div>`;

  // 6 · Medidas de Hevy
  const med = g.medidas || []; const um = med[med.length - 1];
  const hace30 = um && [...med].reverse().find((m) => m.peso != null && new Date(um.fecha) - new Date(m.fecha) >= 25 * 864e5);
  const medCard = um ? `<div class="gcard"><h5>Medidas <small>de Hevy · ${new Date(`${um.fecha}T12:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</small></h5><div class="kpis">
    ${um.peso != null ? `<div><b>${G.fmt(um.peso)}<small> kg</small></b><span>peso${hace30 ? ` · ${um.peso - hace30.peso >= 0 ? '+' : ''}${G.fmt(um.peso - hace30.peso)} kg en un mes` : ''}</span></div>` : ''}
    ${um.grasa != null ? `<div><b>${G.fmt(um.grasa)}<small> %</small></b><span>grasa</span></div>` : ''}${um.cintura != null ? `<div><b>${G.fmt(um.cintura)}<small> cm</small></b><span>cintura</span></div>` : ''}</div></div>` : '';

  // 7 · Últimos entrenos, con plan contra real
  const rut = Object.fromEntries((g.rutinas || []).map((r) => [r.id, r]));
  const lista = ent.slice(0, 6).map((w) => { const r = rut[w.r];
    const plan = r ? r.ej.reduce((a, e) => a + e.s.filter((x) => x[4] !== 'w').length, 0) : 0; const real = G.series(w);
    const cumpl = plan ? Math.round((100 * real) / plan) : null;
    return `<details data-w="${esc(w.id)}"${gymOpen.has(w.id) ? ' open' : ''}><summary><b>${esc(w.t)}${cumpl != null ? ` <em class="chip ${cumpl >= 100 ? 'up' : cumpl >= 80 ? 'eq' : 'down'}">${cumpl >= 100 ? 'Plan completo' : `${cumpl}% del plan`}</em>` : ''}</b><span>${new Date(w.ini).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })} · ${G.minutos(w)} min · ${G.fmt(G.volumen(w), 0)} kg · ${real}${plan ? ` de ${plan}` : ''} series</span></summary>
    <ul>${w.ej.map((e) => `<li><span>${esc(e.n)}</span><em>${e.s.filter((x) => x[4] !== 'w').length} × · ${esc(G.mejorSerie(e))}</em></li>`).join('')}</ul></details>`; }).join('');
  const ult = `<div class="gcard"><h5>Últimos entrenos <small>${ent.length ? `${ent.length} en total` : ''}</small></h5>${lista || '<p class="hint">Aún no hay entrenos. Pulsa «Traer de Hevy».</p>'}</div>`;

  const h = g.hevy || {};
  const est = !h.configurado ? 'Falta la clave de Hevy (HEVY_KEY) en el Worker' : h.error ? `Hevy: ${h.error}` : h.ultima ? `Hevy leído ${new Date(h.ultima).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} (se actualiza sola al guardar un entreno en Hevy)${h.pendiente ? ' · quedan entrenos antiguos, pulsa otra vez' : ''}` : 'Hevy aún no se ha leído';
  return `<div class="gym">${hoyCard}${semCard}${musCard}${proCard}${watch}${medCard}${ult}
    <div class="row"><button class="btn" id="gHevy" type="button">Traer de Hevy</button></div><p class="hint">${esc(gymMsg || est)}</p></div>`;
}

// ---------- Medidas y stats (báscula Renpho) ----------
const MD = Object.fromEntries(M.METRICAS.map((m) => [m[0], m]));
function medResumen() { const u = M.serie().at(-1); return [u.peso != null ? `${G.fmt(u.peso)} kg` : '', u.grasa != null ? `${G.fmt(u.grasa)} % grasa` : ''].filter(Boolean).join(' · '); }
const fechaCorta = (f) => new Date(`${f}T12:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: f.slice(0, 4) === String(new Date().getFullYear()) ? undefined : 'numeric' });
function delta(k, a, b) {
  if (a?.[k] == null || b?.[k] == null) return '';
  const d = a[k] - b[k]; const [, , u, mejor, dec] = MD[k]; if (Math.abs(d) < 10 ** -dec / 2) return '<em class="dl eq">=</em>';
  const bien = mejor ? (mejor === 'up') === (d > 0) : null;
  return `<em class="dl ${bien == null ? 'eq' : bien ? 'up' : 'down'}">${d > 0 ? '+' : '−'}${G.fmt(Math.abs(d), dec)}${u && u !== 'años' ? ` ${u}` : ''}</em>`;
}
function lineChart(pts, k) {
  if (pts.length < 2) return `<p class="hint">${pts.length ? 'Con una sola medición aún no hay tendencia. En cuanto haya más, verás aquí la curva.' : 'Sin datos en este periodo.'}</p>`;
  const t0 = new Date(pts[0].fecha).getTime(); const t1 = new Date(pts.at(-1).fecha).getTime() || t0 + 1;
  const vs = pts.map((p) => p[k]); const lo = Math.min(...vs); const hi = Math.max(...vs); const pad = (hi - lo) * 0.15 || 0.5;
  const X = (f) => 8 + ((new Date(f).getTime() - t0) / Math.max(1, t1 - t0)) * 584; const Y = (v) => 150 - ((v - (lo - pad)) / (hi - lo + 2 * pad)) * 140;
  const d = pts.map((p) => `${X(p.fecha).toFixed(1)},${Y(p[k]).toFixed(1)}`).join(' ');
  const dec = MD[k][4]; const u = MD[k][2];
  return `<div class="lc"><svg viewBox="0 0 600 160" preserveAspectRatio="none" aria-label="Evolución de ${MD[k][1]}"><polyline points="${d}"/>${pts.map((p) => `<circle cx="${X(p.fecha).toFixed(1)}" cy="${Y(p[k]).toFixed(1)}" r="3.5"><title>${fechaCorta(p.fecha)}: ${G.fmt(p[k], dec)} ${u}</title></circle>`).join('')}</svg>
    <div class="lcy"><span>${G.fmt(hi, dec)}</span><span>${G.fmt(lo, dec)}</span></div><div class="lcx"><span>${fechaCorta(pts[0].fecha)}</span><span>${fechaCorta(pts.at(-1).fecha)}</span></div></div>`;
}
/** ¿Hay entre dos mediciones un cambio de modo de la báscula? Se nota en que la grasa salta 5 puntos o más con casi el mismo peso */
const cambioModo = (ser, desde) => ser.some((x, i) => i && x.fecha > desde && x.grasa != null && ser[i - 1].grasa != null
  && Math.abs(x.grasa - ser[i - 1].grasa) >= 5 && Math.abs((x.peso ?? 0) - (ser[i - 1].peso ?? 0)) < 2);
/** Valores reales de la última medición, la anterior y la de hace un mes. El color dice si desde esa fecha se ha mejorado */
function tablaMetricas(ser, u, prev, mes) {
  const cols = [['Anterior', prev], ['Hace un mes', mes !== prev && mes]].filter(([, x]) => x).map(([t, x]) => [t, x, cambioModo(ser, x.fecha)]);
  const val = (x, k) => x[k].toLocaleString('es-ES', { minimumFractionDigits: MD[k][4], maximumFractionDigits: MD[k][4] });
  const celda = (k, x, otroModo) => {
    if (x[k] == null) return '<td class="dl eq">—</td>';
    const [, , , mejor, dec] = MD[k]; const d = u[k] - x[k];
    if (!mejor || otroModo || Math.abs(d) < 10 ** -dec / 2) return `<td class="dl eq">${val(x, k)}</td>`;
    const bien = (mejor === 'up') === (d > 0);
    return `<td class="dl ${bien ? 'up' : 'down'}" title="${bien ? 'Has mejorado' : 'Has empeorado'} desde esa fecha">${val(x, k)}</td>`;
  };
  const cruza = cols.filter(([, , c]) => c).map(([, x]) => fechaCorta(x.fecha));
  return `<div class="gcard"><h5>Todas las métricas</h5><table class="mcomp"><thead><tr><th scope="col">Métrica</th>${[['Última', u], ...cols].map(([t, x]) => `<th scope="col">${t}<b>${fechaCorta(x.fecha)}</b></th>`).join('')}</tr></thead>
    <tbody>${M.METRICAS.filter(([k]) => u[k] != null).map(([k, n, un]) => `<tr><th scope="row">${n}${un ? ` <small>${un}</small>` : ''}</th><td>${val(u, k)}</td>${cols.map(([, x, c]) => celda(k, x, c)).join('')}</tr>`).join('')}</tbody></table>
    ${cols.length ? '<p class="hint"><span class="dl up">Verde</span>: desde esa fecha has mejorado. <span class="dl down">Rojo</span>: has empeorado. <span class="dl eq">Gris</span>: igual o sin comparar.</p>' : ''}
    ${cruza.length ? `<p class="hint">La del ${cruza.join(' y la del ')} va en gris porque la báscula cambió de modo después y sus valores no son comparables, salvo peso e IMC.</p>` : ''}</div>`;
}
function medidasBlock() {
  if (!S.settings.servidor || !S.settings.token) return '<p class="hint">Configura el servidor de la oficina en Ajustes para guardar aquí tus mediciones de la báscula.</p>';
  const ser = M.serie(); const u = ser.at(-1); const prev = ser.at(-2);
  const hace30 = u && [...ser].reverse().find((x) => (new Date(u.fecha) - new Date(x.fecha)) / 864e5 >= 25);
  const imp = `<details class="gcard imp"${ser.length ? '' : ' open'}><summary><b>Importar mediciones</b><span>CSV exportado de Renpho, o datos pegados</span></summary>
    <p class="hint">En Renpho: Yo → Ajustes → Exportar datos, y elige CSV. Luego elige aquí el archivo, o pega su contenido.</p>
    <input type="file" id="mFile" accept=".csv,text/csv,text/plain,application/json"><textarea id="mTxt" rows="4" placeholder="Pega aquí el CSV o el JSON"></textarea>
    <div class="row"><button class="btn" id="mImp" type="button">Importar</button></div></details>`;
  const pie = `<p class="hint">${esc(medMsg || (u ? `${ser.length} ${ser.length === 1 ? 'medición' : 'mediciones'} · la última del ${fechaCorta(u.fecha)}${u.hora ? `, ${u.hora}` : ''}` : 'Aún no hay mediciones.'))}</p>`;
  if (!u) return `<div class="gym">${imp}${pie}</div>`;
  // Composición, como la báscula: agua, proteína, grasa y hueso sobre el peso
  const comp = [['aguaKg', 'Agua', '#2f9bff'], ['protKg', 'Proteína', '#19c3b1'], ['grasaKg', 'Grasa', '#ff9f43'], ['huesoKg', 'Hueso', '#ff5a6e']].filter(([k]) => u[k] != null);
  let acc = 0; const tot = u.peso || comp.reduce((a, [k]) => a + u[k], 0);
  const grad = comp.map(([k, , c]) => { const a = acc; acc += (100 * u[k]) / tot; return `${c} ${a.toFixed(1)}% ${acc.toFixed(1)}%`; }).join(',');
  const hero = `<div class="gcard mhero"><div class="donut" style="background:conic-gradient(${grad},var(--line) ${acc.toFixed(1)}% 100%)"><div><small>Peso</small><b>${G.fmt(u.peso)}</b><small>kg</small></div></div>
    <div class="mh2"><h5>${fechaCorta(u.fecha)}${u.hora ? ` · ${u.hora}` : ''}</h5>
    <p class="big">${prev ? `${delta('peso', u, prev)} <span>desde el ${fechaCorta(prev.fecha)}</span>` : ''}${hace30 && hace30 !== prev ? `<br>${delta('peso', u, hace30)} <span>en un mes</span>` : ''}</p>
    <ul class="leg">${comp.map(([k, n, c]) => `<li><i style="background:${c}"></i>${n}<b>${G.fmt(u[k], 2)} kg</b></li>`).join('')}</ul></div></div>`;
  // Lo que más importa para recomposición
  const clave = ['grasa', 'esq', 'visceral', 'edadMet', 'tmb', 'imc'].filter((k) => u[k] != null);
  const kpis = `<div class="gcard"><h5>Lo importante <small>${prev ? `cambio desde el ${fechaCorta(prev.fecha)}` : 'primera medición'}</small></h5><div class="mk">${clave.map((k) => `<div><span>${MD[k][1]}</span><b>${G.fmt(u[k], MD[k][4])}<small> ${MD[k][2]}</small></b>${delta(k, u, prev)}</div>`).join('')}</div></div>`;
  // Evolución
  const desde = medRango ? new Date(Date.now() - medRango * 864e5).toISOString().slice(0, 10) : '0';
  const opts = ['peso', 'grasa', 'esq', 'esqKg', 'visceral', 'magra'].filter((k) => ser.some((x) => x[k] != null));
  if (!opts.includes(medMet)) medMet = opts[0] || 'peso';
  const pts = ser.filter((x) => x.fecha >= desde && x[medMet] != null);
  const evo = `<div class="gcard"><h5>Evolución</h5>
    <div class="freq" role="group" aria-label="Métrica">${opts.map((k) => `<button data-mm="${k}" aria-pressed="${k === medMet}">${MD[k][1]}</button>`).join('')}</div>
    <div class="freq" role="group" aria-label="Periodo">${[[30, '1 mes'], [90, '3 meses'], [365, '1 año'], [0, 'Todo']].map(([d, l]) => `<button data-mr="${d}" aria-pressed="${d === medRango}">${l}</button>`).join('')}</div>
    ${lineChart(pts, medMet)}</div>`;
  // Todas las métricas
  const tabla = tablaMetricas(ser, u, prev, hace30);
  const hist = `<details class="gcard"><summary><b>Historial</b><span>${ser.length} mediciones</span></summary><ul class="mhist">${[...ser].reverse().slice(0, 60).map((x) => `<li><span>${fechaCorta(x.fecha)}</span><b>${x.peso != null ? `${G.fmt(x.peso)} kg` : '—'}</b><em>${x.grasa != null ? `${G.fmt(x.grasa)} %` : ''}</em><button class="del" data-mdel="${esc(x.fecha)}" aria-label="Borrar la medición del ${fechaCorta(x.fecha)}">${medDel === x.fecha ? '¿Seguro?' : '×'}</button></li>`).join('')}</ul></details>`;
  return `<div class="gym">${hero}${kpis}${evo}${tabla}${hist}${imp}${pie}</div>`;
}
// ---------- Consumos extra ----------
const eur = (v) => `${G.fmt(v, v % 1 ? 2 : 0)} €`;
function exResumen() {
  const w = X.deSemana(); const u = X.ube(w); const c = X.de(w, 'capricho').length; const hoy = X.de(X.delDia(), 'cafeina').length;
  return [u ? `${G.fmt(u)} UBE` : '', c ? `${c} ${c === 1 ? 'capricho' : 'caprichos'}` : '', hoy ? `${hoy} ${hoy === 1 ? 'café' : 'cafés'} hoy` : ''].filter(Boolean).join(' · ') || 'Semana limpia';
}
function exMeter(lbl, v, tope, ud, c, nota = '') {
  const p = tope ? Math.min(100, Math.round((100 * v) / tope)) : 0; const pasa = tope && v > tope;
  return `<div class="meter${pasa ? ' over' : ''}" style="--m:${pasa ? 'var(--red)' : c}"><div class="mh"><span>${lbl}</span><b>${G.fmt(v, v % 1 ? 1 : 0)}<small>${tope ? ` / ${G.fmt(tope, 0)}` : ''} ${ud}</small></b></div><div class="bar"><i style="width:${tope ? p : 0}%"></i></div>${nota ? `<p class="hint">${nota}</p>` : ''}</div>`;
}
function extrasBlock() {
  const c = X.conf(); const hoy = dayKey(); const dHoy = X.delDia(hoy); const cuenta = (t) => dHoy.filter((x) => x.tipo === t).length;
  // 1 · Apuntar con un toque
  const grupo = (g, col) => `<div class="xg"><h6>${X.GRUPOS[g]}</h6><div class="xb">${X.TIPOS.filter((t) => t[2] === g).map(([k, n]) => { const v = cuenta(k); return `<button type="button" data-xadd="${k}" style="--m:${col}"><span>${n}</span>${v ? `<b>${v}</b>` : ''}</button>`; }).join('')}</div></div>`;
  const lista = dHoy.filter((x) => X.T[x.tipo][2] !== 'sup').sort((a, b) => (a.h < b.h ? 1 : -1));
  const apuntar = `<div class="gcard"><h5>Apuntar <small>un toque por consumición, hoy</small></h5>${grupo('alcohol', '#8b5cf6')}${grupo('capricho', '#ff9f43')}${grupo('cafeina', '#a0632b')}
    ${lista.length ? `<ul class="xlist">${lista.map((x) => `<li><em>${esc(x.h || '')}</em><span>${esc(X.T[x.tipo][1])}${X.tarde(x) ? ' <i class="chip down">tarde</i>' : ''}</span><small>${X.kc(x.tipo)} kcal · ${eur(X.eu(x.tipo))}</small><button class="del" data-xdel="${esc(x.id)}" aria-label="Quitar ${esc(X.T[x.tipo][1])}">×</button></li>`).join('')}</ul>` : '<p class="hint">Hoy no has apuntado nada.</p>'}</div>`;
  // 2 · Suplementos
  const lun = mondayOf(); const ult7 = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return dayKey(d); });
  const sups = X.TIPOS.filter((t) => t[2] === 'sup');
  const supCard = `<div class="gcard"><h5>Suplementos <small>toca para marcar el de hoy</small></h5><div class="xs">${sups.map(([k, n]) => { const on = cuenta(k) > 0; const n7 = ult7.filter((f) => X.vivos().some((x) => x.tipo === k && x.f === f)).length;
      return `<button type="button" data-xsup="${k}" aria-pressed="${on}"><span>${n}</span><small>${n7} de 7 días</small><i class="dots">${ult7.map((f) => `<i class="${X.vivos().some((x) => x.tipo === k && x.f === f) ? 'on' : ''}${f === hoy ? ' now' : ''}"></i>`).join('')}</i></button>`; }).join('')}</div></div>`;
  // 3 · Esta semana contra tus topes
  const sem = X.deSemana(); const ube = X.ube(sem); const cap = X.de(sem, 'capricho').length; const cafHoy = X.de(dHoy, 'cafeina');
  const mgHoy = cafHoy.reduce((a, x) => a + (X.T[x.tipo][5] || 0), 0); const tardeSem = X.de(sem, 'cafeina').filter(X.tarde).length;
  const ss = X.semanas(5); const previas = ss.slice(0, 4).filter((w) => w.xs.length); const media = previas.length ? previas.reduce((a, w) => a + w.kcal, 0) / previas.length : null;
  const kS = X.kcal(sem); const dias = Math.round((new Date(hoy) - lun) / 864e5) + 1;
  const semCard = `<div class="gcard"><h5>Esta semana <small>de lunes a hoy</small></h5>
    ${exMeter('Alcohol', ube, c.ube, 'UBE', '#8b5cf6', ube ? `${X.de(sem, 'alcohol').length} consumiciones · 1 UBE son 10 g de alcohol` : '')}
    ${exMeter('Caprichos', cap, c.caprichos, '', '#ff9f43')}
    ${exMeter('Cafeína hoy', cafHoy.length, c.cafes, 'cafés', '#a0632b', `${mgHoy} mg aprox.${tardeSem ? ` · ${tardeSem} esta semana después de las ${c.tarde}:00, y eso afecta al sueño` : ''}`)}
    <div class="kpis"><div><b>${G.fmt(kS, 0)}<small> kcal</small></b><span>extra esta semana</span></div><div><b>${G.fmt(kS / dias, 0)}<small> /día</small></b><span>de media</span></div>${media != null ? `<div><b>${G.fmt(media, 0)}<small> kcal</small></b><span>media semanal antes</span></div>` : ''}</div></div>`;
  // 4 · Gasto del mes
  const mes = dayKey().slice(0, 7); const dPas = new Date(); dPas.setDate(1); dPas.setMonth(dPas.getMonth() - 1); const mesPas = dayKey(dPas).slice(0, 7);
  const xm = X.delMes(mes); const gM = X.euros(xm); const gP = X.euros(X.delMes(mesPas));
  const porG = Object.keys(X.GRUPOS).map((g) => [X.GRUPOS[g], X.euros(X.de(xm, g))]).filter(([, v]) => v);
  const gasto = `<div class="gcard"><h5>Gasto <small>${new Date().toLocaleDateString('es-ES', { month: 'long' })}</small></h5>
    ${c.gastoMes ? exMeter('Este mes', gM, c.gastoMes, '€', 'var(--amber)') : `<div class="kpis"><div><b>${eur(gM)}</b><span>este mes</span></div>${gP ? `<div><b>${eur(gP)}</b><span>el mes pasado</span></div>` : ''}</div>`}
    ${porG.length ? `<ul class="mt x2">${porG.map(([n, v]) => `<li><span>${n}</span><b>${eur(v)}</b></li>`).join('')}</ul>` : ''}<p class="hint">Con los precios de «Topes y precios».</p></div>`;
  // 5 · ¿Se nota en la báscula?
  const ser = M.serie(); const ent = G.gym?.entrenos || [];
  const pesoHasta = (f) => [...ser].reverse().find((m) => m.fecha <= f && m.peso != null);
  const filas = X.semanas(8).map((w) => { const a = pesoHasta(w.fin); const b = pesoHasta(new Date(new Date(`${w.ini}T12:00`) - 864e5).toISOString().slice(0, 10));
    const dp = a && b && a.fecha >= w.ini ? a.peso - b.peso : null; const gr = a && a.fecha >= w.ini ? a.grasa : null;
    return { ...w, dp, gr, ent: ent.filter((e) => weekKey(new Date(e.ini)) === w.wk).length }; });
  const conPeso = filas.filter((w) => w.dp != null && w.xs.length);
  let lectura = 'Cuando tengas unas semanas con extras apuntados y mediciones de la báscula, aquí verás si las semanas con más extras se notan en el peso.';
  if (conPeso.length >= 4) {
    const orden = [...conPeso].sort((a, b) => a.kcal - b.kcal); const mitad = Math.floor(orden.length / 2);
    const media2 = (xs) => xs.reduce((a, w) => a + w.dp, 0) / xs.length; const bajas = media2(orden.slice(0, mitad)); const altas = media2(orden.slice(-mitad));
    lectura = `En las semanas con más extras tu peso cambió de media ${altas >= 0 ? '+' : '−'}${G.fmt(Math.abs(altas), 2)} kg, y en las de menos ${bajas >= 0 ? '+' : '−'}${G.fmt(Math.abs(bajas), 2)} kg.${altas - bajas > 0.2 ? ' Se nota.' : ' De momento no se nota mucho.'}`;
  }
  const fc = (f) => new Date(`${f}T12:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
  const cruce = `<div class="gcard"><h5>¿Se nota en la báscula? <small>últimas 8 semanas</small></h5><div class="xt"><span>Semana</span><span>kcal extra</span><span>UBE</span><span>Capr.</span><span>Entrenos</span><span>Peso</span>
    ${filas.reverse().map((w) => `<b>${fc(w.ini)}</b><em class="${w.kcal > 2000 ? 'down' : ''}">${w.xs.length ? G.fmt(w.kcal, 0) : '—'}</em><em class="${w.ube > c.ube ? 'down' : ''}">${w.ube ? G.fmt(w.ube) : '—'}</em><em class="${w.caprichos > c.caprichos ? 'down' : ''}">${w.caprichos || '—'}</em><em>${w.ent || '—'}</em><em class="${w.dp == null ? '' : w.dp > 0 ? 'down' : 'up'}">${w.dp == null ? '—' : `${w.dp > 0 ? '+' : w.dp < 0 ? '−' : ''}${G.fmt(Math.abs(w.dp))}`}</em>`).join('')}</div>
    <p class="hint">${lectura}</p></div>`;
  // 6 · Topes y precios
  const ajustes = `<details class="gcard"><summary><b>Topes y precios</b><span>${G.fmt(c.ube, 0)} UBE y ${c.caprichos} caprichos a la semana, ${c.cafes} cafés al día</span></summary>
    <form id="xConf" class="xconf"><label>UBE de alcohol a la semana<input name="ube" type="number" min="0" step="1" value="${c.ube}"></label>
    <label>Caprichos a la semana<input name="caprichos" type="number" min="0" step="1" value="${c.caprichos}"></label>
    <label>Cafés al día<input name="cafes" type="number" min="0" step="1" value="${c.cafes}"></label>
    <label>Cafeína «tarde» desde las<input name="tarde" type="number" min="12" max="23" step="1" value="${c.tarde}"></label>
    <label>Gasto máximo al mes, € (0 = sin tope)<input name="gastoMes" type="number" min="0" step="5" value="${c.gastoMes}"></label>
    <div class="xp"><span></span><span>kcal</span><span>€</span>${X.TIPOS.map(([k, n]) => `<span>${n}</span><input name="k-${k}" type="number" min="0" step="1" value="${X.kc(k)}" aria-label="kcal de ${n}"><input name="e-${k}" type="number" min="0" step="0.05" value="${X.eu(k)}" aria-label="Precio de ${n}">`).join('')}</div>
    <div class="row"><button class="btn" type="submit">Guardar</button></div></form>
    <p class="hint">Referencia de Sanidad: por debajo de 2 UBE al día en hombres es consumo de menor riesgo, pero cuanto menos, mejor. Más de 400 mg de cafeína al día es demasiado.</p></details>`;
  return `<div class="gym">${apuntar}${supCard}${semCard}${gasto}${cruce}${ajustes}${exMsg ? `<p class="hint">${esc(exMsg)}</p>` : ''}</div>`;
}
async function syncExtras() { try { await X.sync(); exMsg = ''; } catch (e) { exMsg = `Sin sincronizar: ${e.message}`; render(); } }

async function loadMed() {
  if (!S.settings.servidor || !S.settings.token) return;
  try { await M.load(); medMsg = ''; } catch (e) { medMsg = e.message; }
  render();
}

async function loadGym() {
  if (!S.settings.servidor || !S.settings.token) return;
  try { await G.load(); gymMsg = ''; } catch (e) { gymMsg = e.message; }
  render();
}

function openItem(room, item) { cur = { room, item }; const dlg = $('dlg'); dlg.style.setProperty('--c', ROOMS.find((r) => r.id === room).c); drawDlg(true); if (!dlg.open) dlg.showModal(); }
function drawDlg(focus) {
  if (cur.settings) return;
  const r = ROOMS.find((x) => x.id === cur.room); const it = r.it.find((x) => x[0] === cur.item); const esTareas = it[0] === 'tareas'; const a = esTareas ? pendientes() : of(r.id, it[0]); const enl = enlacesBlock(r.id, it[0]);
  const mias = a.filter((t) => !t.virt); const lista = mias.length ? `<ul class="tasks">${mias.map((t) => li(t, true)).join('')}</ul>` : ''; const mBlock = { gym: gymBlock, medidas: medidasBlock, extras: extrasBlock }[it[0]];
  const order = { diaria: 0, semanal: 1, mensual: 2, unica: 3 }; a.sort((x, y) => order[x.f] - order[y.f]);
  const casa = casaBlock(it[0]); const solo = soloCasa(it[0]);
  $('dlgIn').innerHTML = `<div class="dh">${svg(it[2])}<div><h4>${it[1]}</h4><p>${r.t}</p></div><button class="x" id="cls" aria-label="Cerrar">×</button></div>
  <div class="db">${solo || mBlock ? `${solo ? casa : ''}${enl}${lista ? `<h5 class="tsk">Tus tareas</h5>${lista}` : ''}${mBlock ? mBlock() : ''}</div>` : `${enl}
  <div class="freq" role="group" aria-label="Frecuencia">${Object.entries(FREQ).map(([k, v]) => `<button data-f="${k}" aria-pressed="${k === freq}">${v}</button>`).join('')}</div>
  <form class="add" data-room="${r.id}" data-item="${it[0]}"><input id="taskIn" placeholder="Añade una tarea u objetivo" aria-label="Nueva tarea" autocomplete="off"><button>Añadir</button></form>
  ${esTareas ? tareasBlock() : lista || `<p class="empty">${enl ? 'Sin tareas.' : 'Vacío.'} Añade la primera y elige cada cuánto la quieres hacer.</p>`}${nuevoEnlace(r.id, it[0])}</div>`}`;
  if (focus && $('taskIn') && matchMedia('(pointer:fine)').matches) $('taskIn').focus();
}

// ---------- ajustes ----------
function openSettings() {
  cur = { settings: true }; const s = S.settings; const dlg = $('dlg'); dlg.style.setProperty('--c', 'var(--blue)');
  $('dlgIn').innerHTML = `<div class="dh">${svg('chip')}<div><h4>Ajustes</h4><p>${esc(S.status.msg)}</p></div><button class="x" id="cls" aria-label="Cerrar">×</button></div>
  <form class="db" id="setF">
   <p class="hint">Sincronización: la dirección de tu Worker «oficina» de Cloudflare y su token (guía en el README).</p>
   <label class="f">Servidor de la oficina<input id="sSrv" type="url" inputmode="url" placeholder="https://oficina.tu-cuenta.workers.dev" value="${esc(s.servidor)}"></label>
   <label class="f">Token<input id="sTok" type="password" autocomplete="off" value="${esc(s.token)}"></label>
   <p class="hint">Casa (opcional): la misma dirección y token que tiene Casa en sus Ajustes, para ver aquí tu plan de nutrición, el menú, la agenda y la compra. La oficina solo lee de Casa: no le manda nada.</p>
   <label class="f">Servidor de Casa<input id="sCsrv" type="url" inputmode="url" value="${esc(s.casaServidor)}"></label>
   <label class="f">Token de Casa<input id="sCtok" type="password" autocomplete="off" value="${esc(s.casaToken)}"></label>
   <div class="row"><button class="btn" type="submit">Guardar y sincronizar</button><button class="btn ghost" type="button" id="exp">Copiar copia de seguridad</button><button class="btn ghost" type="button" id="imp">Importar</button></div>
  </form>`;
  if (!dlg.open) dlg.showModal();
}

document.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'sync') return openSettings();
  if (b.classList.contains('it')) return openItem(b.dataset.room, b.dataset.item);
  if (b.id === 'cls') return $('dlg').close();
  if (b.dataset.cdia) { casaDia = b.dataset.cdia; return drawDlg(); }
  if (b.dataset.nut) { nutVista = b.dataset.nut; return drawDlg(); }
  if (b.dataset.cper) { S.saveSettings({ casaPersona: b.dataset.cper }); return render(); }
  if (b.dataset.f) { freq = b.dataset.f; return drawDlg(); }
  if (b.dataset.tog) {
    return S.updateTask(b.dataset.tog, (t) => {
      if (t.f === 'unica') { t.ok = !t.ok; t.resuelta = t.ok ? new Date().toISOString() : null; return; }
      const k = t.f === 'diaria' ? dayKey() : t.f === 'semanal' ? weekKey() : dayKey().slice(0, 7);
      t.done = t.done || []; const i = t.done.indexOf(k); if (i < 0) t.done.push(k); else t.done.splice(i, 1);
      t.done = t.done.slice(-400);
    });
  }
  if (b.id === 'gHevy') {
    b.disabled = true; b.textContent = 'Leyendo Hevy…';
    try { await G.traerHevy(); gymMsg = ''; toast('Hevy actualizado'); } catch (err) { gymMsg = err.message; }
    return render();
  }
  if (b.dataset.xadd) { X.anadir(b.dataset.xadd); toast(`${X.T[b.dataset.xadd][1]} apuntado`); return render(); }
  if (b.dataset.xdel) { X.quitar(b.dataset.xdel); return render(); }
  if (b.dataset.xsup) { X.alternar(b.dataset.xsup); return render(); }
  if (b.dataset.mm) { medMet = b.dataset.mm; return drawDlg(); }
  if (b.dataset.mr) { medRango = Number(b.dataset.mr); return drawDlg(); }
  if (b.dataset.mdel) {
    if (medDel !== b.dataset.mdel) { medDel = b.dataset.mdel; return drawDlg(); }
    medDel = null; try { await M.borrar(b.dataset.mdel); toast('Medición borrada'); } catch (err) { medMsg = err.message; } return render();
  }
  if (b.id === 'mImp') {
    try {
      const f = $('mFile').files[0]; const txt = f ? await M.leerArchivo(f) : $('mTxt').value;
      const lista = M.parsear(txt); b.disabled = true; b.textContent = 'Importando…';
      const j = await M.enviar(lista); medMsg = ''; toast(`${j.dias} ${j.dias === 1 ? 'medición importada' : 'mediciones importadas'}`);
    } catch (err) { medMsg = `No se pudo importar: ${err.message}`; }
    return render();
  }
  if (b.dataset.del) { const enl = b.closest('.links'); S.removeTask(b.dataset.del); return toast(enl ? 'Enlace borrado' : 'Tarea borrada'); }
  if (b.id === 'exp') { try { await navigator.clipboard.writeText(JSON.stringify({ tasks: S.data.tasks, extras: X.copia(), medidas: M.serie() }, null, 1)); toast('Copia copiada al portapapeles'); } catch { toast('No se pudo copiar'); } }
  if (b.id === 'imp') { try { toast(await importarCopia(await navigator.clipboard.readText())); } catch (err) { toast(`No se pudo importar: ${err.message}`); } }
});

/** Junta una copia de seguridad con lo que hay. De las mediciones solo entran los días que falten */
async function importarCopia(txt) {
  const j = JSON.parse(txt); if (!Array.isArray(j.tasks)) throw new Error('El JSON no trae «tasks»');
  S.importar(j.tasks); if (j.extras) X.importar(j.extras);
  if (j.medidas?.length) {
    if (!S.settings.servidor || !S.settings.token) { render(); return 'Importado, salvo las medidas: necesitan el servidor'; }
    await M.load(); const ya = new Set(M.serie().map((x) => x.fecha)); const faltan = j.medidas.filter((x) => x.fecha && !ya.has(x.fecha));
    if (faltan.length) await M.enviar(faltan);
  }
  render(); return 'Datos importados';
}

document.addEventListener('submit', (e) => {
  e.preventDefault(); const f = e.target;
  if (f.id === 'enlF') {
    const fd = new FormData(f); document.activeElement?.blur();
    return toast(S.addEnlace({ room: f.dataset.room, item: f.dataset.item, txt: String(fd.get('txt')).trim(), url: String(fd.get('url')).trim() }) ? 'Enlace guardado' : 'La dirección tiene que empezar por https://');
  }
  if (f.id === 'xConf') {
    const fd = new FormData(f); const n = (k) => Math.max(0, Number(fd.get(k)) || 0); const precios = {};
    for (const [k] of X.TIPOS) { const kc = n(`k-${k}`); const e = n(`e-${k}`); if (kc !== X.T[k][3] || e !== X.T[k][4]) precios[k] = [kc, e]; }
    X.guardarConf({ ube: n('ube'), caprichos: n('caprichos'), cafes: n('cafes'), tarde: Math.min(23, n('tarde') || 17), gastoMes: n('gastoMes'), precios });
    toast('Topes guardados'); return render();
  }
  if (f.id === 'setF') {
    if ($('sCsrv').value.trim() !== S.settings.casaServidor || $('sCtok').value.trim() !== S.settings.casaToken) C.olvidar();
    S.saveSettings({ servidor: $('sSrv').value.trim(), token: $('sTok').value.trim(), casaServidor: $('sCsrv').value.trim(), casaToken: $('sCtok').value.trim() });
    $('dlg').close(); S.sync(); loadCasa(); loadGym(); loadMed(); syncExtras(); return;
  }
  const inp = f.querySelector('input'); const v = inp.value.trim(); if (!v) return;
  S.addTask({ room: f.dataset.room, item: f.dataset.item, txt: v, f: freq });
  const n = $('taskIn'); if (n) { n.value = ''; n.focus(); }
});
$('dlg').addEventListener('close', () => { cur = null; casaDia = null; nutVista = 'mio'; });
$('dlg').addEventListener('toggle', (e) => { const w = e.target.dataset?.w; if (w) { if (e.target.open) gymOpen.add(w); else gymOpen.delete(w); } }, true);

async function loadCasa() { await C.cargarCasa(); render(); }

S.onChange(render); X.onSync(render);
render(); S.sync(); loadCasa(); loadGym(); loadMed(); syncExtras();
setInterval(() => { if (document.visibilityState === 'visible') S.sync(); }, 60000);
setInterval(() => { if (document.visibilityState === 'visible') loadCasa(); }, 5 * 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { S.sync(); render(); loadCasa(); loadGym(); loadMed(); syncExtras(); } });
// Versión nueva: se busca al abrir y al volver a la app, y se carga sola en cuanto no tengas nada abierto o a medio escribir
if ('serviceWorker' in navigator) {
  const sw = navigator.serviceWorker; let nueva = false;
  const ocupado = () => $('dlg').open;
  const recargar = () => { if (nueva && !ocupado()) { nueva = false; location.reload(); } };
  if (sw.controller) sw.addEventListener('controllerchange', () => { nueva = true; recargar(); });
  $('dlg').addEventListener('close', () => setTimeout(recargar, 1500)); // deja salir antes lo que se estuviera guardando
  sw.register('sw.js').then((reg) => document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { recargar(); reg.update().catch(() => {}); }
  })).catch(() => {});
}
