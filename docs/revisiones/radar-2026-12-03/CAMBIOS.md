# Visibilidad: Radar de hoy

Implementación del 3 de diciembre de 2026 sobre la arquitectura existente de Flow Console y Cerebro.

## Resultado

Visibilidad abre en Radar de hoy. Cerebro consulta fuentes públicas, conserva señales con sus enlaces y fechas, y plantea acciones para revisar en Publicación. Los temas pueden ser generales, cercanos o relacionados de forma creativa; no se exige vincular cada propuesta a un proyecto propio.

El Radar permite configurar temas, territorio, amplitud, fuentes y una revisión diaria. También admite consulta manual, búsqueda y filtros de oportunidades, y decisiones de elegir, posponer o descartar con un motivo que entra en el contexto de futuras propuestas.

Noticias, conversaciones, tendencias de búsqueda, etiquetas recurrentes y comunidades descubiertas tienen categorías distintas. La fecha de consulta no sustituye a la fecha de publicación. Los resultados de búsqueda de comunidades requieren comprobar actividad, acceso y normas antes de participar. Las ventanas de revisión son criterios editoriales, no fechas límite verificadas de un evento.

## Conexiones reutilizadas

- Cerebro conserva `visibility-radar.json` en su almacenamiento PostgreSQL. Flow delega las rutas editoriales y ejecuta las entregas.
- Las propuestas consultan publicaciones, artículos, borradores, fichas y destinos existentes. El contexto enviado al modelo se limita y la cobertura indica las muestras o fuentes ausentes.
- Preparar abre el editor existente con el texto original y la procedencia. Una acción de comprobar comunidad produce una lista de comprobación, sin abrir el publicador ni redactar una supuesta respuesta.
- Las correcciones conservan original, versión corregida, nota y oportunidad. Las decisiones editoriales y las correcciones son evidencias distintas. Guardar evidencia no garantiza que el modelo extraiga una lección útil.
- Distribución conserva la procedencia al reutilizar contenido y al abrir sus versiones en Publicación. Sus cambios se guardan antes del análisis; una respuesta tardía no sobrescribe una edición posterior.
- Las comunidades manuales permiten revisar, copiar, abrir el sitio y registrar después la URL publicada. El registro idempotente entra en el historial común, calendario y cola de feedback. Registrar una URL es confirmación del usuario, no una publicación automatizada ni verificación remota de su contenido.
- Radar relaciona las entregas por `opportunityId`. Los estados de entrega no se presentan como alcance o interacción.
- Newsletter conserva la oportunidad en su número y en el evento de resultado. Las estadísticas admiten métricas manuales de cualquier canal; una entrega sin métricas queda sin medir, con ausencia distinta de cero.

## Fuentes y límites

Se incluyen RSS de Google News, Google Trends para España y Menéame, descubrimiento de comunidades por búsqueda RSS de Bing, RSS configurables y etiquetas públicas de una instancia de Mastodon. Los sitios de Distribución con RSS pueden aportar señales. Una referencia histórica de `#TBT` acredita recurrencia, sin afirmar popularidad actual. La opción de X abre una consulta manual; no configura una API ni acredita acceso automático a sus tendencias.

No se añaden cuentas, tokens ni planes de pago. Las consultas y la redacción emplean la conexión de modelo existente. La revisión diaria depende del servicio activo y puede desactivarse. No se repite una inferencia para señales ya evaluadas y sin cambios; hay actualización manual explícita.

Las fuentes pueden fallar, devolver resultados poco pertinentes o carecer de fecha. La cobertura muestra estos casos y conserva el historial. No se fabrican oportunidades para rellenar un fallo del modelo. Los borradores siguen necesitando revisión de hechos, tono, pertinencia y normas.

El descubrimiento de comunidades descarta diccionarios, enciclopedias, vídeos y entradas sin indicios de foro o conversación. Se registra cuántas se omiten. Una señal histórica descartada conserva el motivo y deja de alimentar nuevas propuestas. El filtro no acredita la pertinencia temática ni la actividad de las restantes.

La comprobación con el modelo real detectó ambigüedad entre identificadores de señales y destinos y entre acciones técnicas y sus descripciones. Se añadió un contrato explícito con valores permitidos y ejemplo válido; la misma ruta de Cerebro devolvió después cinco propuestas válidas en una prueba sin persistirlas ni publicarlas. La validación no remapea identificadores inventados. Google Trends identifica los temas por título y fecha además del enlace, para conservar los temas distintos de su RSS aunque compartan página de destino.

## Validación

Pasaron lint, build, `test:visibility`, `test:brain`, `test:feedback`, `test:ui` y revisión de diferencias. Las pruebas cubren rutas autenticadas, separación Cerebro/ejecutor, recopilación con proveedores controlados, fechas desconocidas, tipos de evidencia, recuperación diaria, límites de contexto, procedencia, original/corrección, concurrencia, idempotencia, calendario, cola de feedback y métricas ausentes frente a cero.

El recorrido visual se probó con el servidor real y almacenamiento temporal: [QA_AISLADA.md](QA_AISLADA.md). Las fuentes y respuestas editoriales de esa prueba fueron controladas; no se enviaron publicaciones, correos ni comentarios reales. Las capturas son de QA, no de resultados de audiencia en producción.

La comprobación de despliegue y fuentes reales se registra por separado tras publicar esta versión.
