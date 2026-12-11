// Pantalla de Estadísticas: todo en una página, de arriba abajo:
// avisos → cada red → ritmo de publicación → lo mejor → web → Agenda y n8n → control (objetivos y LinkedIn a mano).
const REDES = ["linkedin", "instagram", "pinterest", "youtube", "blog"];
const NOMBRE = { linkedin: "LinkedIn", instagram: "Instagram", pinterest: "Pinterest", youtube: "YouTube", blog: "Blog" };
const COLOR = { linkedin: "var(--s-linkedin)", instagram: "var(--s-instagram)", pinterest: "var(--s-pinterest)", youtube: "var(--s-youtube)", blog: "var(--s-blog)" };
const NIVEL = { alto: ["!", "Urgente"], medio: ["▲", "Atención"], info: ["i", "Nota"] };
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];

const $ = (id) => document.getElementById(id);
const fmt = new Intl.NumberFormat("es-ES");
const num = (v) => (v === null || v === undefined ? "—" : fmt.format(v));
const fechaCorta = (iso) => { const d = String(iso || "").slice(0, 10); return d ? `${Number(d.slice(8, 10))} ${MESES_CORTOS[Number(d.slice(5, 7)) - 1]}` : ""; };
const nombreMes = (mes) => `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`;

/** Crea elementos: h("div", { class: "x", onclick }, hijos…). */
function h(tag, attrs = {}, ...hijos) {
  const svg = ["svg", "rect", "line", "path", "circle", "text", "g", "title"].includes(tag);
  const el = svg ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "style" && typeof v === "object") for (const [prop, val] of Object.entries(v)) el.style.setProperty(prop, val);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const x of hijos.flat(Infinity)) if (x !== null && x !== undefined && x !== false) el.append(x instanceof Node ? x : String(x));
  return el;
}

async function api(metodo, ruta, cuerpo) {
  const op = { method: metodo, credentials: "same-origin", headers: {} };
  if (cuerpo !== undefined) { op.body = JSON.stringify(cuerpo); op.headers["Content-Type"] = "application/json"; }
  const r = await fetch(ruta, op);
  if (r.status === 401) { location.href = "/"; throw new Error("Hay que entrar con la clave."); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `Error ${r.status}`);
  return d;
}

// ---------- Piezas pequeñas ----------
/** Cambio frente al periodo anterior: «▲ 12 %» en verde o «▼ 3 %» en rojo (con flecha, no solo color). */
function cambio(valor, anterior, menosEsMejor = false) {
  if (valor == null || anterior == null) return null;
  if (anterior === 0) return valor === 0 ? null : h("span", { class: "cambio sube", title: "Antes: 0" }, "nuevo");
  const p = Math.round(((valor - anterior) / anterior) * 100);
  if (p === 0) return h("span", { class: "cambio igual", title: `Antes: ${num(anterior)}` }, "= igual");
  const bueno = menosEsMejor ? p < 0 : p > 0;
  return h("span", { class: `cambio ${bueno ? "sube" : "baja"}`, title: `Periodo anterior: ${num(anterior)}` }, `${p > 0 ? "▲" : "▼"} ${Math.abs(p)} %`);
}

function cifras(lista = []) {
  const visibles = lista.filter((c) => c.valor != null);
  if (!visibles.length) return null;
  return h("dl", { class: "cifras" }, visibles.map((c) => h("div", { class: "cifra" },
    h("dt", {}, c.etiqueta),
    h("dd", {}, h("b", {}, num(c.valor)), " ", cambio(c.valor, c.anterior, c.menosEsMejor)),
  )));
}

/** Línea pequeña de seguidores (sin ejes): solo la forma de la evolución. */
function minilinea(serie, color) {
  if (!serie || serie.length < 2) return null;
  const W = 120, H = 32, vals = serie.map((p) => p.valor);
  const min = Math.min(...vals), max = Math.max(...vals), rango = max - min || 1;
  const pts = serie.map((p, i) => [(i / (serie.length - 1)) * (W - 4) + 2, H - 3 - ((p.valor - min) / rango) * (H - 6)]);
  return h("svg", { class: "minilinea", viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img", "aria-label": `Seguidores: de ${num(vals[0])} el ${fechaCorta(serie[0].fecha)} a ${num(vals.at(-1))} el ${fechaCorta(serie.at(-1).fecha)}` },
    h("path", { d: "M" + pts.map((p) => p.map((x) => x.toFixed(1)).join(",")).join("L"), fill: "none", stroke: color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }),
    h("circle", { cx: pts.at(-1)[0], cy: pts.at(-1)[1], r: 3, fill: color }),
  );
}

const estadoChip = (f) => {
  if (!f) return null;
  if (f.estado === "ok") return null;
  const t = { sin_conectar: "Sin conectar", error: "Error", a_mano: "Datos a mano", sin_datos: "Sin datos" }[f.estado] || f.estado;
  return h("span", { class: `chip ${f.estado}` }, t);
};

// ---------- Secciones ----------
function seccionAvisos(d) {
  if (!d.avisos.length) return h("section", { class: "avisos vacio" }, h("p", {}, "✓ Todo en orden: nada que revisar en este periodo."));
  return h("section", { class: "avisos", "aria-label": "Avisos" },
    h("h2", {}, "Para revisar"),
    h("ul", {}, d.avisos.map((a) => h("li", { class: `aviso ${a.nivel}` },
      h("span", { class: "icono", "aria-hidden": "true" }, NIVEL[a.nivel][0]),
      h("span", { class: "nivel" }, NIVEL[a.nivel][1]),
      h("span", { class: "texto" }, a.texto),
      a.enlace ? h("a", { href: a.enlace }, "Ir") : null,
    ))));
}

function tarjetaRed(red, d) {
  const f = red === "blog" ? d.web : d.redes[red];
  const fl = d.flow.porRed[red];
  const seg = d.seguidores[red];
  const cuenta = f?.estado === "ok" ? f.cuenta : red === "linkedin" && f?.mes ? `Datos de ${nombreMes(f.mes)}` : red === "blog" && f?.estado === "ok" ? `Visitas según ${f.fuente}` : "";
  const objetivo = fl.objetivoPeriodo ? h("span", { class: fl.publicadas >= fl.objetivoPeriodo ? "ok" : "corto" }, ` de ${String(fl.objetivoPeriodo).replace(".", ",")} previstas`) : null;
  return h("article", { class: "tarjeta red", style: { "--color": COLOR[red] } },
    h("header", {},
      h("span", { class: "punto", "aria-hidden": "true" }),
      h("h3", {}, NOMBRE[red]),
      estadoChip(f),
      h("span", { class: "hueco" }),
      h("small", { class: "tenue" }, cuenta),
    ),
    red !== "blog" ? h("div", { class: "seguidores" },
      h("div", {}, h("b", { class: "grande" }, num(seg?.actual)), h("span", { class: "tenue" }, " seguidores "),
        seg?.cambio != null ? h("span", { class: `cambio ${seg.cambio >= 0 ? "sube" : "baja"}`, title: seg.desde ? `Desde el ${fechaCorta(seg.desde)}` : "" }, `${seg.cambio > 0 ? "▲ +" : seg.cambio < 0 ? "▼ " : "= "}${num(seg.cambio)}`) : null),
      minilinea(seg?.serie, COLOR[red]),
    ) : null,
    h("p", { class: "ritmo" },
      h("b", {}, num(fl.publicadas)), fl.publicadas === 1 ? " publicada desde Flow" : " publicadas desde Flow", objetivo, " ", cambio(fl.publicadas, fl.publicadasAnterior),
      h("br"),
      h("small", { class: "tenue" },
        fl.ultima ? `Última hace ${fl.diasSin} ${fl.diasSin === 1 ? "día" : "días"}` : "Aún nada publicado desde Flow",
        fl.borradores ? ` · ${fl.borradores} ${fl.borradores === 1 ? "borrador" : "borradores"}` : ""),
    ),
    f?.estado === "ok" || f?.estado === "a_mano" ? cifras(f.cifras) : null,
    red === "blog" && d.google?.estado === "ok" ? h("div", { class: "subbloque" }, h("h4", {}, "En Google"), cifras(d.google.cifras)) : null,
    f && !["ok", "a_mano"].includes(f.estado) ? h("p", { class: "tenue detalle" }, red === "linkedin" ? "LinkedIn no da estadísticas por API a perfiles personales: apunta las cifras del mes abajo, en «LinkedIn a mano»." : f.detalle) : null,
    f?.estado === "ok" && f.totales?.some((t) => t.valor != null) ? h("p", { class: "tenue totales" }, f.totales.filter((t) => t.valor != null).map((t) => `${t.etiqueta}: ${num(t.valor)}`).join(" · ")) : null,
    ...(f?.avisos || []).map((a) => h("p", { class: "nota" }, a)),
  );
}

/** Barras apiladas: publicaciones por semana y red (12 semanas), con tooltip, leyenda y tabla. */
function graficaRitmo(semanas) {
  const W = 720, H = 220, M = { t: 12, r: 8, b: 28, l: 30 };
  const total = (s) => REDES.reduce((a, r) => a + s[r], 0);
  const max = Math.max(4, ...semanas.map(total));
  const paso = max <= 6 ? 1 : max <= 12 ? 2 : 5;
  const tope = Math.ceil(max / paso) * paso;
  const ancho = (W - M.l - M.r) / semanas.length;
  const y = (v) => H - M.b - (v / tope) * (H - M.t - M.b);
  const tip = h("div", { class: "tip", hidden: true });
  const svg = h("svg", { viewBox: `0 0 ${W} ${H}`, class: "grafica", role: "img", "aria-label": "Publicaciones por semana y red, últimas 12 semanas" });
  for (let v = 0; v <= tope; v += paso) {
    svg.append(h("line", { x1: M.l, x2: W - M.r, y1: y(v), y2: y(v), class: v ? "rejilla" : "base" }));
    svg.append(h("text", { x: M.l - 6, y: y(v) + 4, class: "eje", "text-anchor": "end" }, v));
  }
  semanas.forEach((s, i) => {
    const x = M.l + i * ancho + ancho * 0.2, w = ancho * 0.6;
    let acum = 0;
    const g = h("g", { class: "columna" });
    const segs = REDES.filter((r) => s[r]);
    segs.forEach((r, j) => {
      const y0 = y(acum), y1 = y(acum + s[r]);
      acum += s[r];
      const alto = Math.max(0, y0 - y1 - (j < segs.length - 1 ? 2 : 0)); // 2 px de separación entre tramos
      const arriba = j === segs.length - 1;
      g.append(h("path", { d: barra(x, y1, w, alto, arriba ? 4 : 0), fill: COLOR[r] }));
    });
    // Zona de ratón más grande que la barra.
    g.append(h("rect", { x: M.l + i * ancho, y: M.t, width: ancho, height: H - M.t - M.b, fill: "transparent",
      onmouseenter: (e) => {
        tip.hidden = false;
        tip.replaceChildren(h("b", {}, `Semana del ${fechaCorta(s.semana)}`), ...REDES.filter((r) => s[r]).map((r) => h("div", {}, h("span", { class: "punto", style: { background: COLOR[r] } }), `${NOMBRE[r]}: ${s[r]}`)), total(s) ? h("div", {}, `Total: ${total(s)}`) : h("div", { class: "tenue" }, "Nada publicado"));
        const caja = svg.getBoundingClientRect();
        tip.style.left = `${((M.l + (i + 0.5) * ancho) / W) * caja.width}px`;
        tip.style.top = `${(y(total(s)) / H) * caja.height}px`;
        g.classList.add("activa");
      },
      onmouseleave: () => { tip.hidden = true; g.classList.remove("activa"); } }));
    if (i % 2 === (semanas.length - 1) % 2) svg.append(h("text", { x: M.l + (i + 0.5) * ancho, y: H - 8, class: "eje", "text-anchor": "middle" }, fechaCorta(s.semana)));
    svg.append(g);
  });
  const usadas = REDES.filter((r) => semanas.some((s) => s[r]));
  const tabla = h("table", { class: "tabla", hidden: true },
    h("thead", {}, h("tr", {}, h("th", {}, "Semana del"), REDES.map((r) => h("th", {}, NOMBRE[r])), h("th", {}, "Total"))),
    h("tbody", {}, semanas.map((s) => h("tr", {}, h("td", {}, fechaCorta(s.semana)), REDES.map((r) => h("td", {}, s[r])), h("td", {}, h("b", {}, total(s)))))));
  const boton = h("button", { class: "boton discreto pequeno", onclick: () => { tabla.hidden = !tabla.hidden; marco.hidden = !tabla.hidden; boton.textContent = tabla.hidden ? "Ver como tabla" : "Ver gráfica"; } }, "Ver como tabla");
  const marco = h("div", { class: "marco-grafica" }, svg, tip);
  return h("div", {},
    h("div", { class: "leyenda" }, (usadas.length ? usadas : REDES).map((r) => h("span", {}, h("span", { class: "punto", style: { background: COLOR[r] } }), NOMBRE[r])), h("span", { class: "hueco" }), boton),
    marco, tabla);
}
const barra = (x, y, w, alto, r) => {
  if (alto <= 0) return "";
  r = Math.min(r, alto, w / 2);
  return `M${x},${y + alto}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + alto}Z`;
};

/** Visitas por día: línea con cruz y tooltip al pasar el ratón. */
function graficaDiaria(serie, etiqueta) {
  if (!serie?.length) return null;
  const W = 720, H = 200, M = { t: 12, r: 10, b: 26, l: 38 };
  const max = Math.max(1, ...serie.map((p) => p.valor || 0));
  const paso = Math.pow(10, Math.floor(Math.log10(max)));
  const tope = Math.ceil(max / paso) * paso;
  const x = (i) => M.l + (serie.length === 1 ? 0.5 : i / (serie.length - 1)) * (W - M.l - M.r);
  const y = (v) => H - M.b - (v / tope) * (H - M.t - M.b);
  const svg = h("svg", { viewBox: `0 0 ${W} ${H}`, class: "grafica", role: "img", "aria-label": `${etiqueta} por día` });
  for (const v of [0, tope / 2, tope]) {
    svg.append(h("line", { x1: M.l, x2: W - M.r, y1: y(v), y2: y(v), class: v ? "rejilla" : "base" }));
    svg.append(h("text", { x: M.l - 6, y: y(v) + 4, class: "eje", "text-anchor": "end" }, fmt.format(v)));
  }
  const cada = Math.ceil(serie.length / 7);
  serie.forEach((p, i) => { if (i % cada === 0) svg.append(h("text", { x: x(i), y: H - 8, class: "eje", "text-anchor": "middle" }, fechaCorta(p.fecha))); });
  svg.append(h("path", { d: "M" + serie.map((p, i) => `${x(i).toFixed(1)},${y(p.valor || 0).toFixed(1)}`).join("L"), fill: "none", stroke: "var(--s-blog)", "stroke-width": 2, "stroke-linejoin": "round" }));
  const cruz = h("line", { class: "cruz", y1: M.t, y2: H - M.b, hidden: true });
  const punto = h("circle", { r: 4, fill: "var(--s-blog)", stroke: "#fff", "stroke-width": 2, hidden: true });
  svg.append(cruz, punto);
  const tip = h("div", { class: "tip", hidden: true });
  svg.append(h("rect", { x: M.l, y: M.t, width: W - M.l - M.r, height: H - M.t - M.b, fill: "transparent",
    onmousemove: (e) => {
      const caja = svg.getBoundingClientRect();
      const px = ((e.clientX - caja.left) / caja.width) * W;
      const i = Math.max(0, Math.min(serie.length - 1, Math.round(((px - M.l) / (W - M.l - M.r)) * (serie.length - 1))));
      const p = serie[i];
      for (const el of [cruz, punto]) el.removeAttribute("hidden");
      cruz.setAttribute("x1", x(i)); cruz.setAttribute("x2", x(i));
      punto.setAttribute("cx", x(i)); punto.setAttribute("cy", y(p.valor || 0));
      tip.hidden = false;
      tip.replaceChildren(h("b", {}, fechaCorta(p.fecha)), h("div", {}, `${etiqueta}: ${num(p.valor)}`));
      tip.style.left = `${(x(i) / W) * caja.width}px`;
      tip.style.top = `${(y(p.valor || 0) / H) * caja.height}px`;
    },
    onmouseleave: () => { cruz.setAttribute("hidden", ""); punto.setAttribute("hidden", ""); tip.hidden = true; } }));
  return h("div", { class: "marco-grafica" }, svg, tip);
}

function listaSimple(titulo, filas, unidad) {
  if (!filas?.length) return null;
  const max = Math.max(...filas.map((f) => f.valor || 0), 1);
  return h("div", { class: "lista-simple" }, h("h4", {}, titulo),
    h("ol", {}, filas.map((f) => h("li", {}, h("span", { class: "nombre", title: f.nombre }, f.nombre), h("span", { class: "barrita", style: { width: `${((f.valor || 0) / max) * 100}%` } }), h("b", {}, num(f.valor)), unidad ? h("small", { class: "tenue" }, ` ${unidad}`) : null))));
}

function seccionMejor(d) {
  const grupos = ["instagram", "pinterest", "youtube", "blog"].map((red) => [red, d.piezas.filter((p) => p.red === red).sort((a, b) => b.valor - a.valor).slice(0, 5)]).filter(([, l]) => l.length);
  const li = d.flow.porRed.linkedin.lista;
  if (!grupos.length && !li.length) return h("p", { class: "tenue" }, "Nada publicado en este periodo (o las redes no están conectadas).");
  return h("div", { class: "rejilla-mejor" },
    grupos.map(([red, lista]) => {
      // Como mucho 4 columnas de cifras: las que tengan algún dato.
      const columnas = lista[0].cifras.map((c, i) => [c.etiqueta, i]).filter(([, i]) => lista.some((p) => p.cifras[i]?.valor != null)).slice(0, 4);
      return h("div", { class: "tarjeta mejor", style: { "--color": COLOR[red] } },
      h("h3", {}, h("span", { class: "punto", "aria-hidden": "true" }), NOMBRE[red]),
      h("table", { class: "tabla" },
        h("thead", {}, h("tr", {}, h("th", {}, ""), columnas.map(([e]) => h("th", { class: "n" }, e)))),
        h("tbody", {}, lista.map((p) => h("tr", {},
          h("td", { class: "pieza" },
            p.imagen ? h("img", { src: p.imagen, alt: "", loading: "lazy" }) : null,
            h("span", {}, h("a", { href: p.url, target: "_blank", rel: "noopener" }, p.titulo), h("br"), h("small", { class: "tenue" }, fechaCorta(p.fecha), p.flowId ? " · " : "", p.flowId ? h("a", { href: `/#${red}/${p.flowId}` }, "abrir en Flow") : null, p.nota ? ` · ${p.nota}` : "")),
          ),
          columnas.map(([, i]) => h("td", { class: "n" }, num(p.cifras[i]?.valor))))))),
      );
    }),
    li.length ? h("div", { class: "tarjeta mejor", style: { "--color": COLOR.linkedin } },
      h("h3", {}, h("span", { class: "punto", "aria-hidden": "true" }), "LinkedIn"),
      h("p", { class: "tenue" }, "LinkedIn no da las cifras de cada artículo por API: míralas en el propio artículo."),
      h("ul", { class: "articulos" }, li.map((a) => h("li", {}, a.url ? h("a", { href: a.url, target: "_blank", rel: "noopener" }, a.titulo) : a.titulo, h("small", { class: "tenue" }, ` · ${fechaCorta(a.fecha)} · `), h("a", { href: `/#linkedin/${a.id}` }, "abrir en Flow"))))) : null,
  );
}

function seccionWeb(d) {
  const w = d.web, g = d.google;
  if (w?.estado !== "ok" && g?.estado !== "ok") {
    return h("p", { class: "tenue" }, "La web aún no está conectada a Flow. ", w?.detalle || "");
  }
  return h("div", { class: "columnas" },
    w?.estado === "ok" ? h("div", { class: "tarjeta" }, h("h3", {}, `${w.serieEtiqueta || "Visitas"} por día`), graficaDiaria(w.diario, w.serieEtiqueta || "Visitas") || h("p", { class: "tenue" }, "Sin datos por día.")) : null,
    h("div", { class: "tarjeta" },
      w?.estado === "ok" ? listaSimple("Páginas más vistas", w.paginas, "") : null,
      w?.estado === "ok" ? listaSimple("De dónde llegan", w.origenes, "") : null,
      g?.estado === "ok" && g.consultas?.length ? h("div", { class: "lista-simple" }, h("h4", {}, "Qué buscan en Google para encontrarte"),
        h("table", { class: "tabla" }, h("thead", {}, h("tr", {}, h("th", {}, "Búsqueda"), h("th", { class: "n" }, "Clics"), h("th", { class: "n" }, "Veces que sales"), h("th", { class: "n" }, "Posición"))),
          h("tbody", {}, g.consultas.map((c) => h("tr", {}, h("td", {}, c.nombre), h("td", { class: "n" }, num(c.clics)), h("td", { class: "n" }, num(c.impresiones)), h("td", { class: "n" }, String(c.posicion).replace(".", ","))))))) : null,
      g && g.estado !== "ok" ? h("p", { class: "tenue detalle" }, "Google (Search Console): ", g.detalle) : null,
    ),
  );
}

function tile(valor, etiqueta, clase = "") {
  return h("div", { class: `tile ${clase}` }, h("b", {}, valor), h("span", {}, etiqueta));
}

function seccionAgenda(d) {
  const a = d.agenda, n = d.n8n;
  const cumplimiento = a?.planeadas ? Math.round((a.hechas / a.planeadas) * 100) : null;
  const linea = (x) => h("li", {}, h("span", { class: "tenue" }, `${fechaCorta(x.fecha)}${x.hora ? ` ${x.hora}` : ""} · `), x.titulo);
  return h("div", { class: "columnas" },
    a ? h("div", { class: "tarjeta" }, h("h3", {}, "Agenda"),
      h("div", { class: "tiles" },
        tile(cumplimiento == null ? "—" : `${cumplimiento} %`, `hecho de lo planeado (${a.hechas} de ${a.planeadas})`),
        tile(num(a.atrasadas), "atrasadas", a.atrasadas ? "mal" : ""),
        tile(num(a.proximas), "para los próximos 7 días"),
        tile(num(a.resueltasEnPeriodo), "resueltas en el periodo"),
      ),
      h("div", { class: "tiles" },
        tile(num(a.flujos.bien), "flujos que fueron bien", ""),
        tile(num(a.flujos.mal + a.flujos.perdidos), "flujos que fallaron o no se lanzaron", a.flujos.mal + a.flujos.perdidos ? "mal" : ""),
        tile(num(a.flujos.armados), "flujos armados esperando su hora"),
      ),
      a.listaAtrasadas.length ? h("div", {}, h("h4", {}, "Atrasadas"), h("ul", { class: "acciones" }, a.listaAtrasadas.map(linea))) : null,
      a.listaProximas.length ? h("div", {}, h("h4", {}, "Lo próximo"), h("ul", { class: "acciones" }, a.listaProximas.map(linea))) : null,
      h("p", {}, h("a", { href: "/agenda" }, "Abrir la Agenda →")),
    ) : null,
    h("div", { class: "tarjeta" }, h("h3", {}, "n8n"),
      n?.estado === "ok" ? [
        h("div", { class: "tiles" },
          tile(`${n.flujosActivos} de ${n.flujosTotal}`, "flujos encendidos"),
          tile(num(n.ejecuciones), "ejecuciones en el periodo"),
          tile(n.ejecuciones ? `${Math.round((n.bien / n.ejecuciones) * 100)} %` : "—", "salieron bien"),
          tile(num(n.mal), "fallaron", n.mal ? "mal" : ""),
        ),
        n.fallosPorFlujo.length ? h("div", {}, h("h4", {}, "Flujos que más fallan"), h("ul", { class: "acciones" }, n.fallosPorFlujo.map((f) => h("li", {}, `${f.flujo} · `, h("b", {}, f.veces), f.veces === 1 ? " vez" : " veces")))) : null,
      ] : n?.pideClave ? formClaveN8n() : h("p", { class: "tenue detalle" }, n?.detalle || "Sin datos de n8n.", " Lo que lanza la Agenda sí se cuenta a la izquierda."),
      h("p", {}, h("a", { href: "/n8n" }, "Abrir n8n →")),
    ),
  );
}

/** Pegar la clave de la API de n8n (se crea dentro de n8n: Ajustes → n8n API → Crear una clave). */
function formClaveN8n() {
  return h("form", { class: "clave-n8n", onsubmit: async (e) => {
    e.preventDefault();
    const boton = e.target.querySelector("button");
    boton.disabled = true;
    try {
      await api("PUT", "/api/estadisticas/n8n-clave", { clave: e.target.clave.value });
      avisar("Clave de n8n guardada.");
      cargar(false);
    } catch (err) {
      avisar(err.message, true);
      boton.disabled = false;
    }
  } },
    h("p", { class: "tenue" }, "Para ver todas las ejecuciones de n8n (no solo las de la Agenda), n8n pide una clave que solo se crea desde dentro de n8n, con tu usuario:"),
    h("ol", { class: "pasos" },
      h("li", {}, "Abre ", h("a", { href: "/n8n", target: "_blank" }, "n8n"), " y entra en ", h("b", {}, "Settings → n8n API"), "."),
      h("li", {}, "Pulsa ", h("b", {}, "Create an API key"), ", ponle de nombre «Flow» y copia la clave."),
      h("li", {}, "Pégala aquí:"),
    ),
    h("div", { class: "fila-clave" }, h("input", { name: "clave", type: "password", autocomplete: "off", placeholder: "Clave de la API de n8n", required: true }), h("button", { class: "boton primario" }, "Guardar")),
  );
}

function seccionControl(d, recargar) {
  // Objetivos: publicaciones por semana en cada red y días máximos sin publicar.
  const o = d.objetivos || {};
  const formObj = h("form", { class: "tarjeta form-objetivos", onsubmit: async (e) => {
    e.preventDefault();
    const datos = Object.fromEntries(new FormData(e.target));
    try { await api("PUT", "/api/estadisticas/objetivos", datos); avisar("Objetivos guardados."); recargar(); } catch (err) { avisar(err.message, true); }
  } },
    h("h3", {}, "Objetivos"),
    h("p", { class: "tenue" }, "Cuántas publicaciones quieres hacer por semana en cada red. Si vas por detrás, sale un aviso arriba."),
    h("div", { class: "campos" }, REDES.map((r) => h("label", {}, h("span", {}, h("span", { class: "punto", style: { background: COLOR[r] } }), NOMBRE[r]),
      h("input", { name: r, type: "number", min: 0, max: 50, step: 0.5, value: o[r] ?? "", placeholder: "—", inputmode: "decimal" }), h("small", { class: "tenue" }, "por semana")))),
    h("label", { class: "linea" }, "Avisar si pasan más de ", h("input", { name: "diasSinPublicar", type: "number", min: 1, max: 365, value: o.diasSinPublicar ?? 14 }), " días sin publicar en una red."),
    h("button", { class: "boton primario" }, "Guardar objetivos"),
  );

  // LinkedIn a mano: un mes cada vez.
  const li = d.redes.linkedin;
  const meses = li.meses || {};
  const mesActual = d.hoy.slice(0, 7);
  const opciones = Array.from({ length: 13 }, (_, i) => { const f = new Date(Date.UTC(Number(mesActual.slice(0, 4)), Number(mesActual.slice(5, 7)) - 1 - i, 1)); return f.toISOString().slice(0, 7); });
  const porDefecto = Number(d.hoy.slice(8)) < 10 ? opciones[1] : opciones[0];
  const CAMPOS = [["seguidores", "Seguidores"], ["impresiones", "Impresiones"], ["reacciones", "Reacciones"], ["comentarios", "Comentarios"], ["compartidos", "Compartidos"], ["visitas_perfil", "Visitas al perfil"]];
  const selMes = h("select", { name: "mes" }, opciones.map((m) => h("option", { value: m, selected: m === porDefecto }, `${nombreMes(m)}${meses[m] ? " ✓" : ""}`)));
  const campos = h("div", { class: "campos" });
  const pintarCampos = () => {
    const v = meses[selMes.value] || {};
    campos.replaceChildren(...CAMPOS.map(([k, e]) => h("label", {}, h("span", {}, e), h("input", { name: k, type: "number", min: 0, value: v[k] ?? "", inputmode: "numeric" }))),
      h("label", { class: "ancho" }, h("span", {}, "Nota"), h("input", { name: "nota", type: "text", maxlength: 500, value: v.nota || "", placeholder: "Opcional: qué pasó este mes" })));
  };
  selMes.addEventListener("change", pintarCampos);
  pintarCampos();
  const formLi = h("form", { class: "tarjeta form-linkedin", id: "linkedin-a-mano", onsubmit: async (e) => {
    e.preventDefault();
    const datos = Object.fromEntries(new FormData(e.target));
    try { await api("PUT", `/api/estadisticas/linkedin/${datos.mes}`, datos); avisar("Cifras de LinkedIn guardadas."); recargar(); } catch (err) { avisar(err.message, true); }
  } },
    h("h3", {}, h("span", { class: "punto", style: { background: COLOR.linkedin } }), " LinkedIn a mano"),
    h("p", { class: "tenue" }, "LinkedIn no deja leer las estadísticas de un perfil personal. Cópialas una vez al mes desde ",
      h("a", { href: "https://www.linkedin.com/dashboard/", target: "_blank", rel: "noopener" }, "tu panel de LinkedIn"), " (Analíticas → últimos 28 días o el mes)."),
    h("label", { class: "linea" }, "Mes: ", selMes),
    campos,
    h("button", { class: "boton primario" }, "Guardar"),
    Object.keys(meses).length ? h("div", { class: "desliza" }, h("table", { class: "tabla historial" },
      h("thead", {}, h("tr", {}, h("th", {}, "Mes"), CAMPOS.map(([, e]) => h("th", { class: "n" }, e)))),
      h("tbody", {}, Object.keys(meses).sort().reverse().slice(0, 12).map((m) => h("tr", {}, h("td", {}, nombreMes(m)), CAMPOS.map(([k]) => h("td", { class: "n" }, num(meses[m][k])))))))) : null,
  );
  return h("div", { class: "columnas" }, formObj, formLi);
}

// ---------- Montaje ----------
let temporizador;
function avisar(texto, mal = false) {
  let el = $("toast");
  if (!el) { el = h("div", { id: "toast", class: "toast", role: "status" }); document.body.append(el); }
  el.textContent = texto;
  el.className = `toast visible${mal ? " mal" : ""}`;
  clearTimeout(temporizador);
  temporizador = setTimeout(() => el.classList.remove("visible"), mal ? 6000 : 2500);
}

function pintar(d) {
  const p = d.periodo;
  const hora = new Date(d.consultado).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" });
  $("contenido").replaceChildren(
    h("p", { class: "tenue cabecera" }, `${p.etiqueta}: del ${fechaCorta(p.desde)} al ${fechaCorta(p.hasta)}. Los porcentajes comparan con los ${p.periodo.startsWith("mes") ? "mismos días del mes anterior" : `${p.periodo} días anteriores`}. Datos pedidos a las ${hora}.`),
    seccionAvisos(d),
    h("section", {}, h("h2", {}, "Cómo va cada red"), h("div", { class: "rejilla-redes" }, REDES.map((r) => tarjetaRed(r, d)))),
    h("section", {}, h("h2", {}, "Ritmo de publicación"), h("p", { class: "tenue" }, "Lo publicado desde Flow cada semana (de lunes a domingo), últimas 12 semanas."), h("div", { class: "tarjeta" }, graficaRitmo(d.flow.semanas))),
    h("section", {}, h("h2", {}, "Lo que mejor ha funcionado"), seccionMejor(d)),
    h("section", {}, h("h2", {}, "Web y blog"), seccionWeb(d)),
    h("section", {}, h("h2", {}, "Agenda y n8n"), seccionAgenda(d)),
    h("section", {}, h("h2", {}, "Control"), seccionControl(d, () => cargar(false))),
  );
  if (location.hash === "#linkedin-a-mano") $("linkedin-a-mano")?.scrollIntoView();
}

async function cargar(refrescar) {
  const boton = $("actualizar");
  boton.disabled = true;
  boton.textContent = "Consultando…";
  try {
    const periodo = $("periodo").value;
    localStorage.setItem("flow-estadisticas-periodo", periodo);
    pintar(await api("GET", `/api/estadisticas?periodo=${encodeURIComponent(periodo)}${refrescar ? "&refrescar=1" : ""}`));
  } catch (e) {
    $("contenido").replaceChildren(h("p", { class: "error" }, `No se han podido cargar las estadísticas: ${e.message}`), h("button", { class: "boton", onclick: () => cargar(true) }, "Reintentar"));
  } finally {
    boton.disabled = false;
    boton.textContent = "Actualizar";
  }
}

const guardado = localStorage.getItem("flow-estadisticas-periodo");
if (guardado && [...$("periodo").options].some((o) => o.value === guardado)) $("periodo").value = guardado;
$("periodo").addEventListener("change", () => cargar(false));
$("actualizar").addEventListener("click", () => cargar(true));
cargar(false);
