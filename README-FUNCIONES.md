# Flow Console: funciones

## Menu principal

```text
Flow Console
├─ Calendario
├─ Avisos
├─ Libreta
├─ Publicación
├─ Visibilidad
├─ Mi voz
└─ Estadísticas
```

La memoria y las recomendaciones pertenecen al servicio `flow-brain`. Las reglas,
los ejemplos, las correcciones y el catálogo del Mac se revisan en **Mi voz → Cerebro**.
«Añadir» y «Corregir» son herramientas internas heredadas, no pestañas del menú.
La newsletter se redacta y maqueta en **Publicación → Newsletter**.


## Calendario

- Ver publicaciones, tareas y señales por día.
- Pedir señales al cerebro al sincronizar. Si no hay o no responde, el calendario sigue y se ve.
- Crear tareas puntuales o repetitivas.
- Editar una tarea.
- Editar una serie completa.
- Borrar una tarea.
- Borrar una serie.
- Confirmar una publicación pendiente (no borra el post).
- Crear repeticiones semanales, cada 2 semanas, cada 3 semanas o mensuales.
- Usar hora local por defecto.
- Ver títulos en la vista mensual y puntos de actividad en el calendario pequeño.
- Abrir Publicaciones desde una programación.
- Abrir Avisos desde una señal.
- Abrir workflows de n8n desde una tarea.

### Libreta de notas

- Organizar notas independientes del calendario en cuadernos y etiquetas.
- Editar notas.
- Buscar, marcar favoritas y restaurar notas desde la papelera.
- Subir fotos en una nota.
- Editar Markdown con vista previa y abrir las imágenes en una galería ampliable.

## Avisos

- Revisar avisos y salidas de automatizaciones.
- Leer mensajes generados por n8n.
- Abrir enlaces o formularios.
- Archivar avisos.
- Mandar avisos a papelera.
- Restaurar avisos.
- Reintentar acciones cuando esté disponible.

## Herramienta interna: Añadir

- Enviar material de estilo al cerebro.
- Pegar texto, ideas o referencias.
- Subir texto, PDF o imagen de estilo (ChatGPT analiza la imagen si hay `OPENAI_API_KEY`; si no, se ve).
- Clasificar material por tipo.
- Valorar utilidad.
- Definir tags, temas y estilo.
- Confirmar ingesta. El cerebro lo guarda; Flow no es el cerebro.

## Herramienta interna: Corregir

- Revisar el estilo que el cerebro ya tiene.
- Subir o bajar peso.
- Renombrar un criterio.
- Quitar ruido.
- Retirar ingestas que no deban pesar.

## Publicaciones

- Preparar contenido para canales.
- Elegir destino. Si eliges un canal, se crea también la publicación programada.
- Editar texto de publicación.
- Añadir imagen o vídeo.
- Analizar la imagen con ChatGPT al abrirla. Si falta `OPENAI_API_KEY` o falla, se ve.
- Generar imagen IA con ChatGPT. Si falta `OPENAI_API_KEY` o la API no devuelve archivo, se ve. El archivo entra en la biblioteca.
- Guardar borrador local (no es el historial de posts).
- Programar publicación (fecha/hora + cron del servidor).
- Publicar o entregar a n8n / API del canal.
- Revisar diagnóstico antes de publicar.
- Ver historial reciente. No se borra. Si una pieza se aprendió o no, se ve.
- Recuperar el borrador local.
- Confirmar publicado cuando la entrega quedó pendiente. Si el cerebro no recibe el aprendizaje, se dice.
- Elegir un archivo de la biblioteca del destino.

### Destinos

- Instagram.
- YouTube.
- LinkedIn.
- TikTok.
- Pinterest.
- Blog.

### Generador de texto

- Generar captions listos para el canal.
- Adaptar texto por canal.
- Generar hashtags del estilo guardado y del texto.
- Usar el estilo del cerebro si aporta.
- Si el cerebro no escribe, generar con n8n o ChatGPT y decirlo.
- Analizar la imagen adjunta con ChatGPT antes de escribir. Si no hay visión, se dice.
- Mostrar si el cerebro escribió, si se envió instrucción a n8n, y si el uso se registró.
- Mandar resultado a Publicaciones.

## Estadísticas

- Registrar rendimiento mensual por canal.
- Guardar publicaciones.
- Guardar impresiones.
- Guardar interacciones.
- Guardar clics.
- Añadir canales.
- Importar datos de GA4.
- Importar datos de Search Console.
- Ver usuarios activos de GA4.
- Ver sesiones con interacción.
- Ver calendario anual de rendimiento.
- Ver gráficas de evolución.

### Campaign URL Builder

- Crear URLs con UTMs para GA4.
- Definir nombre de campaña.
- Definir URL base.
- Definir source.
- Definir medium.
- Definir campaign.
- Definir content.
- Definir term.
- Generar URL.
- Guardar campaña.
- Copiar URL.
- Recuperar campaña guardada.
- Copiar campaña guardada.
- Borrar campaña guardada.

## Automatizaciones

No hay ítem de menú. Se abren desde Calendario cuando una tarea lo pide.

- Ver workflows de n8n.
- Ver grupos de workflows.
- Crear grupos.
- Editar grupos.
- Asignar workflows a grupos.
- Ver detalle de workflow.
- Ver ejecuciones.
- Revisar errores.
- Refrescar estado.
- Lanzar workflows permitidos.

## Botones globales

- Atrás: vuelve a la pantalla anterior.
- Sync: recarga la vista actual.
- Salir: cierra la sesión.

## Resumen rápido

```text
Calendario = agenda y notas
Avisos = entradas del sistema
Añadir = estilo nuevo al cerebro
Corregir = ajustar el estilo ya aprendido
Publicaciones = crear, programar y publicar
Estadísticas = rendimiento, GA4, Search Console y UTMs
```


### Recorrido de publicación

Los destinos de publicación se preparan en tres pasos: Contenido, Imagen/Vídeo y Revisar y publicar. El generador es una ayuda opcional; al usar una variante se aplica al editor y se recoge la ayuda. La imagen de material para redactar es una referencia, distinta del archivo final. Biblioteca, análisis visual, programación e historial quedan plegados. La acción de entrega permanece visible en el paso final.

El editor de imágenes permite formato, mostrar completa o recortar, zoom, posición, giro, brillo y contraste. Aplicar guarda un archivo nuevo y cambia el archivo final; el original se conserva. Funciona con archivos subidos y biblioteca local. Instagram publica por el flujo de n8n y su publicador de navegador con sesión guardada, sin exigir un token de Meta. El Mac y su túnel deben estar activos. Al publicar se abre Chrome visible con Instagram; si necesita iniciar sesión, espera hasta cinco minutos a que el usuario entre allí y continúa automáticamente. No se leen contraseñas. La espera de Flow y n8n cubre ese paso. Flow comprueba la disponibilidad del publicador y conserva los estados pendientes hasta que este confirme el envío. El script de activar flujos conserva la configuración del publicador existente si no recibe credenciales nuevas. El historial permite eliminar cada entrada; las pendientes cancelan su programación y retiran solo la tarea enlazada. Lo ya publicado en la red se conserva. Ningún cambio de paso publica.

Pruebas aisladas: `node scripts/test-publication-media.mjs` y `node scripts/test-instagram-connection.mjs` (API simulada, sin envíos externos).

Las entregas pendientes incluyen «Editar y retomar»: recupera texto, HTML, imagen y opciones. Retomar una programada la convierte en borrador y retira su tarea exacta para impedir un envío durante la edición. Guardar cambios, reprogramar o publicar reutiliza el mismo identificador. Las confirmadas y los envíos en curso no se pueden retomar. «Descargar imagen» solo obtiene el archivo y no reabre la edición.

En el paso Contenido se reutiliza el generador de Cerebro, con sus hashtags visibles. El editor pide hashtags al mismo `/api/generator` y permite añadirlos sin repetir los existentes. El feedback del editor usa `/api/generator/feedback` con la versión recibida, la versión corregida, el canal y una explicación opcional. Se envía al pulsar el botón; no se aprende por cada tecla. No se crean servicios nuevos ni se guarda aprendizaje en Flow.

La confirmación del publicador reconoce la navegación a un enlace nuevo `/p/` o `/reel/` después de Compartir, además del aviso de éxito. Devuelve ese enlace y lo conserva en su registro de duplicados. Flow borra el aviso de espera al recibir un error. La confirmación manual existente admite el enlace del post para reconciliar una entrega ya publicada sin reenviarla.

Tras una publicación confirmada se conserva la entrada del historial y se vacía el formulario: texto, formato, imagen, hashtags, feedback, fecha y campos del generador. «Nueva publicación» hace la misma limpieza desde cualquier paso. Los envíos pendientes no se limpian automáticamente. Solo se elimina el borrador local que coincide con lo publicado; otros borradores se conservan.
