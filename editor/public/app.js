// Flow · editor de artículos de LinkedIn. Sin dependencias ni paso de compilación.
import { limpiarHtml, normalizarHashtag } from "/formato.js";

const $ = (id) => document.getElementById(id);
const el = {
  entrar: $("pantalla-entrar"), editor: $("pantalla-editor"),
  formEntrar: $("form-entrar"), clave: $("clave"), errorEntrar: $("error-entrar"),
  lista: $("lista-articulos"), nuevo: $("nuevo"), estado: $("estado"), salir: $("salir"),
  portada: $("portada"), portadaImg: $("portada-img"),
  titulo: $("titulo"), contTitulo: $("contador-titulo"),
  bloque: $("bloque"), cuerpo: $("cuerpo"),
  contCuerpo: $("contador-cuerpo"), contPalabras: $("contador-palabras"), lectura: $("lectura"),
  chips: $("chips"), nuevoHashtag: $("nuevo-hashtag"),
  encuadre: $("encuadre"), lienzo: $("lienzo"), zoom: $("zoom"), avisoTamano: $("aviso-tamano"),
  archivoPortada: $("archivo-portada"), archivoImagen: $("archivo-imagen"), aviso: $("aviso"),
};

document.execCommand("defaultParagraphSeparator", false, "p");

// ---------- Utilidades ----------
let temporizadorAviso;
function avisar(texto) {
  el.aviso.textContent = texto;
  el.aviso.classList.add("visible");
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => el.aviso.classList.remove("visible"), 3500);
}

class SinSesion extends Error {}
async function api(metodo, ruta, cuerpo, tipo) {
  const opciones = { method: metodo, headers: {}, credentials: "same-origin" };
  if (cuerpo instanceof Blob) {
    opciones.body = cuerpo;
    opciones.headers["Content-Type"] = tipo || cuerpo.type;
  } else if (cuerpo !== undefined) {
    opciones.body = JSON.stringify(cuerpo);
    opciones.headers["Content-Type"] = "application/json";
  }
  const r = await fetch(ruta, opciones);
  if (r.status === 401 && ruta !== "/api/entrar") {
    mostrarEntrar();
    throw new SinSesion("Hay que entrar con la clave.");
  }
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(datos.error || `Error ${r.status}`);
  return datos;
}

// ---------- Entrar / salir ----------
function mostrarEntrar() {
  el.editor.hidden = true;
  el.entrar.hidden = false;
  el.clave.value = "";
  el.clave.focus();
}

el.formEntrar.addEventListener("submit", async (e) => {
  e.preventDefault();
  el.errorEntrar.textContent = "";
  try {
    await api("POST", "/api/entrar", { clave: el.clave.value });
    await arrancarEditor();
  } catch (err) {
    el.errorEntrar.textContent = err.message;
  }
});

el.salir.addEventListener("click", async () => {
  await guardarYa();
  await api("POST", "/api/salir").catch(() => {});
  mostrarEntrar();
});

// ---------- Estado del artículo ----------
let articulo = null; // { id, titulo, cuerpo, hashtags, portada, actualizado }
let cambiosPendientes = false;
let guardando = null;
let temporizadorGuardar;

const claveCopia = (id) => `flow-copia-${id}`;

function leerFormulario() {
  return {
    titulo: el.titulo.value,
    cuerpo: limpiarHtml(el.cuerpo.innerHTML),
    hashtags: articulo.hashtags,
    portada: articulo.portada,
    video: articulo.video || "",
    ...(Array.isArray(articulo.republicarEn) ? { republicarEn: articulo.republicarEn } : {}),
  };
}

function marcarCambio() {
  if (!articulo) return;
  cambiosPendientes = true;
  ponerEstado("Sin guardar…");
  // Copia local inmediata por si se cae la conexión o se cierra la pestaña.
  try {
    localStorage.setItem(claveCopia(articulo.id), JSON.stringify({ ...leerFormulario(), copia: new Date().toISOString() }));
  } catch {}
  clearTimeout(temporizadorGuardar);
  temporizadorGuardar = setTimeout(guardarYa, 800);
  actualizarContadores();
}

function ponerEstado(texto, mal = false) {
  el.estado.textContent = texto;
  el.estado.classList.toggle("mal", mal);
}

async function guardarYa() {
  clearTimeout(temporizadorGuardar);
  if (guardando) await guardando.catch(() => {});
  if (!articulo || !cambiosPendientes) return;
  const id = articulo.id;
  const datos = leerFormulario();
  cambiosPendientes = false;
  ponerEstado("Guardando…");
  guardando = api("PUT", `/api/articulos/${id}`, datos)
    .then((r) => {
      if (articulo?.id === id) articulo.actualizado = r.actualizado;
      if (!cambiosPendientes) {
        localStorage.removeItem(claveCopia(id));
        ponerEstado("Guardado");
      }
      refrescarTituloEnLista(id, datos.titulo);
    })
    .catch((err) => {
      if (err instanceof SinSesion) return;
      cambiosPendientes = true;
      ponerEstado("No se ha podido guardar. Reintentando…", true);
      clearTimeout(temporizadorGuardar);
      temporizadorGuardar = setTimeout(guardarYa, 5000);
    })
    .finally(() => (guardando = null));
  await guardando;
}

window.addEventListener("beforeunload", (e) => {
  if (cambiosPendientes || guardando) {
    guardarYa();
    e.preventDefault();
  }
});

// ---------- Lista de artículos ----------
function nombreArticulo(a) {
  const fecha = new Date(a.actualizado).toLocaleDateString("es-ES", { day: "numeric", month: "short" });
  return `${a.titulo?.trim() || "Sin título"} · ${fecha}`;
}

async function cargarLista(idElegido) {
  const lista = await api("GET", "/api/articulos");
  el.lista.innerHTML = "";
  for (const a of lista) {
    const o = document.createElement("option");
    o.value = a.id;
    o.textContent = nombreArticulo(a);
    o.dataset.actualizado = a.actualizado;
    el.lista.append(o);
  }
  if (idElegido) el.lista.value = idElegido;
  return lista;
}

function refrescarTituloEnLista(id, titulo) {
  const o = [...el.lista.options].find((x) => x.value === id);
  if (o) o.textContent = nombreArticulo({ titulo, actualizado: new Date().toISOString() });
}

el.lista.addEventListener("change", async () => {
  const id = el.lista.value;
  await guardarYa();
  await abrirArticulo(id);
});

el.nuevo.addEventListener("click", async () => {
  await guardarYa();
  const a = await api("POST", "/api/articulos");
  await cargarLista(a.id);
  await abrirArticulo(a.id);
  el.titulo.focus();
});

$("borrar").addEventListener("click", async () => {
  if (!articulo) return;
  if (!confirm(`¿Borrar «${el.titulo.value.trim() || "Sin título"}»? No se puede deshacer.`)) return;
  clearTimeout(temporizadorGuardar);
  cambiosPendientes = false;
  await api("DELETE", `/api/articulos/${articulo.id}`);
  localStorage.removeItem(claveCopia(articulo.id));
  articulo = null;
  let lista = await cargarLista();
  if (!lista.length) {
    await api("POST", "/api/articulos");
    lista = await cargarLista();
  }
  await abrirArticulo(lista[0].id);
  avisar("Artículo borrado.");
  location.hash = "#todas";
});

async function abrirArticulo(id) {
  const a = await api("GET", `/api/articulos/${id}`);
  // Si hay una copia local más nueva que lo guardado (p. ej. se cortó la conexión), se recupera.
  let recuperado = false;
  try {
    const copia = JSON.parse(localStorage.getItem(claveCopia(id)) || "null");
    if (copia && copia.copia > a.actualizado) {
      Object.assign(a, { titulo: copia.titulo, cuerpo: copia.cuerpo, hashtags: copia.hashtags, portada: copia.portada, video: copia.video ?? a.video, republicarEn: copia.republicarEn ?? a.republicarEn });
      recuperado = true;
    } else if (copia) {
      localStorage.removeItem(claveCopia(id));
    }
  } catch {}
  articulo = a;
  localStorage.setItem("flow-ultimo", id);
  el.lista.value = id;
  el.titulo.value = a.titulo || "";
  el.cuerpo.innerHTML = a.cuerpo || "";
  pintarPortada();
  pintarHashtags();
  pintarPublicado();
  pintarTrabajo();
  pintarRepublicar();
  ajustarAlturaTitulo();
  actualizarContadores();
  cambiosPendientes = false;
  ponerEstado("Guardado");
  if (recuperado) {
    avisar("Se han recuperado cambios que no llegaron a guardarse.");
    marcarCambio();
  }
}

async function arrancarEditor() {
  el.entrar.hidden = true;
  el.editor.hidden = false;
  let lista = await cargarLista();
  if (!lista.length) {
    await api("POST", "/api/articulos");
    lista = await cargarLista();
  }
  cargarAjustesRepublicar();
  estadoRobot().then(() => {
    if (robot.trabajo && ["preparando", "publicando"].includes(robot.trabajo.estado)) vigilarTrabajo();
  });
  const pedido = /^#linkedin\/([\w-]+)/.exec(location.hash)?.[1];
  const ultimo = localStorage.getItem("flow-ultimo");
  const id = lista.some((a) => a.id === pedido) ? pedido : lista.some((a) => a.id === ultimo) ? ultimo : lista[0].id;
  await abrirArticulo(id);
  editorListo();
}

// La pantalla «Publicaciones» (redes.js) pide abrir un artículo concreto.
let editorListo;
const esperaEditor = new Promise((ok) => (editorListo = ok));
window.addEventListener("flow:abrir-articulo", async (e) => {
  await esperaEditor;
  const id = e.detail?.id;
  if (!id || articulo?.id === id) return;
  try {
    await guardarYa();
    await cargarLista(id);
    await abrirArticulo(id);
  } catch (err) {
    if (!(err instanceof SinSesion)) {
      avisar("No se puede abrir ese artículo: " + err.message);
      location.hash = "#todas";
    }
  }
});

// ---------- Título ----------
function ajustarAlturaTitulo() {
  el.titulo.style.height = "auto";
  el.titulo.style.height = el.titulo.scrollHeight + "px";
}
el.titulo.addEventListener("input", () => {
  if (el.titulo.value.includes("\n")) el.titulo.value = el.titulo.value.replace(/\s*\n\s*/g, " ");
  ajustarAlturaTitulo();
  marcarCambio();
});
el.titulo.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    el.cuerpo.focus();
  }
});
window.addEventListener("resize", ajustarAlturaTitulo);

function actualizarContadores() {
  const n = el.titulo.value.length;
  el.contTitulo.textContent = n;
  el.contTitulo.parentElement.classList.toggle("pasado", n > 150);
  const texto = el.cuerpo.innerText.trim();
  const palabras = texto ? texto.split(/\s+/).length : 0;
  el.contCuerpo.textContent = texto.length.toLocaleString("es-ES");
  el.contPalabras.textContent = palabras.toLocaleString("es-ES");
  el.lectura.textContent = Math.max(palabras ? 1 : 0, Math.round(palabras / 200));
}

// ---------- Cuerpo y formato ----------
let rangoGuardado = null;
function guardarSeleccion() {
  const sel = getSelection();
  if (sel.rangeCount && el.cuerpo.contains(sel.anchorNode)) rangoGuardado = sel.getRangeAt(0).cloneRange();
}
function recuperarSeleccion() {
  const sel = getSelection();
  if (document.activeElement === el.cuerpo && sel.rangeCount && el.cuerpo.contains(sel.anchorNode)) return;
  el.cuerpo.focus();
  sel.removeAllRanges();
  if (rangoGuardado && el.cuerpo.contains(rangoGuardado.startContainer)) {
    sel.addRange(rangoGuardado);
  } else {
    const r = document.createRange();
    r.selectNodeContents(el.cuerpo);
    r.collapse(false);
    sel.addRange(r);
  }
}

function asegurarParrafo() {
  if (!el.cuerpo.innerHTML.trim() || el.cuerpo.innerHTML === "<br>") {
    el.cuerpo.innerHTML = "<p><br></p>";
    const r = document.createRange();
    r.setStart(el.cuerpo.firstChild, 0);
    r.collapse(true);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  }
}
el.cuerpo.addEventListener("focus", asegurarParrafo);
el.cuerpo.addEventListener("input", () => {
  if (!el.cuerpo.textContent.trim() && !el.cuerpo.querySelector("img,hr")) {
    // Si se borra todo, el navegador deja un hueco sin párrafo: lo reponemos.
    if (!el.cuerpo.querySelector("p,h2,h3,li,blockquote")) asegurarParrafo();
  }
  marcarCambio();
});

function bloqueActual() {
  const sel = getSelection();
  if (!sel.rangeCount) return null;
  let n = sel.anchorNode;
  while (n && n !== el.cuerpo) {
    if (n.nodeType === 1 && /^(P|H2|H3|BLOCKQUOTE|LI|DIV)$/.test(n.tagName)) return n;
    n = n.parentNode;
  }
  return null;
}

function dentroDe(tag) {
  const sel = getSelection();
  let n = sel.rangeCount ? sel.anchorNode : null;
  while (n && n !== el.cuerpo) {
    if (n.nodeType === 1 && n.tagName === tag) return n;
    n = n.parentNode;
  }
  return null;
}

const botones = [...document.querySelectorAll(".formato button")];
for (const b of botones) {
  b.addEventListener("mousedown", (e) => e.preventDefault()); // no perder la selección
  b.addEventListener("click", () => ejecutar(b.dataset.cmd));
}

function ejecutar(cmd) {
  if (cmd !== "imagen") recuperarSeleccion();
  switch (cmd) {
    case "cita":
      document.execCommand("formatBlock", false, dentroDe("BLOCKQUOTE") ? "p" : "blockquote");
      break;
    case "enlace": {
      const actual = dentroDe("A");
      const url = prompt("Dirección del enlace (déjala vacía para quitarlo):", actual?.getAttribute("href") || "https://");
      if (url === null) break;
      if (!url.trim() || url.trim() === "https://") {
        document.execCommand("unlink");
      } else {
        const limpia = /^(https?:|mailto:)/i.test(url.trim()) ? url.trim() : "https://" + url.trim();
        if (getSelection().isCollapsed && !actual) {
          document.execCommand("insertHTML", false, `<a href="${escapar(limpia)}">${escapar(limpia)}</a>`);
        } else {
          document.execCommand("createLink", false, limpia);
        }
      }
      break;
    }
    case "imagen":
      guardarSeleccion();
      el.archivoImagen.value = "";
      el.archivoImagen.click();
      return;
    case "separador":
      document.execCommand("insertHTML", false, "<hr><p><br></p>");
      break;
    case "removeFormat":
      document.execCommand("removeFormat");
      document.execCommand("formatBlock", false, "p");
      break;
    default:
      document.execCommand(cmd);
  }
  marcarCambio();
  pintarBotones();
}

// Guardar la posición del cursor en el momento, antes de que el foco salte a la barra.
for (const ev of ["keyup", "mouseup"]) el.cuerpo.addEventListener(ev, guardarSeleccion);
for (const ev of ["mousedown", "focus"]) el.bloque.addEventListener(ev, guardarSeleccion);

el.bloque.addEventListener("change", () => {
  recuperarSeleccion();
  document.execCommand("formatBlock", false, el.bloque.value);
  marcarCambio();
  pintarBotones();
});

function pintarBotones() {
  for (const b of botones) {
    const cmd = b.dataset.cmd;
    let activo = false;
    try {
      if (["bold", "italic", "underline", "strikeThrough", "insertUnorderedList", "insertOrderedList"].includes(cmd)) {
        activo = document.queryCommandState(cmd);
      }
    } catch {}
    if (cmd === "cita") activo = !!dentroDe("BLOCKQUOTE");
    if (cmd === "enlace") activo = !!dentroDe("A");
    b.classList.toggle("activo", activo);
  }
  const bloque = bloqueActual();
  el.bloque.value = bloque && /^H[23]$/.test(bloque.tagName) ? bloque.tagName.toLowerCase() : "p";
}

document.addEventListener("selectionchange", () => {
  const sel = getSelection();
  if (sel.rangeCount && el.cuerpo.contains(sel.anchorNode)) {
    guardarSeleccion();
    pintarBotones();
  }
});

// Pegar: se limpia todo lo que LinkedIn no admite (colores, tipos de letra, tablas…).
el.cuerpo.addEventListener("paste", async (e) => {
  const dt = e.clipboardData;
  const imagenes = [...dt.files].filter((f) => f.type.startsWith("image/"));
  e.preventDefault();
  if (imagenes.length) {
    for (const f of imagenes) await insertarImagen(f);
    return;
  }
  const html = dt.getData("text/html");
  if (html) {
    document.execCommand("insertHTML", false, limpiarHtml(html));
  } else {
    const texto = dt.getData("text/plain");
    const parrafos = texto.replace(/\r/g, "").split(/\n\s*\n/);
    if (parrafos.length > 1) {
      document.execCommand("insertHTML", false, parrafos.map((p) => `<p>${escapar(p).replace(/\n/g, "<br>")}</p>`).join(""));
    } else {
      document.execCommand("insertText", false, texto);
    }
  }
  marcarCambio();
});

el.cuerpo.addEventListener("drop", async (e) => {
  const imagenes = [...(e.dataTransfer?.files || [])].filter((f) => f.type.startsWith("image/"));
  if (!imagenes.length) return;
  e.preventDefault();
  const pos = document.caretRangeFromPoint?.(e.clientX, e.clientY);
  if (pos) rangoGuardado = pos;
  for (const f of imagenes) await insertarImagen(f);
});

// Imágenes dentro del texto: clic para elegirla, Supr o Retroceso para quitarla.
el.cuerpo.addEventListener("click", (e) => {
  for (const i of el.cuerpo.querySelectorAll("img.elegida")) i.classList.remove("elegida");
  if (e.target.tagName === "IMG") {
    e.target.classList.add("elegida");
    avisar("Imagen elegida: pulsa Supr o Retroceso para quitarla.");
  }
});
el.cuerpo.addEventListener("keydown", (e) => {
  const elegida = el.cuerpo.querySelector("img.elegida");
  if (elegida && (e.key === "Delete" || e.key === "Backspace")) {
    e.preventDefault();
    elegida.remove();
    marcarCambio();
  } else if (elegida) {
    elegida.classList.remove("elegida");
  }
});

el.archivoImagen.addEventListener("change", async () => {
  const f = el.archivoImagen.files[0];
  if (f) await insertarImagen(f);
});

// La imagen va como bloque propio: delante del párrafo si está vacío, o detrás del párrafo donde está el cursor.
function colocarImagen(url) {
  recuperarSeleccion();
  const img = document.createElement("img");
  img.src = url;
  img.alt = "";
  let bloque = bloqueActual();
  while (bloque && bloque.parentNode !== el.cuerpo) bloque = bloque.parentNode;
  let siguiente;
  if (bloque && !bloque.textContent.trim() && !bloque.querySelector("img")) {
    el.cuerpo.insertBefore(img, bloque);
    siguiente = bloque;
  } else {
    siguiente = document.createElement("p");
    siguiente.innerHTML = "<br>";
    if (bloque) bloque.after(img);
    else el.cuerpo.append(img);
    img.after(siguiente);
  }
  const r = document.createRange();
  r.setStart(siguiente, 0);
  r.collapse(true);
  getSelection().removeAllRanges();
  getSelection().addRange(r);
}

async function insertarImagen(archivo) {
  try {
    avisar("Subiendo imagen…");
    const blob = await prepararImagen(archivo, 1600);
    const { url } = await api("POST", "/api/imagenes", blob);
    colocarImagen(url);
    marcarCambio();
    avisar("Imagen añadida.");
  } catch (err) {
    if (!(err instanceof SinSesion)) avisar("No se ha podido subir la imagen: " + err.message);
  }
}

// Reduce la imagen a un ancho máximo y la convierte a JPG (o PNG si tiene transparencia). Los GIF se suben tal cual.
async function prepararImagen(archivo, anchoMax) {
  if (archivo.type === "image/gif") return archivo;
  const img = await cargarImagen(archivo);
  const escala = Math.min(1, anchoMax / img.naturalWidth);
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * escala);
  c.height = Math.round(img.naturalHeight * escala);
  const ctx = c.getContext("2d");
  const png = archivo.type === "image/png";
  if (!png) {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
  }
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return lienzoABlob(c, png ? "image/png" : "image/jpeg", 0.88);
}

function cargarImagen(archivo) {
  return new Promise((ok, mal) => {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => mal(new Error("el navegador no puede abrir ese formato de imagen"));
    img.src = url;
  });
}

function lienzoABlob(canvas, tipo, calidad) {
  return new Promise((ok, mal) =>
    canvas.toBlob((b) => (b ? ok(b) : mal(new Error("no se pudo preparar la imagen"))), tipo, calidad),
  );
}

// ---------- Portada (1920 × 1080) ----------
const ANCHO = 1920, ALTO = 1080;
function pintarPortada() {
  const hay = !!articulo.portada;
  el.portada.classList.toggle("vacia", !hay);
  el.portadaImg.hidden = !hay;
  if (hay) el.portadaImg.src = articulo.portada;
  else el.portadaImg.removeAttribute("src");
}
for (const id of ["poner-portada", "cambiar-portada"]) {
  $(id).addEventListener("click", () => {
    el.archivoPortada.value = "";
    el.archivoPortada.click();
  });
}
$("quitar-portada").addEventListener("click", () => {
  articulo.portada = "";
  pintarPortada();
  marcarCambio();
});
el.archivoPortada.addEventListener("change", async () => {
  const f = el.archivoPortada.files[0];
  if (!f) return;
  try {
    abrirEncuadre(await cargarImagen(f));
  } catch (err) {
    avisar("No se ha podido abrir la imagen: " + err.message);
  }
});

const enc = { img: null, base: 1, x: 0, y: 0 };
function abrirEncuadre(img) {
  enc.img = img;
  const c = el.lienzo;
  enc.base = Math.max(c.width / img.naturalWidth, c.height / img.naturalHeight);
  el.zoom.value = 1;
  const s = enc.base;
  enc.x = (c.width - img.naturalWidth * s) / 2;
  enc.y = (c.height - img.naturalHeight * s) / 2;
  dibujarEncuadre();
  el.encuadre.showModal();
}
function escalaEncuadre() { return enc.base * Number(el.zoom.value); }
function limitarEncuadre() {
  const c = el.lienzo, s = escalaEncuadre();
  const w = enc.img.naturalWidth * s, h = enc.img.naturalHeight * s;
  enc.x = Math.min(0, Math.max(c.width - w, enc.x));
  enc.y = Math.min(0, Math.max(c.height - h, enc.y));
}
function dibujarEncuadre() {
  limitarEncuadre();
  const c = el.lienzo, ctx = c.getContext("2d"), s = escalaEncuadre();
  ctx.fillStyle = "#222";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(enc.img, enc.x, enc.y, enc.img.naturalWidth * s, enc.img.naturalHeight * s);
  // Píxeles reales de la foto que caben en el recorte: si son pocos, se verá borrosa.
  const anchoReal = Math.round(c.width / s);
  el.avisoTamano.textContent = anchoReal < ANCHO * 0.75
    ? `Ojo: el recorte solo tiene ${anchoReal} px de ancho reales; en LinkedIn puede verse algo borrosa.`
    : "";
}
let arrastre = null;
el.lienzo.addEventListener("pointerdown", (e) => {
  arrastre = { x: e.clientX, y: e.clientY, ex: enc.x, ey: enc.y };
  el.lienzo.setPointerCapture(e.pointerId);
});
el.lienzo.addEventListener("pointermove", (e) => {
  if (!arrastre) return;
  const k = el.lienzo.width / el.lienzo.clientWidth;
  enc.x = arrastre.ex + (e.clientX - arrastre.x) * k;
  enc.y = arrastre.ey + (e.clientY - arrastre.y) * k;
  dibujarEncuadre();
});
el.lienzo.addEventListener("pointerup", () => (arrastre = null));
el.lienzo.addEventListener("pointercancel", () => (arrastre = null));
let zoomAnterior = 1;
el.zoom.addEventListener("focus", () => (zoomAnterior = Number(el.zoom.value)));
el.zoom.addEventListener("input", () => {
  // Acercar manteniendo el centro del recorte.
  const c = el.lienzo, z = Number(el.zoom.value);
  const k = z / zoomAnterior;
  enc.x = c.width / 2 - (c.width / 2 - enc.x) * k;
  enc.y = c.height / 2 - (c.height / 2 - enc.y) * k;
  zoomAnterior = z;
  dibujarEncuadre();
});
el.lienzo.addEventListener("wheel", (e) => {
  e.preventDefault();
  zoomAnterior = Number(el.zoom.value);
  el.zoom.value = Math.min(4, Math.max(1, zoomAnterior * (e.deltaY < 0 ? 1.05 : 0.95)));
  el.zoom.dispatchEvent(new Event("input"));
}, { passive: false });

$("cancelar-encuadre").addEventListener("click", () => el.encuadre.close());
$("guardar-encuadre").addEventListener("click", async () => {
  const boton = $("guardar-encuadre");
  boton.disabled = true;
  try {
    const f = ANCHO / el.lienzo.width, s = escalaEncuadre();
    const c = document.createElement("canvas");
    c.width = ANCHO;
    c.height = ALTO;
    const ctx = c.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, ANCHO, ALTO);
    ctx.drawImage(enc.img, enc.x * f, enc.y * f, enc.img.naturalWidth * s * f, enc.img.naturalHeight * s * f);
    const blob = await lienzoABlob(c, "image/jpeg", 0.9);
    const { url } = await api("POST", "/api/imagenes", blob);
    articulo.portada = url;
    pintarPortada();
    marcarCambio();
    el.encuadre.close();
    avisar("Portada lista (1920 × 1080).");
  } catch (err) {
    if (!(err instanceof SinSesion)) avisar("No se ha podido guardar la portada: " + err.message);
  } finally {
    boton.disabled = false;
  }
});

// ---------- Hashtags ----------
function pintarHashtags() {
  el.chips.innerHTML = "";
  for (const h of articulo.hashtags) {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.textContent = "#" + h;
    const quitar = document.createElement("button");
    quitar.type = "button";
    quitar.title = "Quitar";
    quitar.textContent = "×";
    quitar.addEventListener("click", () => {
      articulo.hashtags = articulo.hashtags.filter((x) => x !== h);
      pintarHashtags();
      marcarCambio();
    });
    chip.append(quitar);
    el.chips.append(chip);
  }
}
function añadirHashtags(texto) {
  let cambiado = false;
  for (const trozo of texto.split(/[\s,;]+/)) {
    const h = normalizarHashtag(trozo);
    if (h && !articulo.hashtags.some((x) => x.toLowerCase() === h.toLowerCase())) {
      articulo.hashtags.push(h);
      cambiado = true;
    }
  }
  if (cambiado) {
    pintarHashtags();
    marcarCambio();
  }
}
el.nuevoHashtag.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === "," || (e.key === " " && el.nuevoHashtag.value.trim())) {
    e.preventDefault();
    añadirHashtags(el.nuevoHashtag.value);
    el.nuevoHashtag.value = "";
  } else if (e.key === "Backspace" && !el.nuevoHashtag.value && articulo.hashtags.length) {
    articulo.hashtags.pop();
    pintarHashtags();
    marcarCambio();
  }
});
el.nuevoHashtag.addEventListener("blur", () => {
  if (el.nuevoHashtag.value.trim()) {
    añadirHashtags(el.nuevoHashtag.value);
    el.nuevoHashtag.value = "";
  }
});

// ---------- Llevar a LinkedIn ----------
function escapar(t) {
  return String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}

// ---------- Publicar en LinkedIn (robot del servidor) ----------
let robot = { conectado: false, trabajo: null };
let sondeoTrabajo = null;

function pintarPublicado() {
  const caja = $("publicado");
  const pub = articulo?.publicado;
  caja.hidden = !pub;
  if (!pub) return;
  const fecha = new Date(pub.fecha).toLocaleString("es-ES", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  caja.innerHTML = `Publicado en LinkedIn el ${escapar(fecha)}. ` + (pub.url ? `<a href="${escapar(pub.url)}" target="_blank" rel="noopener">Ver el artículo</a>` : "");
}

async function estadoRobot() {
  try {
    robot = await api("GET", "/api/robot");
  } catch (err) {
    if (!(err instanceof SinSesion)) $("estado-robot").textContent = "No se ha podido comprobar el robot.";
    return;
  }
  $("estado-robot").textContent = robot.conectado
    ? "LinkedIn: has entrado desde Flow. Listo para publicar."
    : "LinkedIn: todavía no has entrado desde Flow. Pulsa «Entrar en LinkedIn» (solo la primera vez o si LinkedIn cierra la sesión).";
  pintarTrabajo();
}

function pintarTrabajo() {
  const t = robot.trabajo;
  const caja = $("trabajo");
  const boton = $("publicar-linkedin");
  const ocupado = t && (["preparando", "publicando"].includes(t.estado) || (t.estado === "listo" && !t.revisar));
  boton.disabled = !!ocupado;
  boton.textContent = ocupado ? "Publicando…" : "Publicar en LinkedIn";
  if (!t || (articulo && t.articuloId !== articulo.id && !ocupado)) {
    caja.hidden = true;
    return;
  }
  caja.hidden = false;
  caja.classList.toggle("mal", t.estado === "error");
  const sobre = articulo && t.articuloId !== articulo.id ? ` (con «${escapar(t.titulo)}»)` : "";
  if (t.estado === "preparando" || (t.estado === "listo" && !t.revisar)) caja.innerHTML = `Publicando en LinkedIn${sobre}: <strong>${escapar(t.paso)}</strong>…`;
  else if (t.estado === "publicando") caja.innerHTML = `Publicando${sobre}: <strong>${escapar(t.paso)}</strong>…`;
  else if (t.estado === "listo") caja.innerHTML = `Está todo listo en LinkedIn y esperando tu confirmación.<br><button class="boton primario" data-accion="revisar">Revisar y publicar</button>`;
  else if (t.estado === "publicado") caja.innerHTML = `¡Publicado!${t.url ? ` <a href="${escapar(t.url)}" target="_blank" rel="noopener">Ver el artículo en LinkedIn</a>` : ""}`;
  else if (t.estado === "error") {
    caja.innerHTML = `No se ha podido terminar. Paso: ${escapar(t.error)}.` +
      `<br>${t.hayCaptura ? '<button class="boton" data-accion="captura">Ver qué pasó</button>' : ""}` +
      `<button class="boton" data-accion="directo">Ver en directo</button>`;
  }
}

$("trabajo").addEventListener("click", (e) => {
  const accion = e.target.dataset?.accion;
  if (accion === "revisar") abrirRevision(true);
  if (accion === "captura") abrirRevision(false);
  if (accion === "directo") abrirDirecto(false);
});

function vigilarTrabajo() {
  clearInterval(sondeoTrabajo);
  sondeoTrabajo = setInterval(async () => {
    await estadoRobot();
    const t = robot.trabajo;
    if (!t || !(["preparando", "publicando"].includes(t.estado) || (t.estado === "listo" && !t.revisar))) {
      clearInterval(sondeoTrabajo);
      if (t?.estado === "listo") abrirRevision(true);
      if (t?.estado === "publicado") {
        await abrirArticulo(articulo.id).catch(() => {});
        avisar("¡Artículo publicado en LinkedIn!");
        vigilarRepublicar();
      }
    }
  }, 2000);
}

$("publicar-linkedin").addEventListener("click", async () => {
  await guardarYa();
  if (!el.titulo.value.trim()) return avisar("Ponle un título antes de publicar.");
  if (!robot.conectado) {
    avisar("Primero entra en LinkedIn (solo hace falta una vez).");
    return abrirDirecto(true);
  }
  if (!confirm(`¿Publicar «${el.titulo.value.trim()}» en LinkedIn ahora?`)) return;
  const empezar = async (otraVez) => api("POST", `/api/articulos/${articulo.id}/linkedin`, { otraVez });
  try {
    try {
      await empezar(false);
    } catch (err) {
      if (!/ya se publicó/.test(err.message)) throw err;
      if (!confirm("Este artículo ya se publicó en LinkedIn. ¿Publicarlo otra vez como un artículo nuevo?")) return;
      await empezar(true);
    }
    avisar("Publicando en LinkedIn… tarda un minuto.");
    await estadoRobot();
    vigilarTrabajo();
  } catch (err) {
    if (!(err instanceof SinSesion)) avisar(err.message);
  }
});

// Revisión: la captura de cómo quedó en LinkedIn y el botón para publicar.
function abrirRevision(paraPublicar) {
  const d = $("revision");
  $("captura-trabajo").src = "/api/robot/trabajo/captura?t=" + Date.now();
  $("revision-titulo").textContent = paraPublicar ? "Revisa antes de publicar" : "Qué pasó en LinkedIn";
  $("revision-ayuda").textContent = paraPublicar
    ? "Así lo ha dejado Flow en LinkedIn, en el último paso. Si algo no está bien, pulsa «Ver en directo» y arréglalo allí antes de publicar."
    : "Esta es la pantalla de LinkedIn cuando se paró. Puedes arreglarlo en directo o publicarlo a mano.";
  $("revision-publicar").hidden = !paraPublicar;
  if (!d.open) d.showModal();
}
$("revision-cancelar").addEventListener("click", async () => {
  $("revision").close();
  if (robot.trabajo?.estado === "listo" || robot.trabajo?.estado === "error") {
    await api("POST", "/api/robot/trabajo/olvidar").catch(() => {});
    await estadoRobot();
    avisar("No se ha publicado. El borrador queda en tus artículos de LinkedIn.");
  }
});
$("revision-directo").addEventListener("click", () => {
  $("revision").close();
  abrirDirecto(false);
});
$("revision-publicar").addEventListener("click", async () => {
  const b = $("revision-publicar");
  b.disabled = true;
  b.textContent = "Publicando…";
  try {
    const r = await api("POST", "/api/robot/trabajo/publicar");
    $("revision").close();
    await abrirArticulo(articulo.id).catch(() => {});
    avisar("¡Artículo publicado en LinkedIn!" + (r.url ? "" : " (LinkedIn no ha dado el enlace)"));
    vigilarRepublicar();
  } catch (err) {
    if (!(err instanceof SinSesion)) {
      $("revision").close();
      avisar("No se ha publicado: " + err.message);
    }
  } finally {
    b.disabled = false;
    b.textContent = "Publicar ya";
    estadoRobot();
  }
});

// ---------- LinkedIn en directo ----------
let refresco = null;
let pendienteTexto = "";
let temporizadorTexto = null;

async function abrirDirecto(irALogin) {
  const d = $("directo");
  $("aviso-directo").textContent = "Abriendo el navegador del servidor…";
  if (!d.open) d.showModal();
  try {
    if (irALogin || !robot.abierto) await api("POST", "/api/robot/abrir");
    $("aviso-directo").textContent = "";
  } catch (err) {
    $("aviso-directo").textContent = err.message;
  }
  $("caja-pantalla").focus();
  refrescarPantalla();
}

function refrescarPantalla() {
  clearTimeout(refresco);
  if (!$("directo").open) return;
  const img = new Image();
  img.onload = () => {
    $("pantalla").src = img.src;
    refresco = setTimeout(refrescarPantalla, 700);
  };
  img.onerror = () => (refresco = setTimeout(refrescarPantalla, 2000));
  img.src = "/api/robot/pantalla?t=" + Date.now();
}

async function accionRobot(a) {
  try {
    await api("POST", "/api/robot/accion", a);
  } catch (err) {
    if (!(err instanceof SinSesion)) $("aviso-directo").textContent = err.message;
  }
  clearTimeout(refresco);
  refresco = setTimeout(refrescarPantalla, 250);
}

function enviarTexto() {
  if (!pendienteTexto) return;
  const texto = pendienteTexto;
  pendienteTexto = "";
  accionRobot({ tipo: "texto", texto });
}

$("pantalla").addEventListener("click", (e) => {
  const r = e.target.getBoundingClientRect();
  enviarTexto();
  accionRobot({ tipo: "clic", x: Math.round(((e.clientX - r.left) / r.width) * 1280), y: Math.round(((e.clientY - r.top) / r.height) * 860) });
  $("caja-pantalla").focus();
});
$("caja-pantalla").addEventListener("wheel", (e) => {
  e.preventDefault();
  accionRobot({ tipo: "rueda", dy: e.deltaY });
}, { passive: false });
$("caja-pantalla").addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey) {
    if (e.key.toLowerCase() === "v") return; // pegar: lo recoge el evento paste
    return;
  }
  const especiales = ["Enter", "Backspace", "Delete", "Tab", "Escape", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"];
  if (especiales.includes(e.key)) {
    e.preventDefault();
    enviarTexto();
    accionRobot({ tipo: "tecla", tecla: e.key === "Tab" && e.shiftKey ? "Shift+Tab" : e.key });
  } else if (e.key.length === 1) {
    e.preventDefault();
    pendienteTexto += e.key;
    clearTimeout(temporizadorTexto);
    temporizadorTexto = setTimeout(enviarTexto, 250);
  }
});
$("caja-pantalla").addEventListener("paste", (e) => {
  e.preventDefault();
  const t = e.clipboardData.getData("text/plain");
  if (t) {
    enviarTexto();
    accionRobot({ tipo: "texto", texto: t });
  }
});
$("directo-atras").addEventListener("click", () => accionRobot({ tipo: "atras" }));
$("cerrar-directo").addEventListener("click", async () => {
  enviarTexto();
  $("directo").close();
});
$("directo").addEventListener("close", async () => {
  clearTimeout(refresco);
  await estadoRobot();
  if (robot.trabajo?.estado === "listo") abrirRevision(true);
});
$("entrar-linkedin").addEventListener("click", () => abrirDirecto(true));

// ---------- Arranque ----------
(async () => {
  try {
    await api("GET", "/api/yo");
    await arrancarEditor();
  } catch (err) {
    if (!(err instanceof SinSesion)) {
      mostrarEntrar();
      el.errorEntrar.textContent = "No se puede conectar con el servidor.";
    }
  }
})();

// ---------- Y después, en el resto de sitios (Republicar) ----------
const REDES_REPUBLICAR = [
  ["blog", "Blog"],
  ["pinterest", "Pinterest"],
  ["instagram", "Instagram"],
  ["youtube", "YouTube"],
  ["newsletter", "Newsletter"],
];
let ajustesRepublicar = { redes: REDES_REPUBLICAR.map(([r]) => r), modo: "publicar", activo: true };
let sondeoRepublicar = null;
const elegidasRepublicar = () => (Array.isArray(articulo?.republicarEn) ? articulo.republicarEn : ajustesRepublicar.redes);

async function cargarAjustesRepublicar() {
  try {
    ajustesRepublicar = await api("GET", "/api/republicar/ajustes");
    pintarRepublicar();
  } catch {}
  pintarFlujoN8n();
}

// Una línea con el estado del flujo «Republicar artículo» en n8n.
async function pintarFlujoN8n() {
  const p = $("flujo-n8n");
  let f;
  try {
    f = await api("GET", "/api/republicar/flujo");
  } catch {
    return;
  }
  if (f.existe && f.activo) p.innerHTML = `Flujo de n8n «Republicar artículo»: activo. <a href="/n8n">Verlo en n8n</a>`;
  else if (f.existe) p.innerHTML = `El flujo de n8n «Republicar artículo» está apagado. <button class="boton" data-accion="crear-flujo">Activarlo</button>`;
  else if (f.existe === false) p.innerHTML = `Aún no está el flujo en n8n (mientras tanto lo hace Flow). <button class="boton" data-accion="crear-flujo">Crear el flujo en n8n</button>`;
  else p.innerHTML = `Para ver el flujo en n8n, pega la clave de la API de n8n en <a href="/estadisticas">Estadísticas</a>, o <a href="/api/republicar/flujo.json" download>descarga el flujo</a> e impórtalo en n8n. Mientras, lo hace Flow.`;
}
$("flujo-n8n").addEventListener("click", async (e) => {
  if (e.target.dataset?.accion !== "crear-flujo") return;
  e.target.disabled = true;
  try {
    await api("POST", "/api/republicar/flujo", {});
    avisar("Flujo «Republicar artículo» listo en n8n.");
  } catch (err) {
    if (!(err instanceof SinSesion)) avisar(err.message);
  }
  pintarFlujoN8n();
});

function pintarRepublicar() {
  if (!articulo) return;
  const elegidas = elegidasRepublicar();
  $("republicar-redes").innerHTML = REDES_REPUBLICAR.map(([r, nombre]) =>
    `<label class="chip-red"><input type="checkbox" data-red="${r}" ${elegidas.includes(r) ? "checked" : ""} /> ${nombre}</label>`).join("");
  const v = $("video-articulo");
  v.hidden = !articulo.video;
  if (articulo.video) { if (v.getAttribute("src") !== articulo.video) v.src = articulo.video; } else v.removeAttribute("src");
  $("quitar-video").hidden = !articulo.video;
  $("poner-video").textContent = articulo.video ? "Cambiar vídeo" : "Añadir vídeo (opcional)";

  const caja = $("republicado");
  const rep = articulo.republicado;
  const estados = rep?.redes || {};
  const ESTADO = { publicado: "✓ publicado", preparado: "listo para revisar", saltado: "no toca", error: "✗ falló", publicando: "publicando…" };
  const filas = REDES_REPUBLICAR.filter(([r]) => estados[r] || (rep && elegidas.includes(r))).map(([r, nombre]) => {
    const e = estados[r];
    if (!e) return `<li><b>${nombre}</b>: en marcha…</li>`;
    const extra = e.estado === "publicado" && e.url ? ` <a href="${escapar(e.url)}" target="_blank" rel="noopener">Ver</a>`
      : e.estado === "error" ? `: ${escapar(e.error || "")}` : e.estado === "saltado" ? ` (${escapar(e.motivo || "")})` : "";
    return `<li class="rep-${e.estado}"><b>${nombre}</b>: ${ESTADO[e.estado] || escapar(e.estado)}${extra}</li>`;
  });
  const via = rep?.via === "flow" ? " (n8n no contestaba: lo ha hecho Flow)" : rep?.via === "n8n" ? " (vía el flujo de n8n)" : "";
  caja.hidden = !articulo.publicado;
  caja.innerHTML = rep
    ? `<p>En el resto de sitios${via}:</p><ul>${filas.join("")}</ul><button class="boton" data-accion="republicar">Republicar ahora</button>`
    : `<button class="boton" data-accion="republicar">Llevarlo ahora al resto de sitios</button>`;
}

$("republicar-redes").addEventListener("change", (e) => {
  const r = e.target.dataset?.red;
  if (!r || !articulo) return;
  const set = new Set(elegidasRepublicar());
  if (e.target.checked) set.add(r); else set.delete(r);
  articulo.republicarEn = REDES_REPUBLICAR.map(([x]) => x).filter((x) => set.has(x));
  marcarCambio();
});

$("republicado").addEventListener("click", async (e) => {
  if (e.target.dataset?.accion !== "republicar" || !articulo) return;
  if (!confirm("¿Llevar este artículo ahora a los sitios marcados? Lo que ya se publicó no se repite.")) return;
  await guardarYa();
  try {
    const r = await api("POST", `/api/republicar/${articulo.id}`);
    avisar(r.via === "nada" ? r.motivo : "En marcha: lo verás aquí abajo red a red.");
    vigilarRepublicar();
  } catch (err) {
    if (!(err instanceof SinSesion)) avisar(err.message);
  }
});

// Tras publicar, mira cada pocos segundos cómo va cada red (hasta 10 minutos).
function vigilarRepublicar() {
  clearInterval(sondeoRepublicar);
  const id = articulo?.id;
  const hasta = Date.now() + 10 * 60 * 1000;
  sondeoRepublicar = setInterval(async () => {
    if (!articulo || articulo.id !== id || Date.now() > hasta) return clearInterval(sondeoRepublicar);
    try {
      const a = await api("GET", `/api/articulos/${id}`);
      articulo.republicado = a.republicado;
      pintarRepublicar();
      const hechas = Object.values(a.republicado?.redes || {}).filter((e) => e.estado !== "publicando").length;
      if (a.republicado && hechas >= REDES_REPUBLICAR.length) clearInterval(sondeoRepublicar);
    } catch {}
  }, 3000);
}

// Vídeo del artículo (para YouTube y el reel de Instagram).
const TIPOS_VIDEO_ARTICULO = { mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", m4v: "video/x-m4v" };
$("poner-video").addEventListener("click", () => $("archivo-video").click());
$("quitar-video").addEventListener("click", () => {
  articulo.video = "";
  pintarRepublicar();
  marcarCambio();
});
$("archivo-video").addEventListener("change", (e) => {
  const archivo = e.target.files[0];
  e.target.value = "";
  if (!archivo || !articulo) return;
  const tipo = TIPOS_VIDEO_ARTICULO[archivo.name.split(".").pop().toLowerCase()] || archivo.type;
  if (!Object.values(TIPOS_VIDEO_ARTICULO).includes(tipo)) return avisar("Sube un vídeo MP4, MOV o WebM.");
  const a = articulo;
  const ayuda = $("ayuda-video");
  const boton = $("poner-video");
  boton.disabled = true;
  const x = new XMLHttpRequest();
  x.open("POST", "/api/redes/videos");
  x.setRequestHeader("Content-Type", tipo);
  x.upload.onprogress = (ev) => {
    if (ev.lengthComputable) ayuda.textContent = `Subiendo ${archivo.name}… ${Math.floor((ev.loaded / ev.total) * 100)} %`;
  };
  x.onloadend = () => {
    boton.disabled = false;
    ayuda.textContent = "Si pones vídeo, va a YouTube y como reel a Instagram.";
    let r = {};
    try { r = JSON.parse(x.responseText); } catch {}
    if (x.status === 401) return location.reload();
    if (x.status !== 201) return avisar("No se ha podido subir el vídeo: " + (r.error || `error ${x.status}`));
    a.video = r.url;
    if (articulo === a) {
      pintarRepublicar();
      marcarCambio();
      avisar("Vídeo listo.");
    }
  };
  x.send(archivo);
});
