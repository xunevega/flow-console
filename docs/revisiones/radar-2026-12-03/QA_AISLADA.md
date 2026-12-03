# Radar: prueba aislada del recorrido

Fecha de la prueba: 3 de diciembre de 2026. Aplicación existente y `server.mjs` real, con `DATA_DIRECTORY` temporal. Interfaz servida desde el `dist` de Flow Console. La prueba no verifica publicación externa ni alcance.

## Aislamiento

El supervisor de la prueba está en `work/radar-qa/server.mjs`, en el espacio de trabajo de Codex. El preload intercepta las lecturas RSS de Google News, Google Trends, Menéame y Bing y las respuestas del modelo; el contenido de estas fuentes es una fixture identificada como QA. Las demás conexiones HTTP externas del servidor se rechazan. Las API de Radar, publicaciones y correcciones son las de la aplicación real y guardan únicamente en el directorio temporal. No se usaron cuentas, publicaciones, correos ni créditos reales. El botón de abrir comunidad se comprobó como navegación de lectura; no se participó en el sitio.

## Comprobaciones completadas

- Entrada predeterminada a Visibilidad en Radar y acceso preservado al resto de apartados.
- GET del estado inicial vacío, guardado de temas amplios y territorio y consulta manual de las fuentes controladas.
- Cinco señales: noticia, conversación, búsqueda en tendencia controlada, ritual recurrente y comunidad descubierta. Se conservaron enlaces, fecha de consulta, ámbito y ausencia de fecha de publicación cuando correspondía.
- Etiquetas sugeridas, observadas y recurrentes diferenciadas. `#TBT` aparece como recurrente, sin afirmar popularidad actual. La búsqueda de comunidad muestra acceso, normas y actividad sin comprobar.
- Descartar y posponer con motivos: quedan persistidos en `selectionFeedback` y se recuperan al cambiar el filtro de decisión.
- Preparar `visit` devuelve checklist dentro de Radar sin abrir Publicación ni crear un post.
- Preparar publicación de LinkedIn abre el publicador existente; corregir y enviar feedback conserva el texto original y `opportunityId` en la corrección. La respuesta controlada del modelo produjo una lección; no se interpreta como resultado editorial medido.
- Guardar borrador y recargar: la biblioteca permite recuperar el texto editado y sus metadatos de procedencia.
- Preparar respuesta manual de comunidad, editar y añadir contexto, recargar antes de guardarla: la recuperación local conserva texto y nota. Al analizarla después, `before` conserva el original, `after` conserva la corrección y el contexto incluye la nota y la oportunidad.
- Copiar texto coincide con el contenido del editor. Abrir comunidad abre el enlace configurado. Registrar una URL ficticia `https://example.test/qa-radar-respuesta-ficticia` escribe únicamente el registro local de la prueba.
- Cambios sin guardar de la configuración se recuperan después de recargar. Volver exactamente a la configuración guardada elimina la recuperación local y no deja un falso estado pendiente.
- RSS deliberadamente bloqueada: la interfaz muestra cobertura parcial y el error concreto de esa fuente, conserva lo anterior y no fabrica nuevas propuestas. La fuente de prueba quedó desactivada.

## Capturas

Las capturas `01` a `08` recogen los pasos anteriores. `06` se tomó antes del ajuste final de regreso al hub después de registrar una entrega manual. Las capturas `09-entrega-manual-final.jpg` y `10-registro-vuelve-al-hub-final.jpg` verifican los dos retoques: copiar muestra «Texto copiado.» y registrar la URL ficticia vuelve al hub. `11-radar-final.jpg` recoge la entrada final de Radar. Las pestañas temporales de la prueba quedaron cerradas.

## Límites

Las respuestas editoriales de la fixture son deterministas. La prueba demuestra el recorrido interfaz → API real → persistencia temporal y recuperación; no mide calidad del modelo en producción, actividad de comunidades, volumen de búsqueda real ni compatibilidad de una cuenta externa. Los cambios de configuración en el servidor y las copias de recuperación del navegador son estados separados.
