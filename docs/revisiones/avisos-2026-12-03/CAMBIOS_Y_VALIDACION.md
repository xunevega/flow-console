# Avisos: conservación, edición y acciones claras

3 de diciembre de 2026. Revisión incremental de la bandeja existente, sus dos fuentes y el lector de avisos compartido con Foros. Se mantienen las tres columnas y las conexiones existentes. La auditoría inicial y la validación visual están en esta carpeta.

## Problemas corregidos

1. **Identidad y alcance.** Compartir un workflow o palabras ya no agrupa conversaciones diferentes. Solo una conversación identificada permite agrupar sus versiones. Se puede consultar el historial relacionado y abrir una versión anterior. Guardar, atender, archivar o borrar afecta al aviso abierto, no a todas las conversaciones del flujo.
2. **Historial de n8n.** Las observaciones normalizadas se conservan en `notices.json`, junto a sus estados. No desaparecen al salir de las últimas 75 ejecuciones o al desactivar un workflow. El GET normal sincroniza; `?cache=only` devuelve lo conocido sin consultar n8n ni escribir. La bandeja puede mostrar ese historial mientras actualiza y distingue datos actuales de caché o fuente no disponible.
3. **Identidad estable.** Reordenar elementos de una ejecución no reasigna respuestas o estados a otro hilo. Los rastreadores y anclas no crean identidades nuevas; los parámetros semánticos y rutas SPA se conservan. Los borrados impiden reapariciones del mismo aviso.
4. **Datos anteriores sin identidad.** Un texto guardado sin una asociación demostrable se recupera aparte. No se aplica por semejanza a otra conversación. Los índices antiguos borrados sin origen se conservan de forma prudente y se informa de la incertidumbre. No se abre otro hilo silenciosamente cuando un enlace antiguo solicitado no se puede resolver.
5. **Editor y recuperación.** Flow y n8n tienen guardado visible, protección al salir y recuperación por aviso. Las respuestas de un guardado lento no borran ediciones posteriores. Los conflictos conservan la edición y permiten revisar la versión guardada. Un fallo de almacenamiento local se muestra; no se promete recuperación inexistente.
6. **Feedback real.** El texto se conserva antes del análisis. La corrección usa la versión de origen y la enviada, se registra por el circuito existente de Cerebro y devuelve un recibo. Se distingue cola, análisis terminado, análisis sin lecciones y fallo. El reintento analiza la versión guardada y no envía cambios nuevos inadvertidamente. Los recibos de otra versión no se reutilizan.
7. **Estados operativos.** Atendido, leído, archivo y papelera son acciones propias de la bandeja. «Marcar atendido» no afirma haber respondido en un foro. Hay restauración y borrado definitivo; este último no borra la conversación, artículo ni ejecución externa. Las capacidades de automatización se basan en el workflow disponible y permanecen desactivadas cuando se lee una fuente sin conexión.
8. **Lectura y navegación.** La búsqueda incluye el cuerpo completo y la respuesta corregida, sin exigir tildes. Las cuentas distinguen avisos, entradas y pendientes de leer. La vuelta de otra sección conserva filtro y selección. En móvil se puede volver a la lista; los enlaces inferiores no cubren la edición. Se corrigió el encogimiento que ocultaba los buzones de n8n.
9. **Español y contexto.** La traducción española se lee antes de editar el original del foro. Si queda anterior a la edición, se indica; no se regenera con un modelo sin una acción. Se retiraron de la bandeja el «karma editorial» calculado por palabras y la recomendación de promoción que aparecía incluso sin datos.

## Conservación y separación de funciones

- El estado operativo de n8n continúa en el volumen de Flow. No se sustituye por una base nueva ni se elimina el formato anterior de estados.
- Los avisos de Flow continúan en el documento de PostgreSQL del cerebro. Las mutaciones leen y modifican la versión actual, con control de concurrencia. La generación lenta trabaja fuera de la sección de guardado y después incorpora resultados sin pisar estados, respuestas o borrados posteriores.
- La tarea de recomendaciones se inicia únicamente en Cerebro; el ejecutor no programa otra búsqueda en paralelo.
- Antes de desplegar se verificó `/data` como volumen persistente. No existía `notices.json` en producción. La consulta real a n8n devolvía HTTP 200, cero avisos y un workflow; no se interpretó un error de proveedor como una bandeja vacía.
- Se conservó una copia privada del documento real de avisos: versión 42, 53 avisos y 49 respuestas. La copia está fuera del repositorio y tiene permisos `600`; no se publica con las capturas.

## Comprobaciones

- `npm run test:avisos`: agrupamiento/selección/búsqueda, estado y recuperación del editor, API HTTP real en aislamiento, caché y origen ausente, identidad por reordenación, borrados, conflictos, feedback y reintentos, concurrencia/CAS y generación fuera del guardado.
- `npm run test:publishing`: pasa íntegro con los consumidores actualizados al ID estable y a la versión de origen. Se conserva el primer guardado real de un borrador extraído del cuerpo.
- `scripts/test-brain-boundaries.mjs` y `scripts/test-feedback-integration.mjs`: límites del ejecutor y circuito existente de correcciones, con proveedores controlados.
- `npm run lint`, `npm run build`, comprobación sintáctica de los módulos y `git diff --check`.
- La prueba de historial incluye más de 300 avisos, fuentes fuera de ventana, n8n caído, escritura simultánea, borrado durante generación y guardados nuevos mientras termina un análisis anterior.

Las pruebas visuales utilizan datos y proveedores controlados. No publican comentarios, lanzan workflows reales, envían correos ni usan modelos de pago. Los límites de la interacción visual se detallan en su informe; estas pruebas no certifican la utilidad editorial de las oportunidades ni una respuesta publicada en un foro.
