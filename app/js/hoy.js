// El recorrido del día que se ve en el pasillo: comidas del plan (o del menú de casa), eventos con hora y el entreno que toca.
import { TOMAS, HASTA, diaSemana, vacia, nombreToma } from './dieta.js';

const HUECOS = 6; // paradas que caben en el pasillo del Mac; el móvil enseña solo la actual y la siguiente
const reloj = (t) => new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

/** Paradas de hoy por orden: { ini, fin, lbl, txt, room, item }. Las comidas no tienen hora fija: van con su nombre */
export function paradas({ eventos = [], persona, menu, entreno }, now = new Date()) {
  const a = new Date(now); a.setHours(0, 0, 0, 0); const h = (x) => +a + x * 36e5; const xs = [];
  const toma = (k, txt) => { const i = HASTA.findIndex(([n]) => n === k); xs.push({ ini: h(i ? HASTA[i - 1][1] : 0), fin: h(HASTA[i][1]), lbl: TOMAS[k], txt, room: 'nut', item: 'nutricion' }); };
  if (persona) for (const [k] of HASTA) { const t = persona.semana?.[diaSemana(now)]?.[k]; if (!vacia(t)) toma(k, nombreToma(t)); }
  if (!persona) for (const k of ['comida', 'cena']) if (menu?.[k]) toma(k, menu[k]);
  for (const e of eventos) if (!e.todoElDia && e.ini >= +a) xs.push({ ini: e.ini, fin: e.fin, lbl: reloj(e.ini), txt: e.titulo, room: 'gen', item: 'agenda', hora: true });
  // El entreno no tiene hora: si ya está hecho va en la suya; si no, al final del día
  if (entreno) xs.push(entreno.hecho ? { ini: entreno.hecho, fin: entreno.hecho, lbl: reloj(entreno.hecho), txt: `Gym: ${entreno.t}`, room: 'nut', item: 'gym', hora: true } : { ini: h(24), fin: h(24), lbl: 'Entreno', txt: `Gym: ${entreno.t}`, room: 'nut', item: 'gym' });
  // Las comidas se colocan por la mitad de su franja, para que un evento de las 15:00 no salga antes que la comida
  const orden = (p) => (p.hora ? p.ini : (p.ini + p.fin) / 2);
  return xs.sort((p, q) => orden(p) - orden(q));
}

/** Las que se enseñan: la última pasada, la actual y las siguientes. «mas»: cuántas no caben */
export function recorrido(datos, now = new Date()) {
  const xs = paradas(datos, now); const t = +now;
  const pas = xs.filter((p) => p.fin <= t); const que = xs.filter((p) => p.fin > t);
  // Un evento que está pasando manda sobre la comida de esa franja
  const i = que.findIndex((p) => p.hora && p.ini <= t); if (i > 0) que.unshift(...que.splice(i, 1));
  const act = que[0] && { ...que[0], ahora: que[0].ini <= t };
  const sig = que.slice(1, HUECOS - 1);
  return { pasada: pas.at(-1) || null, act: act || null, sig, mas: Math.max(0, que.length - 1 - sig.length), total: xs.length };
}
