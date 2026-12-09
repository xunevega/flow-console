// Robot que publica artículos en LinkedIn con un navegador en el servidor.
//
// LinkedIn no tiene API para artículos (solo para posts), así que Flow hace lo mismo que harías tú:
// abre «Escribir artículo», sube la portada, pega título y texto, pone los hashtags y pulsa Publicar.
//
// - La sesión de LinkedIn vive en DATA_DIR/navegador (perfil del navegador). Roberto entra una vez
//   desde la ventana en directo de Flow; Flow nunca ve ni guarda la contraseña, solo la sesión.
// - Publicar va en dos pasos: el robot lo deja todo listo y se para; publica cuando Roberto confirma.
// - Ojo: LinkedIn prohíbe la automatización en sus normas. El robot va despacio, una cosa cada vez.
//
// Lo que sabe de la pantalla de LinkedIn viene del robot de la versión 1 (robot-redes/robot.mjs).
import fs from "node:fs";
import path from "node:path";

const ANCHO = 1280;
const ALTO = 860;
const CERRAR_TRAS_MS = 15 * 60 * 1000; // el navegador se cierra solo tras 15 min sin uso
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36";

const pausa = (min, max = min) => new Promise((ok) => setTimeout(ok, min + Math.random() * (max - min)));

// LinkedIn pinta parte de su interfaz dentro de shadow DOM y de iframes, y sus diálogos son fixed.
// Todo lo que busca el robot pasa por aquí: recorre documento, shadow roots e iframes del mismo origen.
const PROFUNDO = `
const __todos = (sel) => {
  const out = [];
  const visitar = (raiz) => {
    try { out.push(...raiz.querySelectorAll(sel)); } catch {}
    for (const e of raiz.querySelectorAll("*")) {
      if (e.shadowRoot) visitar(e.shadowRoot);
      if (e.tagName === "IFRAME") { try { if (e.contentDocument) visitar(e.contentDocument); } catch {} }
    }
  };
  visitar(document);
  return out;
};
const __visible = (e) => {
  if (!e || !e.isConnected) return false;
  const r = e.getBoundingClientRect();
  if (r.width < 1 || r.height < 1) return false;
  const st = (e.ownerDocument.defaultView || window).getComputedStyle(e);
  return st.visibility !== "hidden" && st.display !== "none" && st.opacity !== "0";
};
const __texto = (e) => (e.innerText || e.textContent || e.getAttribute("aria-label") || "").replace(/\\s+/g, " ").trim();
`;
const MARCADO = (tipo) => `__todos("[data-flow-robot=${tipo}]")[0]`;

export function crearRobot({ dataDir, linkedinUrl = "https://www.linkedin.com", chromium: chromiumInyectado, ejecutable }) {
  const perfil = path.join(dataDir, "navegador");
  let contexto = null;
  let pagina = null;
  let abriendo = null;
  let temporizador = null;
  // Un solo trabajo de publicación a la vez.
  let trabajo = null; // { articuloId, titulo, estado, paso, error, url, captura, actualizado }

  const fueraDeSesion = (url) => /\/(login|checkpoint|authwall|uas\/login|signup|signin)/.test(url || "");

  function vigilar() {
    clearTimeout(temporizador);
    temporizador = setTimeout(() => {
      if (trabajo && ["preparando", "publicando", "listo"].includes(trabajo.estado)) return vigilar();
      cerrar().catch(() => {});
    }, CERRAR_TRAS_MS);
  }

  async function abrirNavegador() {
    vigilar();
    if (pagina && !pagina.isClosed()) return pagina;
    if (abriendo) return abriendo;
    abriendo = (async () => {
      const { chromium } = chromiumInyectado ? { chromium: chromiumInyectado } : await import("playwright");
      fs.mkdirSync(perfil, { recursive: true });
      // Si el navegador anterior murió de golpe, su candado impediría abrir el perfil.
      for (const f of ["SingletonLock", "SingletonSocket", "SingletonCookie"]) fs.rmSync(path.join(perfil, f), { force: true });
      contexto = await chromium.launchPersistentContext(perfil, {
        headless: true,
        executablePath: ejecutable || undefined,
        viewport: { width: ANCHO, height: ALTO },
        userAgent: UA,
        locale: "es-ES",
        timezoneId: "Europe/Madrid",
        args: ["--disable-blink-features=AutomationControlled", "--no-sandbox", "--disable-dev-shm-usage"],
      });
      contexto.on("close", () => {
        contexto = null;
        pagina = null;
      });
      pagina = contexto.pages()[0] || (await contexto.newPage());
      return pagina;
    })();
    try {
      return await abriendo;
    } finally {
      abriendo = null;
    }
  }

  async function cerrar() {
    clearTimeout(temporizador);
    const c = contexto;
    contexto = null;
    pagina = null;
    if (c) await c.close().catch(() => {});
  }

  async function sesionIniciada() {
    if (!contexto) {
      // Sin abrir el navegador: mirar si el perfil guarda ya la cookie de sesión no es posible
      // sin abrirlo, así que se informa de lo último que se supo.
      return leerUltimaSesion();
    }
    const cookies = await contexto.cookies(linkedinUrl).catch(() => []);
    const si = cookies.some((c) => c.name === "li_at" && c.value);
    guardarUltimaSesion(si);
    return si;
  }
  const ficheroSesion = path.join(dataDir, "linkedin-sesion.json");
  function leerUltimaSesion() {
    try {
      return JSON.parse(fs.readFileSync(ficheroSesion, "utf8")).conectado === true;
    } catch {
      return false;
    }
  }
  function guardarUltimaSesion(si) {
    try {
      fs.writeFileSync(ficheroSesion, JSON.stringify({ conectado: si, fecha: new Date().toISOString() }));
    } catch {}
  }

  // ---------- Ventana en directo (para entrar en LinkedIn o arreglar algo a mano) ----------
  async function irA(url) {
    const p = await abrirNavegador();
    await p.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 }).catch(() => {});
    return p;
  }

  async function captura() {
    const p = await abrirNavegador();
    return p.screenshot({ type: "jpeg", quality: 65, timeout: 15000 });
  }

  async function accion(a) {
    const p = await abrirNavegador();
    if (a.tipo === "clic") {
      const x = Math.max(0, Math.min(ANCHO, Number(a.x))), y = Math.max(0, Math.min(ALTO, Number(a.y)));
      await p.mouse.click(x, y);
    } else if (a.tipo === "texto") {
      await p.keyboard.insertText(String(a.texto || "").slice(0, 5000));
    } else if (a.tipo === "tecla") {
      const permitidas = ["Enter", "Backspace", "Delete", "Tab", "Escape", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown", "Shift+Tab"];
      if (!permitidas.includes(a.tecla)) throw new Error("Tecla no permitida.");
      await p.keyboard.press(a.tecla);
    } else if (a.tipo === "rueda") {
      await p.mouse.wheel(0, Math.max(-2000, Math.min(2000, Number(a.dy) || 0)));
    } else if (a.tipo === "atras") {
      await p.goBack({ timeout: 15000 }).catch(() => {});
    } else {
      throw new Error("Acción desconocida.");
    }
    await pausa(150);
  }

  async function estado() {
    return {
      abierto: Boolean(pagina && !pagina.isClosed()),
      url: pagina && !pagina.isClosed() ? pagina.url() : "",
      conectado: await sesionIniciada(),
      trabajo: trabajo && { ...trabajo, captura: undefined, hayCaptura: Boolean(trabajo.captura) },
    };
  }

  // ---------- Piezas del editor de artículos ----------
  const evaluar = (p, cuerpo) => p.evaluate(`(async () => { ${PROFUNDO} ${cuerpo} })()`);

  // Busca un campo del editor por su placeholder o etiqueta, lo marca y le da el foco.
  function marcarCampo(p, tipo) {
    return evaluar(p, `
      const etiqueta = (e) => [e.getAttribute("placeholder"), e.getAttribute("aria-label"), e.getAttribute("data-placeholder"), e.id, e.className]
        .filter((x) => typeof x === "string" && x).join(" ");
      __todos("[data-flow-robot=${tipo}]").forEach((e) => e.removeAttribute("data-flow-robot"));
      const campos = __todos("textarea, input[type=text], input:not([type]), [contenteditable=true], [contenteditable=''], [contenteditable=plaintext-only], [role=textbox]")
        .filter((e) => __visible(e) && e.getBoundingClientRect().height > 10 && !e.closest("header, nav, [role=search], [role=banner]"));
      let el;
      if (${JSON.stringify(tipo)} === "titulo") {
        el = campos.find((e) => /t[ií]tulo|title|headline/i.test(etiqueta(e)));
      } else {
        const editables = campos.filter((e) => e.isContentEditable && !/t[ií]tulo|title|headline/i.test(etiqueta(e)));
        el = editables.find((e) => /escrib|write|contenido|content|cuerpo|body|ql-editor|editor/i.test(etiqueta(e)))
          || editables.sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0];
      }
      if (!el) return false;
      el.setAttribute("data-flow-robot", ${JSON.stringify(tipo)});
      el.scrollIntoView({ block: "center" });
      el.focus();
      return true;`);
  }

  // Pulsa el botón visible cuyo texto encaja con el patrón (el del diálogo abierto si lo hay).
  function pulsarTexto(p, patron, soloDialogo = false) {
    return evaluar(p, `
      const re = new RegExp(${JSON.stringify(patron)}, "i");
      const d = __todos("[role=dialog], [aria-modal=true], dialog[open]").filter(__visible).pop();
      if (${soloDialogo} && !d) return false;
      const candidatos = __todos("button, [role=button], a").filter((e) => __visible(e) && !e.disabled && re.test(__texto(e)));
      const b = (d && candidatos.find((e) => d.contains(e))) || (${soloDialogo} ? null : candidatos[0]);
      if (!b) return false;
      b.click();
      return true;`).catch(() => false);
  }

  async function escribirTitulo(p, titulo) {
    for (let i = 0; i < 30; i += 1) {
      if (await marcarCampo(p, "titulo")) break;
      if (i === 29) throw new Error("no encuentro el campo del título en el editor de artículos");
      await pausa(1000);
    }
    await p.keyboard.insertText(titulo);
    await pausa(600, 1000);
    const puesto = await evaluar(p, `const e = ${MARCADO("titulo")}; return e ? (e.value ?? e.innerText ?? "").trim().length : 0;`).catch(() => 0);
    if (puesto < Math.min(titulo.length, 20) * 0.6) throw new Error("el título no entró en su campo");
  }

  // Pega el cuerpo como lo pegarías tú (con formato) y comprueba que ha entrado.
  async function escribirCuerpo(p, texto, html) {
    let marcado = false;
    for (let i = 0; i < 10 && !marcado; i += 1) {
      marcado = await marcarCampo(p, "cuerpo");
      if (!marcado) await pausa(1000);
    }
    if (!marcado) throw new Error("no encuentro el cuerpo del artículo en el editor");
    const largo = () => evaluar(p, `return (${MARCADO("cuerpo")}?.innerText || "").trim().length`).catch(() => 0);
    const objetivo = Math.min(texto.length, 200) * 0.6;
    const intentos = [
      `const el = ${MARCADO("cuerpo")};
       const Vista = el.ownerDocument.defaultView || window;
       const dt = new Vista.DataTransfer();
       dt.setData("text/plain", ${JSON.stringify(texto)});
       dt.setData("text/html", ${JSON.stringify(html)});
       el.focus();
       el.dispatchEvent(new Vista.ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
       return true;`,
      `const el = ${MARCADO("cuerpo")}; el.focus(); return el.ownerDocument.execCommand("insertHTML", false, ${JSON.stringify(html)});`,
    ];
    for (const js of intentos) {
      await evaluar(p, js).catch(() => {});
      await pausa(1500);
      if ((await largo()) >= objetivo) return;
    }
    // Último recurso: escribirlo como texto, párrafo a párrafo.
    await marcarCampo(p, "cuerpo");
    const parrafos = texto.split(/\n+/).filter((x) => x.trim());
    for (const [i, parrafo] of parrafos.entries()) {
      await p.keyboard.insertText(parrafo);
      if (i < parrafos.length - 1) await p.keyboard.press("Enter");
    }
    await pausa(1500);
    if ((await largo()) < objetivo) throw new Error("el texto no entró en el editor");
  }

  // Mete la portada (ya a 1920 × 1080) en el selector de archivos del editor.
  async function ponerPortada(p, archivo) {
    const patron = "subir desde (el )?ordenador|upload from computer|a[ñn]adir (una )?(imagen|portada|foto)|add (a )?(cover|image|photo)|cover image|imagen de portada|subir (una )?(imagen|foto)|upload (an )?image";
    const elegido = p.waitForEvent("filechooser", { timeout: 10000 }).catch(() => null);
    const pulsado = await pulsarTexto(p, patron);
    let subida = false;
    if (pulsado) {
      const fc = await elegido;
      if (fc) {
        await fc.setFiles(archivo);
        subida = true;
      }
    }
    if (!subida) {
      // Sin diálogo: buscar el input de archivo de imágenes.
      const entrada = p.locator("input[type=file]").first();
      if ((await entrada.count()) > 0) {
        await entrada.setInputFiles(archivo);
        subida = true;
      }
    }
    if (!subida) throw new Error("no encuentro dónde subir la portada");
    await pausa(4000, 6000);
    // LinkedIn abre su editor de imagen (recorte, texto alternativo): se acepta tal cual, hasta dos pasos.
    for (let i = 0; i < 2; i += 1) {
      const ok = await pulsarTexto(p, "^(siguiente|next|listo|hecho|done|aplicar|apply|guardar|save)$", true);
      if (!ok) break;
      await pausa(2000, 3000);
    }
  }

  async function urlDelArticulo(p) {
    return evaluar(p, `
      if (location.href.includes("/pulse/")) return location.href.split("?")[0];
      const a = __todos("a[href*='/pulse/']").find(__visible);
      return a ? a.href.split("?")[0] : "";`).catch(() => "");
  }

  async function diagnostico(p) {
    return evaluar(p, `
      const botones = __todos("button, [role=button]").filter(__visible).map(__texto).filter(Boolean).slice(0, 30);
      const campos = __todos("textarea, input, [contenteditable=true], [contenteditable=''], [role=textbox]").filter(__visible)
        .map((e) => [e.tagName.toLowerCase(), e.getAttribute("placeholder") || e.getAttribute("aria-label") || e.getAttribute("data-placeholder") || ""].join(" ")).slice(0, 15);
      return { url: location.href, botones, campos };`).catch(() => null);
  }

  function actualizar(cambios) {
    Object.assign(trabajo, cambios, { actualizado: new Date().toISOString() });
  }

  // ---------- Paso 1: dejarlo todo listo, sin publicar ----------
  // a = { id, titulo, texto (plano), html, portada (ruta de fichero o null), hashtags [] }
  async function preparar(a) {
    if (trabajo && ["preparando", "publicando"].includes(trabajo.estado)) throw new Error("El robot ya está con otro artículo. Espera a que acabe.");
    trabajo = { articuloId: a.id, titulo: a.titulo, revisar: !a.alPublicar, estado: "preparando", paso: "abrir LinkedIn", error: "", url: "", captura: null, diagnostico: null };
    actualizar({});
    (async () => {
      let p = null;
      try {
        p = await abrirNavegador();
        await p.goto(`${linkedinUrl}/article/new/`, { waitUntil: "domcontentloaded", timeout: 45000 });
        await pausa(3000, 5000);
        if (fueraDeSesion(p.url()) || (await p.locator("input#username, input[name='session_key']").count()) > 0) {
          guardarUltimaSesion(false);
          throw new Error("LinkedIn pide entrar otra vez. Pulsa «Entrar en LinkedIn» y vuelve a intentarlo");
        }
        guardarUltimaSesion(true);
        // A veces pregunta antes como quién escribes (tú o una página): seguir como persona.
        if (await pulsarTexto(p, "^(siguiente|next|continuar|continue|empezar a escribir|start writing)$", true)) await pausa(2000, 3000);
        actualizar({ paso: "escribir el título" });
        await escribirTitulo(p, a.titulo);
        actualizar({ paso: "pegar el texto" });
        await escribirCuerpo(p, a.texto, a.html);
        if (a.portada) {
          actualizar({ paso: "subir la portada" });
          await ponerPortada(p, a.portada);
        }
        await pausa(3000, 4000); // que LinkedIn guarde el borrador
        actualizar({ paso: "abrir el diálogo de publicar" });
        if (await pulsarTexto(p, "^(siguiente|next)$")) await pausa(3000, 5000);
        if (a.hashtags?.length) {
          actualizar({ paso: "poner los hashtags" });
          // En el diálogo de publicar hay un texto de presentación: ahí van los hashtags.
          const hay = await evaluar(p, `
            const d = __todos("[role=dialog], [aria-modal=true], dialog[open]").filter(__visible).pop();
            const c = d && __todos("textarea, [contenteditable=true], [contenteditable=''], [role=textbox]").find((e) => d.contains(e) && __visible(e));
            if (!c) return false;
            c.setAttribute("data-flow-robot", "presentacion");
            c.focus();
            return true;`).catch(() => false);
          if (hay) {
            await p.keyboard.press("End").catch(() => {});
            await p.keyboard.insertText(" " + a.hashtags.map((h) => "#" + h).join(" "));
            await pausa(800);
          }
        }
        actualizar({ paso: "buscar el botón Publicar" });
        const botones = await evaluar(p, `
          const d = __todos("[role=dialog], [aria-modal=true], dialog[open]").filter(__visible).pop();
          return __todos("button").filter((e) => (!d || d.contains(e)) && /^(publicar|publish)$/i.test(__texto(e)) && !e.disabled && __visible(e)).length;`);
        if (botones !== 1) throw new Error("no encuentro el botón Publicar");
        actualizar({ estado: "listo", paso: "esperando tu confirmación", captura: await p.screenshot({ type: "jpeg", quality: 70 }) });
        // Publicar del tirón (lo normal): sin parar a revisar.
        if (a.alPublicar) await confirmar(a.alPublicar).catch(() => {});
      } catch (e) {
        actualizar({
          estado: "error",
          error: `${trabajo.paso}: ${e.message}`,
          captura: p ? await p.screenshot({ type: "jpeg", quality: 70 }).catch(() => null) : null,
          diagnostico: p ? await diagnostico(p) : null,
        });
      }
    })();
    return { ...trabajo, captura: undefined };
  }

  // ---------- Paso 2: publicar (solo tras tu confirmación) ----------
  async function confirmar(alPublicar) {
    if (!trabajo || trabajo.estado !== "listo") throw new Error("No hay ningún artículo listo para publicar.");
    const p = await abrirNavegador();
    actualizar({ estado: "publicando", paso: "pulsar Publicar" });
    try {
      const pulsado = await evaluar(p, `
        const d = __todos("[role=dialog], [aria-modal=true], dialog[open]").filter(__visible).pop();
        const bs = __todos("button").filter((e) => (!d || d.contains(e)) && /^(publicar|publish)$/i.test(__texto(e)) && !e.disabled && __visible(e));
        if (bs.length !== 1) return false;
        bs[0].click();
        return true;`);
      if (!pulsado) throw new Error("el botón Publicar ya no está; no se ha publicado");
      actualizar({ paso: "esperar a que LinkedIn confirme" });
      for (let i = 0; i < 40; i += 1) {
        await pausa(1500);
        const url = await urlDelArticulo(p);
        const confirmado = url || (await evaluar(p, `return /(art[ií]culo|article).{0,40}(publicad|published)|se ha publicado|has been published/i.test(document.body.innerText || "")`).catch(() => false));
        if (confirmado) {
          actualizar({ estado: "publicado", paso: "publicado", url: url || "", captura: await p.screenshot({ type: "jpeg", quality: 70 }).catch(() => null) });
          await alPublicar?.(trabajo);
          return { ...trabajo, captura: undefined };
        }
      }
      throw new Error("LinkedIn no confirmó la publicación. Míralo en la ventana en directo o en tus artículos de LinkedIn antes de repetir");
    } catch (e) {
      actualizar({ estado: "error", error: `${trabajo.paso}: ${e.message}`, captura: await p.screenshot({ type: "jpeg", quality: 70 }).catch(() => null), diagnostico: await diagnostico(p) });
      throw e;
    }
  }

  function olvidarTrabajo() {
    if (trabajo && ["preparando", "publicando"].includes(trabajo.estado)) throw new Error("El robot está trabajando; espera a que acabe.");
    trabajo = null;
  }

  return {
    estado,
    irA: (url) => irA(url || `${linkedinUrl}/login`),
    captura,
    capturaTrabajo: () => trabajo?.captura || null,
    accion,
    cerrar,
    preparar,
    confirmar,
    olvidarTrabajo,
    tamano: { ancho: ANCHO, alto: ALTO },
  };
}
