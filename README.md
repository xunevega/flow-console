# Flow

Consola de contenido de Æternal Flow: de una idea a una pieza publicada en cada canal y medida, con la voz de Roberto.

Un servicio Node (Express) y una base de datos Postgres. Nada más.

## Las cuatro secciones

- **Hoy**: lo que falla, lo que toca publicar a mano, lo que sale hoy, las tareas y las oportunidades nuevas.
- **Crear**: piezas (texto maestro + una versión por canal) y la **Libreta**, la bandeja de ideas.
- **Publicar**: calendario (tareas y publicaciones) y la cola de envíos.
- **Resultados**: web, buscadores, Pinterest, YouTube, newsletter y qué visitas trajo cada pieza.
- **Ajustes**: conexiones, Mi voz, fichas de proyecto y trabajos automáticos.

## Cómo funciona una publicación

1. Una **pieza** tiene un texto maestro. Cada canal elegido es una **versión** con su propio texto.
2. La IA puede escribir el texto maestro desde la idea y adaptarlo a cada canal (reglas en `server/modulos/ia.mjs`).
3. Al **aprobar** se guarda la huella del contenido. Si se edita después, vuelve a borrador: nunca se publica algo distinto de lo aprobado.
4. La tabla `versiones` es la cola. Cada minuto se envía lo programado. Un envío se reclama con un `UPDATE` condicional, así que no sale dos veces. Si el proceso se corta a medias, la versión queda como fallida «no se sabe si llegó» y no se reintenta sola.
5. Canales con API: blog (API PHP del hosting + IndexNow), LinkedIn (posts), Pinterest, YouTube y newsletter (Brevo).
   Canales a mano (Instagram, TikTok, artículo de LinkedIn): Flow prepara texto e imagen, aparecen en Hoy y se marcan como publicados.
6. Si al aprobar el texto difiere de lo que propuso la IA, se guarda la corrección y la IA extrae lecciones para Mi voz.

Los enlaces que salen de Flow llevan `utm_campaign=flow&utm_content=<8 primeros caracteres de la versión>`; así Resultados atribuye visitas de GA4 a cada pieza.

## Desarrollo

```bash
npm install
cp .env.example .env    # rellena DATABASE_URL y CONSOLE_PASSWORD como mínimo
npm run dev             # Vite en :5173 y el servidor en :3000
```

Pruebas (necesitan un Postgres vacío; lo borran entero):

```bash
TEST_DATABASE_URL=postgres://postgres@localhost:5433/flow_test npm test
```

## Producción (Railway)

- Build: `npm run build`. Start: `node server/index.mjs`. Healthcheck: `/health`.
- Las migraciones de la base de datos se aplican solas al arrancar. Las tablas van en el esquema `flow` (no tocan lo que haya en `public`).
- El volumen `/data` guarda los archivos subidos. Las rutas antiguas `/media/publications/…`, `/media/instagram/…`, `/media/notes/…` y `/media/publication-library/…` se siguen sirviendo porque los artículos publicados las enlazan.
- La página pública de la newsletter (`/newsletter`) hace doble confirmación real: manda un correo y, al confirmar, añade el contacto a la lista de Brevo.

### Pasar de la consola anterior

```bash
npm run migrar          # (o FLOW_MIGRAR_V1=true al arrancar) importa /data/*.json y flow_brain_documents; una sola vez, en una transacción
```

Importa publicaciones (las publicadas como historial, el resto en borrador sin aprobar), tareas, notas (a la Libreta), Mi voz, fichas de proyecto, métricas a mano y los tokens de LinkedIn, Pinterest y YouTube. No publica nada. `npm run migrar -- --forzar` la repite sin duplicar.

## Estructura

```
server/
  index.mjs            arranque, rutas y trabajos diarios
  config.mjs db.mjs    configuración y Postgres (migraciones en db.mjs)
  auth.mjs media.mjs google.mjs openai.mjs newsletter-publico.mjs
  canales/             un archivo por canal; cada uno: estado(), comprobar(v), enviar(v)
  modulos/             piezas, cola, ia, voz, proyectos, tareas, ideas, oportunidades, hoy, resultados
  migrar-v1.mjs        importación desde la consola anterior
web/                   la aplicación (React + Vite)
hosting/               API PHP del blog que vive en el hosting de aeternal-flow.es
public/                página pública de la newsletter
test/                  pruebas (node:test)
```
