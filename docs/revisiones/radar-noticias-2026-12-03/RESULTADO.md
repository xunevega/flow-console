# Radar: lista compacta y ficha de detalle

Se sustituye únicamente la presentación de «Señales encontradas» por una lista de 20 filas por página y una ficha seleccionada. La búsqueda y los filtros incluyen tipo, proveedor y registros históricos excluidos. En móvil se alterna lista y detalle y se conserva la selección al volver.

La ficha muestra titular, medio cuando está acreditado, fechas separadas de publicación y consulta, extracto real del RSS con su procedencia, enlace original y propuestas vinculadas. No se fabrica un resumen cuando el RSS solo repite el titular. «Ver propuesta» localiza la tarjeta existente, ajusta los filtros necesarios y protege una decisión pendiente. La preparación continúa mediante el editor de Publicación existente.

La misma limpieza se usa en la ingesta, la consulta de datos antiguos y la interfaz. Se decodifican entidades y se elimina el HTML del texto; las etiquetas observadas se contrastan con el texto visible. Un color CSS o fragmento de URL no constituye un hashtag observado. Se conservan etiquetas reales aunque su nombre coincida con letras hexadecimales.

Las señales se agrupan por URL canónica sin retirar parámetros semánticos. En enlaces opacos de Google News se admite también una coincidencia exacta de titular completo, medio acreditado y fecha de publicación válida; se explica este criterio en la ficha. Las URLs, identificadores y observaciones de cada consulta se conservan. Los títulos truncados sin original completo no permiten ese segundo criterio. Las tendencias con página de destino compartida mantienen su identidad por tema y fecha.

La consulta limpia y agrupa sin modificar el documento guardado ni ejecutar modelos. Las oportunidades anteriores conservan sus identificadores de fuente y pueden prepararse. La retención existente de 300 señales protege además las que sigan vinculadas a una oportunidad. Una repetición de la misma noticia no genera por sí sola otra valoración; un extracto cambiado se remite a Cerebro con su fuente correcta.

## Comprobaciones

- `npm run lint` y `npm run build`: correctos; permanece el aviso previo sobre tamaño de bundle.
- `npm run test:visibility`: correctos los nuevos casos de texto/agrupación/interfaz y los existentes de Radar, distribución, correcciones, entrega manual y métricas.
- Tras el ajuste final de Google News: regresiones de contenido y Radar correctas; repetidos build, lint y pruebas de lista.
- QA visual y funcional: [recorridos y capturas finales](QA_FINAL.md), además de la [auditoría inicial](AUDITORIA_VISUAL.md). Las fuentes y modelos de las pruebas son locales y controlados. La prueba de preparar y guardar un borrador utiliza datos temporales; no publica contenido externo.

## Conservación de datos y comprobación de salida

La copia previa del documento real contiene 110 señales y cuatro oportunidades. La nueva proyección aplicada a esa copia produce 108 grupos, elimina el HTML de 66 resúmenes y retira 66 etiquetas procedentes del color CSS, conservando todos los identificadores. Esta comprobación local no sustituye al despliegue.

La comprobación de salida compara el documento real con esa copia y consulta la ruta autenticada de Flow hasta Cerebro. Verifica las referencias de las cuatro oportunidades, la ausencia de HTML y etiquetas CSS en la proyección, el estado de ambos servicios y el bundle servido. Los originales y las evidencias de producción se conservan fuera del repositorio con permisos privados; el resultado del despliegue se comunica al finalizar.
