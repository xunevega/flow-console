# Visibilidad: revisión y propuesta de evolución

Revisión del 3 de diciembre de 2026, 19:35 Europe/Madrid. Código inspeccionado en `af16d8c`, interfaz y datos desplegados consultados mediante un proxy autenticado que solo admite lecturas. No se generaron propuestas de pago, publicaron mensajes ni cambiaron datos editoriales. Este documento es una auditoría y una propuesta, no una relación de nuevas funciones ya implementadas.

**Conclusión.** Visibilidad funciona como preparación y adaptación de contenidos. Para el objetivo solicitado debe evolucionar hacia un radar que encuentre dónde hay conversación, proponga cómo participar y conecte la intervención con su revisión, entrega y resultado. Tiene piezas reutilizables; no necesita otra aplicación.

**Qué existe hoy y qué falta**

| Recorrido revisado | Estado observado | Carencia principal |
|---|---|---|
| 1. Entrada a Visibilidad | Funcionan los accesos a Distribución, Oportunidades, Artículos y Proyectos. | La entrada se define como publicar artículos; actualidad queda dentro de Distribución. Los indicadores de blog/Bing no informan del estado de las fuentes de actualidad. |
| 2. Adaptar y distribuir | Biblioteca y texto/imagen/vídeo; 13 destinos disponibles. Hay una pieza guardada con tres adaptaciones. La prueba aislada de adaptación pasa. | Predetermina blog y artículo de LinkedIn. No descubre dónde participar, y las correcciones de una variante no conservan su original para el feedback. |
| 3. Necesidades y actualidad | Diagnóstico guardado con cinco propuestas y 16 noticias. El panel muestra su fecha. | La consulta es del 30 de noviembre, no una lectura de lo que sucede ahora. Usa titulares Google News, sin crecimiento medido ni análisis de conversaciones. |
| 4. Comunidades y foros | Permite añadir nombre, URL y normas de cualquier comunidad, incluida una vecinal. | Hay cero sitios personalizados. El alta no descubre comunidades, lee hilos, verifica normas ni crea un publicador. La entrega de esos sitios es manual. |
| 5. Oportunidades editoriales | Hay seis ideas guardadas del 27 de noviembre; incluye temas libres y proyectos. | El modelo sigue produciendo principalmente artículos. No presenta hilos concretos, fecha de oportunidad ni una acción breve adaptada a cada conversación. |

Datos actuales de Distribución: 33 registros de entrega —23 programados—, seis artículos, dos borradores, 15 fichas y 13 destinos. Estos contadores no son alcance, audiencia ni publicaciones únicas confirmadas.

La investigación de Cerebro está activada, pero sus consultas actuales son `import CSV to schema`, `recalculate tax declaration` y `manage invoices and expenses`, en Hacker News y GitHub. Siete de diez candidatos tienen fechas entre 2019 y 2025. Pueden servir como documentación, pero no como prueba de actualidad.

El índice semántico conserva `ready:false` y un error de créditos de un intento anterior. No se comprobó otra vez la cuota ni se identifica ese error histórico con una caída actual. Las 16 fuentes internas del panel son conjuntos de datos de Flow, no 16 medios o redes externas.

**Problemas que conviene resolver primero**

1. **Fechas fiables.** El recolector puede asignar la fecha de incorporación cuando falta la de publicación. Hay que separar publicado, descubierto y consultado; una fecha desconocida debe seguir siendo desconocida. [Código](/Users/robertodiazvina/Proyectos/activos/flow-console/brain/research-harvesting.mjs:260).
2. **Actualidad frente a documentación.** HN busca sin un corte temporal; GitHub recopila incidencias cerradas y Reddit usa resultados destacados del último año. La investigación diaria espera 24 horas desde el arranque y no recupera inmediatamente una ejecución vencida al reiniciar. [Recolectores](/Users/robertodiazvina/Proyectos/activos/flow-console/brain/research-harvesting.mjs:422), [temporizador](/Users/robertodiazvina/Proyectos/activos/flow-console/brain/knowledge.mjs:128).
3. **Sesgo técnico.** Un filtro exige código, soluciones o evidencias de negocio y descarta quejas/opiniones. Así deja fuera conversaciones culturales o vecinales pertinentes. Ampliarlo con un modo de descubrimiento editorial, conservando opiniones como conversaciones y candidatos, no como hechos. [Filtro](/Users/robertodiazvina/Proyectos/activos/flow-console/brain/research-harvesting.mjs:121).
4. **Relaciones demasiado literales.** La búsqueda por palabras elimina términos de tres caracteres o menos: IA, IVA y CSV pueden desaparecer. El catálogo prioriza proyectos por aparición literal de su nombre. Hace falta reconocer siglas, sinónimos, equivalencias de idioma y relaciones temáticas. [Recuperación](/Users/robertodiazvina/Proyectos/activos/flow-console/brain/knowledge.mjs:40).
5. **Feedback incompleto en Distribución.** Guardar una versión reemplaza el texto; abrir Publicación transmite el corregido sin su original. Debe conservar el antes/después y reutilizar el servicio de correcciones ya existente. [Servidor](/Users/robertodiazvina/Proyectos/activos/flow-console/distribucion.mjs:79), [entrada al editor](/Users/robertodiazvina/Proyectos/activos/flow-console/src/Distribucion.jsx:34).
6. **Entregas manuales desconectadas.** Registrar un enlace en Distribución no crea una entrega común ni un evento para Cerebro. El formulario manual de métricas clasifica todo como Instagram o LinkedIn. Hay que admitir destinos arbitrarios y conservar los datos ausentes como ausentes. [Entrega](/Users/robertodiazvina/Proyectos/activos/flow-console/distribucion.mjs:83), [métricas](/Users/robertodiazvina/Proyectos/activos/flow-console/estadisticas.mjs:564).

**Cómo debería funcionar**

El recorrido sería: detectar → valorar → preparar → revisar/corregir → publicar o participar → registrar resultado → aprender.

- **Radar de hoy como entrada.** Noticias, conversaciones, preguntas, agendas locales, etiquetas recurrentes y tendencias. Lectura diaria y botón de actualización manual; generar propuestas cuando existan novedades útiles, sin volver a recomendar lo mismo cada pocos minutos. Mostrar última consulta, ámbito, fuentes fallidas y caducidad.
- **Intereses amplios, editables.** Proyectos propios, tecnología, trabajo, cultura, diseño, creatividad, ciudad y asuntos cotidianos. Ámbitos geográficos elegidos por el usuario. La conexión puede ser directa, cercana o una analogía creativa: Cerebro explica el ángulo y el usuario decide. No hace falta mencionar un producto en cada aportación.
- **Descubrir comunidades.** Buscar lugares e hilos por tema y territorio; comprobar actividad reciente, URL, normas y posibilidades de participar. Diferenciar leer, responder, crear una publicación y enviar un enlace. Una comunidad vecinal puede ser una buena propuesta si hay una conversación concreta en la que aportar algo.
- **Acciones proporcionadas.** Responder tres frases, publicar una idea breve en LinkedIn, mostrar una captura o GIF real, hacer una pregunta, escribir un artículo, aportar un recurso o guardar una idea para la newsletter. El sistema elige el formato; no exige crear antes un artículo en la web.
- **Hashtags con procedencia.** Distinguir una etiqueta descriptiva sugerida, una etiqueta observada, un ritual recurrente y una tendencia medida. Conservar plataforma, fecha, muestras y ámbito. Usar un hashtag de Mastodon no demuestra que sea tendencia en X o en España.
- **Relacionar material y oportunidades.** Buscar primero notas, borradores, imágenes y publicaciones existentes para reducir trabajo. Si falta una captura o demostración, proponer producirla sin afirmar que ya existe.
- **Una ficha que permita decidir.** Qué está pasando; dónde y desde cuándo; enlace y contexto; por qué interesa; relación amplia propuesta; qué aportación haría; etiquetas y evidencia; material pendiente; esfuerzo estimado; plazo útil. Acciones: Preparar respuesta, Crear post, Guardar para newsletter, Posponer y Descartar.
- **Aprender dos cosas diferentes.** Correcciones de texto para la voz; aceptación, rechazo y motivos para mejorar la selección de oportunidades. Después, respuestas, clics y altas confirmadas cuando haya datos. Publicado no equivale a eficaz.

La revisión y edición deben seguir en Publicación; Cerebro investiga y recomienda. Calendario conserva lo aprobado. Estadísticas recoge resultados por destino. La conexión entre oportunidad, pieza, versión y entrega debe conservarse durante todo el recorrido.

**Fuentes que se pueden incorporar de manera realista**

| Fuente | Comprobación y límite |
|---|---|
| [Google Trends España RSS](https://trends.google.com/trending/rss?geo=ES) | Respuesta XML actual comprobada; Google documenta la [exportación RSS](https://support.google.com/trends/answer/3076011?hl=es). Es interés de búsqueda, no audiencia disponible para el autor. |
| [Google News España RSS](https://news.google.com/rss?hl=es&gl=ES&ceid=ES:es) | Respuesta actual comprobada. Sirve para descubrir titulares y después consultar la noticia original. Mantener manejo de fallos y no prometer disponibilidad garantizada. |
| [Menéame, noticias en cola](https://www.meneame.net/rss?status=queued) | RSS actual comprobado. Ciencia, cultura, ocio y tecnología amplían temas. Sus [normas y posibilidades de participar](https://www.meneame.net/faq-es) requieren revisión por destino. |
| [Mastodon](https://docs.joinmastodon.org/methods/trends/) | Tendencias públicas comprobadas en mastodon.social; describen la actividad conocida por esa instancia. Lectura y búsqueda dependen de la configuración de cada servidor. |
| Foros públicos, asociaciones y medios locales | Incorporar RSS y páginas con lectura pública verificada por sitio. Discourse documenta [feeds por categoría y etiqueta](https://meta.discourse.org/t/finding-discourse-rss-feeds/264134). No existe un publicador universal de foros. |
| [X](https://docs.x.com/x-api/trends/trends-by-woeid/introduction) | La API de tendencias requiere conexión y [pago por uso](https://docs.x.com/x-api/getting-started/pricing). Sin una conexión acreditada, ofrecer búsquedas y revisión con sesión; no declarar un rastreo automático existente. |
| [Reddit](https://support.reddithelp.com/hc/en-us/articles/42728983564564-Responsible-Builder-Policy) y [Bluesky](https://bsky.social/about/blog/05-31-2024-search) | Reddit requiere aprobación de API. La prueba pública de searchPosts de Bluesky devolvió 403; esa conexión concreta queda pendiente. No presentarlos como fuentes automáticas gratuitas ya operativas. |

Para los jueves, [X Business documenta históricamente #TBT](https://business.x.com/content/dam/business-twitter/en/resources/downloadables/starter-kit-tweet-brainstorm.pdf#page=2) como formato recurrente. Podría servir para un antes/después de una interfaz, un boceto o un trabajo creativo real. Esa referencia histórica no prueba popularidad actual: habría que observar su uso reciente en el ámbito elegido.

**Tres ejemplos actuales encontrados en esta revisión**

- **Accesibilidad digital e IA inclusiva.** La [ONU acredita la conmemoración del 3 de diciembre de 2026](https://www.un.org/en/observances/day-of-persons-with-disabilities/). Ángulo posible: un obstáculo concreto al usar una aplicación o una mejora comprobada. Puede ser un post corto, una imagen o una conversación. Es una efeméride acreditada; no se ha probado que sea tendencia ni su alcance.
- **IA local para pequeñas empresas.** [CTIC celebraba hoy en Gijón un seminario de 09:30 a 11:30](https://www.gijonimpulsa.es/event/seminario-cticmontar-tu-propia-ia-local-una-opcion-para-proteger-los-datos-de-tu-empresa-y-adaptarla-a-tus-necesidades/). A la hora de esta revisión ya terminó. Puede motivar un comentario posterior sobre requisitos y control de datos, sin afirmar asistencia del usuario ni convertirlo en una invitación a un evento futuro.
- **Diseño, arte y creación local.** [LABShop Invierno está anunciado para el 19–20 de diciembre de 2026](https://www.gijonimpulsa.es/event/labshop-invierno-2026/). Sirve como pista de agenda para explorar conversaciones creativas o colaboraciones. No se han comprobado ni prometido publicaciones, contactos o audiencias.

Estos ejemplos ilustran lo que debe descubrir el radar. Son pistas editoriales verificadas en sus fuentes, no campañas preparadas ni publicaciones realizadas.

**Orden de implementación propuesto, de menos a más invasivo**

1. Corregir fechas, originales del feedback, enlaces de entregas y recuperación del trabajo diario al reiniciar. Conectar los identificadores de oportunidad, pieza y entrega; aprovechar el registro existente de Cerebro y la publicación actual.
2. Unificar necesidades y oportunidades en Radar actual, ampliando los recolectores con fuentes públicas, temas y territorios. Conservar los candidatos en la memoria existente y añadir su clase, procedencia, ámbito y fechas. No mezclar conversación observada con conocimiento verificado.
3. Añadir acciones breves, catálogo de comunidades, etiquetas recurrentes y seguimiento. Ampliar métricas por destino y enviar feedback de selección y texto a Cerebro. Empezar por lectura/adaptación y los publicadores ya probados; cada automatización de un sitio nuevo necesita su adaptador verificado.

Criterios de aceptación: cada propuesta tiene evidencia o se identifica como hipótesis; no se inventan fechas, popularidad o funciones; un hilo vencido no se ofrece como activo; una comunidad nueva tiene su capacidad de lectura y entrega identificada; las correcciones conservan su original; una entrega manual aparece en el registro común; ausencia de métricas no se vuelve cero; revisar/corregir sigue antes de publicar.

**Pruebas y límites de la revisión**

Se inspeccionaron interfaz desplegada, respuestas reales de las API y configuración/documentos de Cerebro en PostgreSQL mediante lectura únicamente. `node scripts/test-distribucion.mjs` pasó con modelo y entrega controlados: adaptación, conservación de títulos/párrafos, persistencia y respuesta inválida. No se probaron nuevas publicaciones externas ni ejecuciones de cuentas sociales. Las capturas permiten describir jerarquía, textos y controles visibles; no acreditan conformidad completa de accesibilidad ni navegación exhaustiva con teclado.

**Capturas de los cinco pasos**

1. Entrada: navegación disponible, enfoque editorial limitado.

![Entrada de Visibilidad](/Users/robertodiazvina/Proyectos/activos/flow-console/docs/revisiones/visibilidad-2026-12-03/01-entrada.jpg)

2. Distribución: adaptación y biblioteca existentes; búsqueda de oportunidades secundaria.

![Adaptar y distribuir](/Users/robertodiazvina/Proyectos/activos/flow-console/docs/revisiones/visibilidad-2026-12-03/02-adaptar.jpg)

3. Actualidad: diagnóstico fechado y fuentes visibles; falta una actualización que lo convierta en radar actual.

![Necesidades y actualidad](/Users/robertodiazvina/Proyectos/activos/flow-console/docs/revisiones/visibilidad-2026-12-03/03-actualidad.jpg)

4. Comunidades: alta genérica disponible; lectura y publicación automática no acreditadas por ese formulario.

![Comunidades y foros](/Users/robertodiazvina/Proyectos/activos/flow-console/docs/revisiones/visibilidad-2026-12-03/04-comunidades.jpg)

5. Oportunidades: ideas libres y de proyectos; sin destino/hilo concreto ni seguimiento de intervención.

![Oportunidades editoriales](/Users/robertodiazvina/Proyectos/activos/flow-console/docs/revisiones/visibilidad-2026-12-03/05-oportunidades.jpg)
