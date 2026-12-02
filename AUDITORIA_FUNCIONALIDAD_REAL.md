# Auditoría de funcionalidad real · Flow Console

Revisión: 2 de diciembre de 2026. Código del checkout `Proyectos/activos/flow-console`.
La revisión anterior (13 de agosto) no describía el menú, el cerebro ni los editores actuales.

## Método y alcance de la evidencia

- Lectura del cableado de UI/API y pruebas automatizadas aisladas.
- Navegación autenticada de la interfaz nueva contra datos reales mediante un proxy local de solo lectura.
- Revisión a 1440 y 390 píxeles: calendario, avisos, libreta, publicación, visibilidad, Mi voz y estadísticas.
- Ninguna publicación, envío de correo o eliminación de contenido real se ejecuta para verificar el aspecto.
- Una ruta implementada no demuestra una entrega externa. Publicación y envíos siguen dependiendo de cada canal y sus credenciales.

## Menú actual y responsabilidades

Calendario · Avisos · Libreta · Publicación · Visibilidad · Mi voz · Estadísticas.

Flow ejecuta, edita y maqueta. `flow-brain` conserva reglas, voz, catálogo, propuestas y feedback.
La newsletter está en Publicación; el catálogo del Mac y las reglas están en Mi voz → Cerebro.
Añadir/Corregir permanecen como componentes internos heredados; no son pestañas del menú.

## Estado comprobado

| Área | Evidencia y límites |
|---|---|
| Sesión | `/api/login` y cookie comprobados por las pruebas de API. Estado n8n independiente del login. |
| Calendario | Día/semana/mes; duración, movimientos, horario de Madrid y protección de publicaciones terminadas cubiertos por pruebas. Señales con estado independiente. |
| Libreta | Notas largas, campos nuevos compatibles con notas antiguas, imágenes, papelera reversible y preservación de más de 200 notas cubiertos por pruebas. Galería revisada con las imágenes existentes. |
| Avisos | Lista y lector consumen rutas reales. Corregido el lector oculto en móvil y el acceso a carpetas. La lectura no publica una respuesta en un foro. |
| Publicación | Destinos y editor cableados. Programar/publicar requieren preflight y el canal disponible. No se afirma una nueva entrega externa en esta revisión. |
| Newsletter | Borradores y maquetación probados sin enviar. Brevo ejecuta los envíos; el cerebro solo redacta. |
| Visibilidad | Fichas, propuestas y distribución en el cerebro. La evidencia local/publicada no equivale a funciones verificadas ni audiencia medida. |
| Mi voz / Cerebro | Reglas versionadas, catálogo, exclusiones y contexto de texto cubiertos por pruebas; el token del agente local solo permite sincronizar inventario. |
| Estadísticas | Datos reales consultados; periodo, tablas, fuentes y métricas ausentes diferenciados. No se suman usuarios de fuentes distintas ni se inventan conversiones. |
| Automatizaciones | Accesibles desde acciones/contextos técnicos. Su disponibilidad depende de n8n; el error se puede consultar desde el estado de conexión. |

## Correcciones de esta revisión

1. La barra móvil ya no se encoge por debajo de sus botones ni cubre el contenido.
2. El lector de Avisos ya no hereda `display:none` en móvil. Lista y carpetas conservan desplazamiento; abrir un aviso lleva al lector en pantallas estrechas.
3. El editor de notas y su título no reciben la altura de 36 px de los inputs generales.
4. La cabecera de días y la fila Sin hora forman un único bloque fijo de altura natural; no dependen de dos offsets independientes.
5. El estado de automatizaciones informa de la desconexión y permite consultar el detalle; ya no duplica automáticamente el mismo fallo en una banda global y en la vista.
6. Se corrigieron dependencias de efectos sin disparar análisis visual de pago por cada pulsación.
7. Los README de menú se actualizaron al menú real.

## Correcciones a afirmaciones de la auditoría anterior

- La generación de imágenes usa OpenAI (`generateImageWithChatGpt`), no Gemini.
- `prepare-instagram` tiene llamada en el calendario; no se clasifica como API sin UI.
- El borrado masivo de tareas no tiene botón. No se añade una acción destructiva por tener una ruta disponible.
- Hay pruebas con asserts en `scripts/test-*.mjs`; no corresponde afirmar que el repositorio no tiene tests.
- No se infiere que una publicación llegó a su red por mostrar un estado interno o por pasar una prueba con datos de ejemplo.

## Verificación reproducible

- `npm run lint`
- `npm run build`
- `npm run test:ui`
- `npm run test:brain`
- `node scripts/test-calendar-layout.mjs`
- `node scripts/test-calendar-api.mjs`
- `node scripts/test-notes-api.mjs`
- `node scripts/test-brain-settings.mjs`
- `node scripts/test-stats-journeys.mjs`
- PostgreSQL opcional: `BRAIN_TEST_DATABASE_URL=... node scripts/test-brain-integration.mjs` (base temporal, sin IA ni efectos externos).

La revisión no certifica todos los servicios externos ni sustituye una comprobación de entrega concreta. Los fallos de terceros se muestran como fallos, no como memoria vacía o éxito supuesto.
