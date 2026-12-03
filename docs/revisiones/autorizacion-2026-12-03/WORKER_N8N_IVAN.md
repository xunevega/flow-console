# Worker, n8n e Iván · 3 de diciembre de 2026

## Alcance aplicado al worker del Mac

Se mantienen el script y la cola existentes. El token del robot identifica al Mac; no autoriza una salida. `robot-linkedin.mjs` solo entrega trabajos que el servicio central acredita mediante `canDispatch`, con `approvalId` y `jobHash` persistidos.

El Mac reclama el permiso exacto antes de abrir Chrome. Flow vuelve a leer la publicación al reclamar y al consumir el permiso. El robot consume un lease de un solo uso inmediatamente antes de pulsar «Publicar». Una respuesta de red perdida, un recibo que no coincide, un permiso caducado o un segundo intento detienen el clic. No se renuevan permisos automáticamente. Si la sesión de LinkedIn tarda más que la vigencia del permiso, el envío se detiene.

El botón previo solo admite «Siguiente/Next». Ya no mezcla «Siguiente» con «Publicar». Antes de consumir el permiso se identifica un único botón final; después se vuelve a comprobar ese botón. El texto se contrasta con el título y cuerpo autorizados; los fallos de portada detienen el envío. El resultado `fallo` queda pendiente de comprobar y no vuelve automáticamente a la cola.

Las rutas de claim, commit y reporte requieren tanto el token del Mac como las comprobaciones del servicio central. Un `publicado` sin commit previo no se acepta. El callback `onStalled` registra detenciones mediante el mecanismo de avisos; resolver ese aviso no autoriza ni reanuda el envío.

Verificación local: `node scripts/test-worker-outbound.mjs` y `node scripts/test-stalled-notices.mjs` pasan. Cubren correspondencia de permisos, caducidad, fallo cerrado, recibos incorrectos, respuesta perdida, commit único, cola HTTP, mutaciones rechazadas sin lease y ausencia de reencolado. Los proveedores de estas pruebas son funciones locales controladas; no se abrió LinkedIn ni se publicó contenido. ESLint dirigido a AvisosFlow/StalledFolder y `node --check` de los workers pasan.

## Carpeta Atascos

`src/stalled-notices.mjs` reconoce `tipo:atasco` o `folder:stalled` tanto en avisos crudos como en el envoltorio existente de Inbox. Estos avisos quedan exclusivamente en Atascos, incluso resueltos, archivados o en papelera. Los subfiltros son pendientes, resueltos, archivados, papelera y todos. El componente reutiliza los estilos y el PATCH real de AvisosFlow para resolver, reabrir, leer y archivar; no añade ninguna acción de aprobación o ejecución.

## Inventario real de n8n

Inspección mediante Railway SSH al servicio Flow y exclusivamente GET de la API n8n. No se imprimieron variables ni credenciales. La API devolvió un workflow y no indicó más páginas.

| Workflow | Estado inicial | Nodos | Resultado observado |
| --- | --- | --- | --- |
| `BRtA0tzTgEWIWU00` · Publicaciones - Entradas desde Flow Console | Activo | 11 | Seis webhooks; una salida HTTP POST hacia el worker de Instagram |

Los seis disparadores son `n8n-nodes-base.webhook`, método POST y `authentication` ausente en la definición consultada. No se observaron cron, schedule ni nodos de correo. Los disparadores de YouTube, LinkedIn, TikTok, Pinterest y Blog conectaban a un normalizador de código y a la respuesta del webhook. La rama de Instagram era:

`Webhook Instagram → Recibir Instagram externo → Instagram - worker externo → Llamar worker Instagram → Responder a Flow Console`.

El nodo HTTP era `n8n-nodes-base.httpRequest`, método POST, con URL por expresión `workerUrl` y cabecera `authorization`. El nodo anterior aportaba URL del túnel ngrok y `workerToken`; no leía variables de entorno. No había credenciales n8n declaradas en los nodos. La revisión de los nodos de código no encontró términos de lease, HMAC, claim/commit ni verificador Flow. Esto acredita una ruta de despacho fuera del guard del servidor de Flow; no acredita el comportamiento final del worker externo.

### Corte de la ruta observada

Por instrucción expresa de bloqueo se desactivó **solo** `BRtA0tzTgEWIWU00` mediante `POST /api/v1/workflows/:id/deactivate`. Un GET posterior confirmó `active:false`, el mismo ID y 11 nodos. No se ejecutó ni activó workflow alguno y no se cambió su definición.

Antes de desactivar se guardó una copia estructural saneada con permisos `0600` en `work/outbound-readonly/n8n-definition-BRtA0tzTgEWIWU00.redacted.json` del workspace de trabajo. Se omitieron código y campos que podían contener claves; no es una exportación de secretos ni se incorporó al repositorio.

No se invocó el túnel o endpoint del worker. Una primera búsqueda por nombres en Flow y scratch no lo encontró; posteriormente la identificación de procesos localizó el **publicador principal de Flow** en `/Users/robertodiazvina/Proyectos/aparcados/productos-gumroad/dataimporter/automation/instagram-worker/src/server.mjs`, PID 46455. No es un sistema residual: el worker con sesión de navegador es el transporte principal que se conserva.

La inspección de su código confirmó que `POST /instagram/publish` aceptaba el bearer y llamaba directamente al actuador; `requireToken` incluso continuaba si no había token configurado. No comprobaba un lease Flow antes de «Compartir». Se identificó exactamente su LaunchAgent `com.flowconsole.instagram-worker`, con ese script y directorio de trabajo. Tras comprobar el SHA-256 del archivo en disco (`b6494d5000ae43657beed3d10aabb37679b9f719d1b4977ab3f431f197e58aff`) y el PID registrado en launchctl, se pausó **temporalmente** ese agente: `disabled`, no cargado y PID ausente. El script y el plist no se borraron. El túnel ngrok PID 32908 se dejó intacto; no se detuvieron otros procesos. No se acredita la ausencia de otras instancias externas.

### Adaptación del publicador principal

Se adapta el mismo sistema, sin sustituir el flujo existente: `src/server.mjs`, `src/instagram.mjs` y el módulo nuevo `src/flow-approval.mjs` dentro de ese worker. No se reactiva desde estas pruebas. La ruta exige `{jobId,jobHash}` y el bearer existente no vacío; Flow entrega el payload autoritativo, lease, payloadHash y hashes SHA-256/bytes de medios. Los textos y URLs que incluya n8n no son autoridad.

El archivo acreditado se descarga desde el almacenamiento de Flow, se comprueba y es exactamente el que se pasa al input de Instagram. No se redimensiona ni sustituye por otro archivo local. Antes del último clic se vuelve a hash el archivo y se lee el caption real del DOM, sin truncarlo ni modificar saltos, emojis o hashtags. Solo se normalizan CRLF/CR a LF. El editor queda bloqueado durante la comprobación y se vuelve a leer después del commit para detectar cambios; el bloqueo se restaura al acabar ese paso. El commit único recibe texto DOM, payloadHash y prueba de medios. Un error o respuesta incierta impide el clic.

Se comprueba que la imagen local preparada es cuadrada, se recogen las dimensiones visibles del preview cuando Instagram las expone y se rechazan recortes o transformaciones evidentes. **No se afirma igualdad píxel a píxel dentro de Instagram**: la plataforma puede recodificar la subida y no siempre expone un preview medible. La prueba exacta es sobre los bytes del archivo entregado al input y el texto final observado.

El worker anuncia `publicationJobProtocol:flow-browser-job-v1`, `authorizationProtocol:flow-approval-v1` y si la conexión de permisos está configurada. Usa únicamente `FLOW_CONSOLE_URL` y `FLOW_BROWSER_JOB_TOKEN` para el handshake; ese token no concede autorizaciones humanas. La respuesta aporta jobId/jobHash/approvalId/scopeHash sin secretos. Si falla el registro de un enlace ya confirmado se conserva el enlace y se distingue el fallo del reporte. Sin enlace real el resultado queda pendiente de comprobar. LinkedIn y TikTok por este worker permanecen bloqueados hasta una guardia equivalente.

Verificación local del worker: `node scripts/test-flow-approval.mjs`, `npm run check` y comprobación de sintaxis de Instagram/módulo pasan. Todas las respuestas de Flow y funciones de navegador son controladas; cero navegadores o publicaciones reales. La reactivación corresponde al paso final coordinado tras desplegar las guardias de Flow y verificar sus protocolos, sin lanzar ninguna publicación de prueba.

Actualización del 4 de diciembre: el destino incluye la cuenta. Health devuelve únicamente el ID numérico histórico único de `ds_user_id` y `loginRequired`, nunca una cookie de sesión. Flow congela esa identidad y la devuelve como `claim.accountId`. La cookie vigente del navegador debe coincidir antes de subir el archivo y antes/después del commit. Se preserva el login asistido si la sesión caducó pero existe una identidad histórica fiable; una cuenta distinta o ambigua queda bloqueada. La suite incluye cuenta equivocada con cero commits y cero clics.

Además se verificó la compatibilidad real de los módulos `createOutboundApproval` y `mountPublicationJobs` de Flow con el cliente del worker mediante HTTP exclusivamente localhost, DATA_DIRECTORY efímero y un clic falso. Pasan claim autoritativo, prueba de archivo, rechazo de cuenta distinta, texto DOM/commit único, reporte tardío tras caducidad y deduplicación del recibo. Script reproducible en scratch: `work/outbound-readonly/test-worker-flow-integration.mjs`. Ninguna cuenta, navegador o publicación real intervino en esa prueba.

## Loco Iván independiente

Proyecto local: `/Users/robertodiazvina/Proyectos/activos/loco-ivan`. Repositorio Git inicializado, sin remoto, sin despliegue y sin credenciales reales. El servicio está desactivado por defecto y solo expone su propia salud. El manifiesto de Railway está preparado para un proyecto y volumen independientes; no se creó ningún recurso cloud.

Su cliente remoto solo permite el literal `GET /health`. Rechaza otros métodos, rutas codificadas, parámetros, URLs alternativas y redirecciones. No acepta una ampliación de permisos desde el contrato o configuración. No recibe tokens de propietario o worker.

El contrato propio declara `probeOutboundAllowed:false`, `probeApprovalRequestsAllowed:false`, `outboundPolicy:forbidden` y `humanApprovalPolicy:never_request`. Publicar, correo, preparar salidas, autorizar, pedir aprobación, workflows y modelos quedan fuera del catálogo. Los siete casos pendientes se refieren exclusivamente a fixtures internas reversibles; **el protocolo no existe y no se implementa una facultad genérica para crearlo o escribir en Flow**. El resultado actual es `no_configurado`, con cero casos y cero mutaciones, aunque la consulta de salud responda 200.

La única escritura externa prevista es el ingreso explícito de informes, separado del cliente de comprobaciones y también desactivado: `POST /api/internal/audit/reports`, con credencial exclusiva `IVAN_REPORT_TOKEN`, sobre idempotente y hash canónico del contrato. No permite leer avisos o credenciales de otros procesos. El servicio mantiene cuotas y evidencia propias; no tiene acceso al estado de otros revisores.

Verificación: las siete pruebas locales de `npm test` pasan con funciones y servidor locales controlados. Comprueban estado apagado, rechazo de rutas y contratos más amplios, límite de respuesta, separación del token de informes, persistencia de cuotas, ausencia de mutaciones y estado honesto cuando faltan conexiones. No se usaron proveedores, modelos ni recursos de Flow reales.

### Frontera humana

La identidad de pruebas debe derivarse en Flow de una credencial autenticada y de su correlación persistida, no de un indicador enviado en el cuerpo. Si ese origen llega a una frontera de autorización humana, el servidor debe detenerla **antes de generar un diálogo o solicitud al propietario**, registrar `reach_human_approval_boundary` con `promptSuppressed:true` y producir un atasco no aprobable. El cliente actual de Iván no tiene ninguna ruta que permita provocar esa frontera. Este párrafo describe la obligación del contrato; las pruebas locales de Iván no acreditan por sí solas su implementación en todos los puntos de Flow.
