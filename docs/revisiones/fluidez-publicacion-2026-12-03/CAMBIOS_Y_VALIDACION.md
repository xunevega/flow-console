# Publicación: menos esperas y un resultado comprensible

3 de diciembre de 2026. Cambios incrementales sobre el recorrido existente de tres pasos. Se mantienen los editores, los destinos configurados, el encuadre de Instagram y la entrega Flow → n8n → navegador del Mac.

## Preparar y revisar

- Los destinos, el historial y el estado de conexión cargan por separado y muestran errores recuperables. Una conexión lenta no retiene las otras dos lecturas.
- La lectura inicial del historial utiliza una proyección ligera. Conserva el texto completo para buscar; el HTML, archivos incrustados y demás campos completos se recuperan al abrir o retomar la pieza. No se convierte ni recorta el registro guardado.
- La reparación del calendario sale del camino de respuesta de la lista, se agrupa y evita reescribir tareas que no han cambiado.
- Las comprobaciones de conexión independientes comienzan en paralelo. Se comparten comprobaciones en curso y resultados con fecha durante 5 segundos si funcionan y 2 segundos si fallan.
- El diagnóstico se hace al revisar, sin repetirlo mientras se escribe. El botón indica que está comprobando; los requisitos que bloquean y los errores se muestran también cerca de la acción final.
- Cabecera y pie más compactos, con destinos y nueva publicación en la cabecera y avance/guardado en el pie. La recuperación anterior queda plegada en el hub.
- LinkedIn y blog permiten revisión directa cuando no hay imagen. Añadir imagen sigue disponible y se identifica como opcional.
- Pinterest muestra el enlace de destino en la revisión y conserva ese enlace al reutilizar un pin.
- La biblioteca multimedia permite seguir viendo archivos después de los primeros doce.
- YouTube abre la autorización en otra pestaña. No se realiza ninguna autorización en esta validación.

## Publicar y continuar

- Una publicación confirmada termina en una pantalla de resultado con enlace, historial y nueva publicación. No vuelve a diagnosticar el formulario que acaba de limpiarse.
- Una entrega recibida sin confirmación tiene un resultado distinto y permite consultar el registro actualizado mediante GET, sin otra orden de envío. No se interpreta esa consulta como una comprobación independiente de la red social.
- Las nuevas piezas no heredan texto, imagen o hashtags anteriores. Una comunidad manual mantiene su destino cuando se empieza otra pieza desde su resultado.
- La confirmación manual exige declaración expresa del usuario. La biblioteca conserva publicaciones distintas que usan parámetros de URL para su identidad; solo se agrupan enlaces equivalentes de la misma publicación.
- Cambiar modo de LinkedIn/TikTok marca el trabajo como pendiente. Abrir otro artículo protege las correcciones y las respuestas de guardado no borran ediciones posteriores.
- Actualizar un artículo existente del blog usa el circuito de feedback ya disponible, con la versión enviada capturada antes del guardado. Un fallo del feedback no convierte una actualización correcta en un fallo del artículo.

## Pruebas

- `npm run lint` y `npm run build`.
- `test:publishing`: biblioteca, lista/detalle, historial, campos de los proveedores, medios, newsletter acumulativa y estadísticas de newsletter. Las pruebas nuevas de biblioteca y lista quedan incluidas en este comando.
- `test:feedback`: evidencia, recepción, reintento, persistencia y utilización posterior de correcciones, con proveedores controlados.
- `test-instagram-connection`: entrega mediante n8n/navegador, sin sustituirla por Meta API.
- Fixture de 33 registros: respuesta completa 8.432.957 bytes; resumen 51.532 bytes, una reducción del 99,39 %. Se comprueba identidad y conservación íntegra de HTML, imágenes y opciones al recuperar detalle/retomar.
- La prueba de lista retiene una reparación de calendario para comprobar que la respuesta no la espera, y verifica que lecturas repetidas no vuelven a escribir tareas idénticas. Comprueba también inicio paralelo de conexiones, reutilización breve y diagnóstico de HTML de más de 2 MB.

Las capturas y recorridos antes/después están en los informes de esta carpeta. Las entregas finales se ejercitan con respuestas de proveedores simuladas. Esta revisión no publica piezas ficticias en cuentas reales ni envía una newsletter; no acredita una comparación nueva con el formato final en Instagram ni una subida real de vídeo.
