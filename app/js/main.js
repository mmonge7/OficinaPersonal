import { ROOMS, FREQ, isDone, pct, dayKey, weekKey, mondayOf } from './rooms.js';
import { svg } from './icons.js';
import * as S from './store.js';
import { resumenCasa, CASA_URL } from './casa.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const of = (room, item) => S.live().filter((t) => t.room === room && (!item || t.item === item));
let cur = null; let freq = 'diaria'; let casaInfo = null;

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
    <div class="items">${r.it.map(([k, t, ic]) => { const a = of(r.id, k); return `<button class="it" data-room="${r.id}" data-item="${k}">${svg(ic)}<span>${t}</span><small>${a.length ? `${a.filter((x) => isDone(x)).length} de ${a.length}` : 'Vacío'}</small></button>`; }).join('')}${extra}</div></section>`;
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
  if (cur) drawDlg();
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

function openItem(room, item) { cur = { room, item }; const dlg = $('dlg'); dlg.style.setProperty('--c', ROOMS.find((r) => r.id === room).c); drawDlg(true); if (!dlg.open) dlg.showModal(); }
function drawDlg(focus) {
  if (cur.settings) return;
  const r = ROOMS.find((x) => x.id === cur.room); const it = r.it.find((x) => x[0] === cur.item); const a = of(r.id, it[0]);
  const order = { diaria: 0, semanal: 1, mensual: 2, unica: 3 }; a.sort((x, y) => order[x.f] - order[y.f]);
  $('dlgIn').innerHTML = `<div class="dh">${svg(it[2])}<div><h4>${it[1]}</h4><p>${r.t} · ${a.length ? `${pct(a)}% hecho` : 'Vacío'}</p></div><button class="x" id="cls" aria-label="Cerrar">×</button></div>
  <div class="db">${r.id === 'hom' ? casaBlock(it[0]) : ''}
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
  if (b.dataset.del) { S.removeTask(b.dataset.del); return toast('Tarea borrada'); }
  if (b.id === 'exp') { try { await navigator.clipboard.writeText(S.exportJson()); toast('Copia copiada al portapapeles'); } catch { toast('No se pudo copiar'); } }
  if (b.id === 'imp') { try { S.importJson(await navigator.clipboard.readText()); toast('Datos importados'); } catch (err) { toast(`No se pudo importar: ${err.message}`); } }
});

document.addEventListener('submit', (e) => {
  e.preventDefault(); const f = e.target;
  if (f.id === 'setF') {
    S.saveSettings({ servidor: $('sSrv').value.trim(), token: $('sTok').value.trim(), casaServidor: $('sCsrv').value.trim(), casaToken: $('sCtok').value.trim() });
    $('dlg').close(); S.sync(); loadCasa(); return;
  }
  const inp = f.querySelector('input'); const v = inp.value.trim(); if (!v) return;
  S.addTask({ room: f.dataset.room, item: f.dataset.item || 'urg', txt: v, f: f.dataset.room === 'urg' ? 'unica' : freq });
  const n = $(f.dataset.room === 'urg' ? 'urgIn' : 'taskIn'); if (n) { n.value = ''; n.focus(); }
});
$('dlg').addEventListener('close', () => { cur = null; });

async function loadCasa() { try { casaInfo = await resumenCasa(dayKey()); } catch (e) { casaInfo = { error: e.message }; } if (cur && !cur.settings) drawDlg(); }

S.onChange(render);
render(); S.sync(); loadCasa();
setInterval(() => { if (document.visibilityState === 'visible') S.sync(); }, 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { S.sync(); render(); } });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
