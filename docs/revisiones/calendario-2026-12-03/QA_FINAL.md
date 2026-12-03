# Calendario — verificación final

La agrupación de solapamientos, las relaciones y la finalización con una fuente concreta funcionan en los recorridos comprobados. El trabajo realizado el martes puede completar explícitamente una previsión de otro día, conservando ambas fechas y la evidencia. No se completa nada por similitud de título, canal o pieza compartida.

## Entorno y versiones

Se utilizó el servidor real con el mismo directorio temporal nuevo de la auditoría inicial, sin datos de Radar ni cuentas reales. Todos los accesos externos estaban bloqueados. IAB no disponible; pruebas mediante Chrome. Las capturas son nuevas, guardadas y abiertas antes de aceptarlas.

- `app-hKbSQDHB.js`: primera comprobación de lista y confirmación de cancelación.
- `app-ncSXW-4-.js`: actividad histórica, flujo desde el trabajo realizado, persistencia, relaciones, edición y fecha explícita.
- `app-CeCBtIEQ.js`: extractos del grupo, eliminación de relación y primer control móvil.
- **Final:** `app-DeQ2lft5.js`, `template-BIObli8a.css`: botones del formulario móvil sin desbordamiento.

Las dos colas ficticias estaban inicialmente fechadas en pasado y el arranque legacy intentó ejecutarlas contra el mock local, que las rechazó. Para aislar la cancelación, se movieron únicamente esas colas y sus dos tareas al **9 y 10 de diciembre**, con autorización del responsable de la integración. La evidencia publicada del martes 1 no cambió. Por ello, las capturas iniciales muestran el plan del miércoles 2 y la prueba funcional final usa el miércoles 9. No se modificó el runtime productivo para esta prueba.

## Recorridos comprobados

| Paso | Estado | Resultado |
| --- | --- | --- |
| 1. Abrir la semana y desplegar un solapamiento | Correcto | El grupo permite consultar cada ID en una lista; no se pierde ningún registro ni se intenta comprimir diez títulos en carriles de pocos píxeles. La fixture conserva cinco actividades históricas y cinco tareas previas vinculadas, por eso el grupo contiene diez elementos. |
| 2. Distinguir los elementos | Correcto en el bundle final | Los extractos de notas/caption permiten reconocer el contenido. Se sustituyó el listado inicial de cinco filas indistinguibles «Publicado en Instagram». [Grupo final](despues-08-grupo-final-con-extractos.jpg). |
| 3. Consultar una actividad publicada | Correcto | La ficha reconoce la publicación confirmada por su ID exacto, muestra hora real y enlace. Fecha, hora, destino y estado son inmutables; no aparece una duración ficticia de 60 minutos. Las actividades no ofrecen arrastre ni cambio de duración. [Actividad](despues-05-actividad-real.jpg). |
| 4. Elegir una fuente desde el plan | Correcto | El selector permite buscar y paginar: se probaron 19 resultados, ocho por página, y el paso a la página 2. Se selecciona un registro concreto, distinguiendo publicación y tarea realizada. El primer intento sobre una tarea con cola devuelve la confirmación de cancelación, sin completarla todavía. |
| 5. Completar desde el trabajo del martes | Correcto | «Este trabajo completa otra tarea» permite elegir la previsión del miércoles 9. El segundo clic explícito cancela su cola y completa esa tarea. La ficha de origen permanece en el trabajo del martes y muestra la tarea completada en el bloque inverso. |
| 6. Conservar plan y fecha real | Correcto | El registro conserva `dueDate:2026-12-09`, hora 11:00 y duración del plan. La evidencia registra `completedAt:2026-12-01T09:00:00.000Z`, con fuente exacta `publication-qa-completed-5` y enlace de la entrega. El diagrama muestra martes 1 → miércoles 9. [Diagrama](despues-06-trabajo-martes-plan-miercoles.jpg). |
| 7. Cancelar únicamente la cola elegida | Correcto | `qa-planned-next-day` queda en borrador. `qa-other-queue` permanece programada. El número de posts es nueve antes y después; no se crea ni publica otro post. |
| 8. Recargar y reabrir | Correcto | La finalización y sus fechas persisten tras recargar. Reabrir exige confirmar, conserva el historial y deja la tarea pendiente. La publicación vinculada sigue en borrador y la cola independiente permanece programada. |
| 9. Añadir relación y dependencia | Correcto | Se añadieron `related` y `depends_on`, se vieron sus diagramas e inversos y se navegó a la tarea relacionada. Esas acciones no completaron ninguna de las tareas. [Relaciones](despues-07-relaciones.jpg). |
| 10. Quitar una relación | Correcto | Se eliminó únicamente la dependencia elegida. La relación con la revisión de guion permanece, igual que los estados y el historial de finalización. |
| 11. Proteger una edición pendiente | Correcto | Al cambiar el título, las acciones de completar, relacionar y navegar quedan deshabilitadas. Cerrar pide confirmar; cancelar conserva el título modificado. Después se guardó esa edición local. |
| 12. Editar una tarea sin hora | Correcto | Se editó la descripción y se guardó. El valor persistido sigue siendo `time:""`; no se asignó una hora al abrir ni guardar. |
| 13. Usar una fuente histórica sin fecha | Correcto | Se muestra «Sin fecha real registrada». El intento sin fecha no completa la tarea y pide introducirla. Tras confirmar explícitamente el 1 de diciembre, la tarea queda hecha con `completedOn:2026-12-01` y `completedAt:null`, sin inventar una hora ni convertir la fecha prevista en fecha real. |
| 14. Ver calendario y relaciones en móvil | Correcto en la versión final | A 390 × 760 el calendario mantiene su desplazamiento interno. El diagrama se apila y sus botones se pueden utilizar. Se detectó y corrigió un footer que ocultaba Guardar; en el final el diálogo tiene `clientWidth=scrollWidth=338`, y Guardar está dentro de la pantalla. [Móvil final](despues-11-movil-final-guardar.jpg). |

## Evidencia y datos conservados

El [resultado reducido de las fixtures](resultado-fixture-final.json) incluye el estado final de las tareas comprobadas y las dos colas. El plan del miércoles termina pendiente tras la prueba de reapertura, con un registro de historial y una relación conservada. La tarea sin hora queda hecha con la fecha explícita de la fuente antigua. La tarea independiente sigue pendiente y su cola programada.

Las capturas `despues-03` y `despues-09` documentan fallos intermedios que ya están corregidos; no representan el estado final. La 04 muestra la confirmación de cancelación. Las 05–08 documentan las correcciones funcionales y la 11 el último CSS móvil. La 10 conserva la vista móvil semanal con desplazamiento interno.

## Límites

La finalización se ejecutó por selección explícita de una fuente de publicación y de una actividad histórica; no se ha verificado visualmente un envío real ni una sincronización con Google Calendar. El botón «Lo hice yo» se comprobó como acción disponible y protegida cuando hay cambios pendientes, pero su guardado completo no se recorrió en esta sesión; la prueba de fecha explícita se hizo con una publicación histórica. No se certifica accesibilidad integral con lector de pantalla.

No se pulsó Publicar ni Proponer semana, no se enviaron correos ni se ejecutaron modelos. El registro del harness no contiene POST a rutas de publicación ni accesos externos; las mutaciones fueron exclusivamente locales de tareas/relaciones y la configuración inicial de grupos. Los intentos iniciales del scheduler se dirigieron al mock local y no a n8n real.

La pestaña temporal se cerró y el viewport se restableció. El supervisor 60705 finalizó limpiamente y 14418 no tiene listener. El informe de 14409 sigue disponible con PID 74954. Se conservan los datos temporales, las fixtures y todas las capturas.

## Último ajuste de actividad: sin plan consigo misma

Comprobación mínima adicional con `app-Buzvcmnc.js` y el mismo CSS `template-BIObli8a.css`, sobre los mismos datos conservados. La actividad muestra «Publicación realizada · mar, 1 dic 2026», el enlace correcto de la entrega 5 y «Este trabajo completa otra tarea». Ya no dibuja la actividad como un plan completado por sí misma. Los vínculos inversos con otras tareas siguen disponibles; el plan que aparece en ese bloque corresponde a otra tarea existente de la fixture, no a una reserva inventada para la actividad. [Captura final de actividad](despues-12-actividad-sin-plan-ficticio.jpg).

No se repitieron ni alteraron los demás recorridos. No se guardaron cambios en esta comprobación adicional. La pestaña temporal se cerró; el supervisor adicional 6630 finalizó limpiamente y se conserva el servidor de informes.
