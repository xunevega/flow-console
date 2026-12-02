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
