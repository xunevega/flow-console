# Noticias del Radar — revisión visual del 3 de diciembre de 2026

## Referencia y entorno

El usuario eligió una lista compacta y una ficha de detalle para gestionar las señales. Se audita el Radar existente, sin diseñar una aplicación distinta. Referencia inicial: HEAD `8b272fb`, bundle `app-CInq6IfS.js`.

Se creó un directorio de datos nuevo, separado de todas las pruebas anteriores. El servidor real de Flow Console escucha en 14418; tres RSS controlados proporcionan los mismos dos artículos. Las conexiones externas se interceptan o bloquean. Las respuestas de modelo son locales y deterministas; no se publican posts, comentarios, workflows ni correos. El IAB no estuvo disponible y se utilizó Chrome. Las capturas son de esta revisión y se guardaron y abrieron antes de aceptarlas.

## Recorrido inicial

| Paso | Estado y evidencia |
| --- | --- |
| 1. Entrar en Visibilidad → Radar | Acceso correcto. La cobertura distingue fuentes consultadas, señales y generación de propuestas. |
| 2. Consultar los tres RSS controlados | Se conservan seis señales: dos artículos repetidos por cada fuente. El modelo inicial del harness usaba un contrato antiguo de destinos y falló; ese error es de la fixture y no constituye un hallazgo del producto. |
| 3. Abrir «Señales encontradas» | La sección queda después de todas las oportunidades y sus filtros. [Captura](antes-01-html-duplicado.jpg). |
| 4. Leer los resultados extensos | Cada señal ocupa una tarjeta con todo el resumen. Una sola noticia larga consume gran parte de la pantalla; dificulta comparar títulos y fuentes. Persisten entidades `&nbsp;`. [Captura](antes-02-noticias-largas.jpg). |
| 5. Buscar «cultura local» | La búsqueda funciona, pero presenta tres tarjetas para la misma URL. El resumen doblemente codificado muestra `<p>…</p>` literalmente. [Captura](antes-04-html-literal-tres-fuentes.jpg). |
| 6. Leer un registro HTML antiguo | Una señal legacy sembrada en los datos temporales conserva `<ol>`, `<a>`, `<font color=…>` y un falso hashtag `#6f6f6f` etiquetado como observado. [Captura](antes-05-legacy-html-color.jpg). Este registro reproduce el estado antiguo de la captura del usuario; no se atribuye al ingest actual, que sí retiró las etiquetas simples del primer RSS. |

## Hallazgos iniciales

1. **P1 — HTML y entidades convertidos en contenido visible.** El usuario debe leer marcas técnicas, y un color CSS aparece como una etiqueta observada. Hace falta normalizar texto y etiquetas también al cargar datos conservados, además de al recibir un RSS nuevo. Pasos 4–6.
2. **P1 — La misma noticia compite consigo misma.** Las tres fuentes producen seis tarjetas para dos artículos. Agrupar por URL canónica puede conservar las tres procedencias sin obligar a leerlas como noticias distintas. Paso 5.
3. **P2 — Listado de lectura larga, sin selección para gestionar.** El enlace del título abre el original, pero no selecciona una ficha local. El resumen y toda la evidencia se repiten en cada tarjeta. La forma elegida por el usuario —fila compacta y detalle— permite comparar y actuar sobre una señal concreta. Pasos 3–6.
4. **P2 — Evidencia de etiquetas demasiado fuerte ante entrada corrupta.** «Uso observado» resulta engañoso si el supuesto hashtag procede del atributo de un color. La limpieza debe conservar `#Datos` y `#Cultura` reales y retirar el ruido, sin convertir etiquetas pertinentes en tendencias. Paso 6.

## Límites

Son noticias y ámbitos controlados, con enlaces `example.test`; no acreditan actualidad ni volumen de audiencia. No se han visitado las páginas externas ni probado tecnología asistiva completa. Las capturas muestran estructura, legibilidad y controles visibles; no certifican accesibilidad integral. La comprobación posterior se documenta por separado con el bundle final.
