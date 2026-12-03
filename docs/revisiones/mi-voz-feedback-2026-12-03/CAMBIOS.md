# Mi voz y feedback · 3 de diciembre de 2026

El editor de publicaciones, artículos y newsletters usan el mismo registro de correcciones de Cerebro, en el documento existente `mi-voz.json` almacenado en PostgreSQL. Se conservan reglas y ejemplos.

## Comportamiento

- Cada corrección guarda antes/después, contexto y procedencia antes de consultar el modelo.
- Los recibos distinguen lecciones extraídas, ausencia de lecciones, textos iguales y errores. Un fallo conserva la corrección y permite reintentar sin duplicar aprendizaje.
- El editor conserva el original al usar una variante y al recuperar o retomar un borrador. Al guardar, programar o publicar se encola la corrección; la respuesta dice pendiente, sin afirmar aprendizaje.
- Mi voz prioriza el registro de correcciones y las lecciones vinculadas. La configuración inicial queda plegada con un perfil existente. Descartar/reactivar conserva evidencia; eliminar sigue siendo una operación diferente.
- Se incluyen hasta las 25 lecciones activas más recientes en las instrucciones. Se identifican por lección y corrección de origen. La evidencia completa queda en Mi voz.
- Las correcciones sin versión anterior se conservan como evidencia y no producen inferencias. Un fallo no bloquea la entrega de las siguientes entradas de la cola.
- Un fallo del feedback posterior no convierte un envío o publicación completados en un fallo de entrega. La newsletter guarda «enviado» antes del análisis.
- Se retiraron las inferencias automáticas de preferencias a partir de contar signos, palabras o supuestas posiciones ideológicas en el feedback del generador.

## Verificación

- `npm run lint`, `npm run build`, `npm run test:brain`, `npm run test:ui`, `npm run test:feedback`.
- HTTP y archivos locales reales con modelo y entrega controlados: corrección → recibo → Mi voz → instrucciones del siguiente generador; reintentos, deduplicación, error del modelo, JSON inválido y fallo de persistencia.
- PostgreSQL real en esquema temporal: dos procesos independientes, persistencia, lectura posterior, deduplicación y ausencia de archivo local de respaldo. Esquema eliminado al terminar.
- Dos pruebas aisladas con HTTP, PostgreSQL y gpt-4o reales: cada una extrajo dos lecciones; ambos IDs se encontraron en el cuerpo final enviado al proveedor para la generación posterior. Esquemas eliminados. No se modificó el perfil real del usuario ni se publicaron posts o enviaron correos.

## Prueba visual

Fixture local aislado: estados con/sin lecciones, fallo y texto sin cambios; consulta fallida inicial y reintento; descartar/reactivar con evidencia; siete ejemplos iniciales; recuperación de reglas y edición mientras se guardan; pantalla de 390 px sin desbordamiento horizontal. Las capturas son de datos de prueba, no del perfil real.

El publicador también se probó generando una variante, editándola y usando el texto: el feedback conservó exactamente el original. Tras recargar, recuperar y reenviar, original, editado y nota coincidieron con la petición anterior. Se hizo visible la recuperación local fuera del adaptador de LinkedIn, donde antes quedaba oculta para Instagram y otros destinos.

## Conexión desplegada

Flow → Cerebro confirmó `ready:true`, almacenamiento PostgreSQL, siete ejemplos y 3055 caracteres de reglas conservados. Una petición inválida sin original devolvió HTTP 400, `stored:false` y no alteró el perfil. No se crearon lecciones ni correcciones de prueba en producción.

## Límite observado

Las dos pruebas reales confirmaron almacenamiento y entrega de instrucciones. **No confirmaron cumplimiento fiable por el modelo**: incluso tras reforzar el contrato del prompt, aparecieron beneficios no acreditados y una petición de 2–3 frases produjo seis. Por ello, las variantes se presentan como borradores para revisar y el registro no las declara verificadas ni convierte «guardado» en «aplicado».

Las pruebas no justifican afirmar que toda generación futura respetará las lecciones. No se añadieron preferencias de prueba al perfil de producción.
