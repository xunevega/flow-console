// Instagram por n8n y el robot del Mac (como en el Flow anterior, sin token de Meta).
//
//   Flow (pulsas Publicar) → flujo de n8n «Publicar en Instagram» (webhook flow-publicar-instagram)
//     → robot del Mac (instagram-worker, por el túnel de ngrok) → el robot pide a Flow la pieza
//     exacta (claim), comprueba foto y texto, confirma justo antes de «Compartir» (commit) y
//     avisa del resultado con el enlace (report).
//
// El robot habla el protocolo «flow-browser-job-v1» de la versión 1 de Flow; aquí está lo mínimo
// para él: /api/internal/publication-jobs/:id/{claim,commit,report} con FLOW_BROWSER_JOB_TOKEN.
//
// Variables de flow-editor:
//   INSTAGRAM_ROBOT_URL     dirección pública del robot (p. ej. https://xxx.ngrok-free.dev)
//   INSTAGRAM_ROBOT_TOKEN   la clave que pide el robot (WORKER_TOKEN en el Mac)
//   FLOW_BROWSER_JOB_TOKEN  la clave con la que el robot habla con Flow (32 caracteres o más)
//   INSTAGRAM_ACCOUNT_ID    el número de la cuenta de Instagram (ds_user_id) en la que publica
import express from "express";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { pedir, ficheroJson } from "./comun.mjs";

export const WEBHOOK_INSTAGRAM = "flow-publicar-instagram";
export const NOMBRE_FLUJO_INSTAGRAM = "Publicar en Instagram (robot del Mac)";
const VIGENCIA_MS = 20 * 60 * 1000; // lo que dura el permiso de una publicación
const RECOGER_MS = 3 * 60 * 1000; // si el robot no la recoge en este tiempo, está apagado
const TERMINAR_MS = 15 * 60 * 1000; // tiempo máximo para que el robot diga cómo ha ido

const sha256 = (x) => crypto.createHash("sha256").update(x).digest("hex");
const canonico = (v) => (Array.isArray(v) ? v.map(canonico) : v && typeof v === "object"
  ? Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => [k, canonico(v[k])])) : v);
export const huella = (v) => sha256(JSON.stringify(canonico(v)));
const normalizarTexto = (t) => String(t || "").replace(/\r\n?/g, "\n");
const sinBarra = (u) => String(u || "").trim().replace(/\/+$/, "");
const iguales = (a, b) => {
  const x = crypto.createHash("sha256").update(String(a || "")).digest();
  const y = crypto.createHash("sha256").update(String(b || "")).digest();
  return Boolean(a) && crypto.timingSafeEqual(x, y);
};
const TIPOS = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif", ".mp4": "video/mp4", ".mov": "video/quicktime" };

/** El flujo de n8n: recibe {jobId, jobHash} de Flow y se lo pasa al robot del Mac. */
export function flujoN8nInstagram({ robotUrl, robotToken }) {
  return {
    name: NOMBRE_FLUJO_INSTAGRAM,
    nodes: [
      {
        parameters: { httpMethod: "POST", path: WEBHOOK_INSTAGRAM, responseMode: "onReceived", options: {} },
        name: "Pieza de Instagram",
        type: "n8n-nodes-base.webhook",
        typeVersion: 2,
        position: [0, 300],
        webhookId: "3c8e5a2f-1b7d-4f60-9a4e-7d2c6b1e8f53",
      },
      {
        parameters: {
          method: "POST",
          url: `${sinBarra(robotUrl)}/instagram/publish`,
          sendHeaders: true,
          headerParameters: { parameters: [
            { name: "Authorization", value: `Bearer ${robotToken}` },
            { name: "ngrok-skip-browser-warning", value: "1" },
          ] },
          sendBody: true,
          specifyBody: "json",
          jsonBody: "={{ JSON.stringify({ jobId: $json.body.jobId, jobHash: $json.body.jobHash }) }}",
          options: { timeout: 15 * 60_000 },
        },
        name: "Robot del Mac",
        type: "n8n-nodes-base.httpRequest",
        typeVersion: 4.2,
        position: [300, 300],
        onError: "continueRegularOutput",
      },
    ],
    connections: { "Pieza de Instagram": { main: [[{ node: "Robot del Mac", type: "main", index: 0 }]] } },
    settings: { executionOrder: "v1", timezone: "Europe/Madrid" },
  };
}

export function crearRobotInstagram({ dataDir, dirImagenes, dirVideos, entorno = {}, fetchImpl = fetch, ahora = Date.now }) {
  const robotUrl = sinBarra(entorno.INSTAGRAM_ROBOT_URL);
  const robotToken = String(entorno.INSTAGRAM_ROBOT_TOKEN || "").trim();
  const tokenTrabajos = String(entorno.FLOW_BROWSER_JOB_TOKEN || "").trim();
  const cuentaId = String(entorno.INSTAGRAM_ACCOUNT_ID || "").trim();
  const basesN8n = [entorno.N8N_INTERNO, entorno.N8N_URL].map(sinBarra).filter(Boolean);
  const claveN8n = ficheroJson(dataDir, "n8n-api.json");
  const faltan = [
    !robotUrl && "INSTAGRAM_ROBOT_URL",
    !robotToken && "INSTAGRAM_ROBOT_TOKEN",
    tokenTrabajos.length < 32 && "FLOW_BROWSER_JOB_TOKEN",
    !/^[1-9][0-9]{0,30}$/.test(cuentaId) && "INSTAGRAM_ACCOUNT_ID",
  ].filter(Boolean);
  const configurado = faltan.length === 0;
  const trabajos = new Map(); // jobId → trabajo (en memoria: si Flow se reinicia, el robot no podrá recogerlo y avisará)

  // ---------- Archivos que descarga el robot ----------
  const rutaMedio = (nombre) => {
    const limpio = path.basename(String(nombre || ""));
    for (const dir of [dirImagenes, dirVideos]) {
      const r = path.join(dir, limpio);
      if (limpio && fs.existsSync(r)) return r;
    }
    return null;
  };
  const medios = express.Router();
  medios.get("/:nombre", (req, res) => {
    const r = rutaMedio(req.params.nombre);
    if (!r) return res.status(404).end();
    res.type(TIPOS[path.extname(r).toLowerCase()] || "application/octet-stream").sendFile(r);
  });

  // ---------- n8n ----------
  async function n8nApi(metodo, ruta, cuerpo) {
    const clave = String(entorno.N8N_API_KEY || "").trim() || (await claveN8n.leer())?.clave;
    if (!clave) throw new Error("Falta la clave de la API de n8n: pégala en Estadísticas (apartado n8n).");
    let ultimo;
    for (const b of basesN8n.flatMap((x) => [`${x}/api/v1`, `${x}/n8n-app/api/v1`])) {
      try {
        return (await pedir(`${b}${ruta}`, {
          method: metodo, fetchImpl, timeout: 20000,
          headers: { "X-N8N-API-KEY": clave, Accept: "application/json", ...(cuerpo ? { "Content-Type": "application/json" } : {}) },
          ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
        }, "n8n")).cuerpo;
      } catch (e) {
        ultimo = e;
        if (e.status && e.status !== 404) break;
      }
    }
    throw ultimo || new Error("Flow no sabe dónde está n8n (falta N8N_INTERNO).");
  }

  /** Crea o pone al día el flujo de n8n (con la dirección y la clave del robot de ahora) y lo activa. */
  async function asegurarFlujo() {
    if (!configurado) return { ok: false, motivo: `faltan ${faltan.join(", ")}` };
    const f = flujoN8nInstagram({ robotUrl, robotToken });
    const lista = await n8nApi("GET", "/workflows?limit=250");
    const ya = (lista.data || []).find((x) => x.name === NOMBRE_FLUJO_INSTAGRAM);
    const flujo = ya
      ? await n8nApi("PUT", `/workflows/${ya.id}`, { name: f.name, nodes: f.nodes, connections: f.connections, settings: f.settings })
      : await n8nApi("POST", "/workflows", f);
    await n8nApi("POST", `/workflows/${flujo.id}/activate`);
    return { ok: true, id: flujo.id, creado: !ya };
  }

  async function avisarN8n(cuerpo) {
    if (!basesN8n.length) throw new Error("Flow no sabe dónde está n8n (falta N8N_INTERNO).");
    let ultimo;
    for (const url of basesN8n.flatMap((b) => [`${b}/webhook/${WEBHOOK_INSTAGRAM}`, `${b}/n8n-app/webhook/${WEBHOOK_INSTAGRAM}`])) {
      try {
        const r = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(15000) });
        if (r.ok) return url;
        ultimo = new Error(`n8n respondió ${r.status}`);
      } catch (e) {
        ultimo = new Error(`n8n no contesta (${e.message})`);
      }
    }
    throw new Error(`No se ha podido pasar la publicación a n8n: ${ultimo.message}. ¿Está activo el flujo «${NOMBRE_FLUJO_INSTAGRAM}»?`);
  }

  // ---------- Publicar ----------
  /** Devuelve una promesa que se cumple cuando el robot dice que ha publicado (con el enlace). */
  async function publicar({ texto, imagen, video, base }) {
    if (!configurado) throw new Error(`El robot de Instagram no está configurado en Flow (faltan ${faltan.join(", ")}).`);
    if (!/^https:\/\/|^http:\/\/127\.0\.0\.1:/.test(base || "")) throw new Error("Flow necesita su dirección https para que el robot descargue la foto.");
    const caption = normalizarTexto(texto).trim();
    if (!caption) throw new Error("Instagram necesita texto.");
    if (caption.length > 2200) throw new Error("El texto de Instagram no puede pasar de 2200 caracteres.");
    const archivo = rutaMedio(video || imagen);
    if (!archivo) throw new Error(video ? "Sube el vídeo del reel." : "Sube la foto.");
    const bytes = await fsp.readFile(archivo);
    const url = `${sinBarra(base)}/media/publications/${path.basename(archivo)}`;
    const payload = { action: "publish", targetId: "instagram", caption, ...(video ? { videoUrl: url } : { imageUrl: url }) };
    const media = [{ url, sha256: sha256(bytes), bytes: bytes.length }];
    const jobId = `ig-${crypto.randomUUID()}`;
    const payloadHash = huella(payload);
    const t = {
      jobId, payload, media, payloadHash,
      jobHash: sha256(`${jobId}:${payloadHash}`),
      approvalId: crypto.randomUUID(),
      scopeHash: sha256(`instagram:${cuentaId}:${payloadHash}`),
      leaseToken: crypto.randomBytes(32).toString("hex"),
      expiresAt: new Date(ahora() + VIGENCIA_MS).toISOString(),
      estado: "creado",
    };
    const fin = new Promise((ok, mal) => { t.ok = ok; t.mal = mal; });
    trabajos.set(jobId, t);
    const terminar = (error, valor) => {
      if (t.terminado) return;
      t.terminado = true;
      clearTimeout(t.reloj1);
      clearTimeout(t.reloj2);
      setTimeout(() => trabajos.delete(jobId), 60 * 60 * 1000).unref?.();
      error ? t.mal(error) : t.ok(valor);
    };
    t.terminar = terminar;
    t.reloj1 = setTimeout(() => {
      if (t.estado === "creado") terminar(new Error("El robot del Mac no ha recogido la publicación en 3 minutos. Comprueba que el Mac está encendido con el robot y su túnel (ngrok) en marcha."));
    }, RECOGER_MS);
    t.reloj1.unref?.();
    t.reloj2 = setTimeout(() => terminar(new Error("El robot del Mac no ha dicho cómo ha ido en 15 minutos. Mira Instagram antes de volver a publicar.")), TERMINAR_MS);
    t.reloj2.unref?.();
    try {
      await avisarN8n({ jobId, jobHash: t.jobHash, flow: sinBarra(base) });
    } catch (e) {
      terminar(e);
    }
    return fin;
  }

  // ---------- Lo que llama el robot ----------
  const api = express.Router();
  api.use(express.json({ limit: "64kb" }));
  api.use((req, res, next) => {
    const t = String(req.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
    if (!configurado || !iguales(t, tokenTrabajos)) return res.status(401).json({ error: "Clave del robot incorrecta." });
    next();
  });
  const trabajoDe = (req, res, op) => {
    const t = trabajos.get(req.params.id);
    if (!t || (t.terminado && op !== "report")) return res.status(404).json({ error: "Flow no tiene esa publicación pendiente." }), null;
    if (req.body?.jobHash !== t.jobHash) return res.status(403).json({ error: "La publicación no coincide con la de Flow." }), null;
    if (Date.parse(t.expiresAt) <= ahora() && op !== "report") return res.status(409).json({ error: "El permiso de esta publicación ha caducado. Vuelve a pulsar Publicar." }), null;
    return t;
  };
  api.post("/:id/claim", (req, res) => {
    const t = trabajoDe(req, res, "claim");
    if (!t) return;
    if (t.estado !== "creado") return res.status(409).json({ error: "Esta publicación ya la recogió el robot." });
    t.estado = "recogido";
    res.json({
      approvalId: t.approvalId, jobHash: t.jobHash, scopeHash: t.scopeHash, leaseToken: t.leaseToken, accountId: cuentaId,
      payload: t.payload, payloadHash: t.payloadHash, media: t.media, expiresAt: t.expiresAt,
    });
  });
  api.post("/:id/commit", (req, res) => {
    const t = trabajoDe(req, res, "commit");
    if (!t) return;
    const b = req.body || {};
    if (t.estado !== "recogido") return res.status(409).json({ error: "El permiso de Compartir ya se usó o la publicación no se recogió." });
    if (!iguales(b.leaseToken, t.leaseToken) || b.payloadHash !== t.payloadHash) return res.status(403).json({ error: "El permiso no coincide." });
    if (String(b.accountId) !== cuentaId) return res.status(409).json({ error: "La cuenta de Instagram abierta no es la de Flow." });
    if (normalizarTexto(b.caption) !== normalizarTexto(t.payload.caption)) return res.status(409).json({ error: "El texto de Instagram no coincide con el de Flow." });
    if (huella(b.media) !== huella(t.media)) return res.status(409).json({ error: "La foto o el vídeo no coinciden con los de Flow." });
    t.estado = "confirmado";
    res.json({ ok: true, approvalId: t.approvalId, jobHash: t.jobHash, scopeHash: t.scopeHash, payloadHash: t.payloadHash });
  });
  api.post("/:id/report", (req, res) => {
    const t = trabajoDe(req, res, "report");
    if (!t) return;
    const b = req.body || {};
    if (!iguales(b.leaseToken, t.leaseToken)) return res.status(403).json({ error: "El permiso no coincide." });
    const enlace = /^https:\/\/www\.instagram\.com\/(p|reel)\/[\w-]+\/$/.test(b.publicUrl || "") ? b.publicUrl : "";
    if (b.status === "published" && enlace) {
      t.estado = "publicado";
      t.terminar(null, { url: enlace, id: enlace.split("/").filter(Boolean).pop() });
    } else if (b.status === "uncertain" || t.estado === "confirmado") {
      t.estado = "dudoso";
      t.terminar(null, { url: enlace, id: "", aviso: `El robot pulsó Compartir pero no ha confirmado el enlace${b.error ? ` (${String(b.error).slice(0, 200)})` : ""}. Míralo en Instagram antes de repetir.` });
    } else {
      t.estado = "fallo";
      t.terminar(new Error(`El robot no ha podido publicar en Instagram: ${String(b.error || "sin motivo").slice(0, 300)}`));
    }
    res.json({ ok: true, stored: true });
  });

  /** Si el robot está encendido y con la sesión de Instagram abierta (lo pregunta por el túnel). */
  async function estado() {
    if (!configurado) return { conectado: false, detalle: `Robot del Mac sin configurar en Flow (faltan ${faltan.join(", ")}).` };
    try {
      const { cuerpo } = await pedir(`${robotUrl}/health`, { fetchImpl, timeout: 8000, headers: { "ngrok-skip-browser-warning": "1" } }, "Robot del Mac");
      if (cuerpo.loginRequired) return { conectado: false, detalle: "El robot del Mac está encendido pero sin sesión de Instagram: en el Mac, ejecuta «npm run login» en instagram-worker." };
      if (!cuerpo.authorizationConfigured) return { conectado: false, detalle: "El robot del Mac no tiene la clave de Flow (FLOW_CONSOLE_URL y FLOW_BROWSER_JOB_TOKEN)." };
      if (cuerpo.accountId && cuerpo.accountId !== cuentaId) return { conectado: false, detalle: "El robot del Mac tiene abierta otra cuenta de Instagram." };
      return { conectado: true, detalle: "Publica por n8n con el robot del Mac (encendido y con sesión)." };
    } catch (e) {
      return { conectado: false, detalle: `El robot del Mac no contesta: enciéndelo (Mac encendido, robot y ngrok). ${e.message}` };
    }
  }

  return { configurado, faltan, publicar, estado, asegurarFlujo, api, medios, cuentaId };
}
