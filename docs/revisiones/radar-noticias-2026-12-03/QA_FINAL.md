# Verificación final de noticias del Radar

La lista compacta, la ficha de detalle y la continuidad con las propuestas funcionan en los recorridos comprobados. Los cuatro hallazgos de la [auditoría inicial](AUDITORIA_VISUAL.md) quedan resueltos en las fixtures utilizadas: texto HTML limpio, agrupación con procedencia conservada, selección local y retirada de etiquetas de color corruptas.

## Versiones y alcance

Pruebas funcionales y móvil con `app-sceBp3MG.js`. Comprobación final de agrupación Google, separación de registros y vínculos mediante alias con `app-vRAy6uSs.js`. Ambos usan `app-BI34wLMn.css`. Las capturas son nuevas y se guardaron y abrieron antes de aceptarlas.

Se utilizó el servidor real de Flow Console con datos temporales nuevos y proveedores controlados. El IAB no estuvo disponible; se utilizó Chrome. No se consultaron cuentas ni se publicaron posts, comentarios, workflows o correos. Los resultados del modelo fueron deterministas locales, sin créditos ni llamadas reales a OpenAI.

## Recorrido comprobado

| Paso | Estado | Resultado y evidencia |
| --- | --- | --- |
| 1. Cargar los registros anteriores | Correcto | Siete registros guardados se presentan como tres señales agrupadas. La noticia legacy deja de mostrar HTML y `#6f6f6f`; se lee texto limpio. Esta consulta no necesita generar una propuesta. [Captura 1](despues-01-legacy-limpio.jpg). |
| 2. Seleccionar una noticia | Correcto | Una fila abre la ficha local con título, fecha de publicación, fecha de consulta, ámbito, extracto y enlace original. Se identifica que el artículo completo no se ha leído ni verificado desde el Radar. [Captura 2](despues-02-detalle-extracto-atribuido.jpg). |
| 3. Conservar la atribución del extracto | Correcto | La primera observación solo aporta el titular y su medio. La segunda aporta el texto amplio. La ficha muestra ese texto con «Medio del extracto · Consultado mediante Google News · trabajo», sin atribuirlo al primer medio. `#Datos` y `#Trabajo` reales se conservan con su evidencia. |
| 4. Buscar y filtrar | Correcto | «cultura local» y la fuente de consulta secundaria dejan una única fila agrupada. Si la selección anterior queda fuera del filtro, se explica y no se abre otra noticia en su lugar. «Limpiar filtros» vuelve al conjunto completo. |
| 5. Revisar la procedencia agrupada | Correcto | El detalle conserva las tres observaciones, sus URLs, IDs, fechas y medios. La segunda noticia doblemente codificada se lee sin `<p>` ni entidades técnicas. |
| 6. Abrir la propuesta relacionada | Correcto | «Ver propuesta» enfoca y destaca la oportunidad exacta. La oportunidad vinculada permanece accesible al cambiar su estado: el control abre «Todas» cuando hace falta para encontrarla. [Captura 3](despues-03-propuesta-relacionada.jpg). |
| 7. Gestionar la oportunidad | Correcto | Posponer con motivo persiste y la ficha de la noticia refleja «Pospuesta». No se confunde esa decisión con publicar. |
| 8. Preparar contenido | Correcto | «Preparar en Publicación» abre el editor existente de LinkedIn con el texto controlado. Se guardó un borrador local y se regresó al Radar. No se pulsó publicar. [Captura 4](despues-04-preparar-publicacion.jpg). |
| 9. Leer en móvil y regresar | Correcto | A 390 × 760 se muestra la ficha seleccionada con «Volver a la lista». Regresar conserva la búsqueda y devuelve el foco a su fila. No hay desbordamiento horizontal: ancho del documento y viewport de 390 px. [Detalle](despues-05-movil-detalle.jpg) y [lista](despues-06-movil-lista.jpg). |
| 10. Agrupar enlaces Google opacos con metadatos exactos | Correcto | Tres URLs distintas con titular, medio y fecha idéntica al segundo se muestran como una fila con tres registros. La ficha explica esa coincidencia y conserva las tres URLs originales. [Captura 7](despues-07-google-coincidencia-exacta.jpg). |
| 11. Evitar agrupar por parecido | Correcto | Un cuarto enlace, con el mismo titular y medio pero fecha un segundo diferente, permanece separado. [Captura 8](despues-08-google-grupos-separados.jpg). Los segundos no se muestran en la etiqueta breve; la diferencia exacta se contrastó también con el resultado controlado. |
| 12. Resolver una propuesta mediante un ID secundario | Correcto | Se sembró en la fixture una oportunidad cuyo `sourceIds` usa el ID de la segunda observación. La señal agrupada representativa sigue mostrando esa propuesta; «Ver propuesta» enfoca el ID exacto de la oportunidad. No necesita otra consulta ni otra generación. |

## Datos de control

El escenario final contiene **11 observaciones conservadas en cinco señales**: dos artículos con tres observaciones cada uno, un grupo Google con tres referencias exactas, una referencia Google con fecha distinta y un registro HTML antiguo. El [resultado reducido de la fixture](resultado-fixture-final.json) conserva los identificadores y enlaces de esta comprobación; todos son de prueba.

El registro del harness contiene cinco GET internos del Radar, cuatro POST internos y un PATCH, todos con 200. Los POST son consultas o preparación controladas, no publicaciones. Se interceptaron nueve peticiones RSS y cuatro intentos de modelo: tres devolvieron resultados locales y el primero falló por el contrato antiguo del propio harness. Ese fallo inicial de fixture se corrigió antes de las pruebas posteriores y no se considera un error de Flow.

## Límites

No se han visitado los enlaces externos ni acreditado la actualidad o audiencia de las noticias. No se ha ejercitado manualmente una lista de más de veinte señales; la paginación visual mostró una sola página. No se verificó accesibilidad completa con un lector de pantalla: sí la selección con teclado, el foco del detalle, el regreso a la fila y el ancho móvil.

La selección se reinicia al salir del Radar hacia Publicación y volver; no se comprobó persistencia entre apartados como requisito de esta modificación. La agrupación Google se limita a la coincidencia exacta indicada y no presume equivalencia por un titular parecido.

La pestaña temporal se cerró y el viewport se restableció. El supervisor 2827 y el listener 14418 quedaron cerrados. El servidor de informes 14409 continúa con PID 74954. Se conservan las fixtures, datos y capturas.
