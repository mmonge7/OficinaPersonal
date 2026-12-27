# Oficina de vida

Mi panel personal con forma de plano de oficina: cada sala es un área de mi vida y cada mueble una subsección donde
apunto tareas y objetivos con su frecuencia (diaria, semanal, mensual o única).

| Sala | Muebles |
|---|---|
| 0 · Urgente | Lo urgente, con abiertas y resueltas |
| 1 · General | Mis tareas (las de todas las salas, por frecuencia), Finanzas, Logros del año |
| 2 · NutriFit | Nutrición, Gym y deporte, Medidas y stats, Consumos extra |
| 3 · Trabajo | Cómo va el trabajo, Formación, Recomendador LinkedIn |
| 4 · Inversión | Patrimonio, Bolsa y cripto, Bot de trading |
| 5 · Personal | Web de Cercadillo, Proyectos, Ocio, Otros |
| 6 · Home | Agenda y eventos, Menú, Compra (+ enlace a Casa). Luz sale cuando tenga algo dentro |

- **% de cada sala:** tareas hechas en su periodo actual (las diarias hoy, las semanales esta semana…).
- **Hoy:** rutinas diarias hechas hoy. **Semana:** rutinas diarias de los días ya pasados + objetivos semanales.
- Las rutinas cuentan desde el día en que las creas. «Extras dentro de tus topes» no cuenta hasta el domingo, salvo que ya te hayas pasado.
- **Enlaces:** cada mueble puede guardar enlaces a tus paneles. Se sincronizan con las tareas y no van en el repositorio.
- Las salas y muebles se cambian en [`app/js/rooms.js`](app/js/rooms.js). Si quitas un mueble, apunta en `MOVIDOS` adónde van sus tareas.

## Cómo funciona

Web app instalable (PWA) en GitHub Pages, como Casa. Los datos **no van en el repositorio**: se guardan en el
dispositivo y, si lo configuras, se sincronizan con un Worker de Cloudflare propio ([guía](cloudflare/README.md)).

**Casa:** con el servidor y el token de Casa (Ajustes), la oficina enseña tu plan de la nutricionista (NutriFit →
Nutrición) y el menú, la agenda de los próximos 7 días y la compra (Home). Solo lee: nada de la oficina se manda a Casa.
Los calendarios se leen con [ical.js](https://github.com/kewisch/ical.js) (MPL-2.0, `app/vendor/`).

**Gym y deporte** (sala NutriFit) muestra tus entrenos de **Hevy** (el Worker los lee con la API de Hevy
Pro cada vez que guardas un entreno, o al pulsar *Traer de Hevy*) y tu actividad del **Apple Watch** (moverse, ejercicio, de pie, pasos), que manda
un [Atajo de iOS](cloudflare/atajo-ios.md). Verás los anillos de hoy frente a tus objetivos, los últimos 7 días,
entrenos y volumen de la semana, tus últimos entrenos y tus récords (1RM estimado).

## Publicar (una vez)

GitHub → Settings → Pages → Source: **GitHub Actions**. Cada cambio en `app/` se publica solo en
`https://mmonge7.github.io/OficinaPersonal/`. En el móvil: ábrela en Safari → Compartir → *Añadir a pantalla de inicio*.
