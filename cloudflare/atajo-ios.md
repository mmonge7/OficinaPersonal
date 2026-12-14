# Atajo de iOS: Apple Watch → Oficina

Apple no deja leer Salud desde la web, así que un Atajo del iPhone lee los datos del día y los manda al Worker.
Se hace una vez y luego va solo con una automatización.

Necesitas la dirección del Worker (`https://oficina.<tu-cuenta>.workers.dev`) y el `APP_TOKEN`.

## 1. Crear el Atajo «Oficina · Salud»

App **Atajos** → **+**. Añade estas acciones en orden (los nombres son los del iPhone en español; pueden variar un poco
según la versión de iOS):

| # | Acción | Cómo configurarla |
|---|---|---|
| 1 | **Buscar muestras de salud** | Tipo: *Energía activa*. Fecha de inicio: *es hoy*. Sin límite. |
| 2 | **Calcular estadísticas** | *Suma* de las *Muestras de salud* del paso 1. Renombra la variable a `kcal` (tócala → *Renombrar*). |
| 3 | **Buscar muestras de salud** | Tipo: *Minutos de ejercicio*. Fecha de inicio: *es hoy*. |
| 4 | **Calcular estadísticas** | *Suma* del paso 3 → `ejercicio`. |
| 5 | **Buscar muestras de salud** | Tipo: *Horas de pie*. Fecha de inicio: *es hoy*. |
| 6 | **Contar** | *Elementos* del paso 5 → `pie`. (Si en tu iPhone el tipo es *Minutos de pie*, usa *Calcular estadísticas → Suma* y divide entre 60 con *Calcular*.) |
| 7 | **Buscar muestras de salud** | Tipo: *Pasos*. Fecha de inicio: *es hoy*. |
| 8 | **Calcular estadísticas** | *Suma* del paso 7 → `pasos`. |
| 9 | **Buscar muestras de salud** (opcional) | Tipo: *Frecuencia cardiaca en reposo*. Ordenar por *Fecha de inicio*, *Más reciente primero*, Límite *1*. |
| 10 | **Fecha actual** + **Formatear fecha** | Formato *Personalizado*: `yyyy-MM-dd` → `fecha`. |
| 11 | **Obtener contenido de URL** | Ver abajo. |

**Obtener contenido de URL** (paso 11):

- URL: `https://oficina.<tu-cuenta>.workers.dev/api/salud`
- Método: **POST**
- Cabeceras: `X-Oficina` = tu `APP_TOKEN`
- Cuerpo de la solicitud: **JSON**, con estos campos (cada valor es la variable del paso correspondiente):
  - `fecha` (Texto) → `fecha`
  - `kcal` (Número) → `kcal`
  - `ejercicio` (Número) → `ejercicio`
  - `pie` (Número) → `pie`
  - `pasos` (Número) → `pasos`
  - `fc` (Número, opcional) → valor del paso 9
  - `objKcal`, `objEjercicio`, `objPie` (Número): los objetivos de tus anillos en Apple, escritos a mano
    (por ejemplo 630, 60 y 12). Atajos no puede leerlos; si los cambias en el reloj, cámbialos aquí.

Pulsa ▶︎ para probarlo. La primera vez iOS te pedirá permiso para leer Salud y para conectar con tu Worker: acepta.
Si todo va bien verás `{"ok":true,"dias":1}` y en la oficina, en *NutriFit → Gym y deporte*, los datos de hoy.

## 2. Automatizarlo

Atajos → **Automatización** → **+** → **Crear automatización personal**:

- **Hora del día**: 22:30, cada día → acción *Ejecutar atajo* «Oficina · Salud» → activa **Ejecutar inmediatamente**
  (y desactiva *Notificar al ejecutar* si no quieres el aviso).
- Opcional, otra con **App** → *Fitness* → *Se cierra* → el mismo atajo. Así se actualiza cada vez que miras tus anillos.

Cada envío sustituye los datos de ese día, así que puede ejecutarse varias veces sin problema.

## Límite a tener en cuenta

iOS no deja leer Salud con el iPhone bloqueado. Si a la hora de la automatización el móvil está bloqueado, ese envío
falla; la automatización al cerrar *Fitness* lo compensa. Si se te escapan muchos días, la app *Health Auto Export*
(de pago) puede enviar al mismo `/api/salud` en segundo plano.
