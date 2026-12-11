// Flow · Agenda. Calendario con el manejo de un calendario de escritorio (día, semana, mes;
// crear y mover arrastrando) y un lienzo de nodos para unir acciones con flujos de n8n.
// Sin dependencias ni compilación (como el editor).
import {
  colorDe, insigniaDe, accionesDelPanel, rastroDe, lunesDe, sumarDias, diaSemana,
  textoFecha, textoCorto, nombreMes, textoDisparador, COLOR_AREA, NOMBRE_ESTADO,
  aMinutos, aHora, redondear15, duracionDe, textoHoras, colocarEnDia, diasVisibles, curva,
} from "/agenda-derivar.js";

const $ = (id) => document.getElementById(id);
const HORA_PX = 48;
const DIAS_CORTOS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

/** h("div", { class: "x", onclick }, "texto", nodo): el texto entra siempre como texto, nunca como HTML. */
function h(tag, attrs = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "style" && typeof v === "object") {
      for (const [prop, val] of Object.entries(v)) {
        if (prop.startsWith("--")) e.style.setProperty(prop, val);
        else e.style[prop] = val;
      }
    }
    else if (k === "dataset") Object.assign(e.dataset, v);
    else if (k in e && k !== "list" && typeof e[k] !== "function") e[k] = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of hijos.flat()) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}
const llenar = (el, ...hijos) => el.replaceChildren(...hijos.flat().filter((x) => x != null && x !== false));

let temporizadorAviso;
function avisar(texto, mal = false) {
  const el = $("aviso");
  el.textContent = texto;
  el.classList.toggle("mal", mal);
  el.classList.add("visible");
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => el.classList.remove("visible"), mal ? 6000 : 3000);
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
const intentar = (fn) => async (...a) => {
  try {
    return await fn(...a);
  } catch (e) {
    avisar(e.message, true);
  }
};

/** Arrastre genérico: alMover(ev) tras moverse más de 4 px; alSoltar(ev, movido). */
function arrastrar(e, { alMover, alSoltar }) {
  const x0 = e.clientX;
  const y0 = e.clientY;
  let movido = false;
  const mover = (ev) => {
    if (!movido && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 4) movido = true;
    if (movido) alMover?.(ev, ev.clientX - x0, ev.clientY - y0);
  };
  const soltar = (ev) => {
    window.removeEventListener("pointermove", mover);
    window.removeEventListener("pointerup", soltar);
    alSoltar?.(ev, movido);
  };
  window.addEventListener("pointermove", mover);
  window.addEventListener("pointerup", soltar);
}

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

// ---------- Estado ----------
const est = {
  vista: "calendario",
  escala: localStorage.getItem("agenda-escala") || (innerWidth < 700 ? "dia" : "semana"),
  lectura: "planeado",
  ancla: null,
  hoy: null,
  ahora: null,
  mesMini: null,
  acciones: [],
  flujos: [],
  vinculos: [],
  n8n: true,
  scrollHoras: 7.5 * HORA_PX,
};
const nombreFlujo = (id) => est.flujos.find((f) => f.id === id)?.nombre || "flujo";

async function arrancar() {
  await api("GET", "/api/yo");
  $("pantalla-entrar").hidden = true;
  $("pantalla-agenda").hidden = false;
  const e = await agenda("GET", "/estado");
  est.ahora = e.ahora;
  est.hoy = e.ahora.slice(0, 10);
  est.ancla ??= est.hoy;
  est.mesMini ??= est.hoy.slice(0, 7);
  est.n8n = e.n8n;
  await cargarFlujos();
  await cargar();
  contarAvisos();
}

async function cargarFlujos() {
  est.flujos = await agenda("GET", "/flujos");
  const sinUrl = est.flujos.some((f) => !/^https?:\/\//i.test(f.webhookUrl));
  const ok = est.n8n || (est.flujos.length && !sinUrl);
  llenar($("estado-n8n"),
    h("i", { class: ok ? "ok" : "no" }),
    ok ? "n8n conectado" : "Sin n8n: la agenda funciona, pero los flujos no se lanzarán (lo verás en Registro).");
}

async function contarAvisos() {
  const lista = await agenda("GET", "/ejecuciones").catch(() => []);
  const n = lista.filter((e) => ["error", "timeout", "perdida", "parcial"].includes(e.estado)).length;
  $("cuenta-avisos").hidden = !n;
  $("cuenta-avisos").textContent = n;
}

// ---------- Pantallas ----------
for (const b of document.querySelectorAll("[data-vista]")) {
  b.addEventListener("click", intentar(() => irA(b.dataset.vista)));
}
async function irA(vista) {
  est.vista = vista;
  cerrarFicha();
  for (const o of document.querySelectorAll("[data-vista]")) o.setAttribute("aria-selected", o.dataset.vista === vista);
  $("vista-calendario").hidden = vista !== "calendario";
  $("vista-flujos").hidden = vista !== "flujos";
  $("vista-registro").hidden = vista !== "registro";
  if (vista === "calendario") await cargar();
  if (vista === "flujos") await cargarLienzo();
  if (vista === "registro") await pintarRegistro();
}

// =====================================================================
// CALENDARIO
// =====================================================================
function rango() {
  const dias = diasVisibles(est.escala, est.ancla);
  return { dias, desde: dias[0], hasta: dias.at(-1) };
}

async function cargar() {
  const { desde, hasta } = rango();
  [est.acciones, est.vinculos] = await Promise.all([
    agenda("GET", `/acciones?desde=${desde}&hasta=${hasta}&lectura=${est.lectura}`),
    agenda("GET", "/vinculos"),
  ]);
  pintar();
}

function pintar() {
  for (const b of document.querySelectorAll("[data-escala]")) b.setAttribute("aria-pressed", b.dataset.escala === est.escala);
  const { dias } = rango();
  $("periodo").textContent = est.escala === "dia"
    ? textoFecha(est.ancla, false)
    : est.escala === "mes"
      ? nombreMes(est.ancla)
      : dias[0].slice(0, 7) === dias[6].slice(0, 7)
        ? nombreMes(dias[0])
        : `${nombreMes(dias[0]).split(" ")[0].slice(0, 3)} – ${nombreMes(dias[6]).slice(0, 3)} ${dias[6].slice(0, 4)}`;
  pintarMini();
  if (est.escala === "mes") pintarMes(dias);
  else pintarHoras(dias);
  pintarFlechas();
}

// Día en que se pinta una acción y su hora, según la lectura.
const diaDe = (a) => (est.lectura === "resuelto" ? a.resueltoEl?.slice(0, 10) : a.fecha);
const horaDe = (a) => (est.lectura === "resuelto" ? null : a.hora);

// ---------- Mini calendario ----------
function pintarMini() {
  const primero = est.mesMini + "-01";
  const inicio = lunesDe(primero);
  const { desde, hasta } = rango();
  llenar($("mini"),
    h("div", { class: "mini-cab" },
      h("span", {}, nombreMes(primero)),
      h("button", { class: "redondo mini-b", "aria-label": "Mes anterior", onclick: () => moverMini(-1) }, "‹"),
      h("button", { class: "redondo mini-b", "aria-label": "Mes siguiente", onclick: () => moverMini(1) }, "›")),
    h("div", { class: "mini-rejilla" },
      ...["L", "M", "X", "J", "V", "S", "D"].map((d) => h("span", { class: "mini-dia-sem" }, d)),
      ...Array.from({ length: 42 }, (_, i) => {
        const f = sumarDias(inicio, i);
        const clases = ["mini-dia"];
        if (f.slice(0, 7) !== est.mesMini) clases.push("fuera");
        if (f === est.hoy) clases.push("hoy");
        if (f >= desde && f <= hasta && est.escala !== "mes") clases.push("en-rango");
        if (f === est.ancla && est.escala === "dia") clases.push("elegido");
        return h("button", { class: clases.join(" "), onclick: intentar(() => { est.ancla = f; return cargar(); }) }, Number(f.slice(8)));
      })));
}
function moverMini(n) {
  const [y, m] = est.mesMini.split("-").map(Number);
  est.mesMini = new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
  pintarMini();
}

// ---------- Controles ----------
for (const b of document.querySelectorAll("[data-escala]")) {
  b.addEventListener("click", intentar(async () => {
    est.escala = b.dataset.escala;
    localStorage.setItem("agenda-escala", est.escala);
    await cargar();
  }));
}
function desplazar(n) {
  if (est.escala === "dia") est.ancla = sumarDias(est.ancla, n);
  else if (est.escala === "semana") est.ancla = sumarDias(est.ancla, 7 * n);
  else {
    const [y, m] = est.ancla.split("-").map(Number);
    est.ancla = new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10);
  }
  est.mesMini = est.ancla.slice(0, 7);
  return cargar();
}
$("anterior").addEventListener("click", intentar(() => desplazar(-1)));
$("siguiente").addEventListener("click", intentar(() => desplazar(1)));
$("hoy").addEventListener("click", intentar(() => {
  est.ancla = est.hoy;
  est.mesMini = est.hoy.slice(0, 7);
  return cargar();
}));
$("por-resuelto").addEventListener("change", intentar(async (e) => {
  est.lectura = e.target.checked ? "resuelto" : "planeado";
  await cargar();
}));
$("crear").addEventListener("click", () => abrirEditor({ fecha: est.escala === "mes" || est.ancla === est.hoy ? est.hoy : est.ancla, hora: null }));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") cerrarFicha();
  if (e.target.closest("input, textarea, select, dialog") || est.vista !== "calendario" || e.metaKey || e.ctrlKey) return;
  const teclas = { d: "dia", w: "semana", s: "semana", m: "mes" };
  if (teclas[e.key]) document.querySelector(`[data-escala=${teclas[e.key]}]`).click();
  if (e.key === "t") $("hoy").click();
  if (e.key === "ArrowLeft" || e.key === "j") $("anterior").click();
  if (e.key === "ArrowRight" || e.key === "k") $("siguiente").click();
  if (e.key === "c") $("crear").click();
});

// ---------- Evento (bloque o etiqueta) ----------
function contenidoEvento(a, conHora) {
  const insignia = insigniaDe(a);
  return [
    a.area ? h("i", { class: "punto", style: { background: COLOR_AREA[a.area] } }) : null,
    h("span", { class: "titulo-ev" }, a.titulo || "(sin título)"),
    conHora && a.hora ? h("span", { class: "hora-ev" }, textoHoras(a)) : null,
    insignia ? h("span", { class: "insignia" }, insignia) : null,
    iconoUniones(a),
  ];
}

/** Como el icono de dependencias de ClickUp: ⚡ si alguna unión lanza n8n, ⇢ si solo hay otras. */
function iconoUniones(a) {
  const l = unionesDe(a.id);
  if (!l.length) return null;
  const n8n = l.some((v) => v.tipo === "flujo");
  return h("span", { class: "dep", title: `${l.length} ${l.length === 1 ? "unión" : "uniones"}${n8n ? " (con flujo de n8n)" : ""}` }, n8n ? "⚡" : "⇢");
}

function etiqueta(a) {
  const el = h("div", {
    class: `etiqueta estado-${a.estado}`,
    style: { "--c": colorDe(a.estado) },
    title: `${a.titulo} · ${NOMBRE_ESTADO[a.estado]}`,
  },
  a.hora && est.escala === "mes" ? h("span", { class: "hora-ev" }, a.hora) : null,
  ...contenidoEvento(a, false), conector(a));
  el.dataset.accion = a.id;
  activarEvento(el, a);
  return el;
}

/** Clic = ficha; arrastrar = mover a otro día u hora. */
function activarEvento(el, a) {
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.classList.contains("tirador") || e.target.classList.contains("conector")) return;
    e.stopPropagation();
    const rect = el.getBoundingClientRect();
    const agarre = e.clientY - rect.top;
    let fantasma = null;
    let destino = null;
    arrastrar(e, {
      alMover(ev) {
        if (est.lectura === "resuelto") return;
        el.classList.add("arrastrando");
        destino = destinoEn(ev.clientX, ev.clientY, agarre, a);
        fantasma?.remove();
        fantasma = destino ? pintarFantasma(destino, a) : null;
      },
      alSoltar: intentar(async (ev, movido) => {
        fantasma?.remove();
        el.classList.remove("arrastrando");
        if (!movido) return abrirFicha(a, el);
        if (!destino || (destino.fecha === a.fecha && destino.hora === a.hora)) return;
        const { movidas } = await agenda("POST", `/acciones/${a.id}/mover`, { fecha: destino.fecha, hora: destino.hora });
        avisar(movidas.length > 1 ? `Movida, y con ella ${movidas.length - 1} que dependen de esta.` : "Movida.");
        await cargar();
      }),
    });
  });
}

/** Qué día y hora hay bajo el puntero (columna de horas, fila "todo el día" o celda del mes). */
function destinoEn(x, y, agarre = 0, a = null) {
  const bajo = document.elementsFromPoint(x, y).find((n) => n.dataset?.zona);
  if (!bajo) return null;
  const fecha = bajo.dataset.fecha;
  if (bajo.dataset.zona === "horas") {
    const top = bajo.getBoundingClientRect().top;
    const min = redondear15(((y - agarre - top) / HORA_PX) * 60);
    const dur = a ? duracionDe(a) : 60;
    return { fecha, hora: aHora(Math.max(0, Math.min(24 * 60 - dur, min))), zona: bajo };
  }
  if (bajo.dataset.zona === "mes") return { fecha, hora: a?.hora ?? null, zona: bajo };
  return { fecha, hora: null, zona: bajo };
}

function pintarFantasma(d, a) {
  if (d.zona.dataset.zona === "horas") {
    const ini = aMinutos(d.hora);
    const f = h("div", { class: "fantasma", style: { top: `${(ini / 60) * HORA_PX}px`, height: `${(duracionDe(a) / 60) * HORA_PX - 2}px` } },
      h("b", {}, a.titulo), h("span", {}, `${d.hora} – ${aHora(ini + duracionDe(a))}`));
    d.zona.append(f);
    return f;
  }
  const f = h("div", { class: "fantasma plano" }, a.titulo);
  d.zona.append(f);
  return f;
}

// ---------- Vista de horas (día y semana) ----------
function pintarHoras(dias) {
  const cal = $("cal");
  const porDia = new Map(dias.map((d) => [d, []]));
  for (const a of est.acciones) porDia.get(diaDe(a))?.push(a);

  const cabecera = h("div", { class: "cab-horas" },
    h("div", { class: "zona-horaria" }),
    ...dias.map((f) => h("button", {
      class: `cab-dia${f === est.hoy ? " hoy" : ""}`,
      onclick: intentar(() => { est.escala = "dia"; est.ancla = f; return cargar(); }),
    }, h("span", { class: "dia-sem" }, DIAS_CORTOS[diaSemana(f)]), h("span", { class: "num-dia" }, Number(f.slice(8))))));

  const todoElDia = h("div", { class: "fila-todo" },
    h("div", { class: "etq-todo" }, est.lectura === "resuelto" ? "resueltas" : ""),
    ...dias.map((f) => {
      const celda = h("div", { class: "celda-todo", dataset: { zona: "todo", fecha: f } },
        ...porDia.get(f).filter((a) => !horaDe(a)).map(etiqueta));
      celda.addEventListener("pointerdown", (e) => {
        if (e.target !== celda || e.button !== 0) return;
        arrastrar(e, { alSoltar: (ev, movido) => { if (!movido) crearRapido({ fecha: f, hora: null }, celda); } });
      });
      return celda;
    }));

  const etiquetas = h("div", { class: "col-etq" },
    ...Array.from({ length: 24 }, (_, i) => h("div", { class: "etq-hora" }, i ? `${String(i).padStart(2, "0")}:00` : "")));
  const columnas = dias.map((f) => {
    const col = h("div", { class: `col-dia${f === est.hoy ? " hoy" : ""}`, dataset: { zona: "horas", fecha: f } });
    for (const b of colocarEnDia(porDia.get(f).filter((a) => horaDe(a)))) col.append(bloque(b));
    if (f === est.hoy && est.ahora) {
      col.append(h("div", { class: "ahora", style: { top: `${(aMinutos(est.ahora.slice(11, 16)) / 60) * HORA_PX}px` } }));
    }
    activarCreacion(col, f);
    return col;
  });
  const scroll = h("div", { class: "scroll-horas" }, h("div", { class: "cuerpo-horas" }, etiquetas, ...columnas));
  cal.className = `cal horas dias-${dias.length}`;
  llenar(cal, cabecera, todoElDia, scroll);
  scroll.scrollTop = est.scrollHoras;
  scroll.addEventListener("scroll", () => { est.scrollHoras = scroll.scrollTop; pintarFlechas(); });
}

function bloque({ accion: a, inicio, fin, col, cols }) {
  const alto = ((fin - inicio) / 60) * HORA_PX - 2;
  const el = h("div", {
    class: `bloque estado-${a.estado}${alto < 34 ? " corto" : ""}`,
    style: {
      top: `${(inicio / 60) * HORA_PX}px`, height: `${alto}px`,
      left: `calc(${(col / cols) * 100}% + 1px)`, width: `calc(${100 / cols}% - 4px)`,
      "--c": colorDe(a.estado),
    },
    title: `${a.titulo} · ${textoHoras(a)} · ${NOMBRE_ESTADO[a.estado]}`,
  }, ...contenidoEvento(a, true));
  // Tirador inferior: alargar o acortar el bloque.
  const tirador = h("div", { class: "tirador" });
  tirador.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    const alto0 = el.offsetHeight;
    let dur = duracionDe(a);
    arrastrar(e, {
      alMover(ev, dx, dy) {
        dur = Math.max(15, redondear15(((alto0 + dy) / HORA_PX) * 60));
        el.style.height = `${(dur / 60) * HORA_PX - 2}px`;
      },
      alSoltar: intentar(async (ev, movido) => {
        if (!movido || dur === duracionDe(a)) return;
        await agenda("PUT", `/acciones/${a.id}`, { duracionMin: dur });
        await cargar();
      }),
    });
  });
  el.append(tirador, conector(a));
  el.dataset.accion = a.id;
  activarEvento(el, a);
  return el;
}

/** Arrastrar en un hueco crea un bloque de ese tramo; un clic, uno de una hora. */
function activarCreacion(col, fecha) {
  col.addEventListener("pointerdown", (e) => {
    if (e.target !== col || e.button !== 0 || est.lectura === "resuelto") return;
    cerrarFicha();
    const top = col.getBoundingClientRect().top;
    const inicio = Math.floor(((e.clientY - top) / HORA_PX) * 4) * 15;
    let fin = inicio + 60;
    const fantasma = h("div", { class: "fantasma nuevo" });
    const pintarF = () => {
      fantasma.style.top = `${(Math.min(inicio, fin) / 60) * HORA_PX}px`;
      fantasma.style.height = `${(Math.abs(fin - inicio) / 60) * HORA_PX - 2}px`;
      llenar(fantasma, h("b", {}, "(sin título)"), h("span", {}, `${aHora(Math.min(inicio, fin))} – ${aHora(Math.max(inicio, fin))}`));
    };
    pintarF();
    col.append(fantasma);
    arrastrar(e, {
      alMover(ev) {
        const m = Math.ceil(((ev.clientY - top) / HORA_PX) * 4) * 15;
        fin = Math.max(0, Math.min(24 * 60, m === inicio ? inicio + 15 : m));
        pintarF();
      },
      alSoltar() {
        const ini = Math.min(inicio, fin);
        const dur = Math.max(15, Math.abs(fin - inicio));
        crearRapido({ fecha, hora: aHora(ini), duracionMin: dur }, fantasma, () => fantasma.remove());
      },
    });
  });
}

// ---------- Vista de mes ----------
function pintarMes(dias) {
  const cal = $("cal");
  const porDia = new Map(dias.map((d) => [d, []]));
  for (const a of est.acciones) porDia.get(diaDe(a))?.push(a);
  for (const l of porDia.values()) l.sort((x, y) => (horaDe(x) || "").localeCompare(horaDe(y) || ""));
  const filas = Math.max(...[...porDia.values()].map((l) => l.length), 0);
  const caben = innerHeight > 800 ? 4 : 3;
  cal.className = "cal mes";
  llenar(cal,
    ...["lun", "mar", "mié", "jue", "vie", "sáb", "dom"].map((d) => h("div", { class: "cab-mes" }, d)),
    ...dias.map((f) => {
      const lista = porDia.get(f);
      const fuera = f.slice(0, 7) !== est.ancla.slice(0, 7);
      const celda = h("div", { class: `celda-mes${fuera ? " fuera" : ""}`, dataset: { zona: "mes", fecha: f } },
        h("button", {
          class: `num-mes${f === est.hoy ? " hoy" : ""}`,
          onclick: intentar(() => { est.escala = "dia"; est.ancla = f; return cargar(); }),
        }, f.slice(8) === "01" ? `${Number(f.slice(8))} ${nombreMes(f).slice(0, 3)}` : Number(f.slice(8))),
        ...lista.slice(0, lista.length > caben ? caben - 1 : caben).map(etiqueta),
        lista.length > caben
          ? h("button", { class: "mas", onclick: intentar(() => { est.escala = "dia"; est.ancla = f; return cargar(); }) }, `${lista.length - caben + 1} más`)
          : null);
      celda.addEventListener("pointerdown", (e) => {
        if (e.target !== celda || e.button !== 0 || est.lectura === "resuelto") return;
        arrastrar(e, { alSoltar: (ev, movido) => { if (!movido) crearRapido({ fecha: f, hora: null }, celda); } });
      });
      return celda;
    }));
  void filas;
}

// =====================================================================
// FICHA (al pulsar un evento) y CREACIÓN RÁPIDA
// =====================================================================
let alCerrarFicha = null;
function cerrarFicha() {
  $("ficha").hidden = true;
  alCerrarFicha?.();
  alCerrarFicha = null;
}
document.addEventListener("pointerdown", (e) => {
  if (!$("ficha").hidden && !e.target.closest("#ficha") && !e.target.closest(".bloque, .etiqueta")) cerrarFicha();
});

function colocarFicha(ancla) {
  const f = $("ficha");
  f.hidden = false;
  const r = ancla.getBoundingClientRect();
  const w = f.offsetWidth;
  const hh = f.offsetHeight;
  let x = r.right + 8;
  if (x + w > innerWidth - 8) x = r.left - w - 8;
  if (x < 8) x = Math.max(8, Math.min(innerWidth - w - 8, r.left));
  let y = Math.max(8, Math.min(innerHeight - hh - 8, r.top));
  f.style.left = `${x}px`;
  f.style.top = `${y}px`;
}

async function abrirFicha(a, ancla) {
  cerrarFicha();
  const det = await agenda("GET", `/acciones/${a.id}`).catch((e) => avisar(e.message, true));
  if (!det) return;
  const x = det.accion;
  const r = rastroDe(x);
  const salidas = det.vinculos.filter((v) => v.from === x.id && v.otra);
  const entradas = det.vinculos.filter((v) => v.to === x.id && v.otra);
  const botones = accionesDelPanel(x.estado)
    .filter((b) => !(b === "Ejecutar ahora" || b === "Reintentar") || det.lanzable)
    .map((b) => h("button", {
      class: `boton${b === "Resolver" ? " primario verde" : ""}`,
      onclick: intentar(() => accionDeFicha(b, x)),
    }, b === "Resolver" && x.estado === "fallida" ? "Lo hice yo" : b));

  llenar($("ficha"),
    h("div", { class: "ficha-iconos" },
      h("button", { class: "icono", title: "Editar", onclick: () => { cerrarFicha(); abrirEditor(x); } }, "✎"),
      h("button", { class: "icono", title: "Borrar", onclick: intentar(async () => {
        if (!confirm(`¿Borrar «${x.titulo}»?`)) return;
        await agenda("DELETE", `/acciones/${x.id}`);
        cerrarFicha();
        await cargar();
      }) }, "🗑"),
      h("button", { class: "icono", title: "Cerrar", onclick: cerrarFicha }, "✕")),
    h("div", { class: "ficha-titulo" },
      h("i", { class: "cuadro", style: { background: colorDe(x.estado) } }),
      h("div", {}, h("h2", {}, x.titulo),
        h("p", {}, `${textoFecha(x.fecha)} · ${textoHoras(x)}`))),
    h("p", { class: "ficha-linea" }, h("b", { style: { color: colorDe(x.estado) } }, NOMBRE_ESTADO[x.estado]),
      insigniaDe(x) ? ` · ${insigniaDe(x)}` : "",
      x.ejecutadoEl ? ` · ocurrió ${x.ejecutadoEl.replace("T", " ")}` : ""),
    r ? h("p", { class: "ficha-linea" }, `Resuelta el ${textoCorto(r.resueltaEl)}, antes de su día.`) : null,
    x.ultimoError ? h("p", { class: "ficha-error" }, x.ultimoError) : null,
    x.instruccion ? h("p", { class: "ficha-linea" }, `⚡ ${nombreFlujo(x.instruccion.flujoId)} · ${textoDisparador(x.instruccion.disparador)}`) : null,
    ...[...entradas, ...salidas].map((v) => {
      const entra = v.to === x.id;
      const regla = v.tipo === "flujo" && v.instruccion ? `⚡ ${nombreFlujo(v.instruccion.flujoId)} · ${textoDisparador(v.instruccion.disparador)}` : NOMBRE_UNION[v.tipo];
      return h("button", {
        class: "ficha-linea suave linea-union",
        title: "Ver o cambiar esta unión",
        onclick: (ev) => abrirUnion(v, entra ? v.otra.titulo : x.titulo, entra ? x.titulo : v.otra.titulo, ev.clientX, ev.clientY),
      }, `${entra ? "←" : "→"} ${v.otra.titulo} · ${regla}`);
    }),
    x.notas ? h("p", { class: "ficha-notas" }, x.notas.length > 240 ? x.notas.slice(0, 240) + "…" : x.notas) : null,
    h("div", { class: "ficha-botones" }, ...botones));
  colocarFicha(ancla);
}

async function accionDeFicha(boton, a) {
  if (boton === "Resolver") {
    const r = await agenda("POST", `/acciones/${a.id}/resolver`);
    const otras = r.resueltas.length - 1;
    const ej = r.ejecuciones.filter((e) => e.programadaPara);
    avisar(["Resuelta.", otras > 0 ? `Y ${otras} unida(s).` : "", ej.length ? `Flujo armado: ${ej.map((e) => e.programadaPara.replace("T", " ")).join(", ")}.` : ""].filter(Boolean).join(" "));
  } else if (boton === "Cancelar") {
    if (!confirm("¿Cancelar esta acción? Si tiene un flujo armado, no se lanzará.")) return;
    await agenda("POST", `/acciones/${a.id}/cancelar`);
  } else if (boton === "Reabrir") {
    await agenda("POST", `/acciones/${a.id}/reabrir`);
  } else {
    avisar("Lanzando el flujo…");
    const ej = await agenda("POST", `/acciones/${a.id}/ejecutar`);
    avisar(ej.estado === "ok" ? "El flujo ha ido bien." : `${NOMBRE_EJ[ej.estado]}. ${ej.error || ""}`, ej.estado !== "ok");
    contarAvisos();
  }
  cerrarFicha();
  await cargar();
}

function crearRapido(base, ancla, alCerrar) {
  cerrarFicha();
  const titulo = h("input", { class: "titulo-rapido", placeholder: "Añade un título", required: true });
  const guardar = intentar(async () => {
    if (!titulo.value.trim()) return titulo.focus();
    await agenda("POST", "/acciones", { ...base, titulo: titulo.value });
    cerrarFicha();
    await cargar();
  });
  llenar($("ficha"),
    h("div", { class: "ficha-iconos" }, h("button", { class: "icono", title: "Cerrar", onclick: cerrarFicha }, "✕")),
    h("form", { class: "rapido", onsubmit: (e) => { e.preventDefault(); guardar(); } },
      titulo,
      h("p", { class: "ficha-linea" }, `${textoFecha(base.fecha)} · ${base.hora ? textoHoras(base) : "Todo el día"}`),
      h("div", { class: "ficha-botones" },
        h("button", { type: "button", class: "boton discreto", onclick: () => {
          const t = titulo.value;
          cerrarFicha();
          abrirEditor({ ...base, titulo: t });
        } }, "Más opciones"),
        h("button", { type: "submit", class: "boton primario" }, "Guardar"))));
  alCerrarFicha = alCerrar;
  colocarFicha(ancla);
  titulo.focus();
}

// =====================================================================
// UNIONES entre acciones (en el calendario, como dependencias de ClickUp, y en el lienzo)
// =====================================================================
const NOMBRE_UNION = { flujo: "⚡ Flujo de n8n", "depende-de": "⇢ Depende de", "movida-desde": "⋯ Rastro" };
const NOTA_UNION = {
  flujo: "Al resolver la primera, la segunda queda resuelta y su flujo de n8n se lanza según esta regla.",
  "depende-de": "Si mueves la primera, la segunda se mueve lo mismo.",
  "movida-desde": "Solo deja el rastro; no mueve ni lanza nada.",
};
const NS_SVG = "http://www.w3.org/2000/svg";
function sv(tag, attrs = {}) {
  const e = document.createElementNS(NS_SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

/** Menú «¿qué regla lleva esta unión?» junto al puntero. Devuelve el tipo elegido o null. */
function elegirUnion(x, y) {
  return new Promise((ok) => {
    const fin = (tipo) => {
      menu.remove();
      document.removeEventListener("pointerdown", fuera);
      ok(tipo);
    };
    const menu = h("div", { class: "menu-union", style: { left: `${Math.min(x, innerWidth - 320)}px`, top: `${Math.min(y, innerHeight - 220)}px` } },
      h("b", {}, "¿Qué regla lleva esta unión?"),
      h("button", { onclick: () => fin("flujo") }, h("strong", {}, NOMBRE_UNION.flujo), h("small", {}, "Al resolver la primera, se lanza el flujo de n8n de la segunda")),
      h("button", { onclick: () => fin("depende-de") }, h("strong", {}, NOMBRE_UNION["depende-de"]), h("small", {}, "Si mueves la primera, la segunda se mueve igual")),
      h("button", { onclick: () => fin("movida-desde") }, h("strong", {}, NOMBRE_UNION["movida-desde"]), h("small", {}, "Recuerda de dónde viene; no hace nada")));
    const fuera = (e) => { if (!menu.contains(e.target)) fin(null); };
    setTimeout(() => document.addEventListener("pointerdown", fuera));
    document.body.append(menu);
  });
}

function crearUnion(desdeId, hastaId, tipo) {
  const instruccion = tipo === "flujo" && est.flujos.length === 1
    ? { flujoId: est.flujos[0].id, payload: {}, disparador: { tipo: "dia-destino" } } : null;
  return agenda("POST", "/vinculos", { from: desdeId, to: hastaId, tipo, instruccion });
}

/** Contenido del panel de una unión: qué hace, su regla de n8n (si es de flujo), guardar y quitar. */
function panelUnion(v, desde, hasta, { cerrar, alCambiar }) {
  const instr = v.tipo === "flujo" ? editorInstruccion(v.instruccion, { conQuitar: false }) : null;
  return [
    h("div", { class: "ins-cab" }, h("b", {}, NOMBRE_UNION[v.tipo]), h("span", { class: "hueco" }), cerrar),
    h("p", { class: "ruta" }, desde, " → ", hasta),
    h("p", { class: "nota" }, NOTA_UNION[v.tipo]),
    v.tipo === "flujo" && !est.flujos.length ? h("p", { class: "nota" }, "Aún no hay flujos de n8n: añádelos en la pestaña Flujos.") : null,
    instr ? instr.nodo : null,
    h("div", { class: "ficha-botones" },
      h("button", { class: "boton peligro", onclick: intentar(async () => {
        await agenda("DELETE", `/vinculos/${v.id}`);
        avisar("Unión quitada.");
        await alCambiar(null);
      }) }, "Quitar unión"),
      h("span", { class: "hueco" }),
      instr ? h("button", { class: "boton primario", onclick: intentar(async () => {
        const nuevo = await agenda("PUT", `/vinculos/${v.id}`, { instruccion: instr.leer() });
        avisar("Guardado.");
        await alCambiar(nuevo);
      }) }, "Guardar") : null),
  ];
}

/** La unión en la ficha flotante del calendario, junto al punto (x, y). */
function abrirUnion(v, desde, hasta, x, y) {
  cerrarFicha();
  const f = $("ficha");
  llenar(f, ...panelUnion(v, desde, hasta, {
    cerrar: h("button", { class: "icono", title: "Cerrar", onclick: cerrarFicha }, "✕"),
    alCambiar: async () => { cerrarFicha(); await cargar(); },
  }));
  const ancla = { getBoundingClientRect: () => ({ left: x, right: x, top: y, bottom: y }) };
  f.classList.add("union");
  f.onchange = () => colocarFicha(ancla); // al elegir flujo crece: que no se salga de la pantalla
  alCerrarFicha = () => { f.classList.remove("union"); f.onchange = null; };
  colocarFicha(ancla);
}

const tituloDe = (id) => est.acciones.find((a) => a.id === id)?.titulo || "otra acción";
const unionesDe = (id) => est.vinculos.filter((v) => v.from === id || v.to === id);

/** Punto a la derecha de cada acción del calendario: arrastrarlo hasta otra acción las une. */
function conector(a) {
  const c = h("span", { class: "conector", title: "Arrastra hasta otra acción para unirlas" });
  c.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    cerrarFicha();
    const svg = $("flechas");
    const caja = $("cal").getBoundingClientRect();
    const r = c.getBoundingClientRect();
    const x1 = r.left + r.width / 2 - caja.left;
    const y1 = r.top + r.height / 2 - caja.top;
    const linea = sv("path", { class: "flecha temporal", "marker-end": "url(#punta-cal)" });
    svg?.append(linea);
    svg?.classList.add("uniendo");
    let sobre = null;
    arrastrar(e, {
      alMover(ev) {
        const otro = document.elementsFromPoint(ev.clientX, ev.clientY).find((n) => n.dataset?.accion && n.dataset.accion !== a.id) || null;
        if (otro !== sobre) {
          sobre?.classList.remove("destino-union");
          sobre = otro;
          sobre?.classList.add("destino-union");
        }
        linea.setAttribute("d", curva(x1, y1, ev.clientX - caja.left, ev.clientY - caja.top));
      },
      alSoltar: intentar(async (ev) => {
        linea.remove();
        svg?.classList.remove("uniendo");
        sobre?.classList.remove("destino-union");
        if (!sobre) return;
        const hastaId = sobre.dataset.accion;
        const tipo = await elegirUnion(ev.clientX, ev.clientY);
        if (!tipo) return;
        const v = await crearUnion(a.id, hastaId, tipo);
        const [desde, hasta] = [tituloDe(a.id), tituloDe(hastaId)];
        await cargar();
        if (tipo === "flujo") abrirUnion(v, desde, hasta, ev.clientX, ev.clientY);
        else avisar(`Unidas: ${desde} → ${hasta}.`);
      }),
    });
  });
  return c;
}

/** Flechas entre las acciones unidas que se ven en el calendario. */
function pintarFlechas() {
  const cal = $("cal");
  let svg = $("flechas");
  if (!svg || svg.parentNode !== cal) {
    svg = sv("svg", { id: "flechas", class: "flechas" });
    cal.append(svg);
  }
  svg.replaceChildren(sv("defs"));
  svg.firstChild.innerHTML = ["", "-flujo"].map((s) =>
    `<marker id="punta-cal${s}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="punta${s}"/></marker>`).join("");
  const caja = cal.getBoundingClientRect();
  const scroll = cal.querySelector(".scroll-horas")?.getBoundingClientRect();
  const nodo = (id) => cal.querySelector(`[data-accion="${id}"]`);
  const punto = (n, lado) => {
    const r = n.getBoundingClientRect();
    // Si el bloque queda fuera de la parte visible de las horas, la flecha apunta al borde.
    const [arriba, abajo] = n.classList.contains("bloque") && scroll ? [scroll.top + 3, scroll.bottom - 3] : [caja.top, caja.bottom];
    const y = Math.max(arriba, Math.min(abajo, r.top + Math.min(r.height / 2, 12)));
    return { x: (lado === "salida" ? r.right : r.left) - caja.left, y: y - caja.top };
  };
  for (const v of est.vinculos) {
    const A = nodo(v.from);
    const B = nodo(v.to);
    if (!A || !B) continue;
    const a = punto(A, "salida");
    const b = punto(B, "entrada");
    const d = curva(a.x, a.y, b.x, b.y);
    const toque = sv("path", { d, class: "toque" });
    toque.addEventListener("click", (ev) => abrirUnion(v, tituloDe(v.from), tituloDe(v.to), ev.clientX, ev.clientY));
    toque.append(sv("title"));
    toque.firstChild.textContent = `${NOMBRE_UNION[v.tipo]}: ${tituloDe(v.from)} → ${tituloDe(v.to)}`;
    svg.append(sv("path", { d, class: "halo" }), sv("path", { d, class: `flecha ${v.tipo}`, "marker-end": `url(#punta-cal${v.tipo === "flujo" ? "-flujo" : ""})` }), toque);
  }
}
addEventListener("resize", () => { if (est.vista === "calendario" && $("cal").firstChild) pintarFlechas(); });

// =====================================================================
// EDITOR COMPLETO (crear con repetición, editar, flujo)
// =====================================================================
function editorInstruccion(valor, { conQuitar = true } = {}) {
  const flujo = h("select", {}, h("option", { value: "" }, conQuitar ? "Sin flujo" : "— elige un flujo —"),
    ...est.flujos.map((f) => h("option", { value: f.id }, `⚡ ${f.nombre}`)));
  const tipo = h("select", {},
    h("option", { value: "dia-destino" }, "el día, a las"),
    h("option", { value: "relativo" }, "antes o después"),
    h("option", { value: "manual" }, "solo a mano"));
  const hora = h("input", { type: "time", value: "09:00" });
  const cantidad = h("input", { type: "number", min: 0, value: 1, class: "corto" });
  const unidad = h("select", {}, h("option", { value: "60" }, "h"), h("option", { value: "1440" }, "días"), h("option", { value: "1" }, "min"));
  const sentido = h("select", {}, h("option", { value: "-1" }, "antes"), h("option", { value: "1" }, "después"));
  const payload = h("textarea", { rows: 2, placeholder: 'Datos para n8n (JSON), p. ej. { "origen": "texto.md" }' });
  const filaHora = h("span", { class: "en-linea" }, hora);
  const filaRel = h("span", { class: "en-linea" }, cantidad, unidad, sentido);
  const detalles = h("div", { class: "detalle-instruccion" }, h("div", { class: "en-linea" }, "Se lanza ", tipo, filaHora, filaRel), payload);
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
  return {
    nodo: h("div", { class: "instruccion" },
      est.flujos.length ? flujo : h("p", { class: "nota" }, "Aún no hay flujos de n8n (se añaden en Flujos)."), detalles),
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
function leerJson(texto, nombre) {
  if (!texto.trim()) return {};
  try {
    const v = JSON.parse(texto);
    if (typeof v === "object" && v && !Array.isArray(v)) return v;
  } catch { /* abajo */ }
  throw new Error(`«${nombre}» tiene que ser un objeto JSON.`);
}
const CODIGO_DIA = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

function abrirEditor(a) {
  const nueva = !a.id;
  const dlg = $("editor");
  const titulo = h("input", { class: "titulo-grande", value: a.titulo || "", placeholder: "Añade un título", required: true });
  const fecha = h("input", { type: "date", value: a.fecha, required: true });
  const todoDia = h("input", { type: "checkbox", checked: !a.hora });
  const hora = h("input", { type: "time", value: a.hora || "09:00" });
  const fin = h("input", { type: "time", value: aHora((aMinutos(a.hora || "09:00")) + duracionDe(a)) });
  const horas = h("span", { class: "en-linea" }, hora, "–", fin);
  const area = h("select", {}, h("option", { value: "" }, "Sin área"),
    ...Object.keys(COLOR_AREA).map((k) => h("option", { value: k, selected: a.area === k }, `● ${k}`)));
  const notas = h("textarea", { rows: 3, value: a.notas || "", placeholder: "Añade una descripción" });
  const params = h("textarea", { rows: 2, value: Object.keys(a.params || {}).length ? JSON.stringify(a.params, null, 1) : "", placeholder: "{}" });
  const instr = editorInstruccion(a.instruccion);

  // Repetición (solo al crear): como en cualquier calendario.
  const ds = () => diaSemana(fecha.value || a.fecha);
  const repetir = h("select", {});
  const pintarRepetir = () => llenar(repetir,
    h("option", { value: "" }, "No se repite"),
    h("option", { value: "DAILY" }, "Cada día"),
    h("option", { value: "WEEKLY" }, `Cada semana el ${["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"][ds()]}`),
    h("option", { value: "LABORABLES" }, "Todos los días laborables (lunes a viernes)"),
    h("option", { value: "OTRA" }, "Personalizar…"));
  pintarRepetir();
  const veces = h("input", { type: "number", min: 1, max: 366, value: 4, class: "corto" });
  const hasta = h("input", { type: "date" });
  const cada = h("input", { type: "number", min: 1, max: 52, value: 1, class: "corto" });
  const casillas = CODIGO_DIA.map((c, i) => h("label", { class: "casilla-dia" }, h("input", { type: "checkbox", value: c }), "DLMXJVS"[i]));
  const tramos = h("textarea", { rows: 2, placeholder: '1-2: {"sitio": "A"}\n3-4: {"sitio": "B"}' });
  const personalizar = h("div", { class: "personalizar", hidden: true },
    h("div", { class: "en-linea" }, "Cada ", cada, " semana(s) el ", ...casillas),
    h("label", {}, "Tramos (cambian los datos por bloques)", tramos));
  const fin_rep = h("div", { class: "en-linea", hidden: true }, "Termina tras ", veces, " veces, o el ", hasta);
  repetir.addEventListener("change", () => {
    personalizar.hidden = repetir.value !== "OTRA";
    fin_rep.hidden = !repetir.value;
    if (repetir.value === "OTRA") casillas[ds()].querySelector("input").checked = true;
  });
  fecha.addEventListener("change", pintarRepetir);
  const refrescarHoras = () => { horas.hidden = todoDia.checked; };
  todoDia.addEventListener("change", refrescarHoras);
  refrescarHoras();

  const leerBase = () => {
    let duracionMin = aMinutos(fin.value) - aMinutos(hora.value);
    if (duracionMin <= 0) duracionMin = 60;
    return {
      titulo: titulo.value,
      fecha: fecha.value,
      hora: todoDia.checked ? null : hora.value,
      duracionMin,
      area: area.value || null,
      notas: notas.value,
      params: leerJson(params.value, "Datos de la acción"),
      instruccion: instr.leer(),
    };
  };
  const reglaDe = () => {
    const partes = [];
    if (repetir.value === "DAILY") partes.push("FREQ=DAILY");
    if (repetir.value === "WEEKLY") partes.push("FREQ=WEEKLY", `BYDAY=${CODIGO_DIA[ds()]}`);
    if (repetir.value === "LABORABLES") partes.push("FREQ=WEEKLY", "BYDAY=MO,TU,WE,TH,FR");
    if (repetir.value === "OTRA") {
      const marcados = casillas.map((c) => c.querySelector("input")).filter((x) => x.checked).map((x) => x.value);
      partes.push("FREQ=WEEKLY");
      if (Number(cada.value) > 1) partes.push(`INTERVAL=${Number(cada.value)}`);
      if (marcados.length) partes.push(`BYDAY=${marcados.join(",")}`);
    }
    if (!hasta.value) partes.push(`COUNT=${Number(veces.value) || 1}`);
    return partes.join(";");
  };

  const guardar = intentar(async () => {
    const b = leerBase();
    if (!b.titulo.trim()) return titulo.focus();
    if (nueva && repetir.value) {
      const lista = repetir.value === "OTRA" ? tramos.value.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
        const m = /^(\d+)\s*-\s*(\d+)\s*:\s*(.*)$/.exec(l);
        if (!m) throw new Error(`Tramo mal escrito: «${l}». Ejemplo: 1-2: {"sitio": "A"}`);
        return { desde: Number(m[1]), hasta: Number(m[2]), params: leerJson(m[3], `tramo ${m[1]}-${m[2]}`) };
      }) : [];
      const r = await agenda("POST", "/series", { ...b, inicio: b.fecha, fin: hasta.value || null, regla: reglaDe(), tramos: lista });
      avisar(`${r.acciones.length} acciones creadas.`);
    } else if (nueva) {
      await agenda("POST", "/acciones", b);
    } else {
      if (b.fecha !== a.fecha || b.hora !== a.hora) {
        const { movidas } = await agenda("POST", `/acciones/${a.id}/mover`, { fecha: b.fecha, hora: b.hora });
        if (movidas.length > 1) avisar(`Movida, y con ella ${movidas.length - 1} que dependen de esta.`);
      }
      const cambios = { titulo: b.titulo, notas: b.notas, area: b.area, params: b.params, duracionMin: b.duracionMin };
      if (JSON.stringify(b.instruccion) !== JSON.stringify(a.instruccion)) cambios.instruccion = b.instruccion;
      await agenda("PUT", `/acciones/${a.id}`, cambios);
    }
    dlg.close();
    est.ancla = b.fecha;
    est.mesMini = b.fecha.slice(0, 7);
    await cargar();
  });

  llenar(dlg, h("form", { class: "form-editor", onsubmit: (e) => { e.preventDefault(); guardar(); } },
    h("div", { class: "editor-cab" },
      h("button", { type: "button", class: "icono", title: "Cerrar", onclick: () => dlg.close() }, "✕"),
      titulo,
      h("button", { type: "submit", class: "boton primario" }, "Guardar")),
    h("div", { class: "editor-filas" },
      h("div", { class: "fila" }, h("span", { class: "ico" }, "🕘"),
        h("div", { class: "en-linea" }, fecha, horas, h("label", { class: "en-linea" }, todoDia, "Todo el día"))),
      nueva ? h("div", { class: "fila" }, h("span", { class: "ico" }, "↻"), h("div", {}, repetir, fin_rep, personalizar)) : null,
      h("div", { class: "fila" }, h("span", { class: "ico" }, "⚡"), instr.nodo),
      h("div", { class: "fila" }, h("span", { class: "ico" }, "●"), area),
      h("div", { class: "fila" }, h("span", { class: "ico" }, "≡"), notas),
      h("details", { class: "fila" }, h("summary", {}, "Datos de la acción (viajan a n8n)"), params))));
  dlg.showModal();
  titulo.focus();
}

// =====================================================================
// FLUJOS: lienzo de nodos
// =====================================================================
const CAJA_W = 230;
const CAJA_H = 64;
const lz = { grafo: null, x: 40, y: 40, z: 1, seleccion: null, ajustado: false };

async function cargarLienzo() {
  await cargarFlujos();
  lz.grafo = await agenda("GET", "/grafo");
  colocarSinPosicion();
  pintarLienzo();
  if (!lz.ajustado) ajustar();
}

/** Las cajas sin posición se ordenan solas: acciones por niveles de unión y fecha; flujos a la derecha. */
function colocarSinPosicion() {
  const g = lz.grafo;
  const pos = g.posiciones;
  const nivel = new Map();
  const nivelDe = (id, vistos = new Set()) => {
    if (nivel.has(id)) return nivel.get(id);
    if (vistos.has(id)) return 0;
    vistos.add(id);
    const entradas = g.vinculos.filter((v) => v.to === id);
    const n = entradas.length ? 1 + Math.max(...entradas.map((v) => nivelDe(v.from, vistos))) : 0;
    nivel.set(id, n);
    return n;
  };
  const columnas = new Map();
  for (const a of [...g.acciones].sort((x, y) => x.fecha.localeCompare(y.fecha))) {
    if (pos[a.id]) continue;
    const n = nivelDe(a.id);
    const fila = columnas.get(n) ?? Object.values(pos).filter((p) => Math.abs(p.x - (40 + n * 300)) < 10).length;
    pos[a.id] = { x: 40 + n * 300, y: 40 + fila * 100 };
    columnas.set(n, fila + 1);
  }
  const maxNivel = Math.max(0, ...[...nivel.values()]);
  let fila = 0;
  for (const f of g.flujos) {
    if (pos[f.id]) continue;
    pos[f.id] = { x: 40 + (maxNivel + 1) * 300 + 40, y: 40 + fila++ * 100 };
  }
}

function aplicarVista() {
  $("mundo").style.transform = `translate(${lz.x}px, ${lz.y}px) scale(${lz.z})`;
  $("lienzo").style.backgroundSize = `${20 * lz.z}px ${20 * lz.z}px`;
  $("lienzo").style.backgroundPosition = `${lz.x}px ${lz.y}px`;
}
function ajustar() {
  const pos = Object.values(lz.grafo.posiciones);
  const caja = $("lienzo").getBoundingClientRect();
  if (!pos.length || !caja.width) return aplicarVista();
  const minX = Math.min(...pos.map((p) => p.x));
  const minY = Math.min(...pos.map((p) => p.y));
  const maxX = Math.max(...pos.map((p) => p.x)) + CAJA_W;
  const maxY = Math.max(...pos.map((p) => p.y)) + CAJA_H;
  lz.z = Math.max(0.3, Math.min(1.2, Math.min((caja.width - 80) / (maxX - minX), (caja.height - 80) / (maxY - minY))));
  lz.x = (caja.width - (maxX - minX) * lz.z) / 2 - minX * lz.z;
  lz.y = (caja.height - (maxY - minY) * lz.z) / 2 - minY * lz.z;
  lz.ajustado = true;
  aplicarVista();
}
function zoomEn(factor, cx, cy) {
  const z = Math.max(0.25, Math.min(2, lz.z * factor));
  lz.x = cx - ((cx - lz.x) * z) / lz.z;
  lz.y = cy - ((cy - lz.y) * z) / lz.z;
  lz.z = z;
  aplicarVista();
}
$("zoom-mas").addEventListener("click", () => { const r = $("lienzo").getBoundingClientRect(); zoomEn(1.2, r.width / 2, r.height / 2); });
$("zoom-menos").addEventListener("click", () => { const r = $("lienzo").getBoundingClientRect(); zoomEn(1 / 1.2, r.width / 2, r.height / 2); });
$("zoom-ajustar").addEventListener("click", ajustar);
$("lienzo").addEventListener("wheel", (e) => {
  e.preventDefault();
  const r = $("lienzo").getBoundingClientRect();
  // Ctrl/⌘ + rueda (o pellizcar en el trackpad) acerca y aleja; la rueda sola mueve el lienzo.
  if (e.ctrlKey || e.metaKey) {
    zoomEn(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX - r.left, e.clientY - r.top);
  } else {
    lz.x -= e.deltaX;
    lz.y -= e.deltaY;
    aplicarVista();
  }
}, { passive: false });
// Arrastrar el fondo mueve el lienzo.
$("lienzo").addEventListener("pointerdown", (e) => {
  if (e.target !== $("lienzo") && e.target !== $("mundo") && e.target !== $("cables") && e.target.id !== "cajas") return;
  const x0 = lz.x;
  const y0 = lz.y;
  $("lienzo").classList.add("moviendo");
  arrastrar(e, {
    alMover(ev, dx, dy) { lz.x = x0 + dx; lz.y = y0 + dy; aplicarVista(); },
    alSoltar(ev, movido) {
      $("lienzo").classList.remove("moviendo");
      if (!movido) seleccionar(null);
    },
  });
});

/** Un sitio libre cerca del centro de lo que se ve, para una caja nueva. */
function huecoLibre() {
  const r = $("lienzo").getBoundingClientRect();
  const c = aMundo(r.left + r.width / 2, r.top + r.height / 2);
  const ocupado = (x, y) => Object.values(lz.grafo.posiciones).some((p) => Math.abs(p.x - x) < CAJA_W + 20 && Math.abs(p.y - y) < CAJA_H + 20);
  let x = Math.round((c.x - CAJA_W / 2) / 10) * 10;
  let y = Math.round((c.y - CAJA_H / 2) / 10) * 10;
  for (let i = 0; i < 40 && ocupado(x, y); i++) y += CAJA_H + 30;
  return { x, y };
}

/** Punto del mundo bajo el puntero. */
function aMundo(cx, cy) {
  const r = $("lienzo").getBoundingClientRect();
  return { x: (cx - r.left - lz.x) / lz.z, y: (cy - r.top - lz.y) / lz.z };
}
const salida = (id) => ({ x: lz.grafo.posiciones[id].x + CAJA_W, y: lz.grafo.posiciones[id].y + CAJA_H / 2 });
const entrada = (id) => ({ x: lz.grafo.posiciones[id].x, y: lz.grafo.posiciones[id].y + CAJA_H / 2 });

/** Uniones que se dibujan: vínculos entre acciones y "acción → flujo" (su instrucción). */
function cablesDelGrafo() {
  const g = lz.grafo;
  const hay = (id) => Boolean(g.posiciones[id]);
  const cables = g.vinculos.filter((v) => hay(v.from) && hay(v.to)).map((v) => ({
    clave: `v:${v.id}`, tipo: v.tipo, desde: v.from, hasta: v.to, vinculo: v,
    texto: v.tipo === "flujo" ? (v.instruccion ? `⚡ ${nombreFlujo(v.instruccion.flujoId)} · ${textoDisparador(v.instruccion.disparador)}` : "flujo (sin elegir)")
      : v.tipo === "depende-de" ? "depende de" : "rastro",
  }));
  for (const a of g.acciones) {
    if (a.instruccion && hay(a.id) && hay(a.instruccion.flujoId)) {
      cables.push({ clave: `i:${a.id}`, tipo: "instruccion", desde: a.id, hasta: a.instruccion.flujoId, accion: a, texto: textoDisparador(a.instruccion.disparador) });
    }
  }
  return cables;
}

function pintarLienzo() {
  const g = lz.grafo;
  const cables = cablesDelGrafo();
  const svg = $("cables");
  const NS = "http://www.w3.org/2000/svg";
  const s = (tag, attrs) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  };
  svg.replaceChildren(s("defs", {}));
  svg.firstChild.innerHTML = '<marker id="punta" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#8a8a8a"/></marker>';
  const etiquetas = [];
  for (const c of cables) {
    const a = salida(c.desde);
    const b = entrada(c.hasta);
    const d = curva(a.x, a.y, b.x, b.y);
    const elegido = lz.seleccion?.clave === c.clave;
    svg.append(s("path", { d, class: "toque", "data-clave": c.clave }));
    svg.append(s("path", { d, class: `cable ${c.tipo}${elegido ? " elegido" : ""}`, "marker-end": "url(#punta)" }));
    etiquetas.push(h("button", {
      class: `etiqueta-cable ${c.tipo}${elegido ? " elegido" : ""}`,
      style: { left: `${(a.x + b.x) / 2}px`, top: `${(a.y + b.y) / 2}px` },
      onclick: () => seleccionar({ ...c }),
    }, c.texto));
  }
  for (const p of svg.querySelectorAll(".toque")) {
    p.addEventListener("click", () => seleccionar(cables.find((c) => c.clave === p.dataset.clave)));
  }
  const cajas = [
    ...g.acciones.filter((a) => g.posiciones[a.id]).map(cajaAccion),
    ...g.flujos.filter((f) => g.posiciones[f.id]).map(cajaFlujo),
  ];
  llenar($("cajas"), ...cajas, ...etiquetas);
  $("lienzo-vacio").hidden = cajas.length > 0;
  aplicarVista();
}

function caja(id, clase, icono, titulo, sub, conSalida) {
  const p = lz.grafo.posiciones[id];
  const el = h("div", {
    class: `caja ${clase}${lz.seleccion?.id === id ? " elegida" : ""}`,
    style: { left: `${p.x}px`, top: `${p.y}px`, width: `${CAJA_W}px`, height: `${CAJA_H}px` },
    dataset: { id },
  },
  h("span", { class: "puerto entrada", title: "Entrada" }),
  h("span", { class: "icono-caja" }, icono),
  h("div", { class: "textos-caja" }, h("b", {}, titulo), h("small", {}, sub)),
  conSalida ? h("span", { class: "puerto salida", title: "Arrastra para unir" }) : null);
  // Mover la caja.
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.classList.contains("salida")) return;
    e.stopPropagation();
    const x0 = p.x;
    const y0 = p.y;
    arrastrar(e, {
      alMover(ev, dx, dy) {
        p.x = Math.round((x0 + dx / lz.z) / 10) * 10;
        p.y = Math.round((y0 + dy / lz.z) / 10) * 10;
        pintarLienzo();
      },
      alSoltar: intentar(async (ev, movido) => {
        if (!movido) return seleccionar({ id, clave: `n:${id}`, caja: clase });
        await agenda("PUT", "/lienzo", { [id]: p });
      }),
    });
  });
  // Tirar un cable desde la salida.
  el.querySelector(".salida")?.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    const NS = "http://www.w3.org/2000/svg";
    const temp = document.createElementNS(NS, "path");
    temp.setAttribute("class", "cable temporal");
    $("cables").append(temp);
    const a = salida(id);
    arrastrar(e, {
      alMover(ev) {
        const b = aMundo(ev.clientX, ev.clientY);
        temp.setAttribute("d", curva(a.x, a.y, b.x, b.y));
        for (const c of document.querySelectorAll(".caja.destino")) c.classList.remove("destino");
        document.elementsFromPoint(ev.clientX, ev.clientY).find((n) => n.classList?.contains("caja") && n.dataset.id !== id)?.classList.add("destino");
      },
      alSoltar: intentar(async (ev) => {
        temp.remove();
        for (const c of document.querySelectorAll(".caja.destino")) c.classList.remove("destino");
        const otra = document.elementsFromPoint(ev.clientX, ev.clientY).find((n) => n.classList?.contains("caja") && n.dataset.id !== id);
        if (otra) await conectar(id, otra.dataset.id, ev);
      }),
    });
  });
  return el;
}

function cajaAccion(a) {
  return caja(a.id, `accion estado-${a.estado}`, "◆", a.titulo,
    `${textoCorto(a.fecha)}${a.hora ? " " + a.hora : ""} · ${NOMBRE_ESTADO[a.estado]}${insigniaDe(a) ? " · " + insigniaDe(a) : ""}`, true);
}
function cajaFlujo(f) {
  const ok = /^https?:\/\//i.test(f.webhookUrl) || (est.n8n && f.webhookUrl !== undefined);
  return caja(f.id, "flujo", "⚡", f.nombre, `n8n · ${f.webhookUrl ? (ok ? "webhook" : "sin N8N_URL") : "sin webhook"}`, false);
}

async function conectar(desdeId, hastaId, ev) {
  const g = lz.grafo;
  const flujo = g.flujos.find((f) => f.id === hastaId);
  const accion = g.acciones.find((a) => a.id === desdeId);
  if (flujo) {
    const instruccion = { flujoId: flujo.id, payload: accion.instruccion?.payload ?? {}, disparador: accion.instruccion?.disparador ?? { tipo: "dia-destino" } };
    await agenda("PUT", `/acciones/${desdeId}`, { instruccion });
    avisar(`«${accion.titulo}» lanzará ${flujo.nombre}.`);
    await cargarLienzo();
    return seleccionar({ clave: `i:${desdeId}`, tipo: "instruccion", desde: desdeId, hasta: flujo.id });
  }
  // Acción → acción: elegir qué regla lleva la unión.
  const tipo = await elegirUnion(ev.clientX, ev.clientY);
  if (!tipo) return;
  const v = await crearUnion(desdeId, hastaId, tipo);
  await cargarLienzo();
  seleccionar(cablesDelGrafo().find((c) => c.clave === `v:${v.id}`));
}

// ---------- Inspector (panel derecho del lienzo) ----------
function seleccionar(sel) {
  lz.seleccion = sel;
  pintarLienzo();
  const ins = $("inspector");
  if (!sel) { ins.hidden = true; return; }
  ins.hidden = false;
  const cerrar = h("button", { class: "icono", title: "Cerrar", onclick: () => seleccionar(null) }, "✕");
  const g = lz.grafo;

  if (sel.clave?.startsWith("n:") && sel.caja === "flujo") return inspectorFlujo(g.flujos.find((f) => f.id === sel.id), cerrar);
  if (sel.clave?.startsWith("n:")) {
    const a = g.acciones.find((x) => x.id === sel.id);
    const unida = g.vinculos.some((v) => v.from === a.id || v.to === a.id) || a.instruccion;
    llenar(ins,
      h("div", { class: "ins-cab" }, h("span", { class: "chip", style: { background: colorDe(a.estado) } }, NOMBRE_ESTADO[a.estado]), h("span", { class: "hueco" }), cerrar),
      h("h2", {}, a.titulo),
      h("p", { class: "suave" }, `${textoFecha(a.fecha)} · ${textoHoras(a)}`),
      a.ultimoError ? h("p", { class: "ficha-error" }, a.ultimoError) : null,
      h("p", { class: "nota" }, "Arrastra desde el punto de la derecha hasta un flujo (⚡) para que lo lance, o hasta otra acción para unirlas."),
      h("div", { class: "ficha-botones" },
        h("button", { class: "boton", onclick: intentar(async () => {
          est.ancla = a.fecha;
          est.mesMini = a.fecha.slice(0, 7);
          await irA("calendario");
        }) }, "Ver en el calendario"),
        h("button", { class: "boton", onclick: () => abrirEditor(a) }, "Editar"),
        unida ? null : h("button", { class: "boton discreto", onclick: intentar(async () => {
          await agenda("PUT", "/lienzo", { [a.id]: null });
          seleccionar(null);
          await cargarLienzo();
        }) }, "Quitar del lienzo")));
    return;
  }

  // Un cable.
  const desde = g.acciones.find((x) => x.id === sel.desde);
  const hastaA = g.acciones.find((x) => x.id === sel.hasta);
  const hastaF = g.flujos.find((x) => x.id === sel.hasta);
  const cab = h("div", { class: "ins-cab" }, h("b", {}, sel.tipo === "instruccion" ? "Acción → flujo" : { flujo: "Unión de flujo", "depende-de": "Depende de", "movida-desde": "Rastro" }[sel.tipo]), h("span", { class: "hueco" }), cerrar);
  const ruta = h("p", { class: "ruta" }, desde?.titulo || "?", " → ", hastaA?.titulo || (hastaF ? `⚡ ${hastaF.nombre}` : "?"));
  if (sel.tipo === "instruccion") {
    const instr = editorInstruccion(desde.instruccion, { conQuitar: false });
    llenar(ins, cab, ruta,
      h("p", { class: "nota" }, "Cuando resuelvas esta acción, el flujo quedará armado para su día."),
      instr.nodo,
      h("div", { class: "ficha-botones" },
        h("button", { class: "boton peligro", onclick: intentar(async () => {
          await agenda("PUT", `/acciones/${desde.id}`, { instruccion: null });
          seleccionar(null);
          await cargarLienzo();
        }) }, "Quitar"),
        h("span", { class: "hueco" }),
        h("button", { class: "boton primario", onclick: intentar(async () => {
          await agenda("PUT", `/acciones/${desde.id}`, { instruccion: instr.leer() });
          avisar("Guardado.");
          await cargarLienzo();
          seleccionar(sel);
        }) }, "Guardar")));
    return;
  }
  const v = sel.vinculo || g.vinculos.find((x) => `v:${x.id}` === sel.clave);
  llenar(ins, ...panelUnion(v, desde?.titulo || "?", hastaA?.titulo || "?", {
    cerrar,
    alCambiar: async (nuevo) => {
      await cargarLienzo();
      seleccionar(nuevo ? cablesDelGrafo().find((c) => c.clave === `v:${nuevo.id}`) : null);
    },
  }));
}

function inspectorFlujo(f, cerrar) {
  const ins = $("inspector");
  const nombre = h("input", { value: f?.nombre || "", placeholder: "publicar-linkedin", required: true });
  const webhook = h("input", { value: f?.webhookUrl || "", placeholder: "https://tu-n8n/webhook/…" });
  const token = h("input", { placeholder: f?.tieneToken ? "(se mantiene el actual)" : "(opcional)", autocomplete: "off" });
  const espera = h("input", { type: "number", min: 1, max: 300, value: f ? Math.round(f.timeoutMs / 1000) : 30, class: "corto" });
  llenar(ins,
    h("div", { class: "ins-cab" }, h("b", {}, f ? "Flujo de n8n" : "Nuevo flujo de n8n"), h("span", { class: "hueco" }), cerrar),
    h("form", { class: "form-ins", onsubmit: (e) => {
      e.preventDefault();
      intentar(async () => {
        const cuerpo = { nombre: nombre.value, webhookUrl: webhook.value, timeoutMs: Number(espera.value) * 1000 };
        if (token.value || !f) cuerpo.token = token.value;
        const g = f ? await agenda("PUT", `/flujos/${f.id}`, cuerpo) : await agenda("POST", "/flujos", cuerpo);
        if (!f) {
          await agenda("PUT", "/lienzo", { [g.id]: huecoLibre() });
        }
        avisar("Flujo guardado.");
        await cargarLienzo();
        seleccionar({ id: g.id, clave: `n:${g.id}`, caja: "flujo" });
      })();
    } },
    h("label", {}, "Nombre", nombre),
    h("label", {}, "Webhook de n8n", webhook),
    h("p", { class: "nota" }, "URL completa, o solo /webhook/… si Flow tiene N8N_URL."),
    h("label", {}, "Token (cabecera X-Agenda-Token)", token),
    h("label", { class: "en-linea" }, "Espera máxima ", espera, " s"),
    h("div", { class: "ficha-botones" },
      f ? h("button", { type: "button", class: "boton peligro", onclick: intentar(async () => {
        if (!confirm(`¿Borrar el flujo «${f.nombre}»?`)) return;
        await agenda("DELETE", `/flujos/${f.id}`);
        seleccionar(null);
        await cargarLienzo();
      }) }, "Borrar") : null,
      h("span", { class: "hueco" }),
      h("button", { type: "submit", class: "boton primario" }, "Guardar"))));
  ins.hidden = false;
  nombre.focus();
}

$("nuevo-flujo").addEventListener("click", () => {
  lz.seleccion = null;
  pintarLienzo();
  inspectorFlujo(null, h("button", { class: "icono", title: "Cerrar", onclick: () => seleccionar(null) }, "✕"));
});

// Buscar una acción para ponerla en el lienzo.
let temporizadorBusqueda;
$("buscar-accion").addEventListener("input", () => {
  clearTimeout(temporizadorBusqueda);
  temporizadorBusqueda = setTimeout(intentar(async () => {
    const lista = await agenda("GET", `/buscar?q=${encodeURIComponent($("buscar-accion").value)}`);
    const caja = $("resultados-busqueda");
    caja.hidden = false;
    llenar(caja, ...(lista.length ? lista.map((a) => h("button", { onclick: intentar(async () => {
      await agenda("POST", `/acciones/${a.id}/a-lienzo`, huecoLibre());
      caja.hidden = true;
      $("buscar-accion").value = "";
      await cargarLienzo();
    }) }, h("i", { style: { background: colorDe(a.estado) } }), `${textoCorto(a.fecha)} · ${a.titulo}`))
      : [h("p", { class: "nota" }, "No hay acciones con ese nombre.")]));
  }), 200);
});
$("buscar-accion").addEventListener("focus", () => $("buscar-accion").dispatchEvent(new Event("input")));
document.addEventListener("pointerdown", (e) => {
  if (!e.target.closest(".buscador")) $("resultados-busqueda").hidden = true;
});

// =====================================================================
// REGISTRO
// =====================================================================
const NOMBRE_EJ = {
  programada: "Programada", lanzada: "Lanzándose", ok: "Hecha", error: "Error",
  timeout: "Sin respuesta", parcial: "Parcial", perdida: "Perdida (Flow apagado)", cancelada: "Cancelada",
};
async function pintarRegistro() {
  const lista = await agenda("GET", "/ejecuciones");
  contarAvisos();
  const cont = $("registro");
  if (!lista.length) {
    llenar(cont, h("p", { class: "vacio" }, "Aún no hay flujos armados. Se arman al resolver una acción unida a un flujo."));
    return;
  }
  const boton = (texto, ruta, peligro = false) => h("button", { class: `boton mini${peligro ? " peligro" : ""}`, onclick: intentar(async () => {
    const ej = await agenda("POST", ruta);
    if (ej.estado && ej.estado !== "cancelada") avisar(ej.estado === "ok" ? "El flujo ha ido bien." : `${NOMBRE_EJ[ej.estado]}. ${ej.error || ""}`, ej.estado !== "ok");
    await pintarRegistro();
  }) }, texto);
  llenar(cont, h("table", {},
    h("thead", {}, h("tr", {}, ...["Cuándo", "Acción", "Flujo", "Estado", "Detalle", ""].map((t) => h("th", {}, t)))),
    h("tbody", {}, ...lista.map((e) => h("tr", {},
      h("td", { class: "cuando" }, e.programadaPara?.replace("T", " ") || "a mano", e.intentos > 1 ? h("div", { class: "nota" }, `${e.intentos} intentos`) : null),
      h("td", {}, h("button", { class: "enlace", onclick: intentar(async () => {
        if (e.fecha) { est.ancla = e.fecha; est.mesMini = e.fecha.slice(0, 7); }
        await irA("calendario");
      }) }, e.titulo)),
      h("td", {}, `⚡ ${e.flujo}`),
      h("td", {}, h("span", { class: `estado-ej ${e.estado}` }, NOMBRE_EJ[e.estado] || e.estado)),
      h("td", { class: "detalle" }, e.error || (e.terminada ? `terminó ${e.terminada.replace("T", " ")}` : "")),
      h("td", { class: "botones-ej" },
        ["programada", "perdida"].includes(e.estado) ? boton("Lanzar ahora", `/ejecuciones/${e.id}/lanzar`) : null,
        ["error", "timeout", "parcial"].includes(e.estado) ? boton("Reintentar", `/ejecuciones/${e.id}/lanzar`) : null,
        ["programada", "perdida", "error", "timeout", "parcial"].includes(e.estado) ? boton("Descartar", `/ejecuciones/${e.id}/descartar`, true) : null)))),
  ));
}

// ---------- Arranque ----------
arrancar().catch(() => {});
// Cada minuto: la línea de "ahora" y lo que haya lanzado el reloj del servidor.
setInterval(async () => {
  if ($("pantalla-agenda").hidden || est.vista !== "calendario" || !$("ficha").hidden || $("editor").open) return;
  try {
    est.ahora = (await agenda("GET", "/estado")).ahora;
    await cargar();
  } catch { /* sin conexión: se reintenta en el siguiente minuto */ }
}, 60_000);
