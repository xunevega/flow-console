# Publicación y próximo número de Newsletter

Implementación del 3 de diciembre de 2026. Se conserva el publicador existente, incluido el recorrido de Instagram por n8n y el navegador del Mac, su editor de imagen y la maquetación de Newsletter.

## Publicación

1. El historial ya no se recorta al guardar ni se limita a las primeras 50 entregas. La biblioteca mantiene sus filtros y paginación.
2. Un destino explícito desconocido se rechaza; no se sustituye por Instagram. El editor conserva el contenido y muestra el destino no disponible.
3. El cierre precargado de suscripción no cuenta como contenido publicable. Al cambiar de destino, una plantilla vacía se limpia; reutilizar contenido real requiere una decisión explícita y avisa de que no se adapta automáticamente.
4. La revisión de blog y artículos de LinkedIn usa el título, cuerpo y metadatos preparados por las funciones de entrega. Los modos tienen estado accesible; el editor enriquecido tiene nombre.
5. Se compacta únicamente el archivo vacío. Se mantienen los controles existentes de imagen, se nombran correctamente las bibliotecas de vídeo y se añade regreso desde Foros a Destinos.

## Newsletter acumulativa

Cerebro mantiene `newsletter-weekly.json` en PostgreSQL: fuentes, entregas, procedencia, identidad, fechas conocidas, versiones y consumo por edición. Flow conserva el número operativo, los suscriptores y el envío por Brevo. Los contactos y sus tokens no se exportan al documento editorial.

Las confirmaciones normales, del robot, programadas y manuales alimentan el acumulador mediante la cola existente. El blog clásico también emite su confirmación. La reconciliación recupera publicaciones del historial, artículos y números enviados, para cubrir reintentos o eventos pendientes. El primer número recoge el historial confirmado disponible; después se usa el último envío. No se crea otra edición porque cambie la semana si la anterior sigue abierta.

Solo se incorpora material confirmado. Los borradores, programados, fallidos y contenidos privados no se presentan como publicaciones hechas. Las fechas desconocidas se conservan como tales: son admisibles en el primer número, pero requieren revisión si no permiten establecer qué ocurrió desde un envío anterior. La lista del blog se completa leyendo cada artículo; los fallos de lectura se indican como cobertura parcial.

Consultar Newsletter prepara un bosquejo estable con texto, imágenes y enlaces aportados, sin pedir redacción a una IA. En la primera preparación se da espacio primero al material de fecha más reciente; las fechas desconocidas se conservan como tales. Se deduplican identidades y URLs exactas, conservando parámetros significativos y las entregas por canal. Las adaptaciones con un `sourcePieceId` común conservan su atribución. No se deduplica por títulos parecidos ni se inventa una fecha para incluir material.

Si el bosquejo sigue intacto, se añade material nuevo. Después de corregirlo, las novedades quedan pendientes de incorporación. Las revisiones descartadas conservan el texto ya incluido; quitar una imagen o un botón no excluye todo el contenido de su fuente. Los cambios de fecha de consulta no crean falsas versiones editoriales.

«Ampliar o mejorar con Cerebro» guarda antes la edición y devuelve una propuesta separada, con vista previa y aplicación explícita. Los controles de versión impiden reemplazar una edición que cambió durante la consulta. La recuperación local incompatible queda como copia para combinar, sin pisar incorporaciones nuevas. Borrar el número impide que reaparezca al consultar; recrearlo requiere una acción expresa.

Los límites existentes de 80 bloques y 20.000 caracteres no se aplican recortando en silencio: el material que no cabe queda pendiente con su motivo. La ampliación sigue siendo un borrador: requiere revisar hechos, tono, extensión y enlaces antes del envío.

Enviar y mandar una prueba siguen siendo acciones manuales. La prueba no consume fuentes. Un envío real se guarda antes del feedback y solo consume las fuentes incluidas; el resto pasa al siguiente número. Un intento de resultado incierto bloquea el reenvío accidental; puede desbloquearse tras confirmación explícita de haber comprobado en Brevo que no se envió. Desbloquear no envía nada.

## Evidencia y límites

La [auditoría visual](AUDITORIA_VISUAL.md) recoge las pantallas anteriores y sus problemas. Las capturas posteriores y la [QA de implementación](QA_IMPLEMENTACION.md) distinguen el recorrido corregido. Se usa el servidor real con datos temporales y proveedores interceptados: no se publican posts, comentarios ni correos reales en esas pruebas.

`test:publishing` cubre historial completo con más de 200 registros, destinos desconocidos, plantilla vacía, metadatos reales, medios, acumulación, deduplicación, concurrencia, propuestas, exclusiones, borrado/recreación, recibos, envío simulado y ausencia de métricas frente a cero. También pasan las suites de Cerebro, feedback, Visibilidad y plantilla, lint y build.

El detalle de comprobación en producción se conserva aparte. Una publicación confirmada acredita entrega, no alcance ni interés. La calidad de una ampliación del modelo y su representación en cada cliente de correo requieren revisión humana; las pruebas con respuestas controladas no garantizan calidad editorial.
