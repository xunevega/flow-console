# Auditoría del aspecto · Flow Console

> **Revisión posterior · 2 de diciembre de 2026.** El análisis original de abajo se conserva como diagnóstico histórico, no como lista íntegra de fallos actuales.
>
> Corregido y probado: cinco propiedades CSS inválidas, especificidad excesiva del formulario que reducía el editor de notas, alturas de la barra móvil, lector de Avisos oculto, indicadores del mini calendario y cabecera/fila Sin hora con offsets independientes. Las acciones principales de Libreta usan el azul común.
>
> Se ha retirado `unified-theme.css`: `template.css` es ahora la capa canónica de aspecto. Las hojas antiguas de estructura continúan; no se afirma haber eliminado todos sus selectores duplicados. Se añade `scripts/test-template.mjs` para detectar propiedades inválidas e importaciones de la capa retirada.
>
> Validación nueva: datos reales de tareas, notas con seis imágenes, listas de avisos y estadísticas; revisión a 1440 y 390 px. El detalle del estado funcional está en `AUDITORIA_FUNCIONALIDAD_REAL.md`. No se publican textos ni se envían correos durante estas pruebas.

**Fecha:** 2 de diciembre de 2026
**Alcance:** toda la interfaz de `flow-console` (7 pantallas + login + modales).
**Método:** lectura de las hojas de estilo, renderizado real con Chrome headless a 1440 px y 390 px, `design_audit` sobre la página de plantilla y `npm run build`.

Este documento describe **qué estaba mal y por qué**, con la evidencia concreta (archivos, selectores, colores y medidas). No es un registro de cambios: los cambios están en `src/template.css` y `template.html` (ver [Qué se hizo](#qué-se-hizo)).

---

## Resumen en cinco líneas

1. Había **tres capas de CSS completas** cargadas a la vez, más cuatro hojas por componente, y **372 selectores definidos en más de un archivo**.
2. Los **tokens se redefinían 5 veces**: `theme.css` tiene tres bloques `:root` propios, cada uno pisando al anterior.
3. El **calendario era otro producto**: un clon de Google Calendar con Arial y su propia paleta Material, añadido al final de `theme.css`.
4. El **botón** tenía **cuatro definiciones** distintas según la capa que ganara: 11 px/900 con sombra neumórfica, 13 px/500 en pastilla, 13 px/500 con relleno gris y 11 px/600 en la barra.
5. Siete apartados compartían **el mismo gris azulado**: los colores de zona existían, pero eran oscuros y casi indistinguibles entre sí.

---

## 1. Tres capas de CSS peleándose

Cada pantalla heredaba el resultado de una carrera de especificidad. Estas eran las capas, en orden de carga:

| Archivo | Tamaño | Selectores | Colores hex distintos | `!important` |
|---|---:|---:|---:|---:|
| `src/styles.css` | 175 KB | 1.439 | 125 | 7 |
| `src/theme.css` | 97 KB | 805 | 108 | 33 |
| `src/unified-theme.css` | 12 KB | 139 | 117 | 7 |
| `src/notes.css` | 9 KB | 98 | propios | — |
| `src/report.css` | 8 KB | 95 | propios | — |
| `src/brain-settings.css` | 3 KB | 35 | propios | — |

**372 selectores estaban definidos en más de un archivo** (`body`, `input`, `select`, `textarea`, `.button`, `.panel`, `.notice`, `.est-cabecera`, `.inbox-workspace`, `.flow-notes`…). El resultado visible dependía de qué archivo se cargara después, no de una decisión de diseño.

La capa `unified-theme.css` era además el intento anterior: **96 líneas añadidas encima de las otras dos**, sin retirar nada. Es el patrón que explicaba la sensación de «otra vez igual»: cada arreglo era una capa nueva sobre el problema, no una sustitución.

---

## 2. Los tokens se redefinían en cadena

`theme.css` contiene **tres bloques `:root`** distintos. El primero define la paleta de papel cálido; el segundo, en mitad del archivo, redefine `--canvas`, `--surface` y `--r-card`; el tercero vuelve a fijar los colores de apartado. `styles.css` tiene otro `:root` más, y `unified-theme.css` un quinto.

Encima había una cadena de alias: `--bg` → `--canvas` → `--surface-3`… de modo que cambiar un valor en el sitio equivocado no cambiaba nada, o cambiaba tres pantallas a la vez.

**Consecuencia:** no existía una fuente de verdad. Ajustar el azul de acción exigía tocar 5 sitios y aun así quedaban botones con el color viejo por reglas de mayor especificidad.

---

## 3. El botón tenía cuatro aspectos

`.button` era el control más usado de la aplicación (`<Button>` aparece 87 veces; hay 204 `<button>` en total). Tenía cuatro definiciones incompatibles:

| Dónde | Cómo era |
|---|---|
| `styles.css` | 11 px, peso 900, radio 10 px, sombra neumórfica doble, minúsculas estiradas |
| `theme.css` §primitivas | 34 px de alto, pastilla (`999px`), 13 px peso 500, fondo transparente |
| `theme.css` §final (línea ~2115) | Fondo `#f0f3f4`, radio 7 px, 13 px peso 500, borde `#c8d1d5` |
| `unified-theme.css` | 34 px, radio 5 px, 11 px, pensado solo para la barra superior |

Y encima, reglas por pantalla: `.flow-planner … .button.primary` pintaba el botón principal del calendario en **azul pálido de estado deshabilitado** (`#d3e3fd`), mientras el resto de pantallas lo pintaba con el color de sección. En la misma sesión convivían un «+ Crear» casi invisible y un «ENTRAR» azul sólido.

---

## 4. El calendario era otro producto dentro del producto

El bloque final de `theme.css` (110 líneas) define un **clon de Google Calendar**:

- `font-family: Arial` en 26 declaraciones, mientras el resto de la app usa Archivo.
- Paleta Material completa: `#1a73e8`, `#d3e3fd`, `#174ea6`, `#dadce0`, `#e8eaed`, `#70757a`, `#f0f1f3`.
- Tipografía de 8, 9 y 10 px en las etiquetas de día, contadores y horas.
- Radios de 4, 5, 7 y 12 px mezclados en la misma vista.
- Estados propios que no existían en ninguna otra pantalla (celda de hoy en círculo azul, fin de semana en rojo, festivo con fondo `#fffafa`).

El resto de la consola se había rediseñado por encima, pero el calendario seguía siendo una piel ajena que solo coincidía en el nombre de las clases.

---

## 5. La tipografía se fue a la deriva

No había una escala: `theme.css` acumulaba **59 declaraciones de `font-family`** (26 de ellas con Arial) y tres stacks conviviendo:

- `Archivo` en el armazón y las pantallas nuevas.
- `Arial` en el calendario y en `report.css`.
- `system-ui` en `notes.css`.

Y **nueve tamaños de 10 px o menos** en `theme.css` (más cinco en `unified-theme.css`): epígrafes a 9 px, avisos a 10 px, etiquetas de botón a 9,5 px. El texto que había que leer estaba por debajo del mínimo legible, y la jerarquía se resolvía con cajas y sombras en lugar de con tamaño y espacio.

---

## 6. El color no formaba sistema

- **125 colores distintos** en `styles.css`, **108** en `theme.css`, **117** en `unified-theme.css` (12 KB de archivo).
- Los siete colores de apartado existían (`--sec-calendario`, `--sec-avisos`…) pero eran `#b03a15`, `#8a5806`, `#56622a`, `#0e5147`, `#2f5d7c`, `#5f4569`, `#8a3450`: todos oscuros, apagados y a un paso de distancia entre sí. En pantalla no se distinguía «Avisos» de «Calendario» sin leer la etiqueta.
- El azul de acción se usaba también como decoración (marcas de sección, iconos, gráficos), así que dejaba de significar «actuar aquí».
- El resultado era un lienzo gris azulado uniforme con tarjetas blancas flotando: todas las zonas se veían igual.

---

## 7. Siete pantallas, siete cabeceras distintas

Cada vista resolvía la cabecera a su manera:

| Pantalla | Cabecera |
|---|---|
| Calendario | Barra con flechas + mes + controles, dentro de una tarjeta |
| Avisos | Título en la columna izquierda, sin cabecera de página |
| Libreta | Título 20 px en la barra lateral, sin cabecera |
| Publicación | Tarjeta con epígrafe + titular + párrafo, muy alta |
| Visibilidad | Tarjeta con titular y chips de estado a la derecha, dentro de otra tarjeta |
| Mi voz | Igual, pero con el párrafo **fuera** de la tarjeta |
| Estadísticas | Tarjeta con titular y selects, y debajo un informe con su propio encabezado |

No compartían ni el tamaño del titular, ni el sitio del párrafo, ni el alto, ni el color. El mismo nivel de jerarquía se veía de siete formas.

---

## 8. Controles que no parecían controles

- Las acciones «ABRIR →» de Publicación eran una **pastilla de 9,5 px** con sombra, sin borde real.
- Las de Visibilidad eran texto dentro de una fila tintada, sin área de pulsación clara.
- «Guardar reglas», «Añadir ejemplo» y «Leer y añadir» se veían **pálidos incluso cuando estaban activos**, porque el estilo heredado usaba fondos tenues para todo.
- Los enlaces de la barra tenían 24 px de alto y se confundían con etiquetas.
- Los desplegables no mostraban flecha en varias pantallas (el `appearance` nativo se perdía entre capas).

---

## 9. Errores y estados vacíos duplicados o incoherentes

- El error de la API salía **dos veces**: un `toast` flotante abajo a la derecha (`.global-error`, `position: fixed`) y el aviso en línea de la vista (`.notice.error`). El flotante tapaba contenido.
- Los estados vacíos tenían tres formas distintas: texto suelto («No hay avisos en esta carpeta»), tarjeta con icono grande y botón («Tus ideas, en su sitio»), y texto centrado sin más («Selecciona un aviso para leerlo»).
- Los avisos de error, éxito e información compartían el mismo bloque con distinto color, sin borde izquierdo ni jerarquía, y a 10 px.

---

## 10. Los detalles que delataban el collage

- **27 radios distintos** en `styles.css` y **19** en `theme.css` (de 2 px a 34 px, más `50 %` y `999px`).
- Sombras neumórficas (`4px 4px 10px` cálidas) conviviendo con sombras planas frías.
- Iconos de la libreta hechos con glifos sueltos (`▤`, `☆`, `▱`, `♲`, `＋`) sin ancho fijo: cada uno se alineaba a su manera y cambiaba de color con el estado.
- Cabeceras de panel con tinte distinto por bloque (`--block-tint` mezclado con verde, azul y lavanda) en «Mi voz», aunque toda la pantalla fuera de un solo apartado.
- `!important` como herramienta de trabajo: 33 en `theme.css`, 7 en cada una de las otras dos capas.

---

## Qué se hizo

| Problema | Solución | Dónde |
|---|---|---|
| Tres capas peleándose | Una plantilla que se carga la última y manda, con bloque de cierre para lo que las capas viejas repintan | `src/template.css` |
| Tokens duplicados | Los nombres antiguos (`--canvas`, `--ink-1`, `--accent`…) apuntan a los tokens nuevos | `src/template.css` §1 |
| Cuatro botones | Una sola geometría (36 px, radio 8, 14 px/600) con variantes primario / normal / peligro / aviso / deshabilitado | `src/template.css` §5 y §19 |
| Calendario ajeno | Mismos selectores, recoloreados a los tokens y tipografía del sistema; fuera Arial y la paleta Material | `src/theme.css` (bloque final) + `§17` |
| Tipografía a la deriva | Una familia y seis tamaños: 11 / 12 / 14 / 16 / 20 / 26 | `src/template.css` §1 |
| Color sin sistema | Siete zonas con tinte, tinta y línea propios; el azul queda para la acción | `src/template.css` §1 |
| Siete cabeceras | Una sola forma de cabecera de sección, mapeada sobre las clases existentes | `src/template.css` §4 |
| Controles invisibles | Botones con borde, relleno y estados; «Abrir →» y acciones sueltas pasan a botón | `src/template.css` §5, §14 |
| Errores duplicados | El error global deja de flotar y se coloca como banda bajo la barra | `src/template.css` §9 |
| Estados vacíos dispares | Misma forma para todos: superficie, borde discontinuo y texto que dice qué hacer | `src/template.css` §10 |
| Iconos sueltos | Glifos con ancho fijo y color de estado | `src/NotesWorkspace.jsx` + `§12` |
| Sin referencia viva | Página de plantilla con paleta, botones, formularios, paneles y escala | `template.html` |

**Verificación:** `npm run build` correcto; capturas de las siete vistas a 1440 px y a 390 px sin desbordamiento; `design_audit` sin fallos de contraste y con seis tamaños de texto.

---

## Lo que queda pendiente

1. **Las capas antiguas siguen en el proyecto.** `styles.css` y `theme.css` no se han borrado; la plantilla las domina, pero siguen ahí y cualquier cambio futuro en ellas puede volver a colarse. El siguiente paso natural es vaciar de `theme.css` todo lo que ya no aporte y quedarse solo con la estructura.
2. **El error de la API se sigue mostrando dos veces** (banda global + aviso de la vista). Es un comportamiento del código, no del CSS: conviene decidir si el aviso local desaparece cuando el global ya lo cuenta.
3. **El calendario conserva alguna rareza de maquetación heredada**, como la fila «Sin hora» que roza la primera hora al hacer scroll. No es de la plantilla, viene del clon original.
4. **La verificación con datos reales está pendiente**: sin base de datos en local, se han validado estructura y estados vacíos, pero no tablas llenas, textos largos ni listas de 200 filas — los tres casos donde un sistema de aspecto se rompe de verdad.
5. **La paleta tiene 18 colores no neutros** y el audit lo marca. Es deliberado: siete son zonas y el resto, estados. Si se quiere bajar de ahí, hay que reducir zonas, no estados.

---

## Cómo reproducirlo

```bash
npm run dev          # consola en http://localhost:5173
                     # plantilla en http://localhost:5173/template.html
npm run build        # comprueba que la plantilla entra en el bundle
```

Capturas de referencia en `docs/plantilla/`.
