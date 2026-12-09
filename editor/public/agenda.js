// Flow · Agenda de acciones. Sin dependencias ni compilación (como el editor).
import {
  colorDe, insigniaDe, agruparPorSemana, accionesDelPanel, rastroDe, lunesDe, sumarDias,
  textoFecha, textoCorto, nombreMes, textoDisparador, COLOR_AREA, NOMBRE_ESTADO,
} from "/agenda-derivar.js";

const $ = (id) => document.getElementById(id);

/** h("div", { class: "x", onclick }, "texto", otroNodo) — todo el texto va como texto, nunca como HTML. */
function h(tag, attrs = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "style" && typeof v === "object") Object.assign(e.style, v);
    else if (k in e && k !== "list") e[k] = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of hijos.flat()) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}

/** replaceChildren sin los huecos (null/false) de los condicionales. */
const llenar = (el, ...hijos) => el.replaceChildren(...hijos.flat().filter((x) => x != null && x !== false));

let temporizadorAviso;
function avisar(texto, mal = false) {
  const el = $("aviso");
  el.textContent = texto;
  el.classList.toggle("mal", mal);
  el.classList.add("visible");
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => el.classList.remove("visible"), mal ? 6000 : 3500);
}

async function api(metodo, ruta, cuerpo) {
  const op = { method: metodo, headers: {}, credentials: "same-origin" };
  if (cuerpo !== undefined) {
    op.body = JSON.stringify(cuerpo);
    op.headers["Content-Type"] = "application/json";
  }
  const r = await fetch(ruta, op);
  if (r.status === 401 && ruta !== "/api/entrar") {
    mostrarEntrar();
    throw new Error("Hay que entrar con la clave.");
  }
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(datos.error || `Error ${r.status}`);
  return datos;
}
const agenda = (metodo, ruta, cuerpo) => api(metodo, "/api/agenda" + ruta, cuerpo);
/** Ejecuta y avisa del error sin romper la pantalla. */
const intentar = (fn) => async (...a) => {
  try {
    return await fn(...a);
  } catch (e) {
    avisar(e.message, true);
  }
};

// ---------- Entrar / salir ----------
function mostrarEntrar() {
  $("pantalla-agenda").hidden = true;
  $("pantalla-entrar").hidden = false;
  $("clave").value = "";
  $("clave").focus();
}
$("form-entrar").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("error-entrar").textContent = "";
  try {
    await api("POST", "/api/entrar", { clave: $("clave").value });
    await arrancar();
  } catch (err) {
    $("error-entrar").textContent = err.message;
  }
});
$("salir").addEventListener("click", async () => {
  await api("POST", "/api/salir").catch(() => {});
  mostrarEntrar();
});

// ---------- Estado de la pantalla ----------
const est = {
  escala: localStorage.getItem("agenda-escala") || "semana",
  lectura: "planeado",
  ancla: null, // una fecha dentro del periodo que se ve
  hoy: null,
  acciones: [],
  flujos: [],
  n8n: true,
  seleccion: null, // id de acción, o { nueva: fecha }
};

function rango() {
  if (est.escala === "semana") {
    const desde = lunesDe(est.ancla);
    return { desde, hasta: sumarDias(desde, 6) };
  }
  const primero = est.ancla.slice(0, 8) + "01";
  const desde = lunesDe(primero);
  return { desde, hasta: sumarDias(desde, 41) };
}

async function arrancar() {
  await api("GET", "/api/yo");
  $("pantalla-entrar").hidden = true;
  $("pantalla-agenda").hidden = false;
  const e = await agenda("GET", "/estado");
  est.hoy = e.ahora.slice(0, 10);
  est.ancla ??= est.hoy;
  est.n8n = e.n8n;
  await cargarFlujos();
  pintarConmutadores();
  await cargar();
}

async function cargarFlujos() {
  est.flujos = await agenda("GET", "/flujos");
  const aviso = $("aviso-n8n");
  const sinUrl = est.flujos.length === 0 || est.flujos.some((f) => !/^https?:\/\//i.test(f.webhookUrl));
  aviso.hidden = est.n8n || !sinUrl;
  aviso.textContent = est.flujos.length
    ? "No hay n8n conectado (falta N8N_URL). La agenda funciona igual; los flujos sin URL completa fallarán y lo verás en el Registro."
    : "Aún no hay ningún n8n conectado. La agenda funciona igual: cuando tengas n8n, añade sus webhooks en «Flujos n8n».";
}

async function cargar(conPanel = true) {
  const { desde, hasta } = rango();
  est.acciones = await agenda("GET", `/acciones?desde=${desde}&hasta=${hasta}&lectura=${est.lectura}`);
  pintarRejilla();
  if (conPanel && est.seleccion) await pintarPanel();
}

// ---------- Controles ----------
function pintarConmutadores() {
  for (const b of document.querySelectorAll("[data-escala]")) b.setAttribute("aria-pressed", b.dataset.escala === est.escala);
  for (const b of document.querySelectorAll("[data-lectura]")) b.setAttribute("aria-pressed", b.dataset.lectura === est.lectura);
}
for (const b of document.querySelectorAll("[data-escala]")) {
  b.addEventListener("click", intentar(async () => {
    est.escala = b.dataset.escala;
    localStorage.setItem("agenda-escala", est.escala);
    pintarConmutadores();
    await cargar();
  }));
}
for (const b of document.querySelectorAll("[data-lectura]")) {
  b.addEventListener("click", intentar(async () => {
    est.lectura = b.dataset.lectura;
    pintarConmutadores();
    await cargar();
  }));
}
function desplazar(n) {
  if (est.escala === "semana") est.ancla = sumarDias(est.ancla, 7 * n);
  else {
    const [y, m] = est.ancla.split("-").map(Number);
    const t = new Date(Date.UTC(y, m - 1 + n, 1));
    est.ancla = t.toISOString().slice(0, 10);
  }
  return cargar();
}
$("anterior").addEventListener("click", intentar(() => desplazar(-1)));
$("siguiente").addEventListener("click", intentar(() => desplazar(1)));
$("hoy").addEventListener("click", intentar(() => { est.ancla = est.hoy; return cargar(); }));
$("nueva-accion").addEventListener("click", intentar(() => abrir({ nueva: est.escala === "semana" && est.ancla !== est.hoy ? lunesDe(est.ancla) : est.hoy })));
$("nueva-serie").addEventListener("click", () => abrirSerie());

// Pestañas
for (const b of document.querySelectorAll("[data-vista]")) {
  b.addEventListener("click", intentar(async () => {
    for (const o of document.querySelectorAll("[data-vista]")) o.setAttribute("aria-selected", o === b);
    for (const v of ["calendario", "registro", "flujos"]) $(`vista-${v}`).hidden = v !== b.dataset.vista;
    if (b.dataset.vista === "registro") await pintarRegistro();
    if (b.dataset.vista === "flujos") await pintarFlujos();
    if (b.dataset.vista === "calendario") await cargar();
  }));
}

// ---------- Calendario ----------
function pintarRejilla() {
  const { desde, hasta } = rango();
  $("periodo").textContent = est.escala === "semana"
    ? `${textoFecha(desde, false).replace(/ de \d{4}$/, "")} – ${textoFecha(hasta, false)}`
    : nombreMes(est.ancla);
  const campo = est.lectura === "resuelto" ? "resueltoEl" : "fecha";
  const semanas = agruparPorSemana(est.acciones, campo, { desde, hasta });
  const rejilla = $("rejilla");
  rejilla.className = `rejilla ${est.escala}`;
  llenar(rejilla, 
    ...["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d) => h("div", { class: "cabecera-dia" }, d)),
    ...semanas.flatMap((s) =>
      s.dias.map((acciones, i) => {
        const fecha = sumarDias(s.inicio, i);
        const fuera = est.escala === "mes" && fecha.slice(0, 7) !== est.ancla.slice(0, 7);
        return h("div", {
          class: `dia${fecha === est.hoy ? " hoy" : ""}${fuera ? " fuera" : ""}`,
          title: "Clic en un hueco para añadir una acción",
          onclick: (e) => { if (e.target === e.currentTarget || e.target.classList.contains("numero")) abrir({ nueva: fecha }); },
        },
        h("span", { class: "numero" }, est.escala === "semana" ? textoCorto(fecha) : Number(fecha.slice(8))),
        ...acciones.map(pastilla));
      }),
    ),
  );
}

function pastilla(a) {
  const insignia = insigniaDe(a);
  const r = rastroDe(a);
  return h("button", {
    class: `pastilla${est.seleccion === a.id ? " elegida" : ""}`,
    style: { background: colorDe(a.estado) },
    title: `${a.titulo} · ${NOMBRE_ESTADO[a.estado]}${r ? ` · tocaba el ${textoCorto(r.tocaba)}` : ""}`,
    onclick: intentar(() => abrir(a.id)),
  },
  a.area ? h("i", { class: "punto", style: { background: COLOR_AREA[a.area] } }) : null,
  a.hora ? h("span", { class: "hora" }, a.hora) : null,
  h("span", { class: "texto" }, a.titulo),
  est.lectura === "resuelto" && r ? h("span", { class: "insignia" }, `→ ${textoCorto(r.tocaba)}`) : null,
  insignia ? h("span", { class: "insignia" }, insignia) : null);
}

// ---------- Editor de instrucción (acción, unión y serie) ----------
function editorInstruccion(valor) {
  const flujo = h("select", {}, h("option", { value: "" }, "— sin flujo —"), ...est.flujos.map((f) => h("option", { value: f.id }, f.nombre)));
  const tipo = h("select", {},
    h("option", { value: "dia-destino" }, "El día de la acción, a una hora"),
    h("option", { value: "relativo" }, "Antes o después de la acción (T-2h, T-1d…)"),
    h("option", { value: "manual" }, "Solo cuando yo lo lance"));
  const hora = h("input", { type: "time", value: "09:00" });
  const cantidad = h("input", { type: "number", min: 0, value: 1, class: "corto" });
  const unidad = h("select", {}, h("option", { value: "60" }, "horas"), h("option", { value: "1440" }, "días"), h("option", { value: "1" }, "minutos"));
  const sentido = h("select", {}, h("option", { value: "-1" }, "antes"), h("option", { value: "1" }, "después"));
  const payload = h("textarea", { rows: 3, placeholder: '{ "origen": "~/Docs/texto.md", "accion": "publicar" }' });
  const filaHora = h("label", {}, "Hora ", hora);
  const filaRel = h("label", {}, cantidad, unidad, sentido);
  const detalles = h("div", { class: "detalle-instruccion" },
    h("label", {}, "Cuándo ", tipo), filaHora, filaRel,
    h("label", { class: "ancho" }, "Datos para n8n (JSON)", payload));

  if (valor) {
    flujo.value = valor.flujoId;
    payload.value = Object.keys(valor.payload || {}).length ? JSON.stringify(valor.payload, null, 1) : "";
    tipo.value = valor.disparador?.tipo || "dia-destino";
    if (valor.disparador?.hora) hora.value = valor.disparador.hora;
    if (valor.disparador?.tipo === "relativo") {
      const m = valor.disparador.offsetMinutos;
      const u = m % 1440 === 0 ? 1440 : m % 60 === 0 ? 60 : 1;
      unidad.value = String(u);
      cantidad.value = Math.abs(m) / u;
      sentido.value = m < 0 ? "-1" : "1";
    }
  }
  const refrescar = () => {
    detalles.hidden = !flujo.value;
    filaHora.hidden = tipo.value !== "dia-destino";
    filaRel.hidden = tipo.value !== "relativo";
  };
  flujo.addEventListener("change", refrescar);
  tipo.addEventListener("change", refrescar);
  refrescar();

  const nodo = h("fieldset", { class: "instruccion" },
    h("legend", {}, "Flujo de n8n"),
    est.flujos.length ? h("label", {}, "Flujo ", flujo) : h("p", { class: "nota" }, "Aún no hay flujos. Añádelos en la pestaña «Flujos n8n»."),
    detalles);
  return {
    nodo,
    leer() {
      if (!flujo.value) return null;
      let datos = {};
      if (payload.value.trim()) {
        try { datos = JSON.parse(payload.value); } catch { throw new Error("Los datos para n8n no son un JSON válido."); }
      }
      const disparador = tipo.value === "manual" ? { tipo: "manual" }
        : tipo.value === "relativo" ? { tipo: "relativo", offsetMinutos: Number(sentido.value) * Number(unidad.value) * Number(cantidad.value || 0) }
        : { tipo: "dia-destino", hora: hora.value || "09:00" };
      return { flujoId: flujo.value, payload: datos, disparador };
    },
  };
}

function selectorArea(valor) {
  return h("select", { name: "area" },
    h("option", { value: "" }, "— ninguna —"),
    ...Object.keys(COLOR_AREA).map((k) => h("option", { value: k, selected: valor === k }, k)));
}
function leerJson(texto, nombre) {
  if (!texto.trim()) return {};
  try {
    const v = JSON.parse(texto);
    if (typeof v === "object" && v && !Array.isArray(v)) return v;
  } catch { /* abajo */ }
  throw new Error(`«${nombre}» tiene que ser un objeto JSON.`);
}

// ---------- Panel lateral ----------
async function abrir(seleccion) {
  est.seleccion = seleccion;
  pintarRejilla();
  await pintarPanel();
}
function cerrarPanel() {
  est.seleccion = null;
  $("panel").hidden = true;
  pintarRejilla();
}

async function pintarPanel() {
  const panel = $("panel");
  panel.hidden = false;
  if (est.seleccion?.nueva) return pintarNueva(panel, est.seleccion.nueva);
  let det;
  try {
    det = await agenda("GET", `/acciones/${est.seleccion}`);
  } catch (e) {
    cerrarPanel();
    throw e;
  }
  const a = det.accion;
  const titulo = h("input", { value: a.titulo, required: true });
  const fecha = h("input", { type: "date", value: a.fecha, required: true });
  const hora = h("input", { type: "time", value: a.hora || "" });
  const area = selectorArea(a.area);
  const notas = h("textarea", { rows: 4, value: a.notas || "", placeholder: "Apuntes" });
  const params = h("textarea", { rows: 2, value: Object.keys(a.params || {}).length ? JSON.stringify(a.params, null, 1) : "" });
  const instr = editorInstruccion(a.instruccion);

  const guardar = intentar(async () => {
    const nuevaInstr = instr.leer();
    const cambios = { titulo: titulo.value, notas: notas.value, area: area.value || null, params: leerJson(params.value, "params") };
    if (JSON.stringify(nuevaInstr) !== JSON.stringify(a.instruccion)) cambios.instruccion = nuevaInstr;
    if (fecha.value !== a.fecha || (hora.value || null) !== a.hora) {
      const { movidas } = await agenda("POST", `/acciones/${a.id}/mover`, { fecha: fecha.value, hora: hora.value || null });
      if (movidas.length > 1) avisar(`Movida, y con ella ${movidas.length - 1} que dependen de esta.`);
    }
    await agenda("PUT", `/acciones/${a.id}`, cambios);
    avisar("Guardado.");
    await cargar();
  });

  const botones = accionesDelPanel(a.estado)
    .filter((b) => !(b === "Ejecutar ahora" || b === "Reintentar") || det.lanzable)
    .map((b) => h("button", { class: `boton${b === "Resolver" ? " primario verde" : ""}`, onclick: intentar(() => accionDePanel(b, a)) },
      b === "Resolver" && a.estado === "fallida" ? "Lo hice yo" : b));

  const r = rastroDe(a);
  const fechas = [
    ["Tocaba", a.planeado && a.planeado.replace("T", " ")],
    ["Resuelta el", a.resueltoEl?.replace("T", " ")],
    ["El flujo actuará", a.programadaPara?.replace("T", " ")],
    ["Ocurrió", a.ejecutadoEl?.replace("T", " ")],
  ].filter(([, v]) => v);

  llenar(panel, 
    h("div", { class: "cabeza-panel" },
      h("span", { class: "chip", style: { background: colorDe(a.estado) } }, NOMBRE_ESTADO[a.estado]),
      insigniaDe(a) ? h("span", { class: "insignia-panel" }, insigniaDe(a)) : null,
      h("span", { class: "hueco" }),
      h("button", { class: "boton discreto", "aria-label": "Cerrar", onclick: cerrarPanel }, "✕")),
    a.ultimoError ? h("p", { class: "error-accion" }, "⚠ ", a.ultimoError) : null,
    h("div", { class: "fila-botones" }, ...botones),
    h("form", { class: "form-panel", onsubmit: (e) => { e.preventDefault(); guardar(); } },
      h("label", {}, "Título", titulo),
      h("div", { class: "dos" }, h("label", {}, "Día", fecha), h("label", {}, "Hora", hora)),
      h("label", {}, "Área", area),
      h("label", {}, "Notas", notas),
      instr.nodo,
      h("details", {}, h("summary", {}, "Más datos (params)"), h("label", {}, "params (JSON, viajan a n8n)", params)),
      h("button", { type: "submit", class: "boton primario" }, "Guardar")),
    fechas.length ? h("dl", { class: "fechas" }, ...fechas.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)])) : null,
    r ? h("p", { class: "nota" }, `Resuelta el ${textoCorto(r.resueltaEl)}, antes de su día (${textoCorto(r.tocaba)}).`) : null,
    seccionUniones(a, det.vinculos),
    det.ejecuciones.length
      ? h("section", { class: "seccion" }, h("h3", {}, "Flujos lanzados"),
        h("ul", { class: "lista-ej" }, ...det.ejecuciones.map((e) =>
          h("li", {}, h("b", {}, NOMBRE_EJ[e.estado] || e.estado), ` · ${e.programadaPara?.replace("T", " ") || "a mano"}`, e.error ? h("div", { class: "nota" }, e.error) : null))))
      : null,
    h("div", { class: "fila-botones pie" },
      h("button", { class: "boton peligro", onclick: intentar(async () => {
        if (!confirm(`¿Borrar «${a.titulo}»?`)) return;
        await agenda("DELETE", `/acciones/${a.id}`);
        cerrarPanel();
        await cargar();
      }) }, "Borrar acción")),
  );
}

async function accionDePanel(boton, a) {
  if (boton === "Resolver") {
    const r = await agenda("POST", `/acciones/${a.id}/resolver`);
    const otras = r.resueltas.length - 1;
    const ej = r.ejecuciones.filter((e) => e.programadaPara);
    avisar(["Resuelta.", otras > 0 ? `También ${otras} unida(s) por flujo.` : "", ej.length ? `Flujo armado para ${ej.map((e) => e.programadaPara.replace("T", " ")).join(", ")}.` : ""].filter(Boolean).join(" "));
  } else if (boton === "Cancelar") {
    if (!confirm("¿Cancelar esta acción? Si tiene un flujo armado, no se lanzará.")) return;
    await agenda("POST", `/acciones/${a.id}/cancelar`);
  } else if (boton === "Reabrir") {
    await agenda("POST", `/acciones/${a.id}/reabrir`);
  } else if (boton === "Ejecutar ahora" || boton === "Reintentar") {
    avisar("Lanzando el flujo…");
    const ej = await agenda("POST", `/acciones/${a.id}/ejecutar`);
    avisar(ej.estado === "ok" ? "El flujo ha ido bien." : `El flujo: ${NOMBRE_EJ[ej.estado]}. ${ej.error || ""}`, ej.estado !== "ok");
  }
  await cargar();
}

function seccionUniones(a, vinculos) {
  const nombreTipo = { "depende-de": "depende de", "movida-desde": "movida desde", flujo: "flujo" };
  const lista = vinculos.map((v) => {
    const sale = v.from === a.id;
    const otra = v.otra;
    return h("li", {},
      h("span", { class: "flecha" }, sale ? "→" : "←"),
      h("button", { class: "enlace", onclick: intentar(() => otra && abrir(otra.id)) }, otra ? `${otra.titulo} (${textoCorto(otra.fecha)})` : "(borrada)"),
      h("span", { class: "nota" }, ` ${nombreTipo[v.tipo]}${v.instruccion ? ` · ${est.flujos.find((f) => f.id === v.instruccion.flujoId)?.nombre || "flujo"} · ${textoDisparador(v.instruccion.disparador)}` : ""}`),
      h("button", { class: "boton discreto mini", title: "Quitar unión", onclick: intentar(async () => {
        await agenda("DELETE", `/vinculos/${v.id}`);
        await pintarPanel();
      }) }, "✕"));
  });

  // Unir con otra acción (de dos meses atrás a cuatro adelante).
  const destino = h("select", {}, h("option", { value: "" }, "Cargando…"));
  const tipo = h("select", {},
    h("option", { value: "flujo" }, "flujo: al resolver esta, se arma el flujo de la otra"),
    h("option", { value: "depende-de" }, "la otra depende de esta (moverla la arrastra)"),
    h("option", { value: "movida-desde" }, "solo rastro (movida desde)"));
  const instr = editorInstruccion(null);
  const formUnir = h("form", { class: "form-unir", hidden: true, onsubmit: (e) => {
    e.preventDefault();
    intentar(async () => {
      if (!destino.value) throw new Error("Elige con qué acción unirla.");
      const instruccion = tipo.value === "flujo" ? instr.leer() : null;
      await agenda("POST", "/vinculos", { from: a.id, to: destino.value, tipo: tipo.value, instruccion });
      avisar("Unidas.");
      await pintarPanel();
    })();
  } },
  h("label", {}, "Con", destino), h("label", {}, "Tipo", tipo), instr.nodo,
  h("button", { type: "submit", class: "boton primario" }, "Unir"));
  tipo.addEventListener("change", () => { instr.nodo.hidden = tipo.value !== "flujo"; });
  const abrirUnir = intentar(async () => {
    formUnir.hidden = !formUnir.hidden;
    if (formUnir.hidden) return;
    const desde = sumarDias(a.fecha, -60);
    const hasta = sumarDias(a.fecha, 120);
    const otras = (await agenda("GET", `/acciones?desde=${desde}&hasta=${hasta}&lectura=planeado`)).filter((x) => x.id !== a.id);
    llenar(destino, h("option", { value: "" }, otras.length ? "— elige —" : "No hay otras acciones cerca"),
      ...otras.map((x) => h("option", { value: x.id }, `${textoCorto(x.fecha)} ${x.fecha.slice(5, 7)}/${x.fecha.slice(0, 4)} · ${x.titulo}`)));
  });

  return h("section", { class: "seccion" },
    h("h3", {}, "Uniones"),
    lista.length ? h("ul", { class: "lista-uniones" }, ...lista) : h("p", { class: "nota" }, "Sin uniones."),
    h("button", { class: "boton", onclick: abrirUnir }, "Unir con otra acción…"),
    formUnir);
}

function pintarNueva(panel, fechaInicial) {
  const titulo = h("input", { required: true, placeholder: "Publicar en LinkedIn" });
  const fecha = h("input", { type: "date", value: fechaInicial, required: true });
  const hora = h("input", { type: "time" });
  const area = selectorArea(null);
  const notas = h("textarea", { rows: 3, placeholder: "Apuntes" });
  const instr = editorInstruccion(null);
  llenar(panel, 
    h("div", { class: "cabeza-panel" }, h("h2", {}, "Nueva acción"), h("span", { class: "hueco" }),
      h("button", { class: "boton discreto", "aria-label": "Cerrar", onclick: cerrarPanel }, "✕")),
    h("form", { class: "form-panel", onsubmit: (e) => {
      e.preventDefault();
      intentar(async () => {
        const a = await agenda("POST", "/acciones", {
          titulo: titulo.value, fecha: fecha.value, hora: hora.value || null,
          area: area.value || null, notas: notas.value, instruccion: instr.leer(),
        });
        est.ancla = a.fecha;
        est.seleccion = a.id;
        await cargar();
      })();
    } },
    h("label", {}, "Título", titulo),
    h("div", { class: "dos" }, h("label", {}, "Día", fecha), h("label", {}, "Hora (opcional)", hora)),
    h("label", {}, "Área", area),
    h("label", {}, "Notas", notas),
    instr.nodo,
    h("button", { type: "submit", class: "boton primario" }, "Crear acción")),
  );
  titulo.focus();
}

// ---------- Series ----------
let instrSerie;
function abrirSerie() {
  const f = $("form-serie");
  f.reset();
  f.inicio.value = est.hoy;
  f.area.replaceChildren(...selectorArea(null).children);
  instrSerie = editorInstruccion(null);
  $("instruccion-serie").replaceChildren(instrSerie.nodo);
  $("error-serie").textContent = "";
  $("dialogo-serie").showModal();
}
$("cancelar-serie").addEventListener("click", () => $("dialogo-serie").close());
$("form-serie").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  try {
    const partes = [`FREQ=${f.freq.value}`];
    if (Number(f.intervalo.value) > 1) partes.push(`INTERVAL=${Number(f.intervalo.value)}`);
    const dias = [...f.querySelectorAll("[name=dia]:checked")].map((x) => x.value);
    if (f.freq.value === "WEEKLY" && dias.length) partes.push(`BYDAY=${dias.join(",")}`);
    if (f.veces.value) partes.push(`COUNT=${Number(f.veces.value)}`);
    if (!f.veces.value && !f.fin.value) throw new Error("Pon cuántas veces o hasta qué día.");
    const tramos = f.tramos.value.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
      const m = /^(\d+)\s*-\s*(\d+)\s*:\s*(.*)$/.exec(l);
      if (!m) throw new Error(`Tramo mal escrito: «${l}». Ejemplo: 1-2: {"sitio": "A"}`);
      return { desde: Number(m[1]), hasta: Number(m[2]), params: leerJson(m[3], `tramo ${m[1]}-${m[2]}`) };
    });
    const r = await agenda("POST", "/series", {
      titulo: f.titulo.value, regla: partes.join(";"), inicio: f.inicio.value, fin: f.fin.value || null,
      hora: f.hora.value || null, area: f.area.value || null, tramos, instruccion: instrSerie.leer(),
    });
    $("dialogo-serie").close();
    avisar(`Serie creada: ${r.acciones.length} acciones.`);
    est.ancla = f.inicio.value;
    await cargar();
  } catch (err) {
    $("error-serie").textContent = err.message;
  }
});

// ---------- Registro ----------
const NOMBRE_EJ = {
  programada: "Programada", lanzada: "Lanzándose", ok: "Hecha", error: "Error",
  timeout: "Sin respuesta", parcial: "Parcial", perdida: "Perdida (Flow estaba apagado)", cancelada: "Cancelada",
};
async function pintarRegistro() {
  const lista = await agenda("GET", "/ejecuciones");
  const cont = $("registro");
  if (!lista.length) {
    llenar(cont, h("p", { class: "nota" }, "Todavía no hay flujos armados. Se arman al resolver una acción que tenga flujo."));
    return;
  }
  const accion = (texto, ruta, peligro = false) => h("button", { class: `boton mini${peligro ? " peligro" : ""}`, onclick: intentar(async () => {
    const ej = await agenda("POST", ruta);
    if (ej.estado && ej.estado !== "cancelada") avisar(ej.estado === "ok" ? "El flujo ha ido bien." : `${NOMBRE_EJ[ej.estado]}. ${ej.error || ""}`, ej.estado !== "ok");
    await pintarRegistro();
  }) }, texto);
  llenar(cont, h("table", {},
    h("thead", {}, h("tr", {}, ...["Cuándo", "Acción", "Flujo", "Estado", "Detalle", ""].map((t) => h("th", {}, t)))),
    h("tbody", {}, ...lista.map((e) => h("tr", { class: `ej-${e.estado}` },
      h("td", {}, e.programadaPara?.replace("T", " ") || "a mano", e.intentos > 1 ? h("div", { class: "nota" }, `${e.intentos} intentos`) : null),
      h("td", {}, h("button", { class: "enlace", onclick: intentar(async () => {
        document.querySelector("[data-vista=calendario]").click();
        if (e.fecha) est.ancla = e.fecha;
        await abrir(e.accionId);
      }) }, e.titulo)),
      h("td", {}, e.flujo),
      h("td", {}, h("span", { class: `estado-ej ${e.estado}` }, NOMBRE_EJ[e.estado] || e.estado)),
      h("td", { class: "detalle" }, e.error || (e.terminada ? `terminó ${e.terminada.replace("T", " ")}` : "")),
      h("td", { class: "botones-ej" },
        ["programada", "perdida"].includes(e.estado) ? accion("Lanzar ahora", `/ejecuciones/${e.id}/lanzar`) : null,
        ["error", "timeout", "parcial"].includes(e.estado) ? accion("Reintentar", `/ejecuciones/${e.id}/lanzar`) : null,
        ["programada", "perdida", "error", "timeout", "parcial"].includes(e.estado) ? accion("Descartar", `/ejecuciones/${e.id}/descartar`, true) : null),
    ))),
  ));
}
$("refrescar-registro").addEventListener("click", intentar(pintarRegistro));

// ---------- Flujos ----------
async function pintarFlujos() {
  await cargarFlujos();
  const cont = $("flujos");
  llenar(cont, ...(est.flujos.length ? est.flujos.map((f) => h("div", { class: "tarjeta flujo" },
    h("b", {}, f.nombre),
    h("div", { class: "nota" }, f.webhookUrl || "(sin webhook)", " · ", f.tieneToken ? "con token" : "sin token", ` · espera ${Math.round(f.timeoutMs / 1000)} s`),
    h("div", { class: "fila-botones" },
      h("button", { class: "boton mini", onclick: () => editarFlujo(f) }, "Editar"),
      h("button", { class: "boton mini peligro", onclick: intentar(async () => {
        if (!confirm(`¿Borrar el flujo «${f.nombre}»?`)) return;
        await agenda("DELETE", `/flujos/${f.id}`);
        await pintarFlujos();
      }) }, "Borrar")))) : [h("p", { class: "nota" }, "Aún no hay flujos.")]));
}
function editarFlujo(f) {
  const form = $("form-flujo");
  form.flujoId.value = f?.id || "";
  form.nombre.value = f?.nombre || "";
  form.webhookUrl.value = f?.webhookUrl || "";
  form.token.value = "";
  form.token.placeholder = f?.tieneToken ? "(se mantiene el actual)" : "(opcional)";
  form.timeout.value = f ? Math.round(f.timeoutMs / 1000) : 30;
  $("titulo-form-flujo").textContent = f ? `Editar «${f.nombre}»` : "Nuevo flujo";
  $("cancelar-flujo").hidden = !f;
  if (f) form.nombre.focus();
}
$("cancelar-flujo").addEventListener("click", () => editarFlujo(null));
$("form-flujo").addEventListener("submit", intentar(async (e) => {
  e.preventDefault();
  const form = e.target;
  const cuerpo = { nombre: form.nombre.value, webhookUrl: form.webhookUrl.value, timeoutMs: Number(form.timeout.value) * 1000 };
  if (form.token.value || !form.flujoId.value) cuerpo.token = form.token.value;
  if (form.flujoId.value) await agenda("PUT", `/flujos/${form.flujoId.value}`, cuerpo);
  else await agenda("POST", "/flujos", cuerpo);
  avisar("Flujo guardado.");
  editarFlujo(null);
  await pintarFlujos();
}));

// ---------- Arranque ----------
arrancar().catch(() => {});
// Refresca cada minuto (el reloj del servidor puede haber lanzado algo).
setInterval(() => {
  // Solo la rejilla: el panel no se repinta para no perder lo que estés escribiendo.
  if (!$("pantalla-agenda").hidden && !$("vista-calendario").hidden) cargar(false).catch(() => {});
}, 60_000);
