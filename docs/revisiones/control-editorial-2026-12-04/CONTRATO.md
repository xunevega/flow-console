# Control editorial de Mi voz

Petición expresa de Roberto, 4 de diciembre de 2026. Se adapta el generador y el publicador existentes; no hay un nuevo sistema de publicación.

## Criterios

1. Cada pieza pública busca interés reputacional o comercial. El inicio puede despertar curiosidad y usar clickbait moderado, cumpliendo su promesa y sin inventar beneficios, resultados, autoridad, urgencia ni recursos.
2. Ofrece una idea útil y un avance técnico. Reserva la receta completa, pasos y código para la newsletter. Muestra o insinúa la aplicación a programación o procesos cuando sea pertinente; no fuerza una relación en temas ajenos.
3. Incluye una invitación en el cuerpo y un apartado final «Suscríbete a la newsletter» con la dirección real de alta. La newsletter desarrolla lo publicado y no remite al lector a suscribirse a ese mismo correo.

La configuración vive en el documento versionado `brain-settings.json` de Cerebro, visible en Mi voz. Objetivo, intensidad del inicio y matices son editables. La invitación, la reserva técnica y el control son requisitos del contrato, no interruptores para omitirlo.

## Cálculos y límites

- Comprobaciones deterministas: contenido propio, invitación, apartado, URL real, coherencia entre cuerpo y HTML y límites finales de Instagram, Pinterest y YouTube. El cierre cuenta dentro del límite. No se recorta una pieza para poder enviarla.
- Juicio editorial: objetivo, gancho, reserva técnica y aplicación pertinente. El agente entrega motivo, cita literal y propuesta por criterio. Las citas positivas pertenecen al cuerpo propio o al título; la plantilla no demuestra interés. «No aplica» solo es válido para los dos criterios técnicos y exige motivo.
- El estado se calcula a partir de los cuatro criterios; no se acepta un `ready` declarado por el modelo. Sigue siendo juicio editorial, no una prueba de veracidad, atención, ventas ni seguridad reputacional. Imágenes, vídeo y HTML no se analizan semánticamente.
- Revisión ligada al texto, HTML, título, canal, referencias de medios, metadatos de artículo y versiones/hashes de criterios y Mi voz. Cualquier cambio relevante exige un recibo que corresponda a esa versión.
- Una consulta al modelo por clave; máximo 1.800 tokens de salida, reserva de 120 segundos y petición al proveedor limitada a 90 segundos. Sin reescritura automática, ciclos ni repetición de una consulta fallida. Consultar el recibo no llama al modelo.
- Se congela la voz usada: reglas, hasta 25 lecciones activas y cuatro ejemplos. Si el limitador alteraría instrucciones o borrador, falla sin evaluar un extracto. Máximo de entrada: 30.000 caracteres de texto y 100.000 de HTML.
- PostgreSQL reserva la clave antes del modelo y conserva 200 recibos. Las huellas de claves permanecen sin texto para impedir otra consulta cuando un recibo sale de retención. Una revisión vencida o sin recibo retenido nunca acredita una pieza.

## Envío, borradores y feedback

La invitación se compone en el editor, antes de la vista previa y de cualquier autorización. Los adaptadores de entrega no la añaden. Preflight y permiso usan la misma transformación de enlaces, incluyendo HTML. La revisión no concede permisos: el último clic expreso del autor sigue autorizando solo el contenido, archivo y cuenta congelados.

Visibilidad guarda su borrador y abre Publicación con título, cuerpo, portada y referencia de origen. La antigua vía directa al blog rechaza peticiones para evitar omitir el editor y la revisión. Los demás transportes bloqueados por el contrato de autorización siguen bloqueados. Instagram mantiene Flow → n8n → Mac publicador.

Si no se completa la revisión, el borrador se conserva y se registra un aviso en Atascos. Resolverlo no publica, autoriza ni reanuda el envío.

El feedback conserva las versiones anteriores y corregidas completas. Para extraer lecciones se excluyen únicamente las frases literales de la plantilla automática; se registra esa cobertura. Las llamadas personalizadas y las correcciones reales siguen comparándose. Añadir solo el cierre automático no genera una lección ni llama al modelo de aprendizaje.

## Verificación

`npm run test:editorial`, `npm run test:feedback`, las guardas de autorización, ESLint y la compilación comprueban este recorrido con proveedores y actuadores simulados. La QA de interfaz comprueba escritorio/móvil y la carrera revisar A → editar B: A no acredita B.

La persistencia se comprobó además en un esquema PostgreSQL temporal: dos revisores independientes comparten una única reserva/consulta simulada; retención de 200 recibos y huellas contra repetición. Esquema y módulos temporales eliminados. No se han probado publicaciones, correos ni modelos reales para validar este cambio.
