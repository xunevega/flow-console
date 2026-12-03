# Avisos: revisión del flujo actual

3 de diciembre de 2026. **La bandeja permite leer y clasificar, pero no conserva las respuestas de la misma manera en sus tres superficies. El riesgo principal es perder una corrección o aplicarla a otra conversación agrupada.** Conviene corregir esas diferencias antes de añadir más opciones.

## Alcance y entorno

Se revisaron Inbox en AVISOS, la tarjeta `Aviso` de Flow y `ForumNoticeManager`, accesible desde Publicación → Foros. Código base `5b9688d`, artefacto observado en navegador `app-6bSePxFZ.js`. Las capturas son nuevas, anteriores a los cambios de esta revisión.

Servidor real en el puerto local 14418, con **un directorio de datos temporal nuevo**. Fixture: dos conversaciones distintas del mismo workflow, error de ejecución, estados hecho/archivado/papelera, conversación Flow con contexto español y original inglés, y aviso de borradores. Proveedor n8n controlado; resto de conexiones externas bloqueadas o interceptadas. Se comprobaron estados parciales y vacío cambiando únicamente la fixture. No se publicaron comentarios ni se enviaron mensajes, no se ejecutaron workflows ni se usó IA real. Los logs del proveedor contienen únicamente GET.

IAB no estaba disponible y se utilizó Chrome mediante CUA. Cada captura aceptada se guardó y abrió. Escritorio: área visible 1512 × 705 CSS px; móvil: 390 × 760. No son composiciones de página completa ni una certificación de accesibilidad. Los enlaces externos de conversación son ficticios; se verificaron sus destinos en el DOM. La navegación ejercida fue interna: abrir Visibilidad y volver.

## Recorrido observado

| Paso | Estado | Evidencia |
|---|---|---|
| 1. Entrar a Avisos | Tres columnas comprensibles; mezcla Flow y n8n | `01-entrada.jpg` |
| 2. Leer una conversación en español y consultar original | Contexto español, respuesta original inglesa plegada; controles accesibles al desplazar la lectura | `02`, `03` |
| 3. Editar y copiar respuesta Flow | Copia exactamente el texto editado; no ofrece Guardar ni estado de cambios | `02-flow-respuesta-editada.jpg`, lectura del portapapeles de prueba |
| 4. Cambiar de aviso y volver | La corrección Flow desaparece sin aviso | `03-flow-cambio-perdido.jpg` y valor del textarea |
| 5. Buscar y filtrar | Buscar no encuentra un término presente al final del cuerpo; el vacío se presenta como carpeta vacía | `04-busqueda-profunda-vacia.jpg`, DOM del cuerpo con ese término |
| 6. Preparar y guardar n8n | Hay Guardar y estado; guardar el visible actualiza también otra conversación agrupada | `05-n8n-grupo-guardado.jpg`, PATCH y archivo temporal |
| 7. Hecho y reabrir | Estados funcionan; las acciones de n8n afectan a todo el grupo | DOM y estados temporales |
| 8. Archivar y volver a Entrada | Funciona para n8n; no está disponible en la tarjeta Flow | DOM y estados temporales |
| 9. Papelera, restaurar y borrar aviso ficticio | Restauración y borrado confirmado funcionan; la ejecución n8n original no se borra | `06-borrado-fixture.jpg`, tombstone local |
| 10. Abrir la sección indicada por un digest y volver | Atrás vuelve a Avisos, pero restablece Todos/primera selección | Recorrido interno Visibilidad → Atrás |
| 11. Gestor específico de foro | Repite controles, ignora el borrador guardado en Inbox y pierde cambios al volver | `07`, `08` |
| 12. Carga parcial | Un origen fallido no impide leer el otro; error visible | `09`, `11` |
| 13. Vacío real | Vacío reconocible, pero muestra juicio de reputación sin datos | `10-vacio-real.jpg` |
| 14. Móvil | Lectura y respuesta caben sin overflow horizontal; acciones repartidas al final | `12`, `13`, `14` |

## Hallazgos principales

1. **P1 · Una corrección de Flow se pierde al cambiar de aviso.** Se editó la respuesta original, se copió y se pasó al digest. Al volver, el textarea mostró la respuesta anterior, sin aviso. No hay Guardar ni indicador de pendiente. Añadir guardado y recuperación con la protección ya existente en Inbox (`02` → `03`).
2. **P1 · Guardar un borrador cambia otra conversación.** Los avisos CSV y almacenamiento, con enlaces diferentes, se agrupan por el workflow. Guardar la respuesta CSV envió PATCH a ambos IDs; el mismo `publicationDraft` quedó en los dos. Separar conversaciones por evidencia/destino real y limitar las acciones a la seleccionada. No basta con cambiar la etiqueta del grupo (`05`, datos aislados).
3. **P1 · El gestor de foro no usa la corrección guardada.** Después del guardado de Inbox, Preparar publicación en Foros volvió al cuerpo original. Una segunda corrección allí desapareció al pulsar Volver al aviso y Preparar otra vez. Reutilizar la misma lectura/guardado del borrador y la protección de cambios (`07` → `08`).
4. **P1 · Marcar publicación parece una acción de envío, pero solo cambia un estado local.** La tarjeta Flow dice «la publicas tú», lo que ayuda. En n8n hay PUBLICACIÓN HECHA arriba y PUBLICADO abajo, junto a enlaces de foro y copiar. Las acciones solo marcaron `managed`; no hubo llamadas externas. Usar una acción única que explique que el usuario confirma haberlo hecho fuera, sin afirmar entrega real (`05`, logs controlados).
5. **P2 · La agrupación oculta el segundo asunto y mezcla los contadores.** Entrada muestra cinco avisos y la lista cuatro mensajes porque hay un grupo de dos temas. El gestor dice dos abiertos y muestra una fila. No aparece un historial navegable de esos dos asuntos, aunque el texto lo promete. Mostrar cada conversación y distinguir cantidad de filas/avisos (`01`, `07`).
6. **P2 · El contador de un buzón cambia de significado al leerlo.** El workflow mostraba uno por un aviso sin leer; después de leerlo mostró dos, que era el total. La cifra aumenta al quitar pendientes sin explicar el cambio. Separar total y no leídos o mantener una sola definición accesible.
7. **P2 · La búsqueda no cubre el texto que se está leyendo.** `retencion_csv_controlada` existe al final del cuerpo de n8n, pero devuelve cero resultados; se busca título/vista previa. Además, el mensaje «No hay avisos en esta carpeta» no distingue filtros activos. Incluir cuerpo/borrador y ofrecer limpiar búsqueda (`04`).
8. **P2 · La traducción puede describir otra versión de la respuesta.** Contestado guardó una respuesta inglesa corregida; al reabrir se conservó, pero el resumen español siguió siendo el original. Indicar traducción desactualizada o separar claramente la versión de referencia. No hacer una llamada de IA solo por abrir el aviso.
9. **P2 · El karma editorial hace recomendaciones sin datos de reputación.** En el vacío real, con cero ayuda y cero promoción y sin karma real, dice «Demasiada promo» y «primero recupera reputación». Con n8n caído ocurre lo mismo. Tratarlo como heurística opcional y mostrar Sin datos cuando no haya base (`09`, `10`).
10. **P2 · Falta coherencia entre las acciones de Flow y n8n.** Flow ofrece Descarta/Contestado/Borrar, n8n Archivo/Papelera/Publicado. Flow no ofrece archivar; ambos pueden borrar definitivamente desde fuera de Papelera. Mantener el vocabulario de bandeja y relegar la destrucción al contexto adecuado (`02`, `05`, `06`).
11. **P2 · La navegación a una tarea pierde el punto de vuelta.** El digest abre Visibilidad y Atrás vuelve a Inbox, pero cambia el filtro y la selección. Conservar carpeta/origen/selección para seguir revisando uno por uno.
12. **P2 · Ajustar nombres y estados accesibles.** El textarea de respuesta Flow no tiene nombre accesible. Las carpetas y orígenes muestran selección visual, pero no estado pressed/current en la representación accesible. Búsqueda en foro usa placeholder; el marco «real total» mezcla edición del dato con lectura. Son riesgos observados, no un diagnóstico de accesibilidad completa.

## Lo que funciona y se debe conservar

- La separación de carpetas, orígenes y lectura facilita orientarse en escritorio. El contexto en español y el original plegado son útiles.
- Copiar respuesta copió el contenido editado, no la traducción visible. Hecho/Contestado no publicaron nada externamente en estas pruebas.
- Inbox ya dispone de guardado y recuperación para borradores n8n. Es una base para unificar las otras superficies.
- Archivo, Papelera, Restaurar y el borrado confirmado del único aviso ficticio seleccionado funcionaron. El borrado dejó la ejecución original en el proveedor.
- Los errores parciales son visibles y el origen restante sigue operativo (`09`, `11`).
- A 390 px no hubo overflow horizontal del documento. El lector salta hacia el contenido al seleccionar, y los controles de respuesta caben (`12`–`14`). Un enlace de la lectura anterior puede quedar pegado al pie mientras se mira la lista; conviene limitar ese pie al contexto visible de lectura.

## Límites

No se pulsaron Reintentar ejecución, Lanzar workflow ni Revisar Flow. No se inició sesión en foros, no se publicó ni se confirmó una entrega externa. El borrado definitivo afectó únicamente a un aviso ficticio creado para esta prueba. La carga del proveedor fue rápida; se comprobaron estados de error y vacío, sin medir tiempos de una red real. El comportamiento de guardar mientras el usuario sigue escribiendo queda pendiente para la comprobación de los cambios.

![Entrada de Avisos](01-entrada.jpg)

![Guardado del aviso agrupado](05-n8n-grupo-guardado.jpg)

![Edición móvil de la respuesta](14-movil-respuesta.jpg)
