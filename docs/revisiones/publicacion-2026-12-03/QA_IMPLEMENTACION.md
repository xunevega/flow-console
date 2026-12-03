# Publicación y newsletter: comprobación de los cambios

3 de diciembre de 2026. La edición acumulada y las correcciones de orientación se comprobaron en la aplicación existente, con el servidor real y datos aislados. Este documento complementa la auditoría previa; sus capturas iniciales no representan el estado corregido.

## Entorno y límites

- Servidor real `server.mjs`, puerto local 14418, con un `DATA_DIRECTORY` temporal. Se conservaron las revisiones de la misma fixture durante los reinicios.
- Preload de red: fuentes y respuesta de redacción controladas; las demás conexiones externas están bloqueadas. Sin clave de Brevo. No hubo publicaciones, pruebas de correo ni envíos a suscriptores. Las ampliaciones y el análisis de correcciones utilizaron respuestas locales, sin consumo de un modelo real.
- Se usó el `dist` de la aplicación existente y CUA en Chrome, después de comprobar que IAB no estaba disponible. Las capturas son del área visible de escritorio (1512 × 705), guardadas e inspeccionadas. No se realizó una certificación de accesibilidad ni una prueba móvil en esta revisión.
- La ausencia de conexiones en la fixture no indica el estado de las cuentas de producción. La equivalencia de imagen con Instagram y la entrega real de un correo quedan fuera de esta prueba.

## Newsletter acumulada

| Comprobación | Resultado observado | Evidencia |
|---|---|---|
| Entrar a Newsletter | Selecciona el próximo número y muestra el material confirmado; otros correos y creación quedan como opciones secundarias. | `25-newsletter-acumulada-inicial.jpg`, `35-newsletter-edicion-final.jpg` |
| Corregir y guardar | Asunto, preencabezado y bloque de título guardados; el análisis devolvió un recibo de una lección, visible sin confundir guardado y aprendizaje. | API de la fixture y editor recargado |
| Nueva publicación después de una corrección | Aparece pendiente de revisar. La edición corregida permanece intacta. | DOM y respuestas de `/api/newsletter` |
| Incorporar una fuente nueva | Añadió tres bloques a los seis existentes; se preservó el título corregido. | POST `/fuentes` 200; nueve bloques en el número |
| Excluir otra fuente nueva | Quedó excluida y no añadió bloques. | POST `/fuentes` 200 y ledger del número |
| Descartar actualización de una fuente incorporada | Mantiene la fuente incorporada y su versión anterior; el cuerpo no se elimina. El aviso distingue actualización descartada de fuente excluida. | DOM final y ledger; consulta repetida sin nuevos pendientes |
| Pedir ampliación con cambios pendientes | Guardó primero. La propuesta apareció aparte, con su vista previa y el correo actual sin sustituir. | `27-newsletter-propuesta-sin-aplicar.jpg` |
| Aplicar propuesta | Aplicación expresa; el correo pasó a diez bloques y mantuvo la edición corregida. | Respuesta de aplicación y `28-newsletter-aplicada-recargada.jpg` |
| Recargar | Conservó asunto, preencabezado, diez bloques y estado Guardado. Una copia local de otra revisión se conserva aparte. | `28`, `30-newsletter-copia-local-y-servidor.jpg` |
| Guardado simultáneo con versión distinta | Se provocó un 409 real cambiando únicamente el archivo temporal de la fixture. El texto local no se sobrescribió y Guardar quedó bloqueado hasta revisar la versión nueva. | DOM del conflicto y respuesta PATCH 409 |
| Cargar la versión actualizada tras 409 | Cargó la versión del servidor y mantuvo el texto anterior en una copia local de solo lectura, con acción de copiar. | `30-newsletter-copia-local-y-servidor.jpg` |
| Resolver el aviso de 409 | Con el bundle final, la carga sustituye el error por el estado «Versión actualizada cargada. Tu texto anterior se conserva en la copia local.» | DOM y `37-newsletter-conflicto-resuelto.jpg` |
| Actualizar lo publicado | No pidió redacción a la IA ni reemplazó el correo corregido. Una segunda consulta mantuvo las decisiones tomadas. | Estado visible y GET/POST de la fixture |
| Brevo ausente | Prueba y envío deshabilitados; editar, maquetar y guardar siguen disponibles. | DOM y `35-newsletter-edicion-final.jpg` |

La captura `26-newsletter-fuentes-decididas.jpg` corresponde a una comprobación intermedia anterior al arreglo del hash de fuentes: no acredita la incorporación final. La captura `29-newsletter-conflicto-conserva-local.jpg` quedó desplazada hacia el pie del editor; la evidencia del conflicto es su DOM y la respuesta 409, no la zona fotografiada. Al reiniciar con la normalización final de fuentes, la fixture heredada mostró actualizaciones pendientes una vez; se revisaron y la consulta posterior no las recreó.

## Publicación: comprobaciones comunes

| Comprobación | Resultado observado | Evidencia |
|---|---|---|
| LinkedIn con solo el cierre de newsletter | Nueva publicación sin falso estado de edición; la revisión explica que falta contenido y bloquea Publicar. | `31-linkedin-cierre-solo-bloqueado.jpg` |
| Instagram sin imagen | Zona vacía compacta y selector de archivo visible junto a las acciones existentes. No se rehízo ni se aplicó una imagen. | `32-instagram-imagen-vacia-compacta.jpg` |
| Cambio de destino con contenido | Muestra confirmación de reutilización y explica que texto y archivo se trasladan sin adaptación automática. Se confirmó únicamente con texto ficticio. | Diálogo nativo y DOM del nuevo destino |
| Foros | El botón local vuelve a los destinos de Publicación. | DOM y recorrido de vuelta al hub |
| YouTube, paso Vídeo | Biblioteca nombrada «Elegir otro vídeo de la biblioteca». | DOM del paso de vídeo |
| Blog, revisión | Muestra título, resumen y entradilla introducidos, además del contenido. | DOM; `33-blog-revision-con-metadatos.jpg` muestra la zona inferior, no todos los metadatos |
| LinkedIn, artículo | La revisión hace visible el título derivado de la primera línea. | `34-linkedin-articulo-revision-titulo.jpg` |
| Borrador de un destino retirado | Se añadió únicamente a la fixture un borrador `targetId: canal-retirado`; abrirlo desde biblioteca conserva el canal original, muestra que no está disponible y bloquea la acción final. No se convierte en Instagram. | DOM y `36-destino-retirado-no-instagram.jpg` |

## Validación de código y pruebas no realizadas aquí

`npx eslint src/Newsletter.jsx` y `git diff --check` pasaron para los archivos de esta implementación. Los bloques, la plantilla de vista previa y los controles existentes de maquetación se reutilizan. Esta prueba visual no pulsó Publicar, Enviar, Mandarme una prueba ni confirmó un desbloqueo de envío incierto.

La alerta de fallo real de consulta de Brevo y el desbloqueo explícito de un envío incierto se revisaron en código, sin llamadas reales a Brevo. No se declara verificación manual completa de esos estados.

La recuperación local depende de este navegador. El guardado del servidor y el control `baseHash`/versión protegen la edición compartida; una copia local no sustituye una copia de seguridad del servidor.
