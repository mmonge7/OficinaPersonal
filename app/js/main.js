import { ROOMS, FREQ, isDone, pct, dayKey, weekKey, mondayOf } from './rooms.js';
import { svg } from './icons.js';
import * as S from './store.js';
import { resumenCasa, CASA_URL } from './casa.js';
import * as G from './gym.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const of = (room, item) => S.live().filter((t) => t.room === room && (!item || t.item === item));
let cur = null; let freq = 'diaria'; let casaInfo = null; let gymMsg = ''; let gymObj = false; const gymOpen = new Set();

function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2500); }

function li(t, showF) {
  const done = isDone(t);
  const tag = showF ? `<span class="tag">${FREQ[t.f]}</span>` : t.room === 'urg' && t.ok && t.resuelta ? `<span class="tag">${new Date(t.resuelta).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</span>` : '';
  return `<li class="${done ? 'ok' : ''}"><button class="chk" data-tog="${esc(t.id)}" aria-label="${done ? 'Desmarcar' : 'Marcar hecha'}"></button><span>${esc(t.txt)}</span>${tag}<button class="del" data-del="${esc(t.id)}" aria-label="Borrar">×</button></li>`;
}

function rooms() {
  return ROOMS.map((r) => {
    if (r.id === 'urg') {
      const u = of('urg').sort((a, b) => a.ok - b.ok || (b.act > a.act ? 1 : -1)); const open = u.filter((t) => !t.ok).length;
      return `<section class="room ${r.cls}" style="--c:${r.c}"><h2><span class="n">${r.n}</span>${r.t}</h2>
      <div class="urg"><b>${open}</b><small>abiertas · ${u.length - open} resueltas</small></div>
      <form class="add" data-room="urg"><input id="urgIn" placeholder="Nueva urgencia" aria-label="Nueva urgencia" autocomplete="off"><button>Añadir</button></form>
      ${u.length ? `<ul class="ulist">${u.map((t) => li(t)).join('')}</ul>` : '<p class="empty">Nada urgente. Así se queda.</p>'}</section>`;
    }
    const p = pct(of(r.id)); const extra = r.id === 'hom' ? `<a class="it" href="${CASA_URL}" target="_blank" rel="noopener">${svg('home')}<span>Abrir Casa</span><small>Calendario con Esther</small></a>` : '';
    return `<section class="room ${r.cls}" style="--c:${r.c}"><h2><span class="n">${r.n}</span>${r.t}<span class="pct">${p}%</span></h2>
    <div class="bar"><i style="width:${p}%"></i></div>
    <div class="items">${r.it.map(([k, t, ic]) => { const a = of(r.id, k); return `<button class="it" data-room="${r.id}" data-item="${k}">${svg(ic)}<span>${t}</span><small>${k === 'gym' && G.gym ? gymResumen() : a.length ? `${a.filter((x) => isDone(x)).length} de ${a.length}` : 'Vacío'}</small></button>`; }).join('')}${extra}</div></section>`;
  }).join('');
}

function ring(p, v, txt) { $(`${p}Ring`).style.setProperty('--p', v); $(`${p}Pct`).textContent = `${v}%`; $(`${p}Txt`).textContent = txt; }

function render() {
  const d = new Date(); const td = dayKey(d);
  $('fecha').textContent = d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  $('plan').innerHTML = rooms();
  const sy = $('sync'); sy.className = `sync ${S.status.state}`; sy.querySelector('span').textContent = S.status.msg;
  $('needs').innerHTML = ROOMS.filter((r) => r.id !== 'urg').map((r) => { const a = of(r.id); const p = pct(a); return `<div class="need" style="--c:${r.c}"><span>${r.t}</span><div class="bar"><i style="width:${p}%"></i></div><em>${a.length ? `${p}%` : '—'}</em></div>`; }).join('');
  // Hoy: rutinas diarias. Semana: rutinas diarias de los días ya pasados + objetivos semanales.
  const daily = S.live().filter((t) => t.f === 'diaria'); const weekly = S.live().filter((t) => t.f === 'semanal');
  const dn = daily.filter((t) => isDone(t)).length;
  ring('d', daily.length ? Math.round((100 * dn) / daily.length) : 0, daily.length ? `${dn} de ${daily.length} rutinas` : 'Sin rutinas');
  const mon = mondayOf(d); const days = [...Array(7)].map((_, i) => { const x = new Date(mon); x.setDate(mon.getDate() + i); return dayKey(x); });
  const past = days.filter((k) => k <= td); const wk = weekKey(d);
  const wDone = daily.reduce((s, t) => s + past.filter((k) => (t.done || []).includes(k)).length, 0) + weekly.filter((t) => (t.done || []).includes(wk)).length;
  const wTot = daily.length * past.length + weekly.length;
  ring('w', wTot ? Math.round((100 * wDone) / wTot) : 0, wTot ? `${wDone} de ${wTot}` : 'Sin datos');
  $('week').innerHTML = ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((l, i) => { const k = days[i]; const h = daily.length ? Math.round((100 * daily.filter((t) => (t.done || []).includes(k)).length) / daily.length) : 0; return `<div class="day${k === td ? ' now' : ''}" title="${h}%"><div class="col"><i style="height:${h}%"></i></div>${l}</div>`; }).join('');
  // No repintar la ventana mientras escribes en ella (la sincronización llega cada minuto)
  if (cur && !(document.activeElement?.closest?.('#dlg') && document.activeElement.matches('input'))) drawDlg();
}

// ---------- ventana de cada mueble ----------
function casaBlock(item) {
  if (!['menu', 'compra', 'agenda'].includes(item)) return '';
  if (!casaInfo) return `<p class="hint">Conecta Casa en Ajustes para ver aquí ${item === 'menu' ? 'el menú de hoy' : item === 'compra' ? 'lo que falta en la compra' : 'la agenda'}. <a href="${CASA_URL}" target="_blank" rel="noopener">Abrir Casa</a></p>`;
  if (casaInfo.error) return `<p class="hint">${esc(casaInfo.error)}</p>`;
  if (item === 'menu') return `<div class="casa"><div class="ev"><b>Comida</b>${esc(casaInfo.menu?.comida || 'Sin apuntar')}</div><div class="ev"><b>Cena</b>${esc(casaInfo.menu?.cena || 'Sin apuntar')}</div></div>`;
  if (item === 'compra') return `<div class="casa"><div class="ev"><b>${casaInfo.compra?.length ?? 0}</b>productos en la lista</div>${(casaInfo.compra || []).slice(0, 8).map((i) => `<div class="ev"><b></b>${esc(i.producto)}</div>`).join('')}</div>`;
  return `<p class="hint">La agenda completa está en <a href="${CASA_URL}#/calendario" target="_blank" rel="noopener">Casa</a>; aquí apunta tus pendientes de casa.</p>`;
}

// ---------- Gym y deporte (Hevy + Apple Watch) ----------
function gymResumen() { const s = G.semana(G.gym.entrenos || []); return `${s.n} de ${G.gym.objetivos.gymSemana} entrenos esta semana`; }

function meter(lbl, v, meta, ud, c) {
  const p = meta ? Math.min(100, Math.round((100 * (v || 0)) / meta)) : 0;
  return `<div class="meter" style="--m:${c}"><div class="mh"><span>${lbl}</span><b>${v == null ? '—' : G.fmt(v, 0)}<small> / ${G.fmt(meta, 0)} ${ud}</small></b></div><div class="bar"><i style="width:${v == null ? 0 : p}%"></i></div></div>`;
}

function gymBlock() {
  const g = G.gym;
  if (!S.settings.servidor || !S.settings.token) return '<p class="hint">Configura el servidor de la oficina en Ajustes para ver aquí tus entrenos de Hevy y tu actividad del Apple Watch.</p>';
  if (!g) return `<p class="hint">${esc(gymMsg || 'Cargando tus datos de gym…')}</p>`;
  const o = g.objetivos; const ent = g.entrenos || []; const sal = g.salud || {};
  // Hoy (o el último día con datos del reloj)
  const hoy = dayKey(); const diasSal = Object.keys(sal).sort(); const kDia = sal[hoy] ? hoy : diasSal[diasSal.length - 1];
  const d = kDia ? sal[kDia] : {};
  const cuando = !kDia ? 'Sin datos del reloj todavía' : kDia === hoy ? `Hoy · actualizado ${new Date(d.act).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}` : `Último dato: ${new Date(`${kDia}T12:00`).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' })}`;
  const watch = `<div class="gcard"><h5>Apple Watch <small>${esc(cuando)}</small></h5>
    ${meter('Moverse', d.kcal, o.kcal, 'kcal', '#fa114f')}${meter('Ejercicio', d.ejercicio, o.ejercicio, 'min', '#92e82a')}${meter('De pie', d.pie, o.pie, 'h', '#1eeaef')}
    <p class="hint">${d.pasos != null ? `${G.fmt(d.pasos, 0)} pasos (objetivo ${G.fmt(o.pasos, 0)})` : ''}${d.fc != null ? ` · FC en reposo ${G.fmt(d.fc, 0)}` : ''}${d.peso != null ? ` · ${G.fmt(d.peso)} kg` : ''}</p></div>`;
  // Últimos 7 días: celda llena = objetivo cumplido
  const dias = G.ultimos7(); const ks = dias.map((x) => dayKey(x)); const diasGym = new Set(ent.map(G.dia));
  const fila = (lbl, f, c) => `<span>${lbl}</span>${ks.map((k) => { const v = f(k); return `<i style="--m:${c};--a:${v}" title="${Math.round(v * 100)}%"></i>`; }).join('')}`;
  const ratio = (k, campo) => (sal[k]?.[campo] != null && o[campo] ? Math.min(1, sal[k][campo] / o[campo]) : 0);
  const heat = `<div class="gcard"><h5>Últimos 7 días <small>celda llena = objetivo cumplido</small></h5><div class="heat">
    <span></span>${dias.map((x, i) => `<b${ks[i] === hoy ? ' class="now"' : ''}>${'DLMXJVS'[x.getDay()]}</b>`).join('')}
    ${fila('Moverse', (k) => ratio(k, 'kcal'), '#fa114f')}${fila('Ejercicio', (k) => ratio(k, 'ejercicio'), '#92e82a')}${fila('De pie', (k) => ratio(k, 'pie'), '#1eeaef')}${fila('Gym', (k) => (diasGym.has(k) ? 1 : 0), 'var(--green)')}</div></div>`;
  // Semana de gym
  const s = G.semana(ent); const dv = s.volPas ? Math.round((100 * (s.vol - s.volPas)) / s.volPas) : null;
  const sem = `<div class="gcard"><h5>Gym esta semana</h5><div class="kpis">
    <div><b>${s.n}<small>/${o.gymSemana}</small></b><span>entrenos</span></div>
    <div><b>${G.fmt(s.vol / 1000)}<small> t</small></b><span>volumen${dv != null ? ` · <em class="${dv >= 0 ? 'up' : 'down'}">${dv >= 0 ? '+' : ''}${dv}%</em> vs la semana pasada a estas alturas` : ''}</span></div>
    <div><b>${G.fmt(s.min / 60)}<small> h</small></b><span>entrenando</span></div></div></div>`;
  // Últimos entrenos
  const lista = ent.slice(0, 6).map((w) => `<details data-w="${esc(w.id)}"${gymOpen.has(w.id) ? ' open' : ''}><summary><b>${esc(w.t)}</b><span>${new Date(w.ini).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })} · ${G.minutos(w)} min · ${G.fmt(G.volumen(w), 0)} kg · ${G.series(w)} series</span></summary>
    <ul>${w.ej.map((e) => `<li><span>${esc(e.n)}</span><em>${e.s.filter((x) => x[4] !== 'w').length} × · ${esc(G.mejorSerie(e))}</em></li>`).join('')}</ul></details>`).join('');
  const ult = `<div class="gcard"><h5>Últimos entrenos <small>${ent.length ? `${ent.length} en total` : ''}</small></h5>${lista || '<p class="hint">Aún no hay entrenos. Pulsa «Traer de Hevy».</p>'}</div>`;
  const rec = G.records(ent);
  const prs = rec.length ? `<div class="gcard"><h5>Récords <small>1RM estimado, ejercicios de las últimas 4 semanas</small></h5><ul class="prs">${rec.map((r) => `<li><span>${esc(r.n)}${r.nuevo ? ' <em class="new">nuevo</em>' : ''}</span><b>${G.fmt(r.v, 0)} kg</b><small>${esc(r.serie)}</small></li>`).join('')}</ul></div>` : '';
  const h = g.hevy || {};
  const est = !h.configurado ? 'Falta la clave de Hevy (HEVY_KEY) en el Worker' : h.error ? `Hevy: ${h.error}` : h.ultima ? `Hevy leído ${new Date(h.ultima).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}${h.pendiente ? ' · quedan entrenos antiguos, pulsa otra vez' : ''}` : 'Hevy aún no se ha leído';
  const obj = gymObj ? `<form class="gobj" id="gObjF">${[['kcal', 'Moverse (kcal)'], ['ejercicio', 'Ejercicio (min)'], ['pie', 'De pie (h)'], ['pasos', 'Pasos'], ['gymSemana', 'Entrenos por semana']].map(([k, l]) => `<label class="f">${l}<input name="${k}" type="number" inputmode="numeric" min="0" value="${esc(o[k])}"></label>`).join('')}<button class="btn" type="submit">Guardar objetivos</button></form>` : '';
  return `<div class="gym">${watch}${heat}${sem}${prs}${ult}
    <div class="row"><button class="btn" id="gHevy" type="button">Traer de Hevy</button><button class="btn ghost" id="gObj" type="button" aria-expanded="${gymObj}">Objetivos</button></div>${obj}
    <p class="hint">${esc(gymMsg || est)}</p></div><h5 class="tsk">Tus objetivos y rutinas</h5>`;
}

async function loadGym() {
  if (!S.settings.servidor || !S.settings.token) return;
  try { await G.load(); gymMsg = ''; } catch (e) { gymMsg = e.message; }
  render();
}

function openItem(room, item) { cur = { room, item }; const dlg = $('dlg'); dlg.style.setProperty('--c', ROOMS.find((r) => r.id === room).c); drawDlg(true); if (!dlg.open) dlg.showModal(); }
function drawDlg(focus) {
  if (cur.settings) return;
  const r = ROOMS.find((x) => x.id === cur.room); const it = r.it.find((x) => x[0] === cur.item); const a = of(r.id, it[0]);
  const order = { diaria: 0, semanal: 1, mensual: 2, unica: 3 }; a.sort((x, y) => order[x.f] - order[y.f]);
  $('dlgIn').innerHTML = `<div class="dh">${svg(it[2])}<div><h4>${it[1]}</h4><p>${r.t} · ${a.length ? `${pct(a)}% hecho` : 'Vacío'}</p></div><button class="x" id="cls" aria-label="Cerrar">×</button></div>
  <div class="db">${r.id === 'hom' ? casaBlock(it[0]) : ''}${it[0] === 'gym' ? gymBlock() : ''}
  <div class="freq" role="group" aria-label="Frecuencia">${Object.entries(FREQ).map(([k, v]) => `<button data-f="${k}" aria-pressed="${k === freq}">${v}</button>`).join('')}</div>
  <form class="add" data-room="${r.id}" data-item="${it[0]}"><input id="taskIn" placeholder="Añade una tarea u objetivo" aria-label="Nueva tarea" autocomplete="off"><button>Añadir</button></form>
  ${a.length ? `<ul class="tasks">${a.map((t) => li(t, true)).join('')}</ul>` : '<p class="empty">Vacío. Empieza con la primera tarea y elige cada cuánto la quieres hacer.</p>'}</div>`;
  if (focus && matchMedia('(pointer:fine)').matches) $('taskIn').focus();
}

// ---------- ajustes ----------
function openSettings() {
  cur = { settings: true }; const s = S.settings; const dlg = $('dlg'); dlg.style.setProperty('--c', 'var(--blue)');
  $('dlgIn').innerHTML = `<div class="dh">${svg('chip')}<div><h4>Ajustes</h4><p>${esc(S.status.msg)}</p></div><button class="x" id="cls" aria-label="Cerrar">×</button></div>
  <form class="db" id="setF">
   <p class="hint">Sincronización: la dirección de tu Worker «oficina» de Cloudflare y su token (guía en el README).</p>
   <label class="f">Servidor de la oficina<input id="sSrv" type="url" inputmode="url" placeholder="https://oficina.tu-cuenta.workers.dev" value="${esc(s.servidor)}"></label>
   <label class="f">Token<input id="sTok" type="password" autocomplete="off" value="${esc(s.token)}"></label>
   <p class="hint">Casa (opcional): la misma dirección y token que tiene Casa en sus Ajustes, para ver el menú y la compra en la sala Home.</p>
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
  if (b.id === 'gObj') { gymObj = !gymObj; return drawDlg(); }
  if (b.dataset.del) { S.removeTask(b.dataset.del); return toast('Tarea borrada'); }
  if (b.id === 'exp') { try { await navigator.clipboard.writeText(S.exportJson()); toast('Copia copiada al portapapeles'); } catch { toast('No se pudo copiar'); } }
  if (b.id === 'imp') { try { S.importJson(await navigator.clipboard.readText()); toast('Datos importados'); } catch (err) { toast(`No se pudo importar: ${err.message}`); } }
});

document.addEventListener('submit', (e) => {
  e.preventDefault(); const f = e.target;
  if (f.id === 'setF') {
    S.saveSettings({ servidor: $('sSrv').value.trim(), token: $('sTok').value.trim(), casaServidor: $('sCsrv').value.trim(), casaToken: $('sCtok').value.trim() });
    $('dlg').close(); S.sync(); loadCasa(); loadGym(); return;
  }
  if (f.id === 'gObjF') {
    const o = Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, Number(v)]));
    G.guardarObjetivos(o).then(() => { gymObj = false; gymMsg = ''; toast('Objetivos guardados'); }).catch((err) => { gymMsg = err.message; }).finally(() => { document.activeElement?.blur(); render(); });
    return;
  }
  const inp = f.querySelector('input'); const v = inp.value.trim(); if (!v) return;
  S.addTask({ room: f.dataset.room, item: f.dataset.item || 'urg', txt: v, f: f.dataset.room === 'urg' ? 'unica' : freq });
  const n = $(f.dataset.room === 'urg' ? 'urgIn' : 'taskIn'); if (n) { n.value = ''; n.focus(); }
});
$('dlg').addEventListener('close', () => { cur = null; });
$('dlg').addEventListener('toggle', (e) => { const w = e.target.dataset?.w; if (w) { if (e.target.open) gymOpen.add(w); else gymOpen.delete(w); } }, true);

async function loadCasa() { try { casaInfo = await resumenCasa(dayKey()); } catch (e) { casaInfo = { error: e.message }; } if (cur && !cur.settings) drawDlg(); }

S.onChange(render);
render(); S.sync(); loadCasa(); loadGym();
setInterval(() => { if (document.visibilityState === 'visible') S.sync(); }, 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { S.sync(); render(); loadGym(); } });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
