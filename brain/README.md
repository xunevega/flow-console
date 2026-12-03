# Cerebro de Flow

Dos servicios independientes de Railway comparten el repositorio y las funciones editoriales existentes, sin duplicarlas. `FLOW_ROLE=brain` ejecuta la lógica editorial; `FLOW_EXECUTOR_ONLY=true` convierte la consola en su cliente. Ninguna de las dos variables se activa por defecto en desarrollo.

## Responsabilidades

- Cerebro: Mi voz, fichas, propuestas, especiales, planes de newsletter, diagnóstico, redacción, adaptación, señales del calendario y consultas de memoria. Las funciones existentes viven en este proceso. Sus documentos y eventos se guardan en la base PostgreSQL `flow_brain`, en tablas con prefijo `flow_brain_`.
- Consola: editores, maquetación, vista previa, archivos, tareas aprobadas, horarios, altas de newsletter, Brevo, OAuth y publicación. El calendario de ejecución permanece en Flow; las recomendaciones del calendario se solicitan al cerebro.
- El cerebro no recibe credenciales de publicación ni de Brevo. Su servidor rechaza esas rutas incluso con el token interno.
- El adaptador de documentos utiliza versiones para rechazar una edición que sobrescribiría cambios concurrentes (HTTP 409). Una caída de red nunca se interpreta como una memoria vacía.

## Conexión

Cerebro: `FLOW_ROLE=brain`, `DATABASE_URL`, `FLOW_CONSOLE_URL`, `FLOW_BRAIN_TOKEN`, `OPENAI_API_KEY`; comando `node server.mjs`. La URL de Flow se usa para consultar un conjunto limitado de documentos operativos y el blog, nunca claves ni emails de suscriptores.

Consola: `FLOW_EXECUTOR_ONLY=true`, `FLOW_BRAIN_URL`, `FLOW_BRAIN_TOKEN`. Sus temporizadores de recomendaciones se desactivan; continúa ejecutando publicaciones aprobadas. Si no responde el cerebro, devuelve 503 y conserva borradores y programación; no cambia a generación local.

## Migración

1. Desplegar el código sin activar modo ejecutor. Crear el servicio del cerebro con temporizadores desactivados.
2. Exportar mediante `/api/internal/brain/export` (token interno) y guardar una copia privada antes de importar. Solo se exportan los documentos editoriales enumerados en `runtime.mjs`.
3. Importar `/api/brain/import`: inserta documentos ausentes; nunca reemplaza los existentes. Comparar hashes y cantidades.
4. Activar `FLOW_BRAIN_MIGRATE_FROM_LOCAL=true` en el primer arranque del ejecutor: incorpora los últimos cambios del volumen antes de servir peticiones y deja un marcador persistente. Si la memoria central ya fue editada, se detiene antes de sobrescribirla. Activar modo ejecutor y comprobar desde Flow que se lee y edita la misma memoria central. Se conservan los JSON antiguos como respaldo, sin utilizarlos como alternativa automática.
5. Activar temporizadores del cerebro después de comprobar el recorrido. Mantener una sola instancia de escritura por servicio; escalar requiere coordinación de la cola y de los temporizadores.

## Feedback y evidencia

Las publicaciones guardan estados, texto final, enlaces y errores en una bandeja persistente `brain-outbox` del volumen de Flow. La entrega se reintenta cada 30 segundos y el cerebro deduplica por identidad. Las ediciones de newsletter incluyen texto anterior y posterior; el cerebro extrae lecciones de estilo, sin confundirlas con cambios de datos. Las métricas se registran cuando se consultan y se mantiene también una captura periódica de las métricas guardadas; no se atribuyen conversiones que no consten. Las pruebas de email se distinguen de los envíos reales.

Cada llamada de texto del cerebro recibe los resultados/correcciones recientes y las reglas de voz. Los eventos de uso de modelos guardan tokens cuando el proveedor los devuelve, sin presentar una estimación de dinero como gasto medido.

`GET /api/brain/status` requiere autenticación. Muestra almacenamiento, documentos y recepciones recientes. No expone contenido ni secretos.

Pruebas: `node scripts/test-brain-boundaries.mjs`. Prueban autorización, delegación, almacenamiento central, ausencia de alternativa local al fallar, bandeja de reintentos y bloqueo de efectos externos en el cerebro. Las pruebas editoriales existentes siguen verificando generación, borradores y maquetación sin publicar ni enviar correos.

## Edición

Las newsletters generadas incluyen asunto, preencabezado y bloques editables; no se exige una extensión fija. Los editores conservan los borradores clásicos y permiten convertirlos a bloques. Las propuestas del calendario pueden abrir directamente el editor del canal o la newsletter con su brief. Nada se envía al abrir una propuesta.

Prueba de integración opcional: `BRAIN_TEST_DATABASE_URL=... node scripts/test-brain-integration.mjs`. Crea y elimina una base temporal propia; valida dos procesos reales, PostgreSQL, edición desde Flow, conflictos de versión, bloqueo de efectos externos y persistencia después de reiniciar. No llama a IA, Brevo ni redes sociales.

Los materiales enviados al modelo se limitan por consulta: se eliminan archivos incrustados y se indica expresamente cuándo la muestra es parcial. El historial completo sigue en su almacenamiento; el planificador recibe campos útiles, no los objetos de publicación con medios binarios.

## Reglas editables y catálogo local

En **Mi voz → Cerebro** se editan búsquedas, recomendaciones, LinkedIn, newsletter, calendario y uso de proyectos. `brain-settings.json` y `project-catalog.json` son documentos versionados de PostgreSQL. Las reglas se incorporan a las llamadas de texto; el esquema de respuesta y las restricciones de evidencia/ejecución siguen siendo del programa. Los conflictos de edición devuelven 409.

`scripts/sync-mac-catalog.mjs /ruta/config-privada.json` inventaría las raíces configuradas y envía únicamente README, nombre/descripción de package.json, nombre de Godot y fecha/hash del último commit. No recorre el código ni lee `.env`, medios o credenciales; redacta patrones conocidos de claves en documentación. El archivo privado contiene `{url,token,roots:[{path,stage:"activo|aparcado",single:false}]}` y debe tener permisos 0600. No se guarda en Git. La credencial `FLOW_CATALOG_SYNC_TOKEN` de Flow permite exclusivamente POST `/api/brain/catalog/sync`; no permite leer notas, cambiar reglas o publicar. El cerebro recibe la petición mediante el puente interno.

El LaunchAgent local `es.aeternal-flow.catalog-sync` se ejecuta cada 24 horas, sin ejecución adicional al iniciar sesión; funciona con el Mac encendido y la sesión iniciada. «Solicitar actualización al Mac» registra la petición; el siguiente envío periódico la atiende. Flow no controla el sistema de archivos ni ejecuta órdenes en el Mac. Si una raíz no responde, se conserva su inventario anterior; una carpeta ausente de una raíz revisada se marca como no localizada. No se eliminan fichas web. La selección editorial manual se conserva en las sincronizaciones. Los proyectos aparcados y no localizados se excluyen del contexto editorial. El modelo recibe nombres disponibles y una selección acotada de documentación, nunca una afirmación de que la carpeta pruebe un producto terminado.

Pruebas: `node scripts/test-brain-settings.mjs`, límites del puente y la integración opcional con PostgreSQL descrita arriba. La prueba de integración verifica reglas realmente guardadas e incorporadas al contexto, catálogo, exclusiones y conflictos, sin llamar a IA ni publicar.


## Memoria revisable e investigación (recuperado de editorial-brain)

Mi voz → Cerebro → Memoria y aprendizaje permite incorporar los documentos anteriores sin modificar `rag-memory.json`. `brain-knowledge.json` conserva procedencia, fuente, fecha, evidencias, clasificación, caducidad y archivo reversible, con la misma escritura versionada de PostgreSQL. La importación lee el documento completo, no la selección reducida del generador. No hay un límite de 80 recuerdos en este documento nuevo.

Las correcciones recibidas por la bandeja y por el generador quedan como evidencias, deduplicadas por identidad. El autor redacta la regla concreta y decide si está en validación o es permanente. Acumular evidencias no autoriza una promoción automática. Las reglas anteriores de Mi voz siguen vigentes. Los recuerdos caducados y archivados se excluyen del contexto sin borrarlos; los candidatos de investigación y las correcciones sin revisar tampoco se aplican como reglas. Las referencias aceptadas se recuperan por coincidencia léxica, hasta ocho por consulta; no se presenta esto como una nueva búsqueda vectorial.

La investigación reutiliza el recolector de editorial-brain, con consultas editables y sin su exclusión codificada de Shopify. Fuentes disponibles: Hacker News, GitHub Issues y Reddit. Hasta tres consultas, cinco candidatos filtrados por consulta, sin llamadas a IA para el triaje. La investigación automática empieza desactivada. Activarla requiere consultas y fuentes; su temporizador es de 24 horas, sin ejecución al arrancar, y el último inicio se guarda para mantener el límite tras reinicios. Bajo demanda también tiene un enfriamiento de un minuto. Los fallos de fuentes se muestran; ningún resultado se publica ni se trata como demanda medida.

El diagnóstico informa de textos duplicados y posibles oposiciones literales entre reglas. Son candidatos de revisión; no hace borrado, fusión semántica ni resolución automática de contradicciones. La memoria y las reglas permanecen en el cerebro: la consola solo muestra controles y delega estas rutas.

Pruebas: `node scripts/test-brain-knowledge.mjs`, `npm run test:brain` y la integración PostgreSQL. Cubren versiones, importación idempotente, reglas revisadas, archivo/restauración, caducidad, aislamiento de candidatos, límite diario persistente y API autenticada. La integración usa una base temporal, sin IA ni acciones externas.


## Fuentes conectadas y recuperación híbrida

`brain/sources.mjs` conecta Mi voz, criterios editoriales, catálogo habilitado, fichas, borradores, distribución, avisos, señales, notas vigentes, calendario, publicaciones, newsletters y métricas guardadas. Consulta el historial de eventos de resultados y correcciones sin el recorte de los últimos 20. No incorpora emails de suscriptores ni tokens; las imágenes incrustadas no se indexan como texto. Las notas largas se dividen en fragmentos de 4.000 caracteres con solape, sin limitar la cantidad de notas. Las fuentes operativas tienen caché de 15 minutos; un cambio de notas entregado al cerebro invalida su caché. Los documentos editoriales se leen por versión en cada recuperación.

Actualizar memoria conectada guarda y actualiza fragmentos con su fuente. Una baja en la fuente marca el fragmento como inactivo; un fallo lo marca como no disponible sin borrarlo. Los archivados por el autor siguen archivados tras sincronizar. El panel muestra fechas, cantidades y fallos por fuente. Esta es una memoria derivada; los documentos originales continúan siendo la autoridad.

`brain/semantic.mjs` mantiene embeddings `text-embedding-3-small` de 1.024 dimensiones en `flow_brain_vectors` del mismo PostgreSQL. Solo recalcula textos nuevos o modificados. Los vectores antiguos se descartan por hash y los documentos excluidos nunca se recuperan, aunque su vector se conserve. Se combinan coincidencias léxicas y semánticas. El panel permite indexar y probar una consulta. Si falta un índice o falla el proveedor, la recuperación léxica sigue disponible y la cobertura informa del fallo. Una vez preparado el índice, los cambios se reindexan antes de la siguiente consulta y la revisión diaria lo mantiene actualizado.

Todas las llamadas de texto del cerebro pasan por `openaiChat`: reciben reglas, voz, catálogo, referencias relevantes, resultados recientes y cobertura de fuentes. Esto incluye recomendaciones, adaptación/redacción, newsletter y propuestas del calendario. El historial completo queda almacenado; el contexto por llamada sigue limitado para no enviar toda la base al modelo. Los resultados distinguen publicación/envío, prueba y métricas observadas; no se convierten en reglas ni en éxito comercial por existir un evento.

Pruebas adicionales: `scripts/test-brain-sources.mjs` y `scripts/test-brain-semantic.mjs` (requiere PostgreSQL temporal). La integración de dos procesos comprueba recuperación de una nota desde Flow y su exclusión al enviarla a papelera.

Los candidatos de investigación relevantes también pueden aparecer como pistas editoriales pendientes de revisión, en un campo separado de las referencias aceptadas. El modelo recibe su enlace y estado y no debe usarlos como hechos verificados. Aceptarlos como referencia sigue requiriendo la revisión del autor.
