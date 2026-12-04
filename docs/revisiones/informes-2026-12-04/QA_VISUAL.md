# Informe y contrato · QA visual local

Comprobación del 4 de diciembre de 2026 sobre los componentes actuales `ContractReport.jsx`, `contract-report.mjs` y `supervision.css`. Fixture sintética local, sin backend, proveedores, modelos, publicaciones, permisos o conexiones de producción. Se sirvió únicamente Vite, con `/api` bloqueado y conexiones de página limitadas al origen local.

## Escritorio

1. Abrir la fixture de diez controles: resumen correcto de nueve sin comprobar y uno no aplicable. Contrato al lado de los resultados; detalles técnicos cerrados inicialmente. Captura `01-informe-escritorio.jpg`.
2. Abrir la variante de trece controles: doce sin comprobar y uno no aplicable. El estado técnico desconocido permanece «Sin comprobar». Los tres controles nuevos de automatizaciones y cola de eventos tienen títulos y explicaciones en español. Captura `02-controles-y-limites.jpg`.
3. Dimensiones observadas: viewport 1512×705, ancho de documento y cliente 1502 px; ninguna diferencia horizontal. Dos columnas de aproximadamente 721 y 577 px.

## Móvil

4. Viewport 390×844: una columna, tarjetas de resumen en dos columnas; documento y cliente de 380 px, sin desbordamiento horizontal. Captura `03-informe-movil.jpg`.
5. «Ver el contrato aplicado» lleva al contrato situado debajo del informe, con el encabezado visible y enlace de vuelta. Captura `04-contrato-movil.jpg`.
6. Cero permanece cero: «0» peticiones y «0 bytes». Null aparece como «No disponible» y capacidades desconocidas como «No indicado», sin convertirlas en permiso o prohibición. Capturas `05-limites-movil.jpg` y `06-detalle-tecnico-movil.jpg`.
7. El contrato original y JSON permanecen plegados por defecto. Al abrirlos, el contenido técnico está acotado y envuelto: ancho visible y de contenido 308 px, sin desbordar la página. El disclosure se cierra con Enter y conserva foco visible de 2 px. Captura `07-json-movil.jpg`.
8. Variante de trece controles cargada y verificada en móvil: cero controles aprobados, doce sin comprobar, uno no aplicable; cero controles con desbordamiento horizontal y cero detalles técnicos abiertos. Captura `08-trece-controles-movil.jpg`; medidas en `qa-viewport.json`.

## Fechas y límites de la comprobación

Las observaciones de fixture `07:33:56Z` y la recepción `08:40:00Z` se muestran como `08:33:56 (Madrid)` y `09:40:00 (Madrid)`. La zona Europe/Madrid se fijó explícitamente en el componente/helper antes de aceptar las capturas.

No se detectaron bloqueantes visuales en esta superficie aislada. No se acredita con esta prueba la accesibilidad completa, el funcionamiento de los proveedores, la exactitud de un informe real ni la integración completa dentro de Inbox. Sí se comprobaron reflujo, estados visibles, disclosures, foco de teclado, enlaces internos y conservación de cero/null.

No se tocaron los archivos de producto durante la QA. Las pestañas temporales se cerraron y se restauró el viewport. Tras recibir la instrucción de limpieza se cerró únicamente el Vite temporal 14418 (PID 83845, sesión 12526) y se retiraron sus tres archivos de fixture; se conservaron todas estas capturas y notas. No se tocó el servidor 14409.
