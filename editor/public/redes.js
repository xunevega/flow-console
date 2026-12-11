// Flow · Instagram, Pinterest, YouTube y el blog, en pestañas junto al editor de LinkedIn.
// Cada red tiene su propia pantalla (parecida a la de publicar de esa red) y su propio proceso de publicar.
import { limpiarHtml, normalizarHashtag } from "/formato.js";

const $ = (id) => document.getElementById(id);
const panel = $("panel-red");
const REDES = ["linkedin", "instagram", "pinterest", "youtube", "blog"];
const NOMBRE = { linkedin: "LinkedIn", instagram: "Instagram", pinterest: "Pinterest", youtube: "YouTube", blog: "el blog" };
const TITULO = { linkedin: "LinkedIn", instagram: "Instagram", pinterest: "Pinterest", youtube: "YouTube", blog: "Blog" };
const MAX_HASHTAGS = { instagram: 30, pinterest: 10, youtube: 15, blog: 0 };
const TIPOS_VIDEO = { mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", m4v: "video/x-m4v" };

// ---------- Utilidades ----------
let temporizadorAviso;
function avisar(texto) {
  const t = $("aviso");
  t.textContent = texto;
  t.classList.add("visible");
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => t.classList.remove("visible"), 4000);
}

async function api(metodo, ruta, cuerpo) {
  const op = { method: metodo, headers: {}, credentials: "same-origin" };
  if (cuerpo instanceof Blob) {
    op.body = cuerpo;
    op.headers["Content-Type"] = cuerpo.type;
  } else if (cuerpo !== undefined) {
    op.body = JSON.stringify(cuerpo);
    op.headers["Content-Type"] = "application/json";
  }
  const r = await fetch(ruta, op);
  if (r.status === 401) {
    location.reload();
    throw new Error("Hay que entrar con la clave.");
  }
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(datos.error || `Error ${r.status}`), { datos, status: r.status });
  return datos;
}

const escapar = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const largo = (t) => [...String(t || "")].length;
const num = (n) => n.toLocaleString("es-ES");

function cargarImagen(archivo) {
  return new Promise((ok, mal) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => mal(new Error("el navegador no puede abrir ese formato de imagen"));
    img.src = URL.createObjectURL(archivo);
  });
}
const lienzoABlob = (c, tipo, calidad) =>
  new Promise((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error("no se pudo preparar la imagen"))), tipo, calidad));

function elegirArchivo(accept) {
  return new Promise((ok) => {
    const i = document.createElement("input");
    i.type = "file";
    i.accept = accept;
    i.addEventListener("change", () => ok(i.files[0] || null));
    i.click();
  });
}

// ---------- Recorte genérico (cualquier proporción y tamaño de salida) ----------
const rc = { img: null, base: 1, x: 0, y: 0, ancho: 0, alto: 0, ok: null };
const lienzo = $("recorte-lienzo"), zoom = $("recorte-zoom"), dlgRecorte = $("recorte");

function recortar(img, ancho, alto, titulo) {
  Object.assign(rc, { img, ancho, alto });
  const k = ancho / alto;
  lienzo.width = k >= 1 ? 960 : Math.round(900 * k);
  lienzo.height = k >= 1 ? Math.round(960 / k) : 900;
  lienzo.style.aspectRatio = `${ancho} / ${alto}`;
  lienzo.style.maxWidth = `calc((100vh - 260px) * ${k})`;
  $("recorte-titulo").textContent = titulo;
  $("recorte-ayuda").textContent = `Arrastra para mover. Usa el zoom para acercar. Se guardará a ${ancho} × ${alto}.`;
  rc.base = Math.max(lienzo.width / img.naturalWidth, lienzo.height / img.naturalHeight);
  zoom.value = 1;
  rc.x = (lienzo.width - img.naturalWidth * rc.base) / 2;
  rc.y = (lienzo.height - img.naturalHeight * rc.base) / 2;
  dibujarRecorte();
  dlgRecorte.showModal();
  return new Promise((ok) => (rc.ok = ok));
}
const escala = () => rc.base * Number(zoom.value);
function dibujarRecorte() {
  const s = escala(), w = rc.img.naturalWidth * s, h = rc.img.naturalHeight * s;
  rc.x = Math.min(0, Math.max(lienzo.width - w, rc.x));
  rc.y = Math.min(0, Math.max(lienzo.height - h, rc.y));
  const ctx = lienzo.getContext("2d");
  ctx.fillStyle = "#222";
  ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  ctx.drawImage(rc.img, rc.x, rc.y, w, h);
  const real = Math.round(lienzo.width / s);
  $("recorte-aviso").textContent = real < rc.ancho * 0.75 ? `Ojo: el recorte solo tiene ${real} px de ancho reales; puede verse algo borrosa.` : "";
}
let arrastre = null;
lienzo.addEventListener("pointerdown", (e) => {
  arrastre = { x: e.clientX, y: e.clientY, ex: rc.x, ey: rc.y };
  lienzo.setPointerCapture(e.pointerId);
});
lienzo.addEventListener("pointermove", (e) => {
  if (!arrastre) return;
  const k = lienzo.width / lienzo.clientWidth;
  rc.x = arrastre.ex + (e.clientX - arrastre.x) * k;
  rc.y = arrastre.ey + (e.clientY - arrastre.y) * k;
  dibujarRecorte();
});
lienzo.addEventListener("pointerup", () => (arrastre = null));
lienzo.addEventListener("pointercancel", () => (arrastre = null));
let zoomAnterior = 1;
zoom.addEventListener("focus", () => (zoomAnterior = Number(zoom.value)));
zoom.addEventListener("input", () => {
  const z = Number(zoom.value), k = z / zoomAnterior;
  rc.x = lienzo.width / 2 - (lienzo.width / 2 - rc.x) * k;
  rc.y = lienzo.height / 2 - (lienzo.height / 2 - rc.y) * k;
  zoomAnterior = z;
  dibujarRecorte();
});
lienzo.addEventListener("wheel", (e) => {
  e.preventDefault();
  zoomAnterior = Number(zoom.value);
  zoom.value = Math.min(4, Math.max(1, zoomAnterior * (e.deltaY < 0 ? 1.05 : 0.95)));
  zoom.dispatchEvent(new Event("input"));
}, { passive: false });
$("recorte-cancelar").addEventListener("click", () => dlgRecorte.close());
dlgRecorte.addEventListener("close", () => {
  if (rc.ok) rc.ok(null);
  rc.ok = null;
});
$("recorte-guardar").addEventListener("click", async () => {
  const c = document.createElement("canvas");
  c.width = rc.ancho;
  c.height = rc.alto;
  const f = rc.ancho / lienzo.width, s = escala();
  const ctx = c.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(rc.img, rc.x * f, rc.y * f, rc.img.naturalWidth * s * f, rc.img.naturalHeight * s * f);
  const blob = await lienzoABlob(c, "image/jpeg", 0.9);
  const ok = rc.ok;
  rc.ok = null;
  dlgRecorte.close();
  ok?.(blob);
});

// ---------- Pantallas de cada red ----------
const chips = (titulo, ayuda) => `
  <div class="red-hashtags" data-hashtags>
    <div class="red-etiqueta">${titulo}</div>
    <div class="chips"></div>
    <input class="red-input" data-nuevo-hashtag placeholder="Escribe y pulsa Enter" />
    <small>${ayuda}</small>
  </div>`;

const PLANTILLA = {
  instagram: () => `
  <div class="ig-tarjeta">
    <div class="ig-cabecera">
      <div class="ig-tipo"><button type="button" data-formato="foto">Publicación</button><button type="button" data-formato="reel">Reel</button></div>
      <strong>Crear nueva publicación</strong>
    </div>
    <div class="ig-cuerpo">
      <div class="ig-media">
        <div class="zona-imagen ig-foto" data-imagen="imagen" data-recorte="instagram">
          <div class="zona-vacia"><div class="ig-icono">🖼</div><p>Arrastra aquí la foto</p><button type="button" class="boton ig-azul" data-elegir>Seleccionar de la computadora</button></div>
        </div>
        <div class="zona-video ig-reel" data-video="video" hidden>
          <div class="zona-vacia"><div class="ig-icono">🎬</div><p>Arrastra aquí el vídeo del reel</p><button type="button" class="boton ig-azul" data-elegir>Seleccionar de la computadora</button><small>Vertical 9:16, entre 3 s y 15 min.</small></div>
        </div>
        <div class="ig-proporcion" data-solo-foto>Recorte: <button type="button" data-proporcion="4:5" class="activo">4:5 vertical</button><button type="button" data-proporcion="1:1">1:1 cuadrado</button></div>
      </div>
      <div class="ig-lado">
        <div class="ig-cuenta"><span class="ig-avatar"></span><strong data-ig-usuario>tu cuenta</strong></div>
        <textarea class="ig-texto" data-campo="texto" maxlength="2200" placeholder="Escribe una descripción..."></textarea>
        <div class="contador"><span data-contador="texto"></span> / 2.200</div>
        ${chips("Hashtags", "Hasta 30. Van al final de la descripción.")}
      </div>
    </div>
  </div>`,

  pinterest: () => `
  <div class="pin-tarjeta">
    <h2 class="pin-cabecera">Crear Pin</h2>
    <div class="pin-cuerpo">
      <div class="zona-imagen pin-imagen" data-imagen="imagen" data-ancho="1000" data-alto="1500">
        <div class="zona-vacia"><div class="pin-flecha">⬆</div><p>Elige un archivo o arrástralo aquí</p><small>Recomendamos usar archivos .jpg de alta calidad. Formato 2:3 (1000 × 1500 px).</small></div>
      </div>
      <div class="pin-campos">
        <label class="pin-campo">Título <input data-campo="titulo" maxlength="100" placeholder="Añade un título" /></label>
        <div class="contador"><span data-contador="titulo"></span> / 100</div>
        <label class="pin-campo">Descripción <textarea data-campo="texto" rows="4" maxlength="500" placeholder="Añade una descripción detallada"></textarea></label>
        <div class="contador"><span data-contador="texto"></span> / 500</div>
        <label class="pin-campo">Enlace <input data-campo="enlace" type="url" placeholder="Añade un enlace" /></label>
        <label class="pin-campo">Tablero <select data-campo="tablero" data-tableros></select></label>
        ${chips("Temas etiquetados", "Se añaden como #hashtags a la descripción.")}
      </div>
    </div>
  </div>`,

  youtube: () => `
  <div class="yt-tarjeta">
    <div class="yt-cabecera"><strong>Detalles</strong></div>
    <div class="yt-cuerpo">
      <div class="yt-izq">
        <div class="yt-caja"><span class="yt-etiqueta">Título (obligatorio)</span>
          <textarea data-campo="titulo" rows="2" maxlength="100" placeholder="Añade un título que describa tu vídeo"></textarea>
          <div class="contador"><span data-contador="titulo"></span>/100</div></div>
        <div class="yt-caja"><span class="yt-etiqueta">Descripción</span>
          <textarea data-campo="texto" rows="7" maxlength="5000" placeholder="Cuenta a los espectadores de qué trata tu vídeo"></textarea>
          <div class="contador"><span data-contador="texto"></span>/5000</div></div>
        <h3>Miniatura</h3>
        <p class="yt-ayuda">Elige una imagen que muestre lo que hay en tu vídeo. 1280 × 720 (16:9).</p>
        <div class="zona-imagen yt-mini" data-imagen="miniatura" data-ancho="1280" data-alto="720">
          <div class="zona-vacia"><div>🖼</div><small>Subir miniatura</small></div>
        </div>
        <h3>Etiquetas</h3>
        ${chips("", "Ayudan a que encuentren tu vídeo. También van como #hashtags en la descripción.")}
        <h3>Visibilidad</h3>
        <div class="yt-visibilidad">
          <label><input type="radio" name="yt-privacidad" data-campo="privacidad" value="public" /> <b>Pública</b><small>Cualquiera puede verlo</small></label>
          <label><input type="radio" name="yt-privacidad" data-campo="privacidad" value="unlisted" /> <b>Oculta</b><small>Solo quien tenga el enlace</small></label>
          <label><input type="radio" name="yt-privacidad" data-campo="privacidad" value="private" /> <b>Privada</b><small>Solo tú</small></label>
        </div>
      </div>
      <div class="yt-der">
        <div class="zona-video yt-video" data-video="video">
          <div class="zona-vacia"><div class="yt-flecha">⬆</div><p>Arrastra y suelta el vídeo para subirlo</p><button type="button" class="boton yt-azul" data-elegir>Seleccionar archivo</button></div>
        </div>
        <div class="yt-info"><small>Enlace del vídeo</small><div data-yt-enlace>Aparecerá al publicar</div></div>
      </div>
    </div>
  </div>`,

  blog: () => `
  <article class="hoja blog-hoja">
    <div class="zona-imagen blog-portada" data-imagen="imagen" data-ancho="1600" data-alto="900">
      <div class="zona-vacia"><button type="button" class="boton" data-elegir>Subir imagen destacada</button><small>16:9 (1600 × 900). Podrás encuadrarla.</small></div>
    </div>
    <div class="blog-meta">
      <select data-campo="categoria" aria-label="Categoría">
        <option value="Datos">Datos</option><option value="IA aplicada">IA aplicada</option>
        <option value="Automatización">Automatización</option><option value="Facturación">Facturación</option>
      </select>
      <span class="contador"><span data-lectura>1</span> min de lectura</span>
    </div>
    <textarea data-campo="titulo" class="titulo" rows="1" maxlength="200" placeholder="Título"></textarea>
    <textarea data-campo="extracto" class="blog-extracto" rows="2" maxlength="300" placeholder="Resumen para la portada del blog (si lo dejas vacío, Flow lo saca del texto)"></textarea>
    <div class="formato" role="toolbar" aria-label="Formato">
      <select data-bloque aria-label="Tipo de texto"><option value="p">Normal</option><option value="h2">Título</option><option value="h3">Subtítulo</option></select>
      <button type="button" data-cmd="bold" title="Negrita"><b>B</b></button>
      <button type="button" data-cmd="italic" title="Cursiva"><i>I</i></button>
      <span class="sep"></span>
      <button type="button" data-cmd="insertUnorderedList">• Lista</button>
      <button type="button" data-cmd="insertOrderedList">1. Lista</button>
      <button type="button" data-cmd="cita">❝ Cita</button>
      <span class="sep"></span>
      <button type="button" data-cmd="enlace">🔗 Enlace</button>
      <button type="button" data-cmd="imagen">🖼 Imagen</button>
    </div>
    <div class="cuerpo" contenteditable="true" data-html="texto" data-placeholder="Escribe aquí tu artículo…"></div>
    <details class="blog-mas">
      <summary>Más opciones</summary>
      <label>Entradilla (primer párrafo destacado; vacío = el primer párrafo)<textarea data-campo="entradilla" rows="2" maxlength="600"></textarea></label>
      <label>Dirección (slug; vacío = sale del título)<input data-campo="slug" maxlength="100" placeholder="mi-articulo" /></label>
    </details>
  </article>`,
};

// ---------- Estado ----------
let redActual = null;
let turno = 0;
let estados = null;
let cargandoEstados = null;
let pub = null;
let pendiente = false;
let temporizadorGuardar;
let guardando = Promise.resolve();
let sondeo = null;
let proporcionIg = "4:5";

const q = (sel) => panel.querySelector(sel);
const qa = (sel) => [...panel.querySelectorAll(sel)];

function ponerEstado(t, mal = false) {
  const e = $("estado-pieza");
  if (!e) return;
  e.textContent = t;
  e.classList.toggle("mal", mal);
}

function marcarCambio() {
  if (!pub) return;
  pendiente = true;
  ponerEstado("Sin guardar…");
  clearTimeout(temporizadorGuardar);
  temporizadorGuardar = setTimeout(guardarYa, 800);
}

async function guardarYa() {
  clearTimeout(temporizadorGuardar);
  await guardando;
  if (!pub || !pendiente) return;
  pendiente = false;
  const { id, red } = pub;
  const datos = {};
  for (const k of ["titulo", "texto", "hashtags", "imagen", "video", "miniatura", "enlace", "tablero", "privacidad", "formato", "categoria", "extracto", "entradilla", "slug"]) datos[k] = pub[k] ?? "";
  datos.hashtags = pub.hashtags || [];
  ponerEstado("Guardando…");
  guardando = api("PUT", `/api/redes/${red}/publicaciones/${id}`, datos)
    .then(() => {
      if (pub?.id === id) ponerEstado("Guardado");
      refrescarNombreEnLista();
    })
    .catch((e) => {
      if (pub?.id === id) {
        pendiente = true;
        ponerEstado("No se ha podido guardar", true);
        avisar("No se ha podido guardar: " + e.message);
      }
    });
  await guardando;
}
window.addEventListener("beforeunload", (e) => {
  if (pendiente) {
    guardarYa();
    e.preventDefault();
  }
});

// ---------- Navegación: #todas (lista) o #red/id (editor de una pieza) ----------
function rutaDeHash() {
  const [red, id] = location.hash.slice(1).split("?")[0].split("/");
  if (REDES.includes(red) && id) return { vista: "pieza", red, id };
  return { vista: "todas", filtro: REDES.includes(red) ? red : "" };
}

async function irA(ruta) {
  await guardarYa();
  clearTimeout(sondeo);
  const mio = ++turno;
  const todas = ruta.vista === "todas";
  const li = !todas && ruta.red === "linkedin";
  $("panel-todas").hidden = !todas;
  $("barra-pieza").hidden = todas;
  $("panel-linkedin").hidden = !li;
  $("controles-linkedin").hidden = true;
  $("estado").hidden = !li;
  $("estado-pieza").hidden = li;
  $("estado-pieza").textContent = "";
  panel.hidden = todas || li;
  window.scrollTo(0, 0);
  if (todas) {
    redActual = null;
    pub = null;
    document.title = "Flow · Publicaciones";
    return pintarTodas(ruta.filtro, mio);
  }
  const red = ruta.red;
  document.title = `Flow · ${TITULO[red]}`;
  $("insignia-pieza").textContent = TITULO[red];
  $("insignia-pieza").className = `insignia insignia-${red}`;
  redActual = red;
  if (li) {
    pub = null;
    window.dispatchEvent(new CustomEvent("flow:abrir-articulo", { detail: { id: ruta.id } }));
    return;
  }
  pub = null;
  panel.className = `panel-red red-${red}`;
  panel.innerHTML = `
    <div class="red-conexion">Comprobando la conexión con ${TITULO[red]}…</div>
    <div class="red-editor">${PLANTILLA[red]()}</div>
    <section class="red-publicar">
      <div class="acciones-publicar"><button type="button" class="boton primario boton-${red}" data-accion="publicar">Publicar en ${TITULO[red]}</button></div>
      <div class="trabajo" hidden></div>
      <p class="publicado" hidden></p>
      <button type="button" class="boton peligro" data-accion="borrar">Borrar</button>
    </section>`;
  conectarEditor(red);
  pedirEstados().then(() => mio === turno && pintarConexion());
  try {
    await abrir(ruta.id, mio);
  } catch (e) {
    if (mio !== turno) return;
    avisar(e.status === 404 ? "Esa publicación ya no existe." : `No se puede abrir: ${e.message}`);
    location.hash = "#todas";
  }
}

// ---------- Pantalla «Publicaciones»: todas las piezas de todas las redes ----------
const ICONO = { linkedin: "in", instagram: "◎", pinterest: "P", youtube: "▶", blog: "✎" };
let filtroEstado = "";

function fechaCorta(iso) {
  const d = new Date(iso);
  const hoy = new Date();
  const mismoDia = d.toDateString() === hoy.toDateString();
  return mismoDia
    ? "hoy, " + d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("es-ES", { day: "numeric", month: "short", ...(d.getFullYear() !== hoy.getFullYear() ? { year: "numeric" } : {}) });
}

async function pintarTodas(filtro, mio) {
  const caja = $("panel-todas");
  caja.innerHTML = `
    <div class="todas-cabecera">
      <h1>Publicaciones</h1>
      <div class="nuevas"><span>Nueva en</span>
        ${REDES.map((r) => `<button type="button" class="boton nueva-${r}" data-nueva="${r}"><b class="icono-red icono-${r}">${ICONO[r]}</b> ${TITULO[r]}</button>`).join("")}
      </div>
    </div>
    <div class="conexiones" data-conexiones></div>
    <div class="filtros">
      <a href="#todas" class="${filtro ? "" : "activo"}">Todas</a>
      ${REDES.map((r) => `<a href="#${r}" class="${filtro === r ? "activo" : ""}">${TITULO[r]}</a>`).join("")}
      <span class="hueco"></span>
      <span class="filtro-estado"><button type="button" data-estado="" class="${filtroEstado ? "" : "activo"}">Todo</button>
      <button type="button" data-estado="borrador" class="${filtroEstado === "borrador" ? "activo" : ""}">Borradores</button>
      <button type="button" data-estado="publicado" class="${filtroEstado === "publicado" ? "activo" : ""}">Publicadas</button></span>
    </div>
    <div class="lista-pubs" data-lista><p class="nota">Cargando…</p></div>`;
  pintarConexiones(mio, filtro);
  const listas = await Promise.all(
    REDES.map((r) =>
      api("GET", r === "linkedin" ? "/api/articulos" : `/api/redes/${r}/publicaciones`)
        .then((l) => l.map((p) => ({ ...p, red: r })))
        .catch(() => []),
    ),
  );
  if (mio !== turno) return;
  let todas = listas.flat().filter((p) => !p.vacio);
  if (filtro) todas = todas.filter((p) => p.red === filtro);
  if (filtroEstado) todas = todas.filter((p) => (filtroEstado === "publicado") === Boolean(p.publicado));
  todas.sort((a, b) => String(b.actualizado).localeCompare(String(a.actualizado)));
  const lista = caja.querySelector("[data-lista]");
  if (!todas.length) {
    lista.innerHTML = `<p class="vacia-lista">Aún no hay nada aquí. Empieza con «Nueva en…» de arriba.</p>`;
    return;
  }
  lista.innerHTML = todas.map((p) => {
    const titulo = (p.titulo || "").trim() || "Sin título";
    const miniatura = p.imagen
      ? `<img src="${escapar(p.imagen)}" alt="" loading="lazy" />`
      : `<span class="sin-imagen icono-${p.red}">${p.video ? "▶" : ICONO[p.red]}</span>`;
    const estado = p.publicado
      ? `<span class="estado-pub publicada">Publicada ${escapar(fechaCorta(p.publicado.fecha))}</span>${p.publicado.url ? `<a class="ver" href="${escapar(p.publicado.url)}" target="_blank" rel="noopener" title="Ver en ${TITULO[p.red]}">Ver ↗</a>` : ""}`
      : `<span class="estado-pub">Borrador</span>`;
    return `<div class="fila-pub">
      <a class="fila-enlace" href="#${p.red}/${escapar(p.id)}">
        <span class="mini">${miniatura}</span>
        <span class="fila-texto"><span class="insignia insignia-${p.red}">${TITULO[p.red]}${p.formato === "reel" && p.red === "instagram" ? " · Reel" : ""}</span>
        <strong>${escapar(titulo)}</strong>
        <small>Editada ${escapar(fechaCorta(p.actualizado))}</small></span>
      </a>
      <span class="fila-estado">${estado}</span>
    </div>`;
  }).join("");
}

async function pintarConexiones(mio, filtroActual = "") {
  const [e, robot] = await Promise.all([pedirEstados(), api("GET", "/api/robot").catch(() => null)]);
  if (mio !== turno) return;
  const caja = $("panel-todas").querySelector("[data-conexiones]");
  if (!caja) return;
  const lista = { linkedin: { conectado: Boolean(robot?.conectado) }, ...(e || {}) };
  caja.innerHTML = REDES.map((r) => {
    const ok = lista[r]?.conectado;
    const texto = `${ok ? "●" : "○"} ${TITULO[r]}${ok ? "" : " · sin conectar"}`;
    const titulo = escapar(lista[r]?.detalle || "");
    if (!ok && (r === "pinterest" || r === "youtube") && lista[r]?.puedeConectar) {
      return `<a class="conexion no" href="/oauth/${r}/start" title="${titulo}">${texto} · <u>Conectar</u></a>`;
    }
    if (!ok && r === "instagram" && lista[r]?.robot) return `<span class="conexion no" title="${titulo}">○ Instagram · robot del Mac apagado</span>`;
    if (!ok && r === "instagram") return `<a class="conexion no" href="#instagram" title="${titulo}">${texto} · <u>Conectar</u></a>`;
    return `<span class="conexion ${ok ? "ok" : "no"}" title="${titulo}">${texto}</span>`;
  }).join("");
  // Con el filtro de Instagram y sin conectar: la casilla del token aquí mismo, sin abrir ninguna pieza.
  if (filtroActual === "instagram" && !lista.instagram?.conectado && !lista.instagram?.robot) {
    caja.insertAdjacentHTML("afterend", `<div class="red-conexion conexion-lista" data-conexion-lista>
      <p><b>${escapar(lista.instagram?.detalle || "Instagram no está conectado.")}</b></p>
      <p>Pega una vez el token de tu cuenta profesional de Instagram (empieza por IGAA). Se saca en
        <a href="https://developers.facebook.com/apps/" target="_blank" rel="noopener">developers.facebook.com</a> → tu app →
        Instagram → «Configuración de la API con inicio de sesión de Instagram» → «Generar token». Flow lo renueva solo.</p>
      <div class="fila"><input class="red-input" type="password" data-token-lista placeholder="Token de Instagram (IGAA…)" autocomplete="off" />
      <button type="button" class="boton primario" data-guardar-token-lista>Conectar</button></div></div>`);
  }
}

$("panel-todas").addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.nueva) {
    const red = b.dataset.nueva;
    b.disabled = true;
    try {
      const p = await api("POST", red === "linkedin" ? "/api/articulos" : `/api/redes/${red}/publicaciones`);
      location.hash = `#${red}/${p.id}`;
    } catch (err) {
      avisar("No se ha podido crear: " + err.message);
    } finally {
      b.disabled = false;
    }
  }
  if ("estado" in b.dataset) {
    filtroEstado = b.dataset.estado;
    irA(rutaDeHash());
  }
  if ("guardarTokenLista" in b.dataset) {
    const input = $("panel-todas").querySelector("[data-token-lista]");
    b.disabled = true;
    try {
      await api("POST", "/api/redes/instagram/token", { token: input.value.trim() });
      input.value = "";
      await pedirEstados(true);
      avisar("Instagram conectado.");
      irA(rutaDeHash());
    } catch (err) {
      avisar(err.message);
    } finally {
      b.disabled = false;
    }
  }
});
$("panel-todas").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.closest("[data-token-lista]")) $("panel-todas").querySelector("[data-guardar-token-lista]")?.click();
});

function pedirEstados(fresco = false) {
  if (estados && !fresco) return Promise.resolve(estados);
  if (!cargandoEstados || fresco) {
    cargandoEstados = api("GET", "/api/redes/estado" + (fresco ? "?fresco" : ""))
      .then((e) => (estados = e))
      .catch(() => (estados = null))
      .finally(() => (cargandoEstados = null));
  }
  return cargandoEstados;
}

function refrescarNombreEnLista() {}

// ---------- Conexión ----------
function pintarConexion() {
  const caja = q(".red-conexion");
  if (!caja) return;
  const red = redActual;
  const e = estados?.[red];
  if (!e) {
    caja.innerHTML = `<span class="mal">No se ha podido comprobar la conexión.</span> <button type="button" class="boton" data-accion="recomprobar">Comprobar otra vez</button>`;
    return;
  }
  caja.classList.toggle("ok", Boolean(e.conectado));
  if (e.conectado) {
    caja.innerHTML = `<span>✓ ${escapar(e.detalle || "Conectado.")}</span>`;
    if (red === "pinterest" || red === "youtube") caja.innerHTML += ` <a class="discreto" href="/oauth/${red}/start">Volver a conectar</a>`;
  } else if (red === "instagram" && e.robot) {
    caja.innerHTML = `<p><b>${escapar(e.detalle || "El robot del Mac no contesta.")}</b></p>
      <p>Instagram se publica por n8n con el robot de tu Mac: tiene que estar encendido, con el robot y su túnel (ngrok) en marcha.</p>
      <button type="button" class="boton" data-accion="recomprobar">Comprobar otra vez</button>`;
  } else if (red === "instagram") {
    caja.innerHTML = `
      <p><b>${escapar(e.detalle || "Instagram no está conectado.")}</b></p>
      <p>Pega una vez el token de tu cuenta profesional de Instagram (empieza por IGAA). Se saca en
        <a href="https://developers.facebook.com/apps/" target="_blank" rel="noopener">developers.facebook.com</a> → tu app →
        Instagram → «Configuración de la API con inicio de sesión de Instagram» → «Generar token». Flow lo renueva solo.</p>
      <div class="fila"><input class="red-input" type="password" data-token placeholder="Token de Instagram (IGAA…)" autocomplete="off" />
      <button type="button" class="boton primario" data-accion="guardar-token">Conectar</button></div>`;
  } else if ((red === "pinterest" || red === "youtube") && e.puedeConectar) {
    caja.innerHTML = `<p><b>${escapar(e.detalle || TITULO[red] + " no está conectado.")}</b></p>
      <a class="boton primario boton-${red}" href="/oauth/${red}/start">Conectar ${TITULO[red]}</a>`;
  } else {
    caja.innerHTML = `<p><b>${escapar(e.detalle || TITULO[red] + " no está conectado.")}</b></p>`;
  }
  if (red === "instagram") {
    const u = q("[data-ig-usuario]");
    const m = /@([\w.]+)/.exec(e.detalle || "");
    if (u && m) u.textContent = m[1];
  }
  if (red === "pinterest") pintarTableros();
}

function pintarTableros() {
  const s = q("[data-tableros]");
  if (!s) return;
  const e = estados?.pinterest;
  const tableros = e?.tableros || [];
  s.innerHTML = tableros.length ? "" : `<option value="">${e?.conectado ? "No hay tableros" : "Conecta Pinterest para ver tus tableros"}</option>`;
  for (const t of tableros) {
    const o = document.createElement("option");
    o.value = t.id;
    o.textContent = t.nombre;
    s.append(o);
  }
  const elegido = pub?.tablero || e?.tableroPorDefecto || "";
  if (pub?.tablero && !tableros.some((t) => t.id === pub.tablero)) {
    const o = document.createElement("option");
    o.value = pub.tablero;
    o.textContent = "Tablero guardado";
    s.append(o);
  }
  s.value = elegido;
}

// ---------- Abrir un borrador ----------
async function abrir(id, mio = turno) {
  const p = await api("GET", `/api/redes/${redActual}/publicaciones/${id}`);
  if (mio !== turno) return;
  pub = p;
  pendiente = false;
  localStorage.setItem(`flow-ultimo-${p.red}`, p.id);
  for (const c of qa("[data-campo]")) {
    const v = p[c.dataset.campo] ?? "";
    if (c.type === "radio") c.checked = c.value === (v || "public");
    else if (c.tagName === "SELECT" && c.dataset.campo === "categoria") c.value = v || "Datos";
    else c.value = v;
  }
  const html = q("[data-html]");
  if (html) html.innerHTML = p.texto || "";
  if (p.red === "pinterest") pintarTableros();
  pintarFormato();
  pintarMedios();
  pintarHashtags();
  pintarContadores();
  ajustarTitulo();
  pintarPublicado();
  ponerEstado("Guardado");
  const t = await api("GET", `/api/redes/${p.red}/publicaciones/${p.id}/publicar`).catch(() => null);
  if (mio !== turno || pub?.id !== p.id) return;
  if (t?.estado === "publicando") vigilar(p);
  else if (t?.estado === "error") pintarTrabajo(`No se publicó: ${t.error}`, true);
  else pintarTrabajo("");
}

function ajustarTitulo() {
  const t = q("textarea.titulo");
  if (!t) return;
  t.style.height = "auto";
  t.style.height = t.scrollHeight + "px";
}

// ---------- Contadores ----------
function hashtagsComoTexto() {
  return (pub?.hashtags || []).map((h) => "#" + h).join(" ");
}
function pintarContadores() {
  if (!pub) return;
  for (const c of qa("[data-contador]")) {
    const campo = c.dataset.contador;
    let n = largo(pub[campo]);
    // En Instagram y Pinterest los hashtags van dentro del texto: cuentan.
    if (campo === "texto" && pub.hashtags?.length) {
      if (pub.red === "instagram") n += (pub.texto?.trim() ? 2 : 0) + largo(hashtagsComoTexto());
      if (pub.red === "pinterest") n += (pub.texto?.trim() ? 1 : 0) + largo(hashtagsComoTexto());
      if (pub.red === "youtube") n += (pub.texto?.trim() ? 2 : 0) + largo(hashtagsComoTexto());
    }
    const max = { instagram: 2200, pinterest: campo === "titulo" ? 100 : 500, youtube: campo === "titulo" ? 100 : 5000 }[pub.red];
    c.textContent = num(n);
    c.parentElement.classList.toggle("pasado", Boolean(max && n > max));
  }
  const lectura = q("[data-lectura]");
  if (lectura) {
    const palabras = (q("[data-html]")?.innerText || "").split(/\s+/).filter(Boolean).length;
    lectura.textContent = Math.max(1, Math.ceil(palabras / 190));
  }
}

// ---------- Instagram: foto o reel ----------
function pintarFormato() {
  if (pub?.red !== "instagram") return;
  const reel = pub.formato === "reel";
  for (const b of qa("[data-formato]")) b.classList.toggle("activo", b.dataset.formato === (reel ? "reel" : "foto"));
  q(".ig-foto").hidden = reel;
  q(".ig-reel").hidden = !reel;
  q("[data-solo-foto]").hidden = reel;
}

// ---------- Imágenes y vídeos ----------
function pintarMedios() {
  for (const z of qa("[data-imagen]")) {
    const url = pub?.[z.dataset.imagen];
    z.classList.toggle("llena", Boolean(url));
    z.querySelector(".zona-llena")?.remove();
    if (url) {
      const d = document.createElement("div");
      d.className = "zona-llena";
      d.innerHTML = `<img alt="" src="${escapar(url)}" /><div class="zona-acciones"><button type="button" class="boton" data-cambiar>Cambiar</button><button type="button" class="boton" data-quitar>Quitar</button></div>`;
      z.append(d);
    }
  }
  for (const z of qa("[data-video]")) {
    const url = pub?.[z.dataset.video];
    z.classList.toggle("llena", Boolean(url));
    z.querySelector(".zona-llena")?.remove();
    if (url) {
      const d = document.createElement("div");
      d.className = "zona-llena";
      d.innerHTML = `<video src="${escapar(url)}" controls playsinline preload="metadata"></video><div class="zona-acciones"><button type="button" class="boton" data-cambiar>Cambiar</button><button type="button" class="boton" data-quitar>Quitar</button></div>`;
      z.append(d);
    }
  }
  const enlace = q("[data-yt-enlace]");
  if (enlace) enlace.innerHTML = pub?.publicado?.url ? `<a href="${escapar(pub.publicado.url)}" target="_blank" rel="noopener">${escapar(pub.publicado.url)}</a>` : "Aparecerá al publicar";
}

async function ponerImagen(zona, archivo) {
  if (!archivo) return;
  if (!archivo.type.startsWith("image/")) return avisar("Eso no es una imagen.");
  const campo = zona.dataset.imagen;
  let ancho = Number(zona.dataset.ancho), alto = Number(zona.dataset.alto);
  let titulo = "Encuadra la imagen";
  if (zona.dataset.recorte === "instagram") {
    [ancho, alto] = proporcionIg === "1:1" ? [1080, 1080] : [1080, 1350];
    titulo = `Encuadra la foto (${proporcionIg})`;
  }
  if (campo === "miniatura") titulo = "Encuadra la miniatura";
  if (pub.red === "pinterest") titulo = "Encuadra el pin (2:3)";
  if (pub.red === "blog") titulo = "Encuadra la imagen destacada";
  try {
    const img = await cargarImagen(archivo);
    const blob = await recortar(img, ancho, alto, titulo);
    if (!blob) return;
    ponerEstado("Subiendo imagen…");
    const { url } = await api("POST", "/api/imagenes", blob);
    pub[campo] = url;
    pintarMedios();
    marcarCambio();
  } catch (e) {
    avisar("No se ha podido poner la imagen: " + e.message);
    ponerEstado("");
  }
}

function tipoDeVideo(archivo) {
  if (TIPOS_VIDEO[archivo.name.split(".").pop().toLowerCase()] && !Object.values(TIPOS_VIDEO).includes(archivo.type)) {
    return TIPOS_VIDEO[archivo.name.split(".").pop().toLowerCase()];
  }
  return archivo.type;
}

function ponerVideo(zona, archivo) {
  if (!archivo) return;
  const tipo = tipoDeVideo(archivo);
  if (!Object.values(TIPOS_VIDEO).includes(tipo)) return avisar("Sube un vídeo MP4, MOV o WebM.");
  const campo = zona.dataset.video;
  const p = pub;
  zona.querySelector(".zona-progreso")?.remove();
  const barra = document.createElement("div");
  barra.className = "zona-progreso";
  barra.innerHTML = `<div class="barra-progreso"><span></span></div><small>Subiendo ${escapar(archivo.name)}… <b>0 %</b></small>`;
  zona.append(barra);
  zona.classList.add("subiendo");
  const x = new XMLHttpRequest();
  x.open("POST", "/api/redes/videos");
  x.setRequestHeader("Content-Type", tipo);
  x.upload.onprogress = (e) => {
    if (!e.lengthComputable) return;
    const pc = Math.floor((e.loaded / e.total) * 100);
    barra.querySelector("span").style.width = pc + "%";
    barra.querySelector("b").textContent = pc + " %";
  };
  const fin = () => {
    barra.remove();
    zona.classList.remove("subiendo");
  };
  x.onload = () => {
    fin();
    let r = {};
    try { r = JSON.parse(x.responseText); } catch {}
    if (x.status === 401) return location.reload();
    if (x.status !== 201) return avisar("No se ha podido subir el vídeo: " + (r.error || `error ${x.status}`));
    p[campo] = r.url;
    if (pub === p) {
      pintarMedios();
      marcarCambio();
    } else {
      api("PUT", `/api/redes/${p.red}/publicaciones/${p.id}`, { [campo]: r.url }).catch(() => {});
    }
    avisar("Vídeo subido.");
  };
  x.onerror = () => {
    fin();
    avisar("Se ha cortado la subida del vídeo. Prueba otra vez.");
  };
  x.send(archivo);
}

// ---------- Hashtags ----------
function pintarHashtags() {
  const caja = q("[data-hashtags] .chips");
  if (!caja || !pub) return;
  caja.innerHTML = "";
  for (const h of pub.hashtags || []) {
    const c = document.createElement("span");
    c.className = "chip";
    c.textContent = "#" + h;
    const x = document.createElement("button");
    x.type = "button";
    x.title = "Quitar";
    x.textContent = "×";
    x.addEventListener("click", () => {
      pub.hashtags = pub.hashtags.filter((y) => y !== h);
      pintarHashtags();
      pintarContadores();
      marcarCambio();
    });
    c.append(x);
    caja.append(c);
  }
}
function añadirHashtags(texto) {
  const max = MAX_HASHTAGS[pub.red] || 30;
  pub.hashtags ||= [];
  let cambiado = false;
  for (const trozo of texto.split(/[\s,;]+/)) {
    const h = normalizarHashtag(trozo);
    if (!h || pub.hashtags.some((x) => x.toLowerCase() === h.toLowerCase())) continue;
    if (pub.hashtags.length >= max) {
      avisar(`Como mucho ${max} en ${TITULO[pub.red]}.`);
      break;
    }
    pub.hashtags.push(h);
    cambiado = true;
  }
  if (cambiado) {
    pintarHashtags();
    pintarContadores();
    marcarCambio();
  }
}

// ---------- Cuerpo del blog (texto con formato) ----------
let seleccionBlog = null;
function guardarSeleccionBlog() {
  const s = getSelection();
  const c = q("[data-html]");
  if (c && s.rangeCount && c.contains(s.anchorNode)) seleccionBlog = s.getRangeAt(0).cloneRange();
}
function recuperarSeleccionBlog() {
  const c = q("[data-html]");
  c.focus();
  const s = getSelection();
  if (s.rangeCount && c.contains(s.anchorNode)) return;
  s.removeAllRanges();
  if (seleccionBlog && c.contains(seleccionBlog.startContainer)) s.addRange(seleccionBlog);
  else {
    const r = document.createRange();
    r.selectNodeContents(c);
    r.collapse(false);
    s.addRange(r);
  }
}
function cambioCuerpo() {
  const c = q("[data-html]");
  pub.texto = c.innerHTML;
  pintarContadores();
  marcarCambio();
}
async function insertarImagenBlog() {
  const archivo = await elegirArchivo("image/*");
  if (!archivo) return;
  try {
    ponerEstado("Subiendo imagen…");
    let blob = archivo;
    if (archivo.type !== "image/gif") {
      const img = await cargarImagen(archivo);
      const k = Math.min(1, 1600 / img.naturalWidth);
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * k);
      c.height = Math.round(img.naturalHeight * k);
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      blob = await lienzoABlob(c, "image/jpeg", 0.88);
    }
    const { url } = await api("POST", "/api/imagenes", blob);
    recuperarSeleccionBlog();
    document.execCommand("insertHTML", false, `<img src="${escapar(url)}" alt=""><p><br></p>`);
    cambioCuerpo();
  } catch (e) {
    avisar("No se ha podido poner la imagen: " + e.message);
    ponerEstado("");
  }
}
function comandoBlog(cmd) {
  recuperarSeleccionBlog();
  if (cmd === "cita") {
    const dentro = document.queryCommandValue("formatBlock").toLowerCase() === "blockquote";
    document.execCommand("formatBlock", false, dentro ? "p" : "blockquote");
  } else if (cmd === "enlace") {
    const url = prompt("Dirección del enlace (https://…)");
    if (!url) return;
    if (!/^(https?:|mailto:)/i.test(url.trim())) return avisar("El enlace tiene que empezar por https://");
    document.execCommand("createLink", false, url.trim());
  } else if (cmd === "imagen") {
    insertarImagenBlog();
    return;
  } else document.execCommand(cmd);
  cambioCuerpo();
}

// ---------- Publicar ----------
function pintarTrabajo(texto, mal = false) {
  const t = q(".trabajo");
  if (!t) return;
  t.hidden = !texto;
  t.textContent = texto;
  t.classList.toggle("mal", mal);
}
function pintarPublicado() {
  const caja = q(".publicado");
  const boton = q('[data-accion="publicar"]');
  if (!caja || !pub) return;
  const p = pub.publicado;
  caja.hidden = !p;
  if (p) {
    const fecha = new Date(p.fecha).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" });
    caja.innerHTML = `✓ Publicado en ${TITULO[pub.red]} el ${escapar(fecha)}.` +
      (p.url ? ` <a href="${escapar(p.url)}" target="_blank" rel="noopener">Ver la publicación</a>` : "") +
      (p.aviso ? `<br><small>${escapar(p.aviso)}</small>` : "");
  }
  boton.textContent = p ? `Publicar otra vez en ${TITULO[pub.red]}` : `Publicar en ${TITULO[pub.red]}`;
  pintarMedios();
}

function comprobarAntes() {
  const p = pub;
  if (p.red === "instagram") {
    if (p.formato === "reel" ? !p.video : !p.imagen) return p.formato === "reel" ? "Sube el vídeo del reel." : "Sube la foto.";
  }
  if (p.red === "pinterest" && !p.imagen) return "Sube la imagen del pin.";
  if (p.red === "youtube") {
    if (!p.video) return "Sube el vídeo.";
    if (!p.titulo?.trim()) return "Pon un título al vídeo.";
  }
  if (p.red === "blog") {
    if (!p.titulo?.trim()) return "Pon un título.";
    if (!q("[data-html]").innerText.trim()) return "El artículo está vacío.";
  }
  if (qa(".contador.pasado").length) return "Hay un texto que pasa del límite (en rojo).";
  if (q(".zona-video.subiendo")) return "Espera a que termine de subir el vídeo.";
  return "";
}

async function publicar() {
  if (!pub) return;
  const falta = comprobarAntes();
  if (falta) return pintarTrabajo(falta, true);
  const boton = q('[data-accion="publicar"]');
  boton.disabled = true;
  try {
    await guardarYa();
    if (pendiente) throw new Error("no se ha podido guardar antes de publicar");
    await api("POST", `/api/redes/${pub.red}/publicaciones/${pub.id}/publicar`, { otraVez: Boolean(pub.publicado) });
    vigilar(pub);
  } catch (e) {
    boton.disabled = false;
    pintarTrabajo(`No se publicó: ${e.message}`, true);
  }
}

function vigilar(p) {
  clearTimeout(sondeo);
  const boton = q('[data-accion="publicar"]');
  if (boton) boton.disabled = true;
  pintarTrabajo(p.red === "youtube" ? "Subiendo el vídeo a YouTube… Puede tardar varios minutos. Puedes seguir usando Flow." :
    p.red === "instagram" ? "Publicando en Instagram… (los reels tardan un par de minutos)" : `Publicando en ${TITULO[p.red]}…`);
  const mirar = async () => {
    if (pub?.id !== p.id) return;
    let t;
    try {
      t = await api("GET", `/api/redes/${p.red}/publicaciones/${p.id}/publicar`);
    } catch {
      sondeo = setTimeout(mirar, 4000);
      return;
    }
    if (pub?.id !== p.id) return;
    if (t.estado === "publicando") {
      sondeo = setTimeout(mirar, 2000);
      return;
    }
    if (boton) boton.disabled = false;
    if (t.estado === "error") return pintarTrabajo(`No se publicó: ${t.error}`, true);
    if (t.estado === "publicado") {
      pub.publicado = t.publicado;
      pintarTrabajo("");
      pintarPublicado();
      refrescarNombreEnLista();
      avisar(`Publicado en ${TITULO[p.red]}.`);
    }
  };
  sondeo = setTimeout(mirar, 1200);
}

// ---------- Enlazar la pantalla ----------
function conectarEditor(red) {
  panel.oninput = (e) => {
    const c = e.target.closest("[data-campo]");
    if (c && pub && c.type !== "radio") {
      pub[c.dataset.campo] = c.value;
      if (c.classList.contains("titulo")) ajustarTitulo();
      pintarContadores();
      marcarCambio();
      if (c.dataset.campo === "titulo") refrescarNombreEnLista();
    }
    if (e.target.matches("[data-html]") && pub) cambioCuerpo();
  };
  panel.onchange = async (e) => {
    const c = e.target.closest("[data-campo]");
    if (c && pub && (c.type === "radio" || c.tagName === "SELECT")) {
      pub[c.dataset.campo] = c.value;
      marcarCambio();
    }
    if (e.target.matches("[data-bloque]")) {
      recuperarSeleccionBlog();
      document.execCommand("formatBlock", false, e.target.value);
      cambioCuerpo();
    }
  };
  panel.onclick = async (e) => {
    const b = e.target.closest("button, a");
    if (!pub) return;
    const accion = b?.dataset.accion;
    if (accion === "borrar") {
      if (!confirm(`¿Borrar esta publicación de Flow? No se puede deshacer.${pub.publicado ? ` (En ${TITULO[red]} sigue publicada.)` : ""}`)) return;
      clearTimeout(temporizadorGuardar);
      pendiente = false;
      await api("DELETE", `/api/redes/${red}/publicaciones/${pub.id}`);
      pub = null;
      avisar("Borrada.");
      location.hash = "#todas";
      return;
    }
    if (accion === "publicar") return publicar();
    if (accion === "recomprobar") {
      await pedirEstados(true);
      return pintarConexion();
    }
    if (accion === "guardar-token") {
      const input = q("[data-token]");
      b.disabled = true;
      try {
        await api("POST", "/api/redes/instagram/token", { token: input.value.trim() });
        input.value = "";
        await pedirEstados(true);
        pintarConexion();
        avisar("Instagram conectado.");
      } catch (err) {
        avisar(err.message);
      } finally {
        b.disabled = false;
      }
      return;
    }
    if (b?.dataset.formato) {
      pub.formato = b.dataset.formato;
      pintarFormato();
      marcarCambio();
      return;
    }
    if (b?.dataset.proporcion) {
      proporcionIg = b.dataset.proporcion;
      for (const x of qa("[data-proporcion]")) x.classList.toggle("activo", x === b);
      if (pub.imagen) avisar("Pulsa «Cambiar» en la foto para recortarla con la nueva proporción.");
      return;
    }
    if (b?.dataset.cmd) {
      e.preventDefault();
      return comandoBlog(b.dataset.cmd);
    }
    const zonaImg = e.target.closest("[data-imagen]");
    const zonaVid = e.target.closest("[data-video]");
    if (b?.hasAttribute("data-quitar")) {
      const campo = zonaImg?.dataset.imagen || zonaVid?.dataset.video;
      pub[campo] = "";
      pintarMedios();
      marcarCambio();
      return;
    }
    if (zonaVid && (b?.hasAttribute("data-elegir") || b?.hasAttribute("data-cambiar") || (!b && !zonaVid.classList.contains("llena")))) {
      if (zonaVid.classList.contains("subiendo")) return;
      return ponerVideo(zonaVid, await elegirArchivo("video/mp4,video/quicktime,video/webm,video/x-m4v,.mp4,.mov,.webm,.m4v"));
    }
    if (zonaImg && (b?.hasAttribute("data-elegir") || b?.hasAttribute("data-cambiar") || (!b && !zonaImg.classList.contains("llena")))) {
      return ponerImagen(zonaImg, await elegirArchivo("image/*"));
    }
  };
  panel.onkeydown = (e) => {
    const i = e.target.closest("[data-nuevo-hashtag]");
    if (i && pub) {
      if (e.key === "Enter" || e.key === "," || (e.key === " " && i.value.trim())) {
        e.preventDefault();
        añadirHashtags(i.value);
        i.value = "";
      } else if (e.key === "Backspace" && !i.value && pub.hashtags?.length) {
        pub.hashtags.pop();
        pintarHashtags();
        pintarContadores();
        marcarCambio();
      }
    }
    if (e.target.closest("[data-token]") && e.key === "Enter") q('[data-accion="guardar-token"]')?.click();
  };
  panel.ondragover = (e) => {
    const z = e.target.closest("[data-imagen], [data-video]");
    if (z) {
      e.preventDefault();
      z.classList.add("encima");
    }
  };
  panel.ondragleave = (e) => e.target.closest("[data-imagen], [data-video]")?.classList.remove("encima");
  panel.ondrop = (e) => {
    const z = e.target.closest("[data-imagen], [data-video]");
    if (!z || !pub) return;
    e.preventDefault();
    z.classList.remove("encima");
    const f = e.dataTransfer.files[0];
    if (z.dataset.imagen) ponerImagen(z, f);
    else if (!z.classList.contains("subiendo")) ponerVideo(z, f);
  };
  const cuerpo = q("[data-html]");
  if (cuerpo) {
    cuerpo.addEventListener("keyup", guardarSeleccionBlog);
    cuerpo.addEventListener("mouseup", guardarSeleccionBlog);
    cuerpo.addEventListener("blur", guardarSeleccionBlog);
    // Que el texto vaya siempre en párrafos (<p>), también la primera línea.
    cuerpo.addEventListener("focus", () => {
      if (cuerpo.innerHTML.trim() && cuerpo.innerHTML !== "<br>") return;
      cuerpo.innerHTML = "<p><br></p>";
      const r = document.createRange();
      r.setStart(cuerpo.firstChild, 0);
      r.collapse(true);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
    });
    cuerpo.addEventListener("paste", (e) => {
      e.preventDefault();
      const html = e.clipboardData.getData("text/html");
      const texto = e.clipboardData.getData("text/plain");
      const limpio = html
        ? limpiarHtml(html)
        : texto.split(/\n{2,}/).map((t) => t.trim()).filter(Boolean).map((t) => `<p>${escapar(t).replace(/\n/g, "<br>")}</p>`).join("");
      if (limpio) document.execCommand("insertHTML", false, limpio);
      cambioCuerpo();
    });
  }
}

panel.addEventListener("focusout", (e) => {
  const i = e.target.closest?.("[data-nuevo-hashtag]");
  if (i && pub && i.value.trim()) {
    añadirHashtags(i.value);
    i.value = "";
  }
});

// ---------- Arranque ----------
// Vuelta de «Conectar Pinterest/YouTube»: avisa y limpia la dirección.
const params = new URLSearchParams(location.search);
if (params.has("conectado") || params.has("error")) {
  const red = params.get("conectado");
  setTimeout(() => avisar(red ? `${TITULO[red] || red} conectado.` : `No se ha podido conectar: ${params.get("error")}`), 600);
  history.replaceState(null, "", "/" + location.hash);
}

window.addEventListener("hashchange", () => irA(rutaDeHash()));

// La pantalla aparece cuando app.js ha comprobado la clave.
const editor = $("pantalla-editor");
const alAparecer = () => {
  if (!editor.hidden) irA(rutaDeHash());
};
new MutationObserver(alAparecer).observe(editor, { attributes: true, attributeFilter: ["hidden"] });
alAparecer();
