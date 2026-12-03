# Fluidez de Publicación

3 de diciembre de 2026. Base observada: `739de09`. El recorrido de tres pasos funciona y las entregas simuladas llegan al historial, pero el resultado, los bloqueos y la navegación todavía exigen interpretar demasiado. No basta con que el botón final funcione: el usuario debe saber qué pasó y qué hacer después.

## Entorno y método

Se utilizó `server.mjs` real con un directorio de datos temporal nuevo, distinto de producción y de la auditoría anterior. Los proveedores de Instagram/n8n, LinkedIn/worker y Pinterest/API devolvieron respuestas locales controladas de éxito, rechazo o recepción pendiente. El resto de conexiones externas estaba bloqueado o interceptado; no se publicaron piezas reales, no se enviaron correos ni se consumió IA real. Los enlaces `example.test` y los estados publicados de esta prueba son ficticios.

IAB no estaba disponible; se utilizó Chrome mediante CUA. Las capturas son nuevas, guardadas y abiertas antes de aceptarlas, a 1512 × 705 CSS px de área visible. No representan la página completa. Se distingue lo visible en la imagen de lo comprobado en el DOM.

La extensión bloqueó `setFiles` por falta de acceso a URL de archivo. El selector visible sí abrió el evento del navegador. Se continuó con el mismo PNG controlado desde la biblioteca de Flow. Los intentos fallidos de instrumentación y los clics para enfocar capturas no se cuentan como acciones del producto. No se modificaron permisos ni código fuente durante esta captura inicial.

## Recorridos medidos

Los clics siguientes cuentan acciones de navegación o entrega. No cuentan escribir/pegar, pulsar dentro de cada campo ni elegir archivos en un selector del sistema. Para comparar, incluyen una entrada común por PUBLICACIÓN; LinkedIn y Pinterest se recorrieron desde el hub después de la prueba anterior.

| Recorrido | Acciones de producto | Campos escritos | Zonas que requieren recorrer la página |
|---|---:|---:|---|
| Instagram con imagen de biblioteca → éxito | 7: Publicación, Instagram, Siguiente Imagen, abrir biblioteca, elegir PNG, Siguiente Revisión, Publicar | 1 | Destinos por debajo del primer viewport con recuperación local; biblioteca de imagen bajo el selector; imagen, texto y diagnóstico no caben juntos en revisión. |
| LinkedIn solo texto → éxito | 5 por la ruta guiada: Publicación, LinkedIn, Siguiente Imagen, Siguiente Revisión, Publicar | 1 | El paso de imagen es prescindible para este contenido, pero no se presenta como opcional; el título de la plantilla y los controles consumen espacio antes de escribir. |
| Pinterest con título/enlace/imagen → éxito | 7 con la misma selección de biblioteca que Instagram | 3 | Datos del pin y descripción a distintas alturas; revisar imagen, título, descripción y diagnóstico requiere desplazamiento. |
| Volver a consultar el éxito de Instagram | 1 clic adicional a «3 · Revisar y publicar» y desplazamiento hasta historial | 0 | El historial está dentro de Revisión; no se ofrece junto al resultado. |
| Pinterest rechazado → editar → reintentar | 1 clic a Editar texto; 2 más a Revisión y Publicar después de corregir/restablecer el proveedor | 0 adicionales en esta prueba | El error queda arriba, mientras el botón pulsado y la posición conservada están abajo. |
| Instagram recibido sin confirmar | Misma ruta de 7 acciones | 1 | Se abre historial y conserva material; el botón Publicar sigue habilitado. No se pulsó una segunda vez. |
| YouTube sin conexión/vídeo | Entrada, título/descripción, Vídeo, Revisión | 2 | Solo al llegar a Revisión se ven los requisitos de OAuth y archivo, por debajo de la vista previa. No se inició OAuth. |

No se convierten estas zonas en un número exacto de gestos de rueda: la automatización desplaza los controles al enfocarlos. Son necesidades de desplazamiento observadas en los viewports, no una medición de ratón de una persona.

## Pasos observados y estado

1. **Entrar y elegir destino — mejorable.** Hub funcional, pero la recuperación local, la cabecera y la biblioteca dejan Instagram por debajo del primer viewport (`01`).
2. **Escribir — utilizable.** Campo nombrado y ayuda de formato adecuada para el canal. Hay dos regresos a destinos y una barra inferior con hasta cinco botones (`02`).
3. **Añadir imagen — utilizable.** La biblioteca selecciona material y existen Editar/Quitar imagen. Los controles se desplazan por la altura de la imagen (`03`). El intento de archivo local estuvo limitado por el permiso de la extensión, no por una respuesta de Flow.
4. **Revisar — mejorable.** Se muestra el archivo que se enviará y el contenido. El diagnóstico puede tardar y el CTA aparece gris antes de que haya explicación visible (`04`). Pinterest muestra el título, pero no el enlace de destino introducido (`09`, DOM).
5. **Publicar simulado — funcional.** Se pulsó el botón final y se verificó la respuesta de proveedor, la respuesta API y el estado del historial para Instagram, LinkedIn y Pinterest (`05`, `08`, `10`).
6. **Entender el resultado y seguir — confuso.** Un éxito limpia el editor y vuelve a Contenido con URL como texto. Volver a Revisión para hallar el historial muestra Falta contenido/BLOQUEADO junto al éxito anterior (`06`).
7. **Recuperarse de un rechazo — conserva los datos, orientación mejorable.** El rechazo de Pinterest deja título, texto e imagen; Editar texto vuelve al contenido y el reintento posterior funciona. La alerta no queda junto al botón final ni se enfoca; `11` muestra la posición conservada, con el error fuera del viewport.
8. **Esperar una entrega no confirmada — estado honesto, acción mejorable.** Instagram dice que la entrega fue recibida y la publicación no está confirmada. El historial conserva ese estado; el CTA final continúa habilitado (`12`, `12-instagram-en-cola.dom.txt`).
9. **Crear otra pieza — funcional.** Nueva publicación vacía campos y elimina el resultado anterior. Tras un éxito el formulario ya estaba vacío, así que el botón realiza principalmente esa limpieza del aviso.
10. **Vídeo y conexión — bloqueo correcto, tardío.** YouTube diferencia título, descripción y vídeo y bloquea la falta de archivo/OAuth. Autorizar YouTube apunta a la misma pestaña (`13`, `14`, DOM); no se completó el inicio de sesión ni una subida real.

## Hallazgos principales de esta base

1. **P1 · El éxito termina en un editor vacío, sin siguiente acción explícita.** La URL no es un enlace en el aviso y el historial está en otro paso. Ofrecer Ver publicación, Historial y Nueva publicación en el resultado, preservando la limpieza solicitada (`05`, `08`, `10`).
2. **P1 · Consultar el historial tras publicar mezcla éxito y bloqueo.** Revisión valida el formulario vacío que acaba de limpiarse y muestra Falta contenido/BLOQUEADO. Separar el resultado de la nueva pieza o mostrar directamente el historial del envío sin diagnosticar ese vacío (`06`).
3. **P1 · La entrega pendiente permite volver a pulsar Publicar sin guiar la comprobación.** El mensaje distingue recepción de confirmación, pero el CTA habilitado invita a repetir. No se reprodujo un duplicado: se observó la invitación a reenviar. Sustituirla por revisar/comprobar el estado mientras la entrega siga incierta (`12` y DOM).
4. **P1 · Un rechazo puede quedar fuera de la vista del usuario.** Después del clic final se conserva la posición del pie y la alerta aparece arriba. Llevar foco a una alerta o mostrar un error y recuperación junto al CTA, sin perder material (`11`, DOM). El reintento de la misma pieza sí tuvo éxito.
5. **P2 · Se repiten acciones y contexto en cada paso.** Cabecera general, regreso local, regreso en el pie, Nueva publicación, Guardar, Anterior y Siguiente compiten. Compactar las acciones conservando los tres pasos y los editores existentes (`02`, `03`, `07`).
6. **P2 · El diagnóstico pendiente no se explica junto al botón.** Durante la consulta se ve Publicar deshabilitado sin comprobación visible. Mostrar «Comprobando…» y el motivo final cerca de la acción (`04`, DOM posterior con OK).
7. **P2 · La revisión del pin omite el enlace de destino.** Se verificó título e imagen, pero el enlace escrito no aparece para comprobarlo. Mostrarlo como dato del pin antes de publicar (`09`, DOM).
8. **P2 · LinkedIn obliga visualmente a pasar por Imagen aunque sea opcional.** La pestaña Revisión permite saltarla, pero la ruta guiada no explica esta alternativa. Nombrar Imagen opcional o permitir Continuar sin imagen en contexto (`07`).
9. **P2 · Conectar un canal puede sacar al usuario del trabajo.** Autorizar YouTube no tiene `target` y navega en la misma pestaña. Asegurar recuperación y una vuelta clara, o abrir conexión aparte; esta prueba no afirma pérdida de datos (`14`, atributo DOM).

## Límites

Esto acredita interacción y estados con proveedores controlados, no disponibilidad de cuentas ni publicación real. No prueba formato final en Instagram, tiempos de un worker real, OAuth real, vídeos subidos, entrega de correo, móvil o lector de pantalla. El fallo de memoria editorial visible en el historial corresponde a esta fixture sin memoria conectada; no se interpreta como fallo de publicación.

Las capturas `01` a `14` pertenecen a la base indicada. Cualquier cambio posterior debe verificarse y documentarse aparte, sin presentar estas imágenes anteriores como estado final.
