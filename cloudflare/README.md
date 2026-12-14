# Sincronizar la oficina con Cloudflare (gratis)

Así la oficina tiene los mismos datos en el móvil, en el ordenador y para Claude.

1. **Espacio KV:** Cloudflare → Storage & Databases → KV → *Create* → nombre `oficina`.
2. **Worker:** Workers & Pages → *Create* → *Hello World* → nombre `oficina` → *Deploy* → *Edit code*, pega
   [`worker.js`](worker.js) y pulsa *Deploy*.
3. **Enlazar el KV:** en el Worker → Settings → Bindings → *Add* → KV namespace → variable `OFICINA`, espacio `oficina`.
4. **Variables:** Settings → Variables and Secrets:
   - `APP_TOKEN` (tipo *Secret*): una frase larga al azar, 24 caracteres o más.
   - `ORIGENES` (tipo *Text*): `https://mmonge7.github.io`
5. **En la app:** toca el indicador de sincronización (bajo el título) → pon la dirección del Worker
   (`https://oficina.<tu-cuenta>.workers.dev`) y el token → *Guardar y sincronizar*. Haz lo mismo en cada dispositivo.

Cada día se guarda una copia del día anterior (`copia-AAAA-MM-DD`, 30 días) en el mismo KV.
