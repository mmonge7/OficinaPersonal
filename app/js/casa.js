// Lo que la oficina lee de la app Casa (compartida en familia) desde su Worker de Cloudflare: menú, plan de la
// nutricionista, agenda y compra. Usa la dirección y el token que tiene Casa en sus Ajustes.
// Solo lee: ningún dato de la oficina se manda a Casa. Para cambiar algo, abre Casa.
import { settings } from './store.js';

export const CASA_URL = 'https://mmonge7.github.io/DashboardFamiliar/';
const K = 'oficina.casa.v1';
const conexion = () => `${settings.casaServidor.replace(/\/+$/, '')}|${settings.casaToken}`;
export const conectada = () => !!(settings.casaServidor && settings.casaToken);

/** Última copia: { menu, dieta, compra, agenda } y, en «errores», lo que no se pudo actualizar la última vez */
export let info = null;
try { info = JSON.parse(localStorage.getItem(K)); } catch { /* sin copia */ }
if (!conectada()) olvidar();

export function olvidar() { info = null; try { localStorage.removeItem(K); } catch { /* sin almacenamiento */ } }

async function casa(path, como = 'json') {
  const ctrl = new AbortController(); const tm = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch(`${settings.casaServidor.replace(/\/+$/, '')}/api/${path}`, { headers: { 'X-Familia': settings.casaToken }, cache: 'no-store', signal: ctrl.signal });
    if (!r.ok) throw Object.assign(new Error(r.status === 403 ? 'Casa no acepta el token: revísalo en Ajustes' : `Casa respondió con un error (${r.status})`), { status: r.status });
    return await (como === 'text' ? r.text() : r.json());
  } catch (e) {
    if (e.status) throw e;
    throw new Error(e.name === 'AbortError' ? 'Casa no responde' : 'Sin conexión con Casa');
  } finally { clearTimeout(tm); }
}

const FUENTES = {
  menu: async () => (await casa('menu')).dias || {},
  dieta: () => casa('dieta').catch((e) => { if (e.status === 404) return null; throw e; }), // 404: no hay plan cargado
  compra: async () => ((await casa('compra')).listas || []).flatMap((l) => l.items || []),
  agenda: async () => (await import('./agenda.js')).cargarAgenda(casa),
};

export async function cargarCasa() {
  if (!conectada()) return;
  const con = conexion(); const nombres = Object.keys(FUENTES);
  const res = await Promise.allSettled(nombres.map((k) => FUENTES[k]()));
  if (con !== conexion()) return; // cambiaste la conexión mientras tanto
  const nuevo = { ...(info || {}), errores: {} };
  nombres.forEach((k, i) => { if (res[i].status === 'fulfilled') nuevo[k] = res[i].value; else nuevo.errores[k] = res[i].reason.message; });
  info = nuevo;
  try { localStorage.setItem(K, JSON.stringify(info)); } catch { /* sin espacio */ }
}
