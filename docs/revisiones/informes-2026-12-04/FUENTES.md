# Fuentes del informe independiente

La lectura de Auditoría no ejecuta publicaciones, envíos, peticiones de autorización, modelos ni workflows. El contrato de evaluación vive en el proyecto separado `flow-auditor/src/policy.mjs`, con sus criterios de cálculo, límites y expectativas. El productor no decide sus resultados.

## Conexiones

| Fuente | Evidencia conservada | Límite de lo que acredita |
| --- | --- | --- |
| n8n | GET de configuración y ejecuciones, nodos y conexiones saneados, huella del cuerpo de referencia | Configuración actual y última ejecución retenida; no prueba de entrega, tráfico esperado o SLA |
| Feedback pendiente | IDs, huellas y antigüedad de los eventos de la cola | Cola vacía no demuestra consumo ni aprendizaje |
| Mi voz | Versión PostgreSQL, esquema, correcciones, lecciones y sus vínculos | Ventana retenida de 100 correcciones y 40 lecciones; no reconstruye historial |
| Generaciones ordinarias | Petición exacta posterior al recorte, respuesta original, reglas congeladas, versión y huellas | Máximo 200 registros desde la instalación; inclusión literal y JSON exigido, sin atribuir cumplimiento semántico |
| Estadísticas | Copia íntegra del informe final que una consulta normal ya ha calculado | Coherencia de recuentos, identidades, fechas y variación observada; sin repetir consultas al proveedor |
| Visibilidad | IDs y alias de señales, referencias de propuestas, fuentes, contadores y fechas | Estado retenido; no exhaustividad de Internet ni pertinencia de una propuesta |

Una fuente inexistente o una exportación incompleta se identifica expresamente. Un documento válidamente vacío se distingue de un esquema ausente. El tamaño excedido no se sustituye por una evidencia truncada que parezca completa. Las credenciales y los cuerpos de workflows no se exportan.

## Avisos

Los comentarios de Hacker News de un mismo hilo se agrupan antes de buscar y antes de generar nuevas propuestas. Cada respuesta histórica conserva su ID, URL original, edición, estado y feedback. La relación con el hilo procede de su identificador real, nunca de la similitud del título. La eliminación permanente conserva una marca que evita reintroducir el mismo hilo.

El informe muestra estados y criterios en español, resultados y contrato juntos, y detalles técnicos plegados. Marcar un informe atendido no levanta bloqueos ni reanuda acciones. Las capturas y límites de la comprobación visual están en `QA_VISUAL.md`.

## Verificación

Se utilizan fixtures y transportes interceptados para comprobar invariantes, paginación, límites, identidad, conservación de datos y prohibiciones. No se publica, envía ni genera texto para rellenar la evidencia. La primera generación posterior solo se observará cuando ocurra durante el uso normal.
