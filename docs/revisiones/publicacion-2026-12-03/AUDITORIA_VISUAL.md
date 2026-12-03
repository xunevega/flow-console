# Publicación y Newsletter: auditoría visual

3 de diciembre de 2026. **La base existente permite recuperar y revisar material, pero la entrada mezcla crear, reutilizar y continuar. Newsletter todavía se presenta como una redacción manual a partir de artículos, no como una edición que reúne lo publicado.** La mejora debe conservar el editor de imagen de Instagram, la biblioteca y la maquetación por bloques.

## Alcance y límites

Producción mostró una pantalla de contraseña (`00`). No se inició sesión ni se modificó producción. Se revisó el `dist` actual de la aplicación existente con `server.mjs` real en una copia aislada, datos ficticios y conexiones externas bloqueadas/interceptadas. La falta de conexión de Instagram, Pinterest, YouTube o Brevo en estas capturas corresponde a esa fixture; **no demuestra desconexión de las cuentas de producción**. No se pulsó Publicar, Enviar, Generar, Aplicar imagen, Guardar ni Borrar. Seleccionar pantallas o cargar un borrador puede crear recuperación local o preparar automáticamente la imagen en esta copia; no se guardaron publicaciones reales.

Capturas de escritorio a la ventana disponible (1512 × 705). Se guardó y abrió cada imagen aceptada. Son capturas del área visible, no composiciones reconstruidas ni una certificación de accesibilidad. No se probó lector de pantalla, teclado completo, móvil, envío real, formato final de Instagram ni entrega de correo.

## Recorrido observado

| Paso | Estado | Evidencia actual |
|---|---|---|
| 1. Entrar a Publicación y elegir destino | Utilizable; lista larga y biblioteca separada | `01-hub-publicacion.jpg` |
| 2. Instagram nuevo: texto, imagen y revisión | Tres pasos claros; vacío de imagen demasiado alto y mensajes técnicos | `02`, `03`, `04` |
| 3. Newsletter: elegir un correo existente | Lista buscable y estados claros; crear y generar dominan antes del editor | `05`, `06` |
| 4. Newsletter: maquetar y previsualizar | Base funcional que conviene preservar; bloques y plantilla de envío visibles | `07`, `08` |
| 5. Newsletter: consultar enviado | Solo lectura claramente indicada | `09` |
| 6. LinkedIn: publicación y artículo | Modos accesibles visualmente; cierre precargado y estado dirty aparecen sin escribir | `10`, `11`, `12` |
| 7. Pinterest: datos del pin | Tiene título y enlace; conserva el texto del destino anterior sin explicarlo | `13` |
| 8. YouTube: texto, vídeo y requisitos | Flujo reconocible y autorización cercana; vocabulario de imagen en paso de vídeo | `14`, `15`, `16` |
| 9. TikTok: dejar listo o intentar publicar | Distinción visible y explicación útil; modo seleccionado no expuesto como pressed | `17` |
| 10. Blog: metadatos y revisión | Metadatos presentes, pero revisión marca OK con título vacío y texto heredado | `18`, `19` |
| 11. Foros y reputación | Vacío comprensible en fixture; falta regreso local a destinos | `20-foros-y-reputacion.jpg` |
| 12. Biblioteca e Instagram recuperado | Selección con vista previa y recuperación útiles; controles de imagen existentes | `21`, `22`, `23`, `24` |

## Hallazgos para cambios incrementales

1. **P1 · Newsletter no muestra la próxima edición alimentada por publicaciones.** La entrada ofrece «Nuevo correo en blanco» y «Escribir un número»; explica artículos recientes y notas, sin publicaciones confirmadas, procedencia, periodo o estado de incorporación (`05`). Añadir una edición en preparación con material publicado identificable y revisión posterior, preservando los bloques. No presentar borradores, programados o entregas fallidas como publicaciones hechas.
2. **P1 · Cambiar destino arrastra texto sin explicar la intención.** Tras abrir LinkedIn, su cierre promocional apareció en Pinterest, YouTube, TikTok y Blog (`10`, `13`, `14`, `17`, `18`). Distinguir nueva pieza de reutilización o advertir qué contenido se conserva y qué debe adaptarse. Abrir LinkedIn ya introduce texto y un estado «Cambios sin guardar», aun sin escribir.
3. **P1 · La revisión del blog no acredita que el artículo esté preparado.** Con título, resumen y entradilla vacíos, la revisión muestra «Blog OK» y habilita «PUBLICAR EN BLOG» para el cierre heredado (`18`, `19`). Mostrar título final y metadatos; validar los campos necesarios o explicar los valores derivados. No se pulsó publicar y no se presume la respuesta del servidor.
4. **P1 · El modo artículo de LinkedIn permite revisar solo el cierre promocional como artículo.** Al cambiar de modo sin añadir contenido, el diagnóstico indica que el título será la primera línea y habilita «PUBLICAR ARTÍCULO» (`12`). Hacer visible el título resultante y distinguir contenido propio del cierre de suscripción antes de entregar.
5. **P2 · Newsletter mantiene demasiado contexto de creación delante del trabajo elegido.** Con un correo seleccionado permanecen el planificador, el aviso de conexión, crear, generar y la lista antes del editor (`06`, `07`). Plegar los controles secundarios o compactarlos al entrar a una edición; mantener asunto, estado y edición próximos. La maquetación de `08` es aprovechable y no necesita reemplazo.
6. **P2 · La zona vacía de archivo domina el viewport.** En imagen de Instagram y vídeo de YouTube, la zona de arrastre ocupa casi toda la pantalla y los botones indicados «debajo» quedan fuera del área visible (`03`, `15`). Compactar únicamente el estado vacío y acercar el selector. Conservar el editor de imagen: formato, ajuste, zoom y cancelación ya están disponibles (`23`).
7. **P2 · Los estados sin conexión hablan en variables o comandos.** Instagram muestra `PUBLICATION_EXTERNAL_WORKER_URL`; Pinterest pide variables en Railway; Newsletter remite a `poner-clave.command` (`02`, `05`, `13`). Explicar el problema y la acción disponible al usuario. YouTube ofrece un patrón mejor con «Autorizar YouTube» junto al diagnóstico (`16`). En Newsletter se ven botones de prueba/envío habilitados pese al aviso de Brevo; se observó su estado, no se intentó el envío.
8. **P2 · Foros carece de salida local.** No aparece «Volver a destinos»; volver a pulsar PUBLICACIÓN mantiene Foros y ATRÁS conduce al calendario. Se necesitó recargar para volver al hub (`20`). Añadir el mismo regreso ya usado en Newsletter y biblioteca.
9. **P2 · Ajustar nombres y estados accesibles compartidos.** El rich-text del artículo y del blog aparece como textbox sin nombre accesible; se comprobó `aria-label`, `aria-labelledby` y `title` ausentes en el primero (`11`). Los modos LinkedIn/TikTok se distinguen por color, sin `aria-pressed` (`10`, `17`). El botón `:)` no explica que abre emojis y la biblioteca del paso Vídeo se llama «Elegir otra imagen» (`15`). Añadir nombres y estado, sin cambiar las interacciones.

## Lo que funciona y conviene conservar

- La biblioteca ofrece filtros, títulos legibles, estado, fechas, selección y vista previa antes de abrir el editor (`21`). Agrupa registros de una misma publicación.
- Los pasos Contenido → Imagen/Vídeo → Revisión y los botones de editar desde revisión permiten orientarse (`02`–`04`, `14`–`16`).
- Instagram recupera texto e imagen, ofrece edición cancelable y explica «Mostrar completa» con márgenes (`22`–`24`). Esta auditoría no confirma la equivalencia final con Instagram.
- Newsletter tiene bloques reordenables, estilos, vista de escritura/dividida/previa, asunto y preencabezado. La edición enviada es solo lectura (`08`, `09`).

## Capturas principales

![Entrada de Newsletter](05-newsletter-entrada.jpg)

![Editor de bloques y vista previa](08-newsletter-bloques-y-preview.jpg)

![Revisión del blog con título vacío](19-blog-revision.jpg)

![Editor de imagen existente que se debe preservar](23-instagram-editor-imagen.jpg)

El resto de capturas numeradas está en esta misma carpeta. El siguiente paso es conectar la edición acumulada con lo realmente publicado y corregir los bloqueos de orientación sin rehacer Instagram.
