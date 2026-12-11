// Newsletter de cada mes: elegir piezas, retocar textos, ver el correo y pasarlo a Brevo como borrador.
const $ = (id) => document.getElementById(id);
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const RED = { linkedin: "LinkedIn", blog: "Blog", pinterest: "Pinterest", instagram: "Instagram", youtube: "YouTube" };
const nombreMes = (mes) => (mes === "todo" ? "Todo lo publicado" : `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`);
const fecha = (iso) => (iso ? new Date(iso).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

let actual = null;
let guardando = null;

function h(tag, attrs = {}, ...hijos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value" || (k in el && typeof v !== "string")) el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const x of hijos.flat()) if (x !== null && x !== undefined && x !== false) el.append(x instanceof Node ? x : String(x));
  return el;
}

async function api(metodo, ruta, cuerpo, { texto = false } = {}) {
  const op = { method: metodo, credentials: "same-origin", headers: {} };
  if (cuerpo !== undefined) { op.body = JSON.stringify(cuerpo); op.headers["Content-Type"] = "application/json"; }
  const r = await fetch(ruta, op);
  if (r.status === 401) { location.href = "/"; throw new Error("Hay que entrar con la clave."); }
  if (texto && r.ok) return r.text();
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `Error ${r.status}`);
  return d;
}

const avisar = (t, mal = false) => { $("estado").textContent = t; $("estado").classList.toggle("mal", mal); };

async function cargarLista(elegir) {
  const d = await api("GET", "/api/boletin");
  if (!$("mes").value) $("mes").value = d.mesAnterior;
  const sel = $("elegir");
  sel.replaceChildren(...d.boletines.map((b) => h("option", { value: b.id }, `Nº ${b.numero} · ${nombreMes(b.mes)}${b.brevo ? " · en Brevo" : ""}`)));
  sel.hidden = !d.boletines.length;
  if (!d.brevo) avisar("Falta la clave de Brevo (BREVO_API_KEY) en el servidor: puedes preparar y ver la newsletter, pero no pasarla a Brevo.", true);
  const id = elegir || (d.boletines.find((b) => b.id === actual?.id) || d.boletines[0])?.id;
  if (id) { sel.value = id; await abrir(id); } else { $("vacio").hidden = false; $("form").hidden = true; }
}

async function abrir(id) {
  actual = await api("GET", `/api/boletin/${id}`);
  $("vacio").hidden = true;
  $("form").hidden = false;
  for (const c of ["numero", "asunto", "previa", "titular", "intro", "despedida"]) $(c).value = actual[c] ?? "";
  pintarPiezas();
  pintarBrevo();
  if (actual.aviso) avisar(actual.aviso, true);
  await refrescarVista();
}

function pintarPiezas() {
  const ps = actual.piezas;
  $("cuenta").textContent = `(${ps.filter((p) => p.incluida).length} de ${ps.length} marcadas)`;
  if (!ps.length) {
    $("piezas").replaceChildren(h("li", { class: "tenue" }, "No hay nada publicado en este mes."));
    return;
  }
  $("piezas").replaceChildren(...ps.map((p, i) => h("li", { class: `pieza${p.incluida ? "" : " fuera"}` },
    h("label", { class: "marca-pieza" },
      h("input", { type: "checkbox", checked: p.incluida, onchange: (e) => { p.incluida = e.target.checked; pintarPiezas(); guardar(); } }),
      h("span", { class: "oculto" }, "Incluir")),
    p.imagen ? h("img", { src: p.imagen, alt: "", loading: "lazy" }) : h("span", { class: "sin-imagen" }, "Æ"),
    h("div", { class: "datos" },
      h("p", { class: "donde" }, `${p.redes.map((r) => RED[r] || r).join(" · ")} · ${p.fecha}`, p.newsletterSuelta ? h("strong", {}, " · ya salió como newsletter suelta") : ""),
      h("input", { class: "titulo-pieza", value: p.titulo, "aria-label": "Título", oninput: (e) => { p.titulo = e.target.value; guardar(); } }),
      h("textarea", { rows: 3, value: p.resumen, "aria-label": "Resumen", oninput: (e) => { p.resumen = e.target.value; guardar(); } }),
      p.url ? h("a", { href: p.url, target: "_blank", rel: "noopener" }, "Abrir original ↗") : ""),
    h("div", { class: "mover" },
      h("button", { type: "button", class: "boton discreto", "aria-label": "Subir", disabled: i === 0, onclick: () => mover(i, -1) }, "↑"),
      h("button", { type: "button", class: "boton discreto", "aria-label": "Bajar", disabled: i === ps.length - 1, onclick: () => mover(i, 1) }, "↓")),
  )));
}

function mover(i, d) {
  const ps = actual.piezas;
  [ps[i], ps[i + d]] = [ps[i + d], ps[i]];
  pintarPiezas();
  guardar(true);
}

function pintarBrevo() {
  const b = actual.brevo;
  $("brevo").textContent = b ? "Actualizar el borrador en Brevo" : "Pasar a Brevo como borrador";
  $("brevo").disabled = !actual.brevoConfigurado;
  $("brevo-estado").textContent = b
    ? `Borrador en Brevo (campaña ${b.campanaId}), último cambio ${fecha(b.fecha)}. Lo envías tú desde Brevo → Campañas. Si cambias algo aquí, vuelve a pulsar el botón.`
    : actual.automatica ? "Preparada sola el día 1." : "";
}

// Guardado automático: medio segundo después del último cambio.
function guardar(ya = false) {
  clearTimeout(guardando);
  avisar("Guardando…");
  guardando = setTimeout(async () => {
    try {
      const cuerpo = { numero: Number($("numero").value) || actual.numero, piezas: actual.piezas.map(({ clave, incluida, titulo, resumen }) => ({ clave, incluida, titulo, resumen })) };
      for (const c of ["asunto", "previa", "titular", "intro", "despedida"]) if ($(c).value !== actual[c]) cuerpo[c] = $(c).value;
      const b = await api("PUT", `/api/boletin/${actual.id}`, cuerpo);
      Object.assign(actual, { ...b, piezas: actual.piezas });
      // Si aún no has tocado los textos, Flow los rehace al marcar o desmarcar piezas.
      for (const c of ["asunto", "previa", "titular", "intro"]) if (document.activeElement !== $(c)) $(c).value = actual[c] ?? "";
      avisar(actual.brevo ? "Guardado. Pulsa «Actualizar el borrador en Brevo» para llevar los cambios." : "Guardado.");
      await refrescarVista();
    } catch (e) {
      avisar(e.message, true);
    }
  }, ya ? 0 : 600);
}

async function refrescarVista() {
  $("vista").srcdoc = await api("GET", `/api/boletin/${actual.id}/vista`, undefined, { texto: true });
}

for (const c of ["numero", "asunto", "previa", "titular", "intro", "despedida"]) $(c).addEventListener("input", () => guardar());
$("elegir").addEventListener("change", (e) => abrir(e.target.value));

$("generar").addEventListener("click", async () => {
  const mes = $("mes").value;
  if (!mes) return avisar("Elige un mes.", true);
  avisar("Juntando lo publicado…");
  try {
    const b = await api("POST", "/api/boletin", { mes });
    avisar("Lista.");
    await cargarLista(b.id);
  } catch (e) { avisar(e.message, true); }
});

$("actualizar").addEventListener("click", async () => {
  avisar("Buscando lo publicado…");
  try {
    const b = await api("POST", "/api/boletin", { mes: actual.mes });
    await abrir(b.id);
    avisar("Al día. Lo que ya habías tocado se queda.");
  } catch (e) { avisar(e.message, true); }
});

$("brevo").addEventListener("click", async () => {
  clearTimeout(guardando);
  $("brevo").disabled = true;
  avisar("Pasando a Brevo…");
  try {
    const b = await api("POST", `/api/boletin/${actual.id}/brevo`);
    actual.brevo = b.brevo;
    pintarBrevo();
    avisar("Listo: está como borrador en Brevo. No se ha enviado.");
    await cargarLista(actual.id);
  } catch (e) {
    avisar(e.message, true);
  } finally {
    $("brevo").disabled = !actual.brevoConfigurado;
  }
});

$("borrar").addEventListener("click", async () => {
  if ($("borrar").dataset.seguro !== "1") {
    $("borrar").dataset.seguro = "1";
    $("borrar").textContent = "¿Seguro? Pulsa otra vez";
    setTimeout(() => { $("borrar").dataset.seguro = ""; $("borrar").textContent = "Borrar"; }, 4000);
    return;
  }
  await api("DELETE", `/api/boletin/${actual.id}`);
  actual = null;
  avisar("Borrada de Flow (el borrador de Brevo, si lo había, sigue en Brevo).");
  await cargarLista();
});

cargarLista().catch((e) => avisar(e.message, true));
