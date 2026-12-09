# Flow

Una clave para entrar y, de momento, dos apps, cada una en su pantalla (se cambia con el menú de arriba):

- **Artículos** (`/`): el editor de artículos de LinkedIn.
- **Agenda** (`/agenda`): la agenda de acciones con flujos de n8n (ver más abajo).

## Artículos

Lo mínimo: un editor para preparar un artículo de LinkedIn.

- **Título** con contador (LinkedIn recomienda no pasar de 150 caracteres).
- **Texto** con el formato que admite el editor de artículos de LinkedIn: normal, título, subtítulo,
  negrita, cursiva, subrayado, tachado, listas, citas, enlaces, separador e **imágenes en medio del texto**
  (botón, pegar o arrastrar). Al pegar desde Word o Google Docs se limpia lo que LinkedIn no admite.
- **Portada** a 1920 × 1080 (16:9): se encuadra arrastrando y con zoom, y avisa si la foto es pequeña.
- **Hashtags**.
- **Publicar en LinkedIn**: LinkedIn no tiene API para artículos, así que un robot con navegador en el
  servidor (`robot.mjs`, Playwright) abre *Escribir artículo*, pega título, texto y portada, pone los hashtags
  y **se para** para que lo revises; publica cuando confirmas. La primera vez entras en LinkedIn desde la
  ventana en directo de Flow (tú escribes la contraseña; solo se guarda la sesión, en `DATA_DIR/navegador`).
- **A mano**, por si el robot falla: copiar título, copiar artículo y descargar portada.
- Se guarda solo cada vez que escribes, con copia en el navegador por si se corta la conexión.

Sin base de datos: los artículos van en `articulos.json` y las imágenes en `imagenes/`, dentro de `DATA_DIR`.

## Agenda de acciones

Un calendario donde cada acción se puede **resolver antes de su día** y dejar un **flujo de n8n armado**
para la fecha del efecto. Código en `agenda/` (núcleo sin HTTP) y `public/agenda*.{html,js,css}` (pantalla).

- **Colores = estado**: rojo me queda trabajo, verde resuelta (aunque el flujo actúe después), ámbar el flujo
  falló, gris cancelada. El punto de color delante del título es el área (azul, morado, naranja, rosa).
- **Insignias**: `⚙︎ mar 09:00` flujo armado, `✓` ya ocurrió, `⚠` falló.
- **Dos lecturas**: *Planeado* (qué toca esa semana) y *Resuelto* (qué se trabajó esa semana).
- **Uniones**: `flujo` (al resolver A se arma el flujo de B), `depende-de` (mover A arrastra B con el mismo
  desfase y recalcula su flujo) y `movida-desde` (solo rastro).
- **Disparadores**: el día de la acción a una hora (09:00 por defecto), relativo (`T-2h`, `T-1d`) o a mano.
  Las fechas son hora de pared de Madrid (`AGENDA_ZONA`), así que el cambio de hora no desplaza nada.
- **Series** (`FREQ=DAILY|WEEKLY`, `BYDAY`, `INTERVAL`, `COUNT` o fecha de fin) con **tramos** de params.
- **Reloj** cada minuto. Si Flow estaba apagado a la hora, la ejecución queda **perdida** (no se lanza sola) y
  se decide desde el **Registro**: lanzar ahora o descartar. Un reinicio de menos de 5 minutos no pierde nada.
- **n8n**: un POST por ejecución con `{ runId, flujo, instruccion, destino, desde }` y la cabecera
  `X-Agenda-Token`; se espera `{ results: [{ taskId, estado, ejecutadoEl, notas }] }`. Error o 5xx → la
  acción pasa a ámbar; sin respuesta en 30 s (configurable) → igual. **Sin n8n la agenda funciona igual** y
  cada flujo que no se pudo lanzar queda en el Registro con el motivo.

Datos en `DATA_DIR/agenda.json` (mismo volumen que los artículos).

## Probar en local

```bash
cd editor
npm install
CLAVE=lo-que-quieras npm start     # http://localhost:3000
npm test
```

## Variables

| Variable   | Para qué |
|------------|----------|
| `CLAVE`    | Contraseña para entrar (obligatoria). Cambiarla cierra todas las sesiones. |
| `DATA_DIR` | Carpeta de datos. Por defecto `/data` si existe (volumen de Railway) o `editor/datos`. |
| `PORT`     | Puerto (Railway lo pone solo). |
| `N8N_URL`  | Agenda: dirección del n8n (p. ej. `https://mi-n8n.up.railway.app`). Con ella, un flujo puede llevar solo la ruta `/webhook/…`. Sin ella, solo funcionan los flujos con URL completa. |
| `AGENDA_ZONA` | Agenda: zona horaria de las fechas. Por defecto `Europe/Madrid`. |
| `ROBOT_CHROMIUM` | Solo en local: ruta a un Chromium si no usas el de Playwright. |
| `ROBOT_LINKEDIN_URL` | Solo para pruebas: un LinkedIn simulado. |

## Railway

Servicio `flow-editor`: origen este repositorio, *Root Directory* `editor` (se construye con el `Dockerfile`,
que trae el navegador), comprobación de salud `/salud`, un volumen montado en `/data` y la variable `CLAVE`.
