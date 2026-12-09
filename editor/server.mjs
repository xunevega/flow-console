// Flow sencillo: una clave para entrar y un editor de artículos de LinkedIn.
// Sin base de datos: los artículos se guardan en un JSON y las imágenes en una carpeta,
// ambos dentro de DATA_DIR (en Railway, un volumen montado en /data).
import express from "express";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crearLinkedin } from "./linkedin.mjs";

const aqui = path.dirname(fileURLToPath(import.meta.url));

export function crearApp({ clave, dataDir, linkedin: confLinkedin = {} }) {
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

  const linkedin = crearLinkedin({ ...confLinkedin, dataDir, secreto });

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

  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Referrer-Policy", "same-origin");
    next();
  });

  app.get("/salud", (req, res) => res.json({ ok: true }));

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

  app.post("/api/salir", (req, res) => {
    res.clearCookie("flow_sesion", { path: "/" });
    res.json({ ok: true });
  });

  // Las imágenes son públicas con un nombre imposible de adivinar, para poder pegarlas o enlazarlas.
  app.use("/imagenes", express.static(dirImagenes, { maxAge: "365d", immutable: true, index: false }));
  app.use(express.static(path.join(aqui, "public"), { index: "index.html" }));

  // Conectar LinkedIn (una vez; la conexión dura unos dos meses y se renueva sola si LinkedIn lo permite).
  app.get("/oauth/linkedin/start", async (req, res) => {
    if (!sesionValida(req)) return res.redirect("/");
    if (!(await linkedin.estado()).configurada) return res.status(503).send("Faltan LINKEDIN_CLIENT_ID y LINKEDIN_CLIENT_SECRET en el servidor.");
    res.redirect(linkedin.urlConectar(req));
  });
  app.get("/oauth/linkedin/callback", async (req, res) => {
    try {
      await linkedin.completarConexion(req);
      res.redirect("/?linkedin=conectado");
    } catch (e) {
      res.redirect("/?linkedin_error=" + encodeURIComponent(e.message));
    }
  });

  // Todo lo que sigue necesita haber entrado con la clave.
  app.use("/api", (req, res, next) => {
    if (!sesionValida(req)) return res.status(401).json({ error: "Hay que entrar con la clave." });
    next();
  });

  app.get("/api/yo", (req, res) => res.json({ ok: true }));

  app.get("/api/articulos", async (req, res) => {
    const lista = await leerArticulos();
    res.json(
      lista
        .map(({ id, titulo, actualizado }) => ({ id, titulo, actualizado }))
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

  app.get("/api/linkedin", async (req, res) => res.json(await linkedin.estado()));
  app.post("/api/linkedin/desconectar", async (req, res) => {
    await linkedin.desconectar();
    res.json({ ok: true });
  });

  // Publica el artículo como post: el texto que manda el navegador y la portada como imagen.
  // Si ya se publicó, pide confirmación explícita (otraVez) para no duplicarlo por error.
  app.post("/api/articulos/:id/publicar", express.json({ limit: "200kb" }), async (req, res, next) => {
    try {
      const a = (await leerArticulos()).find((x) => x.id === req.params.id);
      if (!a) return res.status(404).json({ error: "No existe ese artículo." });
      if (a.publicado && !req.body?.otraVez) return res.status(409).json({ error: "Este artículo ya se publicó.", publicado: a.publicado });
      const imagen = req.body?.conPortada !== false && a.portada ? path.join(dirImagenes, path.basename(a.portada)) : null;
      let r;
      try {
        r = await linkedin.publicar({ texto: req.body?.texto, imagen });
      } catch (e) {
        console.error("Publicar en LinkedIn:", e);
        const msg = e.message === "fetch failed" || e.name === "TimeoutError"
          ? "No se ha podido contactar con LinkedIn. Prueba otra vez en un rato."
          : e.message;
        return res.status(502).json({ error: msg });
      }
      const publicado = { url: r.url, urn: r.urn, fecha: new Date().toISOString() };
      await enSerie(async () => {
        const lista = await leerArticulos();
        const b = lista.find((x) => x.id === req.params.id);
        if (b) {
          b.publicado = publicado;
          await escribirArticulos(lista);
        }
      });
      res.json({ ok: true, publicado });
    } catch (e) {
      next(e);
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
    linkedin: {
      clientId: process.env.LINKEDIN_CLIENT_ID,
      clientSecret: process.env.LINKEDIN_CLIENT_SECRET,
      redirectUri: process.env.LINKEDIN_REDIRECT_URI,
      apiVersion: process.env.LINKEDIN_API_VERSION,
    },
  });
  const puerto = Number(process.env.PORT) || 3000;
  app.listen(puerto, () => console.log(`Flow editor en http://localhost:${puerto} (datos en ${dataDir})`));
}
