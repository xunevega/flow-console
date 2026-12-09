// Flow · editor de artículos de LinkedIn. Sin dependencias ni paso de compilación.
import { limpiarHtml, aPublicacion, normalizarHashtag } from "/formato.js";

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
});

async function abrirArticulo(id) {
  const a = await api("GET", `/api/articulos/${id}`);
  // Si hay una copia local más nueva que lo guardado (p. ej. se cortó la conexión), se recupera.
  let recuperado = false;
  try {
    const copia = JSON.parse(localStorage.getItem(claveCopia(id)) || "null");
    if (copia && copia.copia > a.actualizado) {
      Object.assign(a, { titulo: copia.titulo, cuerpo: copia.cuerpo, hashtags: copia.hashtags, portada: copia.portada });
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
  estadoLinkedin();
  const ultimo = localStorage.getItem("flow-ultimo");
  const id = lista.some((a) => a.id === ultimo) ? ultimo : lista[0].id;
  await abrirArticulo(id);
}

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
  if (articulo) {
    const n = [...textoPost()].length;
    $("contador-post").textContent = n.toLocaleString("es-ES");
    $("contador-post").parentElement.classList.toggle("error", n > 3000);
  }
}

function textoPost() {
  return aPublicacion(el.titulo.value, limpiarHtml(el.cuerpo.innerHTML), articulo?.hashtags || []);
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

async function copiar(html, texto) {
  try {
    if (html && window.ClipboardItem) {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([texto], { type: "text/plain" }),
        }),
      ]);
    } else {
      await navigator.clipboard.writeText(texto);
    }
    return true;
  } catch {
    // Plan B para navegadores sin permiso de portapapeles.
    const caja = document.createElement("div");
    caja.contentEditable = "true";
    caja.style.cssText = "position:fixed;left:-9999px;top:0";
    if (html) caja.innerHTML = html;
    else caja.textContent = texto;
    document.body.append(caja);
    const r = document.createRange();
    r.selectNodeContents(caja);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
    const ok = document.execCommand("copy");
    caja.remove();
    return ok;
  }
}

function htmlParaLinkedIn() {
  const caja = document.createElement("div");
  caja.innerHTML = limpiarHtml(el.cuerpo.innerHTML);
  for (const img of caja.querySelectorAll("img")) img.src = new URL(img.getAttribute("src"), location.origin).href;
  return caja.innerHTML;
}

$("copiar-titulo").addEventListener("click", async () => {
  if (await copiar(null, el.titulo.value.trim())) avisar("Título copiado.");
});

$("copiar-articulo").addEventListener("click", async () => {
  await guardarYa();
  const ok = await copiar(htmlParaLinkedIn(), el.cuerpo.innerText);
  avisar(ok ? "Texto del artículo copiado. Pégalo en el cuerpo del artículo en LinkedIn." : "No se ha podido copiar.");
});

$("copiar-post").addEventListener("click", async () => {
  const texto = textoPost();
  const ok = await copiar(null, texto);
  if (!ok) return avisar("No se ha podido copiar.");
  const n = [...texto].length;
  avisar(n > 3000
    ? `Copiado, pero tiene ${n} caracteres: una publicación admite 3000. Recórtala o publícala como artículo.`
    : `Publicación copiada (${n} de 3000 caracteres).`);
});

$("descargar-portada").addEventListener("click", () => {
  if (!articulo.portada) return avisar("Todavía no hay portada.");
  const a = document.createElement("a");
  a.href = articulo.portada;
  const base = (el.titulo.value.trim() || "portada").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  a.download = `${base || "portada"}-1920x1080.jpg`;
  document.body.append(a);
  a.click();
  a.remove();
});

// ---------- Publicar como post ----------
async function estadoLinkedin() {
  const p = $("estado-linkedin"), conectar = $("conectar-linkedin"), publicar = $("publicar-post");
  try {
    const e = await api("GET", "/api/linkedin");
    conectar.hidden = !e.configurada || e.conectado;
    publicar.hidden = !e.conectado;
    if (!e.configurada) p.textContent = "Falta poner en el servidor los datos de tu app de LinkedIn (LINKEDIN_CLIENT_ID y LINKEDIN_CLIENT_SECRET).";
    else if (!e.conectado) p.textContent = "LinkedIn todavía no está conectado. Conéctalo una vez y ya podrás publicar desde aquí.";
    else p.textContent = `Conectado a LinkedIn${e.nombre ? ` como ${e.nombre}` : ""}${e.dias !== null ? ` (la conexión caduca en ${e.dias} días)` : ""}.`;
  } catch (err) {
    if (!(err instanceof SinSesion)) p.textContent = "No se ha podido comprobar la conexión con LinkedIn.";
  }
}

function pintarPublicado() {
  const caja = $("publicado");
  const pub = articulo?.publicado;
  caja.hidden = !pub;
  if (!pub) return;
  const fecha = new Date(pub.fecha).toLocaleString("es-ES", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  caja.innerHTML = `Publicado en LinkedIn el ${escapar(fecha)}. ` + (pub.url ? `<a href="${escapar(pub.url)}" target="_blank" rel="noopener">Ver el post</a>` : "");
}

$("publicar-post").addEventListener("click", async () => {
  await guardarYa();
  const texto = textoPost();
  const n = [...texto].length;
  if (!texto.trim()) return avisar("El post está vacío.");
  if (n > 3000) return avisar(`El post tiene ${n} caracteres y LinkedIn admite 3000. Recórtalo o publícalo como artículo.`);
  const conPortada = !!articulo.portada;
  if (!confirm(`Se va a publicar ahora en tu perfil de LinkedIn: ${n} caracteres${conPortada ? " y la portada" : ", sin imagen"}. ¿Publicar?`)) return;
  const boton = $("publicar-post");
  boton.disabled = true;
  boton.textContent = "Publicando…";
  try {
    let r;
    try {
      r = await api("POST", `/api/articulos/${articulo.id}/publicar`, { texto });
    } catch (err) {
      if (!/ya se publicó/.test(err.message)) throw err;
      if (!confirm("Este artículo ya se publicó antes. ¿Publicarlo otra vez como un post nuevo?")) return;
      r = await api("POST", `/api/articulos/${articulo.id}/publicar`, { texto, otraVez: true });
    }
    articulo.publicado = r.publicado;
    pintarPublicado();
    avisar("¡Publicado en LinkedIn!");
  } catch (err) {
    if (!(err instanceof SinSesion)) {
      avisar("No se ha publicado: " + err.message);
      estadoLinkedin().then(() => ($("estado-linkedin").textContent += ` Último intento: no se ha publicado (${err.message}).`));
    }
  } finally {
    boton.disabled = false;
    boton.textContent = "Publicar ahora en LinkedIn";
  }
});

// Vuelta de LinkedIn tras conectar.
{
  const q = new URLSearchParams(location.search);
  if (q.has("linkedin")) avisar("LinkedIn conectado. Ya puedes publicar.");
  if (q.has("linkedin_error")) avisar("No se ha podido conectar LinkedIn: " + q.get("linkedin_error"));
  if (q.has("linkedin") || q.has("linkedin_error")) history.replaceState(null, "", "/");
}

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
