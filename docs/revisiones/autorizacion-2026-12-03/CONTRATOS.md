# Tres restricciones independientes

1. Flow: nada se publica, envía o escribe fuera sin autorización expresa de Roberto sobre el efecto final. Sesión humana, CSRF, contenido y archivos identificados, destino y destinatarios exactos, caducidad y un uso. Guardar una fecha no autoriza una salida. Contrato: `contracts/flow-outbound.v1.json`.
2. Auditoría: proyecto independiente `flow-auditor`. Consulta evidencias y calcula resultados frente a su propio contrato. Solo puede registrar informes internos e imponer una retención adicional de salida; no puede levantarla ni ejecutar, autorizar o probar publicaciones y envíos.
3. Iván: proyecto independiente `loco-ivan`. Tiene prohibido probar publicaciones, envíos, correos, preparaciones de salida y autorizaciones. No comparte código ni estado con Auditoría. El protocolo de casos internos reversibles todavía no está implementado: no se presenta una consulta de salud como prueba de los controles.

Los contratos de los otros proyectos no pueden cambiar el contrato de Flow. Los tokens de servicios no emiten autorizaciones humanas. Los informes tienen identidad de productor fijada por el token, hash de contrato y deduplicación. Solo fallos o evidencias incompletas generan Atascos; los informes correctos se conservan sin crear un bloqueo ficticio.

## Qué se conserva y qué se retiene

Los borradores, publicaciones históricas y fechas se conservan. Las fechas pendientes se observan sin ejecutarlas. Instagram mantiene su publicador principal: Flow → n8n → worker del Mac → Instagram. El clic final de Roberto autoriza una sola entrega; n8n transporta referencias y el worker obtiene de Flow el contenido, los hashes y la cuenta autorizados. Contrasta el texto DOM y el archivo antes de consumir el permiso justo antes de «Compartir». Caducar una sesión permite el login asistido a la cuenta previamente identificada; nunca autoriza otra cuenta.

TikTok y otros transportes que todavía no validan el último paso se retienen. También se retienen las activaciones, ejecuciones y reintentos genéricos de n8n, los envíos a listas dinámicas sin destinatarios congelados y las notificaciones a buscadores sin su autorización específica. El relay protegido de Instagram no concede permiso a ningún otro workflow o contenido.

Las altas públicas se guardan como solicitudes locales: no envían confirmaciones ni crean contactos automáticamente. Los bloqueos llegan a Avisos → Atascos. Resolver o archivar un aviso no reanuda ni autoriza nada.

## Evidencia y límites

`npm run test:outbound`, lint y build validan el código. Las pruebas usan datos locales y transportes simulados; no se publican posts, no se envían correos y no se llaman modelos. No se convierte una prueba local en una garantía absoluta sobre servicios ajenos.

La inspección y la pausa temporal de n8n y del publicador principal se documentan en `WORKER_N8N_IVAN.md`. La reactivación exige el protocolo protegido instalado y la credencial limitada compartida únicamente entre Flow y el publicador. No se invocaron sus actuadores.

Auditoría e Iván tienen proyectos y volúmenes separados en Railway. Sus servicios de salud están disponibles; sus ejecuciones periódicas permanecen desactivadas. Las credenciales de lectura, informes y retención son distintas. Un informe manual del Auditor puede consultar evidencias y llegar a Atascos sin probar ninguna publicación o correo.

Las fuentes que no acreditan el uso efectivo del feedback, la cobertura de oportunidades o la corrección de métricas se informan como NO_COMPROBADO. Un HTTP 200, una configuración o un hash de contrato no demuestran esos efectos.
