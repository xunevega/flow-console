// Instagram, Pinterest y YouTube: cada red tiene sus publicaciones, su editor y su forma de publicar.
// Los datos van en DATA_DIR/publicaciones.json; los vídeos en DATA_DIR/videos (públicos, con nombre
// imposible de adivinar, porque Instagram los tiene que poder descargar).
import express from "express";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { crearInstagram } from "./instagram.mjs";
import { crearRobotInstagram } from "./instagram-robot.mjs";
import { crearPinterest } from "./pinterest.mjs";
import { crearYoutube } from "./youtube.mjs";
import { crearBlog } from "./blog.mjs";

export const REDES = ["instagram", "pinterest", "youtube", "blog"];
const VIDEOS = { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "video/x-m4v": "m4v" };
const MAX_VIDEO = 4 * 1024 * 1024 * 1024; // 4 GB

export function crearRedes({ dataDir, dirImagenes, secreto, entorno = {}, fetchImpl = fetch }) {
  const dirVideos = path.join(dataDir, "videos");
  fs.mkdirSync(dirVideos, { recursive: true });
  const fichero = path.join(dataDir, "publicaciones.json");

  const redes = {
    instagram: crearInstagram({ dataDir, tokenVariable: entorno.INSTAGRAM_ACCESS_TOKEN, fetchImpl }),
    pinterest: crearPinterest({
      dataDir,
      appId: entorno.PINTEREST_APP_ID,
      appSecret: entorno.PINTEREST_APP_SECRET,
      tokenVariable: entorno.PINTEREST_ACCESS_TOKEN,
      tableroVariable: entorno.PINTEREST_BOARD_ID,
      enlaceVariable: entorno.PINTEREST_LINK_URL,
      fetchImpl,
    }),
    youtube: crearYoutube({
      dataDir,
      clientId: entorno.GOOGLE_CLIENT_ID,
      clientSecret: entorno.GOOGLE_CLIENT_SECRET,
      refreshVariable: entorno.YOUTUBE_REFRESH_TOKEN,
      categoria: entorno.YOUTUBE_CATEGORY_ID || "22",
      fetchImpl,
    }),
    blog: crearBlog({
      url: entorno.AETERNAL_BLOG_API_URL || undefined,
      token: entorno.AETERNAL_BLOG_API_TOKEN || entorno.BLOG_API_TOKEN || "",
      web: entorno.AETERNAL_WEB_URL || undefined,
      indexNowKey: entorno.INDEXNOW_KEY || "",
      fetchImpl,
    }),
  };

  // Instagram por n8n y el robot del Mac (sin token de Meta). Si está configurado, publica por ahí.
  const robotInstagram = crearRobotInstagram({ dataDir, dirImagenes, dirVideos, entorno, fetchImpl });
  if (!entorno.NODE_TEST_CONTEXT) console.log(`[redes] instagram por n8n + robot del Mac: ${robotInstagram.configurado ? "sí" : `no (faltan ${robotInstagram.faltan.join(", ")})`}`);

  // En el registro de arranque, qué redes tienen sus claves (solo sí/no, nunca los valores).
  const hay = (...v) => (v.every((x) => String(x || "").trim()) ? "sí" : "no");
  if (!entorno.NODE_TEST_CONTEXT) console.log(`[redes] claves → instagram: ${hay(entorno.INSTAGRAM_ACCESS_TOKEN)}, pinterest: ${hay(entorno.PINTEREST_ACCESS_TOKEN)} (app: ${hay(entorno.PINTEREST_APP_ID, entorno.PINTEREST_APP_SECRET)}), youtube: ${hay(entorno.GOOGLE_CLIENT_ID, entorno.GOOGLE_CLIENT_SECRET, entorno.YOUTUBE_REFRESH_TOKEN)}, blog: ${hay(entorno.AETERNAL_BLOG_API_TOKEN || entorno.BLOG_API_TOKEN)}`);

  async function leer() {
    try {
      return JSON.parse(await fsp.readFile(fichero, "utf8"));
    } catch (e) {
      if (e.code === "ENOENT") return [];
      throw e;
    }
  }
  async function escribir(lista) {
    await fsp.writeFile(fichero + ".tmp", JSON.stringify(lista, null, 1));
    await fsp.rename(fichero + ".tmp", fichero);
  }
  let cola = Promise.resolve();
  const enSerie = (fn) => (cola = cola.then(fn, fn));

  const origen = (req) => `${req.protocol}://${req.get("host")}`;
  const ficheroDe = (url, dir) => (url ? path.join(dir, path.basename(url)) : null);
  const tipoVideo = (ruta) => Object.entries(VIDEOS).find(([, ext]) => ruta.endsWith("." + ext))?.[0] || "video/mp4";

  // ---------- Estado de las conexiones (con un minuto de memoria para no llamar a cada clic) ----------
  const cacheEstado = new Map();
  async function estado(red, fresco = false) {
    const c = cacheEstado.get(red);
    if (!fresco && c && Date.now() - c.t < 60000) return c.v;
    const fuente = red === "instagram" && robotInstagram.configurado ? robotInstagram : redes[red];
    const v = await fuente.estado().catch((e) => ({ conectado: false, detalle: e.message }));
    if (fuente === robotInstagram) v.robot = true;
    cacheEstado.set(red, { t: Date.now(), v });
    return v;
  }

  // ---------- OAuth (Pinterest y YouTube) ----------
  const firmarEstado = (red, t) => `${red}.${t}.${crypto.createHmac("sha256", secreto).update(`oauth:${red}:${t}`).digest("base64url")}`;
  const estadoValido = (red, s) => {
    const [r, t] = String(s || "").split(".");
    return r === red && firmarEstado(red, t) === s && Date.now() - Number(t) < 10 * 60 * 1000;
  };
  const vuelta = (req, red) => `${origen(req)}/oauth/${red}/callback`;

  function montarOauth(app, sesionValida) {
    for (const red of ["pinterest", "youtube"]) {
      app.get(`/oauth/${red}/start`, (req, res) => {
        if (!sesionValida(req)) return res.redirect("/");
        if (!redes[red].puedeConectar) return res.redirect(`/?error=${encodeURIComponent(`Faltan los datos de la app de ${red} en el servidor.`)}#${red}`);
        res.redirect(redes[red].urlConectar(vuelta(req, red), firmarEstado(red, Date.now())));
      });
      app.get(`/oauth/${red}/callback`, async (req, res) => {
        try {
          if (!estadoValido(red, req.query.state)) throw new Error("La autorización ha caducado. Vuelve a intentarlo.");
          if (req.query.error) throw new Error(String(req.query.error_description || req.query.error));
          await redes[red].completarConexion(String(req.query.code || ""), vuelta(req, red));
          cacheEstado.delete(red);
          res.redirect(`/?conectado=${red}#todas`);
        } catch (e) {
          res.redirect(`/?error=${encodeURIComponent(e.message)}#todas`);
        }
      });
    }
  }

  function piezaNueva(red, campos = {}) {
    const ahora = new Date().toISOString();
    return { id: crypto.randomUUID(), red, titulo: "", texto: "", hashtags: [], imagen: "", video: "", miniatura: "", enlace: "", tablero: "", privacidad: "public", formato: "foto", categoria: "", extracto: "", entradilla: "", slug: "", ...campos, creado: ahora, actualizado: ahora };
  }

  // ---------- API ----------
  const router = express.Router();
  const json = express.json({ limit: "1mb" });
  const redValida = (req, res, next) => (REDES.includes(req.params.red) ? next() : res.status(404).json({ error: "Red desconocida." }));

  router.get("/estado", async (req, res) => {
    const fresco = "fresco" in req.query;
    const pares = await Promise.all(REDES.map(async (r) => [r, await estado(r, fresco)]));
    res.json(Object.fromEntries(pares));
  });

  router.post("/instagram/token", json, async (req, res) => {
    try {
      const r = await redes.instagram.guardarToken(req.body?.token);
      cacheEstado.delete("instagram");
      res.json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // Subida de vídeo en streaming (sin cargarlo en memoria).
  router.post("/videos", async (req, res, next) => {
    const tipo = String(req.get("content-type") || "").split(";")[0];
    const ext = VIDEOS[tipo];
    if (!ext) return res.status(400).json({ error: "Sube un vídeo MP4, MOV o WebM." });
    if (Number(req.get("content-length") || 0) > MAX_VIDEO) return res.status(413).json({ error: "El vídeo es demasiado grande (máximo 4 GB)." });
    const nombre = `${crypto.randomBytes(16).toString("hex")}.${ext}`;
    const destino = path.join(dirVideos, nombre);
    try {
      await pipeline(req, fs.createWriteStream(destino));
      res.status(201).json({ url: `/videos/${nombre}` });
    } catch (e) {
      await fsp.rm(destino, { force: true });
      next(e);
    }
  });

  router.get("/:red/publicaciones", redValida, async (req, res) => {
    const lista = (await leer()).filter((p) => p.red === req.params.red);
    res.json(lista.map(({ id, titulo, texto, actualizado, publicado, imagen, miniatura, video, formato }) => ({
      id, titulo: titulo || String(texto || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 80), actualizado,
      publicado: publicado || null, imagen: imagen || miniatura || "", video: Boolean(video), formato,
      vacio: !titulo?.trim() && !String(texto || "").replace(/<[^>]+>/g, "").trim() && !imagen && !miniatura && !video,
    }))
      .sort((a, b) => b.actualizado.localeCompare(a.actualizado)));
  });

  router.post("/:red/publicaciones", redValida, (req, res, next) =>
    enSerie(async () => {
      const lista = await leer();
      const p = piezaNueva(req.params.red);
      lista.push(p);
      await escribir(lista);
      res.status(201).json(p);
    }).catch(next),
  );

  router.get("/:red/publicaciones/:id", redValida, async (req, res) => {
    const p = (await leer()).find((x) => x.id === req.params.id && x.red === req.params.red);
    if (!p) return res.status(404).json({ error: "No existe." });
    res.json(p);
  });

  const CAMPOS_TEXTO = { titulo: 300, enlace: 2000, tablero: 100, privacidad: 20, formato: 20, categoria: 40, extracto: 400, entradilla: 600, slug: 100 };
  router.put("/:red/publicaciones/:id", redValida, express.json({ limit: "2mb" }), (req, res, next) =>
    enSerie(async () => {
      const lista = await leer();
      const p = lista.find((x) => x.id === req.params.id && x.red === req.params.red);
      if (!p) return res.status(404).json({ error: "No existe." });
      const b = req.body || {};
      for (const [k, max] of Object.entries(CAMPOS_TEXTO)) if (typeof b[k] === "string") p[k] = b[k].slice(0, max);
      if (typeof b.texto === "string") p.texto = b.texto.slice(0, p.red === "blog" ? 400000 : 10000);
      if (Array.isArray(b.hashtags)) p.hashtags = b.hashtags.filter((h) => typeof h === "string").slice(0, 30);
      for (const k of ["imagen", "miniatura"]) if (typeof b[k] === "string" && (b[k] === "" || b[k].startsWith("/imagenes/"))) p[k] = b[k];
      if (typeof b.video === "string" && (b.video === "" || b.video.startsWith("/videos/"))) p.video = b.video;
      p.actualizado = new Date().toISOString();
      await escribir(lista);
      res.json({ ok: true, actualizado: p.actualizado });
    }).catch(next),
  );

  router.delete("/:red/publicaciones/:id", redValida, (req, res, next) =>
    enSerie(async () => {
      await escribir((await leer()).filter((x) => x.id !== req.params.id));
      res.json({ ok: true });
    }).catch(next),
  );

  // Publicar: cada red con su proceso. Va en segundo plano (subir un vídeo puede tardar mucho) y el
  // navegador pregunta cómo va. Si ya se publicó, hay que pedirlo expresamente otra vez.
  const trabajos = new Map(); // id -> { estado: "publicando" | "error", error }
  async function publicar(p, base) {
    const red = p.red;
    const hashtags = (p.hashtags || []).map((h) => "#" + h).join(" ");
    if (red === "instagram") {
      const reel = p.formato === "reel";
      if (reel && !p.video) throw new Error("Sube el vídeo del reel.");
      if (!reel && !p.imagen) throw new Error("Sube la foto.");
      const texto = [p.texto?.trim(), hashtags].filter(Boolean).join("\n\n");
      if (robotInstagram.configurado) return robotInstagram.publicar({ texto, imagen: reel ? null : p.imagen, video: reel ? p.video : null, base });
      return redes.instagram.publicar({ texto, imagenUrl: reel ? null : base + p.imagen, videoUrl: reel ? base + p.video : null });
    }
    if (red === "blog") return redes.blog.publicar(p, base);
    if (red === "pinterest") {
      return redes.pinterest.publicar({ titulo: p.titulo?.trim(), texto: [p.texto?.trim(), hashtags].filter(Boolean).join(" "), imagenUrl: p.imagen ? base + p.imagen : null, enlace: p.enlace?.trim(), tablero: p.tablero });
    }
    const ruta = ficheroDe(p.video, dirVideos);
    return redes.youtube.publicar({
      titulo: p.titulo,
      texto: [p.texto?.trim(), hashtags].filter(Boolean).join("\n\n"),
      etiquetas: p.hashtags || [],
      privacidad: p.privacidad,
      video: ruta ? { ruta, tipo: tipoVideo(ruta) } : null,
      miniatura: p.miniatura ? { ruta: ficheroDe(p.miniatura, dirImagenes), tipo: "image/jpeg" } : null,
    });
  }

  // Publica una pieza ya guardada y apunta el resultado. Devuelve la promesa (la usa también Republicar).
  function lanzarPublicacion(p, base) {
    const { id, red } = p;
    trabajos.set(id, { estado: "publicando" });
    return publicar(p, base)
      .then((r) =>
        enSerie(async () => {
          const publicado = { url: r.url || "", id: r.id ? String(r.id) : "", fecha: new Date().toISOString(), aviso: r.aviso || "" };
          const lista = await leer();
          const q = lista.find((x) => x.id === id);
          if (q) {
            q.publicado = publicado;
            await escribir(lista);
          }
          trabajos.delete(id);
          return publicado;
        }),
      )
      .catch((e) => {
        console.error(`Publicar en ${red}:`, e.message);
        trabajos.set(id, { estado: "error", error: e.message });
        throw e;
      });
  }

  router.post("/:red/publicaciones/:id/publicar", redValida, json, async (req, res, next) => {
    const { red, id } = req.params;
    try {
      if (trabajos.get(id)?.estado === "publicando") return res.status(409).json({ error: "Ya se está publicando." });
      const p = (await leer()).find((x) => x.id === id && x.red === red);
      if (!p) return res.status(404).json({ error: "No existe." });
      if (p.publicado && !req.body?.otraVez) return res.status(409).json({ error: "Esto ya se publicó.", publicado: p.publicado });
      lanzarPublicacion(p, origen(req)).catch(() => {});
      res.status(202).json({ estado: "publicando" });
    } catch (e) {
      next(e);
    }
  });

  router.get("/:red/publicaciones/:id/publicar", redValida, async (req, res) => {
    const t = trabajos.get(req.params.id);
    if (t) return res.json(t);
    const p = (await leer()).find((x) => x.id === req.params.id);
    res.json(p?.publicado ? { estado: "publicado", publicado: p.publicado } : { estado: "nada" });
  });

  // Para Republicar: la pieza de una red que viene de un artículo (si ya existe, la misma; si no, nueva).
  async function piezaDeArticulo(red, articuloId, campos) {
    return enSerie(async () => {
      const lista = await leer();
      let p = lista.find((x) => x.red === red && x.origen?.articuloId === articuloId);
      if (p) {
        if (!p.publicado) Object.assign(p, campos, { actualizado: new Date().toISOString() });
      } else {
        p = piezaNueva(red, { ...campos, origen: { articuloId } });
        lista.push(p);
      }
      await escribir(lista);
      return { ...p };
    });
  }
  const trabajoDe = (id) => trabajos.get(id) || null;

  return { router, montarOauth, dirVideos, redes, robotInstagram, leer, estado, piezaDeArticulo, lanzarPublicacion, trabajoDe };
}
