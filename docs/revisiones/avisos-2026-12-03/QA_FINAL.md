# Verificación de Avisos — 3 de diciembre de 2026

La revisión posterior no encontró bloqueos de guardado, recuperación o selección en los recorridos comprobados. Se conservaron la bandeja de tres columnas y las conexiones existentes. Esta verificación es de una instancia aislada; no acredita el funcionamiento de los proveedores reales.

## Entorno y alcance

- Servidor real de Flow Console en `http://127.0.0.1:14418`, con un directorio de datos temporal creado para esta auditoría. Proveedores de n8n y del análisis de correcciones controlados por el harness `work/avisos-audit/` del espacio de trabajo.
- Primera elección IAB no disponible; pruebas mediante Chrome. Capturas nuevas, guardadas e inspeccionadas. Escritorio de 1512 × 649 y móvil de 390 × 760.
- Recorridos funcionales con `app-fpMq18dp.js`; comprobación final, correcciones de la barra lateral, recuperación y móvil con `app-CInq6IfS.js` y `template-B9wuDF4E.css`.
- No se publicaron comentarios ni publicaciones, no se enviaron correos, no se ejecutaron workflows ni modelos de pago. Los seis resultados de análisis del registro son respuestas deterministas locales, no llamadas reales a OpenAI.

## Recorridos verificados

| Comprobación | Resultado observado |
| --- | --- |
| Dos conversaciones del mismo workflow | CSV y almacenamiento aparecen separados, con sus respectivas URLs. El primer guardado del nuevo ID canónico devolvió 200 y solo cambió el registro CSV. No reapareció el 409 del primer guardado. |
| Texto antiguo con identidad ambigua | Se presenta como «Texto guardado sin aviso original», separado de las conversaciones actuales y con una advertencia. No se asigna a otro hilo por compartir workflow. |
| Edición n8n | El texto guardado reaparece al abrir el editor y al recargar. «Guardar respuesta» se diferencia de «Marcar atendido»; se explica que esta última acción organiza el aviso y no lo publica. |
| Guardado concurrente Flow | Con el análisis retrasado 1500 ms, se escribió A, se guardó y se tecleó B antes de la respuesta. A quedó en el servidor; B permaneció en el editor, con cambios sin guardar. Al guardar B se conservó B. |
| Fallo de análisis | El texto B quedó persistido. El recibo indicó `stored:true`, `status:failed`, sin aprendizaje nuevo, y ofreció reintentar. El reintento controlado finalizó como «sin lecciones nuevas», sin prometer una regla inexistente. |
| Conflicto 409 | Una modificación simultánea en la fixture produjo 409. Se mantuvo la copia local C y se bloqueó sobrescribir sin revisar. Cargar la versión actual conservó la copia anterior; recuperarla y guardarla funcionó. En la versión final desaparece el error resuelto y aparece el mensaje de copia conservada. |
| Recuperación tras recargar | Una respuesta Flow sin guardar reapareció al regresar a Avisos, con «Se ha recuperado una edición de este navegador» y estado de cambios sin guardar. Después se guardó explícitamente. |
| Copiar respuesta | El portapapeles contuvo exactamente la respuesta corregida C, no la traducción de referencia ni el borrador anterior. |
| Traducción de referencia | Se muestra en español antes del editor y advierte que corresponde al original si hubo correcciones. El editor identifica el idioma de la conversación. |
| Estados Flow y n8n | Marcar atendido, reabrir, archivar, devolver a entrada, mover a papelera y restaurar funcionaron sobre el aviso seleccionado. En papelera el editor Flow queda deshabilitado. |
| Borrado definitivo | Se comprobó el diálogo y se descartó en la revisión posterior. En la auditoría inicial se borró únicamente `qa-trash:0`, una fixture desechable. La cobertura de borrado y de no resurrección del backend se verifica además por las pruebas automatizadas del equipo. |
| Búsqueda | Encuentra `retencion_csv_controlada`, situada al final del cuerpo largo, y `como revisar` encuentra «Cómo revisar…». No depende del resumen visible ni de la tilde. |
| Continuidad | Visibilidad → Avisos conserva buzón, búsqueda y conversación seleccionada. No obliga a reconstruir la selección. |
| Gestor de foro | Carga la respuesta guardada desde Inbox. Volver con cambios pide confirmación; cancelar mantiene el texto. Guardar en el gestor y regresar a Inbox muestra la misma respuesta nueva. |
| Historial fuera de la consulta | Al retirar `qa-hn-old` de las ejecuciones recientes simuladas, el aviso se conserva con su URL original. |
| Fuente n8n no disponible | Un 503 mantiene el historial, muestra la última lectura y ofrece reintentar. Las acciones de ejecución no están habilitadas; tras un PATCH local de lectura continúan deshabilitadas. |
| Carga parcial | Un fallo de Flow no impide leer el historial n8n. Con n8n lento se ve el historial local mientras continúa la consulta, con su aviso de estado. |
| Barra lateral a baja altura | Se detectó y corrigió un bloque n8n comprimido a cero píxeles. En el bundle final ocupa 176 px y un desplazamiento de la barra lateral permite acceder a sus botones. |
| Móvil | No hay desbordamiento horizontal (`scrollWidth = innerWidth = 390`). Lectura y regreso a la lista son accesibles. «Volver a la lista» tiene posición normal, y los enlaces del lector no flotan sobre el listado. |

## Evidencia visual posterior

- [Primer guardado n8n](despues-02-n8n-primer-guardado.jpg)
- [Cambios B conservados durante el guardado A](despues-03-flow-concurrente.jpg)
- [Texto guardado con análisis fallido](despues-04-feedback-fallido-texto-guardado.jpg)
- [Conflicto recuperable](despues-05-conflicto-recuperable.jpg)
- [Historial sin conexión](despues-06-cache-sin-conexion.jpg)
- [Carga de fuentes independiente](despues-07-carga-independiente.jpg)
- [Editor compartido con el foro](despues-08-foro-respuesta-compartida.jpg)
- [Buzones accesibles en la versión final](despues-09-buzones-accesibles.jpg)
- [Móvil: lista](despues-10-movil-lista.jpg), [lectura](despues-11-movil-lectura.jpg) y [regreso](despues-12-movil-volver-lista.jpg)
- [Conflicto resuelto y copia disponible, versión final](despues-14-conflicto-resuelto.jpg)

La captura `despues-01-entrada.jpg` corresponde a un bundle intermedio. La 13 muestra el encabezado del aviso recuperado; el texto recuperado y su estado se comprobaron por el DOM, no quedan visibles en esa captura.

## Límites y datos de control

No se ejecutaron desde la UI «Buscar nuevas señales» ni «Reintentar ejecución». El proveedor de workflows del harness rechaza los POST; la verificación visual no demuestra el éxito final de un workflow real. Tampoco se recorrieron dos versiones históricas con exactamente la misma URL en el selector: las fixtures principales distinguen dos conversaciones con URLs distintas. El agrupamiento y la selección histórica tienen cobertura de helpers y del backend. También se comprueba la disponibilidad de las capacidades, pero esta sesión no acredita la ejecución completa de esos workflows.

El gestor de foros conserva su indicador «karma editorial» y el valor real configurado de la fixture; no se ha verificado contra una cuenta externa ni representa audiencia. La bandeja principal ya no usa ese cálculo como prueba de reputación.

Los registros acumulados del harness incluyen la auditoría inicial y la posterior: 66 peticiones al proveedor n8n, todas GET; 50 GET internos con 200 y cuatro fallos 503 provocados; 40 PATCH internos con 200 y dos conflictos 409 provocados; un DELETE del aviso ficticio inicial. No hubo POST al proveedor n8n. El texto y los estados cambiaron únicamente en datos temporales. Las copias locales son recuperación del navegador; el estado «guardado» se contrastó también con el JSON temporal del servidor.

Se cerró la pestaña temporal de QA y se restableció el viewport. Las capturas, fixtures y registros se conservan. El servicio de informes en 14409 quedó intacto.
