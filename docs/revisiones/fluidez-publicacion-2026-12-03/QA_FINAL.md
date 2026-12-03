# Fluidez de Publicación: validación de los cambios

3 de diciembre de 2026. Se volvió a recorrer la aplicación existente con el servidor real y proveedores locales controlados. La base anterior y sus hallazgos están en `AUDITORIA_FLUIDEZ.md`; las imágenes `despues-*` muestran la comprobación de los cambios.

La prueba funcional principal usó `app-ByHdYwWa.js`; la cabecera y la recuperación se comprobaron con `app-D0jXYf77.js`. Se recargó el artefacto final `app-6bSePxFZ.js` y se verificó un recorrido representativo de LinkedIn y un nuevo resultado simulado móvil. CSS final: `template-Cue55E6R.css`.

## Fluidez y navegación

| Comprobación | Resultado | Evidencia |
|---|---|---|
| Entrada al editor | Cabecera compacta, con Destinos y Nueva publicación visibles. El regreso ya no se duplica en el pie. | `despues-10-articulo-recuperado.jpg`, `despues-11-cabecera-imagen.jpg`, `despues-15-final-revision.jpg` |
| Cambio de paso | Destinos y Nueva siguen visibles después del desplazamiento automático. | `despues-11-cabecera-imagen.jpg` |
| Pie de acciones | Contenido ofrece Guardar y Siguiente; revisión ofrece Guardar, Anterior y Publicar. En LinkedIn se ofrece además añadir imagen opcional. | `despues-02-instagram-editor.jpg`, `despues-05-linkedin-revision-directa.jpg` |
| LinkedIn solo texto | Revisar publicación evita el paso de Imagen, que aparece identificado como opcional. Se ejecutó la entrega simulada hasta el resultado. | `despues-05-linkedin-revision-directa.jpg`, respuestas API/proveedor de la fixture |
| Instagram con imagen | Se completó selección desde biblioteca, revisión, publicación simulada y resultado. | `despues-03-biblioteca-mas-12.jpg`, `despues-04-instagram-resultado.jpg` |
| Resultado confirmado | Pantalla dedicada con enlace clicable, Nueva publicación, Ver historial y Elegir otro destino. No muestra el diagnóstico de un formulario recién vaciado. | `despues-04-instagram-resultado.jpg` |
| Ver historial | Abre la biblioteca y permite consultar la entrega recién publicada sin regresar a un formulario vacío en Revisión. | DOM de la biblioteca después del resultado |
| Nueva publicación | Texto, imagen y datos propios del pin quedan vacíos. | DOM después de Nueva publicación en Pinterest |
| Pinterest | Revisión muestra título, descripción y enlace de destino antes del envío. | `despues-06-pinterest-enlace.jpg` |

La ruta guiada normalizada de LinkedIn solo texto pasa de cinco a cuatro acciones: Publicación → LinkedIn → Revisar → Publicar. Instagram y Pinterest mantienen siete con una imagen ya visible de biblioteca; la mejora principal es la orientación y la respuesta final. Si se busca un archivo que está después de los doce iniciales, Ver más añade un clic. No se cuenta escribir, enfocar campos, el selector del sistema ni enfocar capturas.

## Diagnóstico, errores y entregas pendientes

| Comprobación | Resultado | Evidencia |
|---|---|---|
| Diagnóstico pendiente | El CTA indica COMPROBANDO ENTREGA y aparece el estado «Comprobando texto, archivo y conexión de entrega…». | DOM al llegar a revisión |
| Pinterest rechazado | Un rechazo simulado 502 mantiene título, enlace, descripción e imagen; la alerta aparece también junto al botón final. | `despues-07-pinterest-error-pie.jpg` |
| Reintento de la misma pieza | Tras restablecer el proveedor local, un clic a Publicar completa la entrega sin volver a cargar el material. | Respuesta 200 de la fixture y resultado confirmado |
| Instagram recibido sin confirmar | Pantalla dedicada de entrega pendiente y sin botón de volver a publicar. Ofrece Comprobar estado. | `despues-08-instagram-pendiente.jpg` |
| Comprobar estado | Llama GET al detalle de la entrega. El registro del proveedor contiene exactamente un POST para esa pieza, incluso después de consultar; no se reenvió. | GET `/api/publications/posts/:id` 200 y `provider-calls.jsonl` de la fixture |

Las respuestas controladas acreditan interacción, persistencia y semántica de estado. No acreditan una publicación real, una sesión de red social ni tiempos de un worker externo.

## Carga parcial y recuperación

- Se forzó únicamente GET de destinos a 503. La pantalla mostró error y Reintentar, mientras la biblioteca y los registros guardados siguieron disponibles. Restablecer el proveedor y pulsar Reintentar recuperó los destinos (`despues-09-destinos-parcial.jpg`).
- La biblioteca con dieciséis archivos mostró doce y Ver más con los cuatro restantes. Al pulsarlo se pudo acceder a los dieciséis (`despues-03-biblioteca-mas-12.jpg`).
- Se recuperó un borrador de artículo de LinkedIn de 5.952 caracteres desde la lista resumida. El detalle conservó el final completo y el formato HTML `<strong>` del último párrafo (`despues-10-articulo-recuperado.jpg`, lectura del DOM del editor).
- Cambiar únicamente Artículo → Publicación marcó cambios pendientes. Intentar ir a Mi voz abrió la confirmación; descartarla mantuvo el editor. Recargar y recuperar el borrador conservó el modo Publicación y los 5.952 caracteres completos.

## Móvil

Se comprobó a 390 × 760 CSS px el paso Imagen, la revisión, el botón final y el resultado. Los botones se adaptan y el documento no presenta desplazamiento horizontal (`scrollWidth` igual a 390). Capturas `despues-12` a `despues-14`.

En la comprobación intermedia, la URL literal larga del resultado quedaba recortada. Con el CSS final se repitió una entrega simulada de LinkedIn: la URL se parte y se ve completa, el enlace principal sigue disponible y las tres acciones se distribuyen en filas. El estado mide 332 px de contenido y 332 px de desplazamiento interno (`despues-16-final-movil-resultado.jpg`). Se restableció el tamaño normal al terminar.

## Blog: límite explícito

La fixture permite consultar un artículo existente, pero no conserva las modificaciones PUT del blog. Por eso esta revisión no declara probado mediante interacción el nuevo feedback al actualizar un artículo existente ni su separación respecto a un fallo de análisis. El artefacto final que incluye ese cambio sí se recargó y se comprobó en un recorrido representativo; la conexión de esa acción al circuito de feedback se revisó en código. Las pruebas automatizadas validan el circuito de correcciones, su recuperación y sus fallos, pero no sustituyen una prueba de interacción de esta actualización PUT del blog.

## Cierre y límites

No se usaron cuentas reales, IA de pago ni Brevo. Se pulsaron los botones finales únicamente contra proveedores controlados. El permiso de archivos de la extensión impidió automatizar `setFiles`, así que se reutilizó el PNG local desde la biblioteca; no se atribuye ese bloqueo a Flow. Las capturas son de áreas visibles, guardadas y abiertas, sin composiciones reconstruidas. No se certifica accesibilidad completa, OAuth real, formato final de Instagram ni subida real de vídeos.

Las pestañas temporales se cerraron y se liberó CUA. Los datos, registros y capturas se conservaron. El servicio de informes independiente del puerto 14409 no se modificó.
