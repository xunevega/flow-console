# Calendario — auditoría visual inicial

Referencia: HEAD `fd509e2`. Se revisó la interfaz existente con un directorio de datos nuevo y el servidor real en 14418. Los proveedores externos están bloqueados; no se ejecutaron modelos, publicaciones ni workflows. El IAB no estuvo disponible y se utilizó Chrome. Las capturas son de esta revisión y se guardaron y abrieron antes de aceptarlas.

## Recorrido

| Paso | Estado y evidencia |
| --- | --- |
| 1. Abrir la semana del 30 de noviembre al 6 de diciembre | La cuadrícula por horas y el selector de día funcionan. Cinco publicaciones completadas el martes a las 10:00 se muestran como cinco bloques simultáneos de 23,23 px de ancho y 58 px de alto. No se pueden distinguir por el texto visible. Dos tareas manuales del jueves también se solapan. [Semana](antes-01-semana.jpg). |
| 2. Seleccionar el martes y pasar a Día | Las cinco publicaciones ocupan cinco columnas de la misma franja. Hay más espacio, pero los títulos son captions extensos y se truncan con el mismo comienzo. [Día](antes-02-dia-publicaciones.jpg). |
| 3. Abrir una publicación completada | Se abre «Editar tarea». Su título contiene el texto completo de la publicación en un campo de una línea. Aparecen fecha, hora, duración, destino y estado «Hecho», pero el diálogo no incluye un resumen legible de la publicación, enlace a su entrega ni trabajo relacionado. [Ficha de publicación completada](antes-03-ficha-publicacion-completada.jpg). |
| 4. Abrir la previsión del miércoles | Se abre el mismo formulario de edición, con estado pendiente. La descripción de prueba dice que corresponde a una pieza publicada el martes; no existe una relación visible y navegable con esa entrega. [Previsión](antes-04-ficha-prevision-relacionada.jpg). |

## Hallazgos

1. **P1 — Cinco bloques estrechos no permiten elegir con claridad.** El reparto de carriles conserva las cinco entregas, pero convierte sus textos en fragmentos casi idénticos. Conviene conservar las entregas individuales y ofrecer una entrada compacta para revisarlas, sin borrar ni fusionar publicaciones distintas. Pasos 1–2.
2. **P1 — La publicación completa se utiliza como título de agenda.** Un caption largo resulta difícil de reconocer en semana, en día y en el campo de título de una línea. Una etiqueta breve y una ficha con el contenido completo reducirían la necesidad de abrir varios elementos para identificarlos. Pasos 1–3.
3. **P2 — Se entra directamente a editar para consultar algo ya hecho.** La ficha visible de una publicación completada presenta la reserva horaria y el estado de una tarea. No explica ahí la entrega confirmada ni permite seguir su enlace. También quedan expuestos los controles de cambiar duración en sus bloques. Paso 3.
4. **P1 — El trabajo relacionado entre días no es visible.** Las entregas del martes y la previsión del miércoles se consultan como registros independientes. Hace falta un vínculo explícito y una forma de resolver la previsión cuando corresponda, con el alcance claro de lo que se marca hecho. Paso 4.

## Datos y límites

La fixture contiene cinco entregas distintas con cinco URLs ficticias; no son duplicados del mismo registro. Comparten una pieza de contenido para probar la relación de trabajo. La primera previsión del miércoles es para LinkedIn y las entregas del martes son de Instagram: compartir pieza no demuestra por sí solo que la adaptación a otro canal ya esté completada. Este caso sirve también para evitar completar trabajo distinto por una coincidencia de texto.

No se modificaron los formularios ni se guardaron cambios durante esta captura inicial. Los botones de semana, día y selección de tarea se comprobaron en la UI; la prueba no acredita sincronización con Google Calendar ni funcionamiento de proveedores externos. La accesibilidad completa y las interacciones nuevas se comprobarán, cuando estén implementadas, en un informe posterior.
