# Calendario: trabajo realizado y tareas relacionadas

Se conserva la base de día, semana y mes. La ficha de cada tarea incorpora un diagrama de su trabajo y relaciones, como eligió el usuario.

## Comportamiento

- **Completar con trabajo existente:** una publicación confirmada o una tarea hecha puede completar una tarea prevista para otro día. Se conservan el ID y la fecha prevista; la realización tiene su propia fecha y fuente exacta. La misma acción está disponible desde la ficha del trabajo ya realizado: «Este trabajo completa otra tarea».
- **Lo hice yo:** registra una realización manual con fecha indicada por el usuario. La fecha prevista de una tarea antigua no se toma como prueba de cuándo se hizo.
- **Relacionar / depende de:** conserva vínculos entre IDs concretos, visibles desde ambas fichas. Las dependencias son informativas; no reprograman, publican ni completan tareas por sí solas. Se rechazan referencias a sí misma y ciclos de dependencia.
- **Reabrir:** conserva el historial y deja la tarea pendiente. No reactiva una publicación cancelada.
- **Envíos programados:** completar una tarea con envío pendiente exige cancelar expresamente esa programación exacta, que pasa a borrador conservando el contenido. Un envío en curso queda protegido. La publicación utilizada como prueba no se modifica.

Los registros de publicaciones realizadas muestran fecha y hora reales de Madrid y no reservan una hora de trabajo ficticia. Su fecha y estado son datos del hecho publicado, sin arrastre ni cambio de duración. Se conservan los títulos, notas y relaciones editados por el usuario. Los registros antiguos se reconocen por el ID exacto de publicación y una entrega confirmada; la primera carga no depende de que termine la reparación en segundo plano.

La ficha de una actividad muestra su recibo y la fecha real; no dibuja un «Plan» consigo misma. Solo las tareas previstas tienen fecha de planificación, también en el contexto de Cerebro.

## Legibilidad y edición

Los bloques aprovechan las columnas libres durante su intervalo. Cuando los solapamientos reales no caben, aparece un resumen que abre una lista con título, extracto, hora y estado de cada elemento. Se mantienen todas las identidades; un título o canal parecido no permite ocultar una publicación distinta.

La ficha conserva las tareas sin hora, protege borradores frente a actualizaciones y evita que una operación fallida revierta el estado de otra tarea. El guardado comprueba la versión leída. El calendario utiliza el historial resumido de publicaciones y deja el documento completo para abrir la pieza concreta.

## Conexión con Cerebro

Se reutiliza `calendar-tasks.json`, su bloqueo existente y la cola de feedback. Se envían las relaciones y pruebas de realización, además del evento `source_changed` que invalida el contexto del calendario. La lectura de Cerebro y la propuesta semanal distinguen planificación, realización y relaciones; una relación no acredita una publicación ni cierra otra tarea automáticamente.

## Validación

- `npm run lint`, `npm run build` y las pruebas de calendario: correctos. Permanece el aviso previo sobre tamaño de bundle.
- Pruebas HTTP con archivos y outbox reales aislados: finalización entre días, fuentes confirmadas, fechas desconocidas, reintentos, concurrencia, cancelación exacta, reapertura, protección de envíos y registros publicados, ocurrencias individuales e historial. Sin modelos ni publicaciones externas.
- Pruebas de Cerebro: las fechas previstas y reales y los vínculos llegan al contexto; `source_changed` refresca la fuente sin esperar a la caducidad de caché.
- Prueba del historial resumido: conserva los detalles y los datos grandes sin cargarlos en el calendario.
- El [recorrido visual](AUDITORIA_VISUAL.md) documenta el estado inicial. La [QA final](QA_FINAL.md) recoge las pruebas y capturas posteriores, incluido el pie de la ficha corregido en móvil.

La comprobación de salida compara las publicaciones y los identificadores de tareas con una copia privada previa, revisa los assets servidos y consulta desde Cerebro el snapshot real del calendario. Los datos y pruebas de producción se conservan fuera del repositorio con permisos privados.
