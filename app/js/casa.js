// Sala Home: lee la app Casa (calendario con Esther, menú y compra) desde su Worker de Cloudflare.
// Usa la misma dirección y el mismo token que tiene Casa en sus Ajustes. Solo lee; para cambiar algo, abre Casa.
import { settings } from './store.js';

export const CASA_URL = 'https://mmonge7.github.io/DashboardFamiliar/';

async function casa(path) {
  const r = await fetch(`${settings.casaServidor.replace(/\/+$/, '')}/api/${path}`, { headers: { 'X-Familia': settings.casaToken }, cache: 'no-store' });
  if (!r.ok) throw new Error(`Casa: error ${r.status}`);
  return r.json();
}

export async function resumenCasa(hoy) {
  if (!settings.casaServidor || !settings.casaToken) return null;
  const [menu, compra] = await Promise.allSettled([casa('menu'), casa('compra')]);
  const m = menu.status === 'fulfilled' ? (menu.value.dias || {})[hoy] : null;
  const items = compra.status === 'fulfilled' ? (compra.value.listas || []).flatMap((l) => l.items || []) : null;
  return { menu: m, compra: items, error: menu.status === 'rejected' && compra.status === 'rejected' ? menu.reason.message : null };
}
