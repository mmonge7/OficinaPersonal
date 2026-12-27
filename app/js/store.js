// Datos de la oficina: copia local en este dispositivo y sincronización con el Worker de Cloudflare.
// Cada tarea lleva «act» (última modificación). Al juntar dos copias gana la más reciente de cada tarea,
// y las borradas quedan como «borrado» un tiempo para que el borrado llegue a todos los dispositivos.

import { enSuSitio } from './rooms.js';

const K_DATA = 'oficina.datos.v1';
const K_SET = 'oficina.ajustes.v1';
const TOMB_DAYS = 60;

const get = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin espacio */ } };

export const settings = { servidor: '', token: '', casaServidor: '', casaToken: '', casaPersona: '', ...(get(K_SET) || {}) };
export function saveSettings(s) { Object.assign(settings, s); put(K_SET, settings); }

export let data = { tasks: [], ...(get(K_DATA) || {}) };
const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
const emit = () => listeners.forEach((fn) => fn());

export const status = { state: 'local', msg: 'Solo en este dispositivo', at: 0 };
const setStatus = (state, msg) => { Object.assign(status, { state, msg, at: Date.now() }); emit(); };

const vivas = () => data.tasks.filter((t) => !t.borrado).map(enSuSitio);
export const live = () => vivas().filter((t) => !t.url);
/** Enlaces guardados en un mueble. Viajan con las tareas ({url, txt}) para sincronizarse igual; no van en el repositorio, que es público */
export const enlaces = (room, item) => vivas().filter((t) => t.url && t.room === room && t.item === item);
const now = () => new Date().toISOString();
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export function merge(a = [], b = []) {
  const m = new Map();
  for (const t of [...a, ...b]) { const o = m.get(t.id); if (!o || (t.act || '') > (o.act || '')) m.set(t.id, t); }
  const limit = new Date(Date.now() - TOMB_DAYS * 864e5).toISOString();
  return [...m.values()].filter((t) => !t.borrado || t.act > limit);
}

function commit() { put(K_DATA, data); emit(); schedulePush(); }

export function addTask({ room, item, txt, f }) {
  data.tasks.push({ id: newId(), room, item, txt: String(txt).slice(0, 200), f, ok: false, done: [], creado: now(), act: now() });
  commit();
}
/** Guarda un enlace; devuelve false si la dirección no es https */
export function addEnlace({ room, item, txt, url }) {
  let u; try { u = new URL(url); } catch { return false; }
  if (u.protocol !== 'https:') return false;
  data.tasks.push({ id: newId(), room, item, txt: String(txt || u.hostname).slice(0, 200), url: u.href, f: 'unica', act: now() });
  commit(); return true;
}
export function updateTask(id, fn) {
  const t = data.tasks.find((x) => x.id === id); if (!t) return;
  fn(t); t.act = now(); commit();
}
export const removeTask = (id) => updateTask(id, (t) => { t.borrado = true; });

// ---------- sincronización ----------
const base = () => settings.servidor.replace(/\/+$/, '');
async function api(method, body) {
  const ctrl = new AbortController(); const tm = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch(`${base()}/api/datos`, {
      method, signal: ctrl.signal, cache: 'no-store',
      headers: { 'X-Oficina': settings.token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
    return j;
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'El servidor no responde' : e instanceof TypeError ? 'Sin conexión con el servidor' : e.message);
  } finally { clearTimeout(tm); }
}

let pushTimer = null;
function schedulePush() { if (!settings.servidor) return; clearTimeout(pushTimer); pushTimer = setTimeout(sync, 800); }

let syncing = false;
export async function sync() {
  if (!settings.servidor || !settings.token) { setStatus('local', 'Solo en este dispositivo'); return; }
  if (syncing) { schedulePush(); return; }
  syncing = true; setStatus('busy', 'Sincronizando…');
  try {
    const j = await api('PUT', { tasks: data.tasks });
    data.tasks = merge(data.tasks, j.tasks || []);
    put(K_DATA, data);
    setStatus('ok', 'Sincronizado');
  } catch (e) { setStatus('err', e.message); } finally { syncing = false; }
}

export function importar(tasks) { data.tasks = merge(data.tasks, tasks); commit(); }
