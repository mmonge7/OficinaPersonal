# Sincronizar la oficina con Cloudflare (gratis)

Así la oficina tiene los mismos datos en el móvil, en el ordenador y para Claude. El mismo Worker lee tus entrenos
de Hevy una vez al día y recibe los datos del Apple Watch desde un Atajo de iOS.

1. **Cuenta:** entra (o regístrate gratis) en <https://dash.cloudflare.com>.
2. **Espacio KV:** menú izquierdo → *Storage & Databases* → *Workers KV* → *Create instance* → nombre `oficina` → *Create*.
3. **Worker:** *Compute (Workers)* → *Workers & Pages* → *Create* → *Start with Hello World!* → nombre `oficina`
   → *Deploy*. Luego *Edit code*, borra todo, pega el contenido de [`worker.js`](worker.js) y pulsa *Deploy*.
4. **Enlazar el KV:** en el Worker → *Bindings* → *Add binding* → *KV namespace* → nombre de variable `OFICINA`,
   espacio `oficina` → *Add binding*.
5. **Variables:** en el Worker → *Settings* → *Variables and Secrets* → *Add*:
   - `APP_TOKEN` (tipo *Secret*): una contraseña larga al azar, 24 caracteres o más. Guárdala: la usarás en la app y en el Atajo.
   - `ORIGENES` (tipo *Text*): `https://mmonge7.github.io`
   - `HEVY_KEY` (tipo *Secret*): tu clave de Hevy. Se saca en <https://hevy.com/settings?developer> (requiere Hevy Pro).
   Pulsa *Deploy* para guardarlas.
6. **Lectura diaria de Hevy:** en el Worker → *Settings* → *Trigger Events* → *Add* → *Cron Triggers* → expresión
   `0 5 * * *` (cada día a las 05:00 UTC, las 6:00 en España en invierno) → *Add*.
6b. **Al momento (opcional, recomendado):** en <https://hevy.com/settings?developer> (desde el ordenador), en la URL de
   avisos pon `https://oficina.<tu-cuenta>.workers.dev/api/hevy/aviso` y como token de autorización tu `APP_TOKEN`.
   Así Hevy avisa al Worker cada vez que guardas un entreno y la oficina se actualiza sola.
7. **Comprobar:** abre `https://oficina.<tu-cuenta>.workers.dev/api/estado` en el navegador. Debe responder
   «Token no válido»: eso significa que funciona y que está protegido.
8. **En la app:** toca el indicador de sincronización (bajo el título) → pon la dirección del Worker
   (`https://oficina.<tu-cuenta>.workers.dev`) y el token → *Guardar y sincronizar*. Haz lo mismo en cada dispositivo.
   Luego abre *NutriFit → Gym y deporte* y pulsa *Traer de Hevy* para la primera carga.

Cada día se guarda una copia del día anterior (`copia-AAAA-MM-DD`, 30 días) en el mismo KV.

Todo esto cabe en el plan gratuito: una lectura de Hevy al día, unas pocas escrituras en KV y las visitas de la app.

## Apple Watch (Atajo de iOS)

Apple no tiene API web, así que un Atajo del iPhone lee Salud y lo manda al Worker. Guía: [atajo-ios.md](atajo-ios.md).
