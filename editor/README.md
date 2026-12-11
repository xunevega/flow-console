# Flow

Una clave para entrar y, de momento, dos apps, cada una en su pantalla (se cambia con el menú de arriba):

- **Publicaciones** (`/`): todas las piezas de todas las redes (LinkedIn, Instagram, Pinterest, YouTube y blog) en
  una lista con su red, su estado y la fecha; desde ahí se crea una nueva o se entra en el editor de cada una (`#red/id`).
- **Agenda** (`/agenda`): la agenda de acciones con flujos de n8n (ver más abajo).
- **n8n** (`/n8n`): el n8n de verdad dentro de Flow.
- **Estadísticas** (`/estadisticas`): cómo va cada red, la web, la Agenda y n8n en una sola pantalla (ver más abajo).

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

## Instagram, Pinterest, YouTube y blog

Se abren desde la lista de Publicaciones (`/#instagram/<id>`, …). Cada red tiene su pantalla,
parecida a la de publicar de esa red, sus borradores y su botón de publicar. Código en `redes/` y `public/redes.*`.
Datos en `DATA_DIR/publicaciones.json`; vídeos en `DATA_DIR/videos/` (públicos con nombre imposible de adivinar).

- **Instagram** (API oficial con inicio de sesión de Instagram): foto 4:5 o 1:1 (1080 px) o reel. Cuenta
  profesional y un token IGAA… que se pega una vez en la pestaña (o `INSTAGRAM_ACCESS_TOKEN`); se renueva solo.
- **Pinterest** (API v5): pin 2:3 (1000 × 1500), título, descripción, enlace y tablero. Token de
  `PINTEREST_ACCESS_TOKEN` o «Conectar Pinterest» (OAuth, vuelta en `/oauth/pinterest/callback`).
- **YouTube** (Data API v3, subida reanudable): vídeo, título, descripción, miniatura 1280 × 720, etiquetas y
  visibilidad. Con `GOOGLE_CLIENT_ID/SECRET` + `YOUTUBE_REFRESH_TOKEN` o «Conectar YouTube» (vuelta en `/oauth/youtube/callback`).
- **Blog** de aeternal-flow.es: la API PHP del hosting (`publicar.php`) que usaba Flow 2. Imagen destacada 16:9,
  categoría, título, resumen y texto con formato e imágenes. Token en `AETERNAL_BLOG_API_TOKEN`.

## Republicar en el resto de sitios

Al publicar un artículo en LinkedIn desde Flow, Flow lo lleva también a los sitios marcados en el
editor («Y después, en el resto de sitios»), adaptado a cada uno:

- **Blog**: el artículo entero con sus imágenes y la portada.
- **Pinterest**: la portada como pin, con un resumen y el enlace al artículo del blog.
- **Instagram**: la portada (16:9 cabe, admite hasta 1,91:1) o el vídeo como reel, con texto corto y hashtags.
- **YouTube**: solo si el artículo lleva vídeo.
- **Newsletter** (Brevo, lista `BREVO_LIST_NAME`, por defecto «Newsletter Æternal Flow»): el artículo entero maquetado como correo, con botón al blog.

Cada artículo elige en qué sitios va (casillas en el editor): uno, varios o todos.

Cómo va: Flow avisa al flujo de n8n «Republicar artículo» (webhook `republicar-articulo`), y ese
flujo llama a `POST /api/republicar/:articuloId/:red` con la cabecera `X-Flow-Token` (va en el
aviso). Flow crea la pieza (queda en Publicaciones) y la publica con sus claves. Si n8n no contesta,
Flow lo hace él solo. Cada red se publica una sola vez por artículo. El resultado queda en el
artículo (`republicado`). Si hay clave de la API de n8n (la de Estadísticas o `N8N_API_KEY`), Flow
crea el flujo en n8n al arrancar si no existe; si no, se puede descargar en `/api/republicar/flujo.json`.
Ajustes en `/api/republicar/ajustes` (`modo`: `publicar` o `preparar`). Lo que se publica a mano
directamente en linkedin.com no se detecta: LinkedIn no deja leer los artículos.

## Newsletter de cada mes

Pantalla `/newsletter` (menú «Newsletter»). El día 1 de cada mes, desde las 9:00 de Madrid, Flow junta
todo lo publicado el mes anterior y lo maqueta como correo («Notas de taller», con los colores de la web):

- Artículos de LinkedIn publicados desde Flow; si también están en el blog, son una sola pieza que dice «LinkedIn y blog» y enlaza al blog.
- Lo publicado desde Flow en Instagram, Pinterest, YouTube y el blog.
- Las entradas de `aeternal-flow.es/blog.php` que no salieron de Flow (se leen de la portada del blog).

La primera pieza marcada con imagen (artículo, blog o vídeo) sale destacada; el resto va en «Artículos»
y «En redes». En la pantalla se marca qué piezas van, se cambia el orden, se retocan asunto, entrada,
títulos y resúmenes, y se ve el correo tal cual. «Pasar a Brevo» lo deja como **borrador** en la lista
de Brevo (si ya estaba, lo actualiza). Flow nunca lo envía: se envía desde Brevo → Campañas.

Si un artículo ya salió como newsletter suelta (Republicar), aparece desmarcado. Datos en `DATA_DIR/boletines.json`.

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

## Estadísticas

Una pantalla con un selector de periodo (7, 28 o 90 días, este mes, mes anterior) y, en cada cifra, la comparación
con el periodo anterior de la misma duración. Código en `estadisticas/` y `public/estadisticas.*`.

- **Para revisar**: avisos de control ordenados por urgencia (redes sin conectar o con error, permiso de Instagram a
  punto de caducar, acciones atrasadas y flujos fallidos de la Agenda, fallos de n8n, ir por detrás del objetivo de
  publicaciones, días sin publicar, borradores parados, seguidores que bajan, cifras de LinkedIn sin apuntar).
- **Cada red**: seguidores (con su evolución: Flow guarda una foto al día en `estadisticas.json`, porque las API solo
  dan el número de hoy), lo publicado desde Flow frente al objetivo y las cifras de la red:
  - Instagram (API con inicio de sesión de Instagram, permiso `instagram_business_manage_insights`): visualizaciones,
    alcance, interacciones, guardados, compartidos, clics en el enlace del perfil y cada publicación.
  - Pinterest (API v5, solo los últimos 90 días): impresiones, interacciones, guardados, clics y cada pin de Flow.
  - YouTube (Data API + Analytics API): visualizaciones, minutos vistos, suscriptores ganados, me gusta… y cada vídeo.
    Las cifras del periodo necesitan el permiso `yt-analytics.readonly` (si falta, «Conectar YouTube» otra vez).
  - Blog y web: visitas, personas, páginas vistas, rebote y tiempo (Umami; si no hay, Google Analytics), páginas más
    vistas, de dónde llegan, visitas por día y por entrada del blog; y Google (Search Console): clics, veces que sales,
    posición y búsquedas.
  - LinkedIn: no da estadísticas por API a perfiles personales; se apuntan a mano una vez al mes.
- **Ritmo de publicación**: lo publicado cada semana por red (12 semanas), con tabla.
- **Agenda y n8n**: % hecho de lo planeado, atrasadas, próximas, flujos bien/mal/armados; y de n8n (con
  `N8N_API_KEY`) flujos encendidos, ejecuciones, % de éxito y los flujos que más fallan.
- **Control**: objetivos de publicaciones por semana en cada red, días máximos sin publicar y LinkedIn a mano.

Las respuestas de las redes se guardan 15 minutos («Actualizar» las pide de nuevo).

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
| `N8N_INTERNO` | Pantalla «n8n» de Flow: dirección interna de n8n (en Railway `http://n8n.railway.internal:5678`). Flow lo sirve en `/n8n-app/` tras pedir la clave; en n8n hay que poner `N8N_PATH=/n8n-app/`, `N8N_EDITOR_BASE_URL=https://<flow>/n8n-app/` y `N8N_PROXY_HOPS=2`. |
| `AGENDA_ZONA` | Agenda: zona horaria de las fechas. Por defecto `Europe/Madrid`. |
| `INSTAGRAM_ACCESS_TOKEN` | Opcional: token de Instagram (si no, se pega en la pestaña). |
| `PINTEREST_ACCESS_TOKEN`, `PINTEREST_APP_ID`, `PINTEREST_APP_SECRET`, `PINTEREST_BOARD_ID`, `PINTEREST_LINK_URL` | Pinterest. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `YOUTUBE_REFRESH_TOKEN` | YouTube. |
| `AETERNAL_BLOG_API_TOKEN` (o `BLOG_API_TOKEN`), `AETERNAL_BLOG_API_URL`, `INDEXNOW_KEY` | Blog. |
| `UMAMI_URL`, `UMAMI_USERNAME`, `UMAMI_PASSWORD`, `UMAMI_WEBSITE_ID` (o `UMAMI_API_KEY`) | Estadísticas: visitas a la web. |
| `GA4_PROPERTY_ID`, `GA4_REFRESH_TOKEN` | Estadísticas: visitas por Google Analytics si no hay Umami. |
| `SEARCH_CONSOLE_SITE_URL`, `SEARCH_CONSOLE_REFRESH_TOKEN` | Estadísticas: búsquedas en Google. |
| `N8N_API_KEY` | Estadísticas y Republicar (crear el flujo): clave de la API de n8n (en n8n, Ajustes → n8n API). |
| `PUBLIC_URL` | Republicar: dirección pública de Flow (para las imágenes y para que n8n llame a Flow). En Railway sale sola de `RAILWAY_PUBLIC_DOMAIN`. |
| `BREVO_API_KEY`, `BREVO_LIST_NAME`, `NEWSLETTER_REMITENTE`, `NEWSLETTER_NOMBRE` | Newsletter con Brevo (como Flow 2): la suelta de Republicar y la de cada mes. |
| `BLOG_WEB` | Opcional: web del blog que lee la newsletter de cada mes (por defecto `https://aeternal-flow.es`). |
| `REPUBLICAR_TOKEN` | Opcional: token con el que n8n llama a Flow. Si no, se deriva de la `CLAVE`. |
| `ROBOT_CHROMIUM` | Solo en local: ruta a un Chromium si no usas el de Playwright. |
| `ROBOT_LINKEDIN_URL` | Solo para pruebas: un LinkedIn simulado. |

## Railway

Servicio `flow-editor`: origen este repositorio, *Root Directory* `editor` (se construye con el `Dockerfile`,
que trae el navegador), comprobación de salud `/salud`, un volumen montado en `/data` y la variable `CLAVE`.
