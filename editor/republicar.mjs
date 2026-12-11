// Republicar: cuando un artículo sale en LinkedIn, Flow lo lleva al resto de sitios adaptado a cada uno.
//   1) Al publicar, Flow avisa al flujo de n8n «Republicar artículo» (webhook republicar-articulo).
//   2) Ese flujo llama a Flow una vez por red: POST /api/republicar/:articuloId/:red con la cabecera
//      X-Flow-Token. Flow crea la pieza adaptada (queda en Publicaciones) y la publica con sus claves.
//   3) Si n8n no contesta (apagado o sin el flujo), Flow hace lo mismo él solo para que no se pierda.
// Adaptación: blog = el artículo entero; Pinterest = la portada con un resumen y enlace al blog;
// Instagram = la portada (16:9 cabe: admite hasta 1,91:1) o el vídeo como reel, con texto corto;
// YouTube = solo si el artículo lleva vídeo; newsletter (Brevo) = el artículo entero maquetado como correo.
import crypto from "node:crypto";
import express from "express";
import { ficheroJson, pedir } from "./redes/comun.mjs";
import { cortarEnPalabra } from "./redes/blog.mjs";
import { crearNewsletter } from "./newsletter.mjs";

// La newsletter suelta va desmarcada salvo que se marque (el resumen mensual ya recoge lo publicado).
export const REDES_REPUBLICAR = ["blog", "pinterest", "instagram", "youtube", "newsletter"];
const DESPUES_DEL_BLOG = ["pinterest", "instagram", "youtube", "newsletter"];
export const WEBHOOK = "republicar-articulo";
export const NOMBRE_FLUJO = "Republicar artículo";

const decodificar = (t) => t.replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
export function parrafos(html) {
  return decodificar(String(html || "").replace(/<(br|hr)\s*\/?>/gi, "\n").replace(/<\/(p|h[1-6]|li|blockquote)>/gi, "\n").replace(/<[^>]+>/g, ""))
    .split(/\n+/).map((l) => l.replace(/[ \t]+/g, " ").trim()).filter(Boolean);
}

/** Resumen: los primeros párrafos hasta `max` caracteres, cortando en palabra. */
export function resumen(html, max) {
  const ps = parrafos(html);
  let out = "";
  for (const p of ps) {
    const siguiente = out ? `${out}\n\n${p}` : p;
    if (siguiente.length > max) return out || cortarEnPalabra(p, max);
    out = siguiente;
  }
  return out;
}

const web = (enlace) => {
  try {
    return new URL(enlace).host.replace(/^www\./, "");
  } catch {
    return "";
  }
};

/**
 * Los campos de la pieza de cada red a partir del artículo, o { saltar: "motivo" } si esa red no toca.
 * enlace = dónde se lee entero (el blog si ya salió; si no, LinkedIn).
 */
export function adaptar(articulo, red, { enlace = "", tablero = "" } = {}) {
  const titulo = String(articulo.titulo || "").trim();
  const hashtags = (articulo.hashtags || []).filter(Boolean);
  const portada = articulo.portada || "";
  const video = articulo.video || "";
  if (red === "blog") {
    return { titulo, texto: articulo.cuerpo || "", imagen: portada, hashtags };
  }
  if (red === "pinterest") {
    if (!portada) return { saltar: "el artículo no tiene portada" };
    return { titulo: cortarEnPalabra(titulo, 100), texto: resumen(articulo.cuerpo, 380), imagen: portada, enlace, tablero, hashtags: hashtags.slice(0, 8) };
  }
  if (red === "instagram") {
    if (!portada && !video) return { saltar: "el artículo no tiene portada ni vídeo" };
    const sitio = web(enlace);
    const texto = [titulo, resumen(articulo.cuerpo, 1500), sitio ? `Artículo completo en ${sitio}` : ""].filter(Boolean).join("\n\n");
    return video
      ? { formato: "reel", video, imagen: "", texto, hashtags: hashtags.slice(0, 30) }
      : { formato: "foto", imagen: portada, video: "", texto, hashtags: hashtags.slice(0, 30) };
  }
  if (red === "youtube") {
    if (!video) return { saltar: "el artículo no lleva vídeo" };
    const texto = [resumen(articulo.cuerpo, 4000), enlace ? `Artículo completo: ${enlace}` : ""].filter(Boolean).join("\n\n");
    return { titulo: cortarEnPalabra(titulo, 100), texto, video, miniatura: /\.jpe?g$/i.test(portada) ? portada : "", privacidad: "public", hashtags };
  }
  throw new Error(`Red desconocida: ${red}`);
}

/** El flujo de n8n (nodos y conexiones), listo para crear por la API o importar a mano. */
export function flujoN8n() {
  const llamada = (nombre, red, x, y, { cuerpo = false, minutos = 2 } = {}) => ({
    parameters: {
      method: "POST",
      url: `={{ $('Artículo publicado').item.json.body.flow }}/api/republicar/{{ $('Artículo publicado').item.json.body.articuloId }}/${red}`,
      sendHeaders: true,
      headerParameters: { parameters: [{ name: "X-Flow-Token", value: "={{ $('Artículo publicado').item.json.body.token }}" }] },
      sendBody: true,
      specifyBody: "json",
      jsonBody: cuerpo ? '={{ JSON.stringify({ enlace: $json.url || "" }) }}' : "{}",
      options: { timeout: minutos * 60_000 },
    },
    name: nombre,
    type: "n8n-nodes-base.httpRequest",
    typeVersion: 4.2,
    position: [x, y],
    onError: "continueRegularOutput",
  });
  return {
    name: NOMBRE_FLUJO,
    nodes: [
      {
        parameters: { httpMethod: "POST", path: WEBHOOK, responseMode: "onReceived", options: {} },
        name: "Artículo publicado",
        type: "n8n-nodes-base.webhook",
        typeVersion: 2,
        position: [0, 300],
        webhookId: "6b1f4c1e-7d2a-4e8b-9c3f-2a5d8e1b7c40",
      },
      llamada("Blog", "blog", 260, 300, { minutos: 2 }),
      llamada("Pinterest", "pinterest", 540, 120, { cuerpo: true, minutos: 2 }),
      llamada("Instagram", "instagram", 540, 300, { cuerpo: true, minutos: 10 }),
      llamada("YouTube", "youtube", 540, 480, { cuerpo: true, minutos: 30 }),
      llamada("Newsletter", "newsletter", 540, 660, { cuerpo: true, minutos: 2 }),
    ],
    connections: {
      "Artículo publicado": { main: [[{ node: "Blog", type: "main", index: 0 }]] },
      Blog: { main: [[
        { node: "Pinterest", type: "main", index: 0 },
        { node: "Instagram", type: "main", index: 0 },
        { node: "YouTube", type: "main", index: 0 },
        { node: "Newsletter", type: "main", index: 0 },
      ]] },
    },
    settings: { executionOrder: "v1", timezone: "Europe/Madrid" },
  };
}

export function crearRepublicar({ dataDir, redes, leerArticulos, cambiarArticulo, secreto, entorno = {}, fetchImpl = fetch }) {
  const token = String(entorno.REPUBLICAR_TOKEN || "").trim() || crypto.createHmac("sha256", secreto).update("republicar").digest("base64url");
  const ajustes = ficheroJson(dataDir, "republicar.json");
  const claveN8n = ficheroJson(dataDir, "n8n-api.json"); // la que se pega en Estadísticas
  const sinBarra = (u) => String(u || "").trim().replace(/\/+$/, "");
  const publicoFijo = sinBarra(entorno.PUBLIC_URL) || (entorno.RAILWAY_PUBLIC_DOMAIN ? `https://${entorno.RAILWAY_PUBLIC_DOMAIN}` : "");
  const basesN8n = [entorno.N8N_INTERNO, entorno.N8N_URL].map(sinBarra).filter(Boolean);
  let ultimoOrigen = "";
  const newsletter = crearNewsletter({ entorno, fetchImpl });
  if (!entorno.NODE_TEST_CONTEXT) console.log(`[republicar] newsletter (brevo): ${newsletter.configurado ? "sí" : "no"}`);
  const publico = () => publicoFijo || ultimoOrigen;

  async function leerAjustes() {
    const a = (await ajustes.leer()) || {};
    return { activo: a.activo !== false, modo: a.modo === "preparar" ? "preparar" : "publicar", redes: REDES_REPUBLICAR.filter((r) => (r === "newsletter" ? a.redes?.[r] === true : a.redes?.[r] !== false)) };
  }

  const anotar = (articuloId, red, resultado) =>
    cambiarArticulo(articuloId, (a) => {
      a.republicado = a.republicado || { redes: {} };
      a.republicado.redes = { ...(a.republicado.redes || {}), [red]: { ...resultado, fecha: new Date().toISOString() } };
    }).catch(() => {});

  // ---------- Una red ----------
  async function tableroPinterest() {
    if (entorno.PINTEREST_BOARD_ID) return "";
    const e = await redes.estado("pinterest").catch(() => null);
    return e?.tableroPorDefecto || "";
  }

  async function unaRed(articuloId, red, { enlace = "" } = {}) {
    const articulo = (await leerArticulos()).find((a) => a.id === articuloId);
    if (!articulo) throw Object.assign(new Error("No existe ese artículo."), { status: 404 });
    const conf = await leerAjustes();
    const elegidas = Array.isArray(articulo.republicarEn) ? articulo.republicarEn : conf.redes;
    if (!elegidas.includes(red)) return anotarYDevolver({ estado: "saltado", motivo: "esta red está desmarcada" });
    const donde = enlace || articulo.republicado?.redes?.blog?.url || articulo.publicado?.url || "";
    if (red === "newsletter") return laNewsletter(articulo, donde, conf, anotarYDevolver);
    const campos = adaptar(articulo, red, { enlace: donde, tablero: red === "pinterest" ? await tableroPinterest() : "" });
    if (campos.saltar) return anotarYDevolver({ estado: "saltado", motivo: campos.saltar });
    const pieza = await redes.piezaDeArticulo(red, articuloId, campos);
    if (pieza.publicado) return anotarYDevolver({ estado: "publicado", url: pieza.publicado.url, piezaId: pieza.id, antes: true });
    if (conf.modo === "preparar") return anotarYDevolver({ estado: "preparado", piezaId: pieza.id });
    if (redes.trabajoDe(pieza.id)?.estado === "publicando") return anotarYDevolver({ estado: "publicando", piezaId: pieza.id });
    const base = publico();
    if (!base) throw new Error("Flow no sabe su dirección pública (falta PUBLIC_URL).");
    try {
      const p = await redes.lanzarPublicacion(pieza, base);
      return anotarYDevolver({ estado: "publicado", url: p.url, piezaId: pieza.id, aviso: p.aviso || undefined });
    } catch (e) {
      return anotarYDevolver({ estado: "error", error: e.message, piezaId: pieza.id });
    }

    async function anotarYDevolver(r) {
      await anotar(articuloId, red, r);
      return { red, ...r };
    }
  }

  // La newsletter no es una pieza de Publicaciones: la campaña queda apuntada en el artículo.
  async function laNewsletter(articulo, enlace, conf, devolver) {
    const previa = articulo.newsletter;
    if (previa?.enviada) return devolver({ estado: "publicado", campanaId: previa.campanaId, antes: true });
    if (previa?.campanaId && conf.modo === "preparar") return devolver({ estado: "preparado", campanaId: previa.campanaId, motivo: "borrador en Brevo" });
    const base = publico();
    if (!base) throw new Error("Flow no sabe su dirección pública (falta PUBLIC_URL).");
    try {
      const enviar = conf.modo !== "preparar";
      const r = await newsletter.publicar(articulo, { base, enlace, enviar });
      await cambiarArticulo(articulo.id, (a) => { a.newsletter = { ...r, fecha: new Date().toISOString() }; });
      return devolver(enviar ? { estado: "publicado", campanaId: r.campanaId } : { estado: "preparado", campanaId: r.campanaId, motivo: "borrador en Brevo" });
    } catch (e) {
      return devolver({ estado: "error", error: e.message });
    }
  }

  // ---------- Todas (lo mismo que hace el flujo de n8n, por si n8n no está) ----------
  async function todasAqui(articuloId) {
    const blog = await unaRed(articuloId, "blog");
    const enlace = blog.url || "";
    return [blog, ...(await Promise.all(DESPUES_DEL_BLOG.map((r) => unaRed(articuloId, r, { enlace }))))];
  }

  async function avisarN8n(cuerpo) {
    const candidatas = basesN8n.flatMap((b) => [`${b}/webhook/${WEBHOOK}`, `${b}/n8n-app/webhook/${WEBHOOK}`]);
    let ultimo = new Error("no hay n8n configurado (N8N_INTERNO / N8N_URL)");
    for (const url of candidatas) {
      try {
        const r = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(15000) });
        if (r.ok) return url;
        ultimo = new Error(`n8n respondió ${r.status} en ${url}`);
      } catch (e) {
        ultimo = new Error(`n8n no contesta en ${url}: ${e.message}`);
      }
    }
    throw ultimo;
  }

  /** Se llama al publicar en LinkedIn (o con el botón «Republicar ahora»). No lanza errores. */
  async function lanzar(articuloId, { origen = "" } = {}) {
    if (origen && !publicoFijo) ultimoOrigen = origen;
    const conf = await leerAjustes();
    if (!conf.activo) return { via: "nada", motivo: "Republicar está apagado." };
    await cambiarArticulo(articuloId, (a) => {
      a.republicado = { inicio: new Date().toISOString(), via: "", redes: {} };
    }).catch(() => {});
    const articulo = (await leerArticulos()).find((a) => a.id === articuloId);
    const cuerpo = {
      articuloId,
      titulo: articulo?.titulo || "",
      linkedin: articulo?.publicado?.url || "",
      flow: publico(),
      token,
      redes: Array.isArray(articulo?.republicarEn) ? articulo.republicarEn : conf.redes,
    };
    try {
      const url = await avisarN8n(cuerpo);
      await cambiarArticulo(articuloId, (a) => { a.republicado.via = "n8n"; }).catch(() => {});
      console.log(`[republicar] ${articuloId}: aviso a n8n (${url})`);
      return { via: "n8n" };
    } catch (e) {
      console.log(`[republicar] ${articuloId}: ${e.message}; lo hace Flow`);
      await cambiarArticulo(articuloId, (a) => { a.republicado.via = "flow"; a.republicado.motivo = e.message; }).catch(() => {});
      todasAqui(articuloId).catch((err) => console.error("[republicar]", err.message));
      return { via: "flow", motivo: e.message };
    }
  }

  // ---------- Crear el flujo en n8n con la clave de su API ----------
  async function n8nApi(metodo, ruta, cuerpo) {
    const clave = String(entorno.N8N_API_KEY || "").trim() || (await claveN8n.leer())?.clave;
    if (!clave) throw Object.assign(new Error("Falta la clave de la API de n8n: pégala en Estadísticas (apartado n8n)."), { status: 400 });
    let ultimo;
    for (const b of basesN8n.flatMap((x) => [`${x}/api/v1`, `${x}/n8n-app/api/v1`])) {
      try {
        const { cuerpo: r } = await pedir(`${b}${ruta}`, {
          method: metodo, fetchImpl, timeout: 20000,
          headers: { "X-N8N-API-KEY": clave, Accept: "application/json", ...(cuerpo ? { "Content-Type": "application/json" } : {}) },
          ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
        }, "n8n");
        return r;
      } catch (e) {
        ultimo = e;
        if (e.status && e.status !== 404) break;
      }
    }
    throw ultimo || new Error("Flow no sabe dónde está n8n (falta N8N_INTERNO).");
  }

  async function buscarFlujo() {
    const lista = await n8nApi("GET", "/workflows?limit=250");
    return (lista.data || []).find((f) => f.name === NOMBRE_FLUJO) || null;
  }

  /** Crea el flujo si no está (o lo rehace si se pide) y lo deja activo. */
  async function crearFlujo({ rehacer = false } = {}) {
    const ya = await buscarFlujo();
    const f = flujoN8n();
    let flujo = ya;
    if (!ya) flujo = await n8nApi("POST", "/workflows", f);
    else if (rehacer) flujo = await n8nApi("PUT", `/workflows/${ya.id}`, { name: f.name, nodes: f.nodes, connections: f.connections, settings: f.settings });
    if (!ya || rehacer || !ya.active) await n8nApi("POST", `/workflows/${flujo.id}/activate`);
    return { id: flujo.id, nombre: f.name, creado: !ya, rehecho: Boolean(ya && rehacer), activo: true };
  }

  async function estadoFlujo() {
    try {
      const f = await buscarFlujo();
      return f ? { existe: true, activo: Boolean(f.active), id: f.id } : { existe: false };
    } catch (e) {
      return { existe: null, error: e.message };
    }
  }

  /** Al arrancar: si hay clave de la API de n8n y falta el flujo, lo crea (nunca pisa uno que ya exista). */
  async function asegurarFlujo() {
    try {
      const r = await crearFlujo();
      console.log(`[republicar] flujo de n8n «${NOMBRE_FLUJO}»: ${r.creado ? "creado y activado" : "ya estaba"}`);
    } catch (e) {
      console.log(`[republicar] flujo de n8n sin comprobar: ${e.message}`);
    }
  }

  // ---------- Rutas ----------
  // /api/republicar/:id/:red la llama n8n con el token; el resto, con la sesión de Flow.
  const tokenValido = (req) => {
    const t = String(req.get("x-flow-token") || "");
    return t.length > 0 && crypto.timingSafeEqual(crypto.createHash("sha256").update(t).digest(), crypto.createHash("sha256").update(token).digest());
  };
  const paraN8n = express.Router();
  paraN8n.post("/:id/:red", express.json({ limit: "20kb" }), async (req, res) => {
    if (!tokenValido(req)) return res.status(401).json({ error: "Token de Flow incorrecto." });
    if (!REDES_REPUBLICAR.includes(req.params.red)) return res.status(404).json({ error: "Red desconocida." });
    try {
      res.json(await unaRed(req.params.id, req.params.red, { enlace: String(req.body?.enlace || "") }));
    } catch (e) {
      res.status(e.status || 500).json({ error: e.message });
    }
  });

  const router = express.Router();
  const json = express.json({ limit: "20kb" });
  router.get("/ajustes", async (req, res) => res.json({ ...(await leerAjustes()), todas: REDES_REPUBLICAR }));
  router.put("/ajustes", json, async (req, res) => {
    const b = req.body || {};
    const antes = (await ajustes.leer()) || {};
    const redesB = Array.isArray(b.redes) ? Object.fromEntries(REDES_REPUBLICAR.map((r) => [r, b.redes.includes(r)])) : antes.redes;
    await ajustes.guardar({ ...antes, ...(typeof b.activo === "boolean" ? { activo: b.activo } : {}), ...(["publicar", "preparar"].includes(b.modo) ? { modo: b.modo } : {}), redes: redesB });
    res.json(await leerAjustes());
  });
  router.get("/flujo.json", (req, res) => res.attachment("republicar-articulo.json").json(flujoN8n()));
  router.get("/flujo", async (req, res) => res.json(await estadoFlujo()));
  router.post("/flujo", json, async (req, res) => {
    try {
      res.json(await crearFlujo({ rehacer: Boolean(req.body?.rehacer) }));
    } catch (e) {
      res.status(e.status && e.status < 500 ? 400 : 502).json({ error: e.message });
    }
  });
  router.post("/:id", async (req, res) => {
    const a = (await leerArticulos()).find((x) => x.id === req.params.id);
    if (!a) return res.status(404).json({ error: "No existe ese artículo." });
    res.json(await lanzar(a.id, { origen: `${req.protocol}://${req.get("host")}` }));
  });

  return { paraN8n, router, lanzar, unaRed, todasAqui, flujoN8n, asegurarFlujo, token };
}
