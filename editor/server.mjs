// Flow sencillo: una clave para entrar y un editor de artículos de LinkedIn.
// Sin base de datos: los artículos se guardan en un JSON y las imágenes en una carpeta,
// ambos dentro de DATA_DIR (en Railway, un volumen montado en /data).
import express from "express";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crearRobot } from "./robot.mjs";
import { crearAgenda } from "./agenda/rutas.mjs";
import { crearRedes } from "./redes/rutas.mjs";
import { crearN8n, RUTA_N8N } from "./n8n.mjs";
import { crearEstadisticas } from "./estadisticas/rutas.mjs";
import { crearRepublicar, REDES_REPUBLICAR } from "./republicar.mjs";
import { crearBoletin } from "./boletin/rutas.mjs";

const aqui = path.dirname(fileURLToPath(import.meta.url));

export function crearApp({ clave, dataDir, robot: confRobot = {}, agenda: confAgenda = {}, entorno = {}, fetchImpl }) {
  if (!clave) throw new Error("Falta la variable CLAVE (la contraseña para entrar).");
  const dirImagenes = path.join(dataDir, "imagenes");
  const ficheroArticulos = path.join(dataDir, "articulos.json");
  mkdirSync(dirImagenes, { recursive: true });

  // La firma de la sesión depende de la clave: si cambias la clave, se cierran todas las sesiones.
  const secreto = crypto.createHash("sha256").update("flow-sesion:" + clave).digest();
  const DURACION = 30 * 24 * 3600 * 1000; // 30 días
  const firmar = (t) => crypto.createHmac("sha256", secreto).update(String(t)).digest("base64url");
  const iguales = (a, b) => {
    const ha = crypto.createHash("sha256").update(String(a)).digest();
    const hb = crypto.createHash("sha256").update(String(b)).digest();
    return crypto.timingSafeEqual(ha, hb);
  };
  const sesionValida = (req) => {
    const valor = leerCookies(req).flow_sesion || "";
    const [t, firma] = valor.split(".");
    if (!t || !firma || !iguales(firma, firmar(t))) return false;
    return Date.now() - Number(t) < DURACION;
  };

  const robot = crearRobot({ dataDir, ...confRobot });
  const redes = crearRedes({ dataDir, dirImagenes, secreto, entorno, ...(fetchImpl ? { fetchImpl } : {}) });

  // Escrituras en serie para que dos guardados seguidos no se pisen.
  let cola = Promise.resolve();
  const enSerie = (fn) => (cola = cola.then(fn, fn));
  async function leerArticulos() {
    try {
      return JSON.parse(await fs.readFile(ficheroArticulos, "utf8"));
    } catch (e) {
      if (e.code === "ENOENT") return [];
      throw e;
    }
  }
  async function escribirArticulos(lista) {
    const tmp = ficheroArticulos + ".tmp";
    await fs.writeFile(tmp, JSON.stringify(lista, null, 1));
    await fs.rename(tmp, ficheroArticulos);
  }
  const cambiarArticulo = (id, fn) =>
    enSerie(async () => {
      const lista = await leerArticulos();
      const a = lista.find((x) => x.id === id);
      if (!a) return;
      fn(a);
      await escribirArticulos(lista);
    });

  // Al publicar en LinkedIn, el resto de sitios (vía el flujo de n8n «Republicar artículo»).
  const republicar = crearRepublicar({ dataDir, redes, leerArticulos, cambiarArticulo, secreto, entorno, ...(fetchImpl ? { fetchImpl } : {}) });

  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Referrer-Policy", "same-origin");
    next();
  });

  app.get("/salud", (req, res) => res.json({ ok: true }));

  // ---------- n8n dentro de Flow (tercera pantalla) ----------
  // Va antes de cualquier lector de cuerpos: las peticiones pasan a n8n tal cual.
  const n8n = crearN8n({ destino: entorno.N8N_INTERNO, sesionValida });
  app.locals.n8n = n8n;
  app.use(RUTA_N8N, n8n.middleware);
  app.use(n8n.raiz); // /assets/* y /static/* de la pantalla de n8n
  app.get("/n8n", (req, res) => res.sendFile(path.join(aqui, "public", "n8n.html")));

  // Intentos fallidos por IP: tras 5 seguidos, 1 minuto de espera.
  const fallos = new Map();
  app.post("/api/entrar", express.json({ limit: "10kb" }), (req, res) => {
    const ip = req.ip;
    const f = fallos.get(ip);
    if (f && f.n >= 5 && Date.now() - f.t < 60_000) {
      return res.status(429).json({ error: "Demasiados intentos. Espera un minuto." });
    }
    if (!iguales(req.body?.clave ?? "", clave)) {
      fallos.set(ip, { n: (f && Date.now() - f.t < 60_000 ? f.n : 0) + 1, t: Date.now() });
      return res.status(401).json({ error: "Clave incorrecta." });
    }
    fallos.delete(ip);
    const t = Date.now();
    res.cookie("flow_sesion", `${t}.${firmar(t)}`, {
      httpOnly: true,
      sameSite: "lax",
      secure: req.secure,
      maxAge: DURACION,
      path: "/",
    });
    res.json({ ok: true });
  });

  // El robot de Instagram del Mac recoge aquí cada publicación (con su clave, sin sesión de Flow)
  // y descarga la foto o el vídeo exactos de /media/publications.
  app.use("/api/internal/publication-jobs", redes.robotInstagram.api);
  app.use("/media/publications", redes.robotInstagram.medios);

  // n8n llama aquí con su token (sin sesión de Flow): crear y publicar la pieza de una red.
  app.use("/api/republicar", republicar.paraN8n);

  app.post("/api/salir", (req, res) => {
    res.clearCookie("flow_sesion", { path: "/" });
    res.json({ ok: true });
  });

  // Las imágenes son públicas con un nombre imposible de adivinar, para poder pegarlas o enlazarlas.
  app.use("/imagenes", express.static(dirImagenes, { maxAge: "365d", immutable: true, index: false }));
  // Los vídeos también son públicos con nombre imposible de adivinar (Instagram los descarga de aquí).
  app.use("/videos", express.static(redes.dirVideos, { maxAge: "365d", immutable: true, index: false }));
  redes.montarOauth(app, sesionValida);
  // Cada app de Flow en su pantalla: el editor en /, la agenda en /agenda.
  app.get("/agenda", (req, res) => res.sendFile(path.join(aqui, "public", "agenda.html")));
  app.get("/estadisticas", (req, res) => res.sendFile(path.join(aqui, "public", "estadisticas.html")));
  app.get("/newsletter", (req, res) => res.sendFile(path.join(aqui, "public", "newsletter.html")));
  app.use(express.static(path.join(aqui, "public"), { index: "index.html" }));

  // Todo lo que sigue necesita haber entrado con la clave.
  app.use("/api", (req, res, next) => {
    if (!sesionValida(req)) return res.status(401).json({ error: "Hay que entrar con la clave." });
    next();
  });

  app.get("/api/yo", (req, res) => res.json({ ok: true }));

  // ---------- Instagram, Pinterest y YouTube ----------
  app.use("/api/redes", redes.router);

  // ---------- Agenda de acciones (segunda app de Flow) ----------
  const agenda = crearAgenda({ dataDir, ...confAgenda });
  app.locals.agenda = agenda;
  app.use("/api/agenda", agenda.router);

  // ---------- Republicar en el resto de sitios ----------
  app.locals.republicar = republicar;
  app.locals.robotInstagram = redes.robotInstagram;
  app.use("/api/republicar", republicar.router);

  // ---------- Newsletter mensual (borrador en Brevo con todo lo publicado en el mes) ----------
  const boletin = crearBoletin({ dataDir, redes, leerArticulos, entorno, ...(fetchImpl ? { fetchImpl } : {}) });
  app.locals.boletin = boletin;
  app.use("/api/boletin", boletin.router);

  // ---------- Estadísticas (cuarta pantalla) ----------
  const estadisticas = crearEstadisticas({ dataDir, redes, leerArticulos, agenda, entorno, ...(fetchImpl ? { fetchImpl } : {}) });
  app.locals.estadisticas = estadisticas;
  app.use("/api/estadisticas", estadisticas.router);

  app.get("/api/articulos", async (req, res) => {
    const lista = await leerArticulos();
    res.json(
      lista
        .map(({ id, titulo, actualizado, portada, publicado, cuerpo }) => ({
          id, titulo, actualizado, imagen: portada || "", publicado: publicado || null,
          vacio: !titulo?.trim() && !textoPlano(cuerpo || "") && !portada,
        }))
        .sort((a, b) => b.actualizado.localeCompare(a.actualizado)),
    );
  });

  app.post("/api/articulos", (req, res, next) =>
    enSerie(async () => {
      const lista = await leerArticulos();
      const ahora = new Date().toISOString();
      const nuevo = { id: crypto.randomUUID(), titulo: "", cuerpo: "", hashtags: [], portada: "", creado: ahora, actualizado: ahora };
      lista.push(nuevo);
      await escribirArticulos(lista);
      res.status(201).json(nuevo);
    }).catch(next),
  );

  app.get("/api/articulos/:id", async (req, res) => {
    const a = (await leerArticulos()).find((x) => x.id === req.params.id);
    if (!a) return res.status(404).json({ error: "No existe ese artículo." });
    res.json(a);
  });

  app.put("/api/articulos/:id", express.json({ limit: "2mb" }), (req, res, next) =>
    enSerie(async () => {
      const lista = await leerArticulos();
      const a = lista.find((x) => x.id === req.params.id);
      if (!a) return res.status(404).json({ error: "No existe ese artículo." });
      const b = req.body || {};
      if (typeof b.titulo === "string") a.titulo = b.titulo.slice(0, 500);
      if (typeof b.cuerpo === "string") a.cuerpo = b.cuerpo;
      if (Array.isArray(b.hashtags)) a.hashtags = b.hashtags.filter((h) => typeof h === "string").slice(0, 30);
      if (typeof b.portada === "string" && (b.portada === "" || b.portada.startsWith("/imagenes/"))) a.portada = b.portada;
      if (typeof b.video === "string" && (b.video === "" || b.video.startsWith("/videos/"))) a.video = b.video;
      if (Array.isArray(b.republicarEn)) a.republicarEn = REDES_REPUBLICAR.filter((r) => b.republicarEn.includes(r));
      a.actualizado = new Date().toISOString();
      await escribirArticulos(lista);
      res.json({ ok: true, actualizado: a.actualizado });
    }).catch(next),
  );

  app.delete("/api/articulos/:id", (req, res, next) =>
    enSerie(async () => {
      const lista = await leerArticulos();
      const resto = lista.filter((x) => x.id !== req.params.id);
      await escribirArticulos(resto);
      res.json({ ok: true });
    }).catch(next),
  );

  // ---------- Robot de LinkedIn ----------
  let origenVisto = "";
  const alPublicar = (t) =>
    enSerie(async () => {
      const lista = await leerArticulos();
      const a = lista.find((x) => x.id === t.articuloId);
      if (a) {
        a.publicado = { url: t.url, fecha: new Date().toISOString() };
        await escribirArticulos(lista);
      }
      return Boolean(a);
    }).then((hay) => {
      if (hay) republicar.lanzar(t.articuloId, { origen: origenVisto }).catch((e) => console.error("[republicar]", e.message));
    });
  const responderError = (res, e, status = 400) => res.status(status).json({ error: e.message });

  app.get("/api/robot", async (req, res) => res.json(await robot.estado()));

  // Ventana en directo: abrir LinkedIn, ver la pantalla, hacer clic y escribir.
  app.post("/api/robot/abrir", async (req, res) => {
    try {
      await robot.irA();
      res.json(await robot.estado());
    } catch (e) {
      console.error(e);
      responderError(res, new Error("No se ha podido abrir el navegador del servidor: " + e.message), 500);
    }
  });
  app.get("/api/robot/pantalla", async (req, res) => {
    try {
      res.set("Cache-Control", "no-store").type("image/jpeg").send(await robot.captura());
    } catch (e) {
      responderError(res, e, 500);
    }
  });
  app.post("/api/robot/accion", express.json({ limit: "20kb" }), async (req, res) => {
    try {
      await robot.accion(req.body || {});
      res.json({ ok: true });
    } catch (e) {
      responderError(res, e);
    }
  });
  app.post("/api/robot/cerrar", async (req, res) => {
    await robot.cerrar();
    res.json(await robot.estado());
  });

  // Publicar: 1) preparar (lo deja todo listo en LinkedIn), 2) confirmar (pulsa Publicar).
  app.post("/api/articulos/:id/linkedin", express.json({ limit: "10kb" }), async (req, res) => {
    try {
      const a = (await leerArticulos()).find((x) => x.id === req.params.id);
      if (!a) return res.status(404).json({ error: "No existe ese artículo." });
      if (!a.titulo?.trim()) return responderError(res, new Error("Ponle un título antes de publicar."));
      if (!textoPlano(a.cuerpo)) return responderError(res, new Error("El artículo no tiene texto."));
      if (a.publicado && !req.body?.otraVez) return res.status(409).json({ error: "Este artículo ya se publicó.", publicado: a.publicado });
      const origen = `${req.protocol}://${req.get("host")}`;
      origenVisto = origen;
      const trabajo = await robot.preparar({
        id: a.id,
        titulo: a.titulo.trim(),
        texto: textoPlano(a.cuerpo),
        html: a.cuerpo.replace(/src="\/imagenes\//g, `src="${origen}/imagenes/`),
        portada: a.portada ? path.join(dirImagenes, path.basename(a.portada)) : null,
        hashtags: a.hashtags || [],
        alPublicar: req.body?.revisar ? null : alPublicar,
      });
      res.json(trabajo);
    } catch (e) {
      responderError(res, e);
    }
  });
  app.get("/api/robot/trabajo/captura", (req, res) => {
    const c = robot.capturaTrabajo();
    if (!c) return res.status(404).end();
    res.set("Cache-Control", "no-store").type("image/jpeg").send(c);
  });
  app.post("/api/robot/trabajo/publicar", async (req, res) => {
    try {
      res.json(await robot.confirmar(alPublicar));
    } catch (e) {
      responderError(res, e);
    }
  });
  app.post("/api/robot/trabajo/olvidar", (req, res) => {
    try {
      robot.olvidarTrabajo();
      res.json({ ok: true });
    } catch (e) {
      responderError(res, e);
    }
  });

  const TIPOS = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
  app.post("/api/imagenes", express.raw({ type: Object.keys(TIPOS), limit: "15mb" }), async (req, res, next) => {
    try {
      const ext = TIPOS[req.get("content-type")];
      if (!ext || !Buffer.isBuffer(req.body) || !req.body.length) {
        return res.status(400).json({ error: "Sube una imagen JPG, PNG, WebP o GIF." });
      }
      const nombre = `${crypto.randomBytes(16).toString("hex")}.${ext}`;
      await fs.writeFile(path.join(dirImagenes, nombre), req.body);
      res.status(201).json({ url: `/imagenes/${nombre}` });
    } catch (e) {
      next(e);
    }
  });

  app.use((err, req, res, next) => {
    if (err.type === "entity.too.large") return res.status(413).json({ error: "El archivo es demasiado grande." });
    console.error(err);
    res.status(500).json({ error: "Algo ha fallado en el servidor." });
  });

  return app;
}

// Texto plano del artículo (para comprobar que el texto entró entero en LinkedIn).
export function textoPlano(html) {
  return String(html || "")
    .replace(/<(br|hr)\s*\/?>/gi, "\n")
    .replace(/<\/(p|h2|h3|li|blockquote)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

function leerCookies(req) {
  const out = {};
  for (const parte of (req.headers.cookie || "").split(";")) {
    const i = parte.indexOf("=");
    if (i > 0) out[parte.slice(0, i).trim()] = decodeURIComponent(parte.slice(i + 1).trim());
  }
  return out;
}

// Arranque directo (node server.mjs)
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dataDir = process.env.DATA_DIR || (existsSync("/data") ? "/data" : path.join(aqui, "datos"));
  const app = crearApp({
    clave: process.env.CLAVE,
    dataDir,
    robot: {
      linkedinUrl: process.env.ROBOT_LINKEDIN_URL || undefined, // solo para pruebas
      ejecutable: process.env.ROBOT_CHROMIUM || undefined,
    },
    entorno: process.env,
  });
  const puerto = Number(process.env.PORT) || 3000;
  const servidor = app.listen(puerto, () => console.log(`Flow en http://localhost:${puerto} (datos en ${dataDir})`));
  servidor.requestTimeout = 0; // subir un vídeo grande puede tardar más de los 5 minutos por defecto
  servidor.on("upgrade", (req, socket, head) => {
    if (!app.locals.n8n.upgrade(req, socket, head)) socket.destroy();
  });
  app.locals.agenda.arrancarReloj();
  app.locals.estadisticas.arrancarFotos();
  app.locals.boletin.arrancarReloj();
  setTimeout(() => app.locals.republicar.asegurarFlujo(), 20_000); // n8n puede tardar en arrancar
  setTimeout(() => app.locals.robotInstagram?.asegurarFlujo()
    .then((r) => console.log(`[instagram] flujo de n8n «Publicar en Instagram»: ${r.ok ? (r.creado ? "creado y activado" : "al día y activo") : r.motivo}`))
    .catch((e) => console.log(`[instagram] flujo de n8n sin comprobar: ${e.message}`)), 25_000);
  if (!process.env.N8N_URL) console.log("[agenda] Sin N8N_URL: los flujos con webhook relativo fallarán y quedarán en el registro.");
}
