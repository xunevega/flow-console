// Imágenes y vídeos en el volumen. Las rutas antiguas se siguen sirviendo porque los
// artículos ya publicados en el blog enlazan a ellas.
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import express from "express";
import { config, publicOrigin } from "./config.mjs";
import { fallo, ruta } from "./http.mjs";

const TIPOS = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "video/quicktime": ".mov",
};
const EXT_A_TIPO = Object.fromEntries(Object.entries(TIPOS).map(([t, e]) => [e, t]));
EXT_A_TIPO[".jpeg"] = "image/jpeg";

const dir = (...p) => path.join(config.dataDirectory, ...p);
const nombreSeguro = (n) => /^[A-Za-z0-9][A-Za-z0-9._-]{0,180}$/.test(String(n || ""));

// Rutas públicas -> carpetas del volumen.
const CARPETAS = {
  f: "media",
  publications: "instagram-media",
  instagram: "instagram-media",
  notes: "calendar-note-media",
};

export async function guardarMedia(dataUrl) {
  const m = String(dataUrl || "").match(/^data:([a-z]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/);
  if (!m || !TIPOS[m[1]]) throw fallo(400, "Sube una imagen JPG, PNG, WebP o GIF, o un vídeo MP4, WebM o MOV.");
  const bytes = Buffer.from(m[2], "base64");
  if (bytes.length > 200 * 1024 * 1024) throw fallo(413, "El archivo supera 200 MB.");
  const nombre = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${TIPOS[m[1]]}`;
  await fs.mkdir(dir("media"), { recursive: true });
  await fs.writeFile(dir("media", nombre), bytes, { mode: 0o600 });
  return { nombre, ruta: `/media/f/${nombre}`, tipo: m[1], bytes: bytes.length };
}

export async function guardarBytes(bytes, tipo) {
  if (!TIPOS[tipo]) throw new Error(`Tipo no admitido: ${tipo}`);
  const nombre = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${TIPOS[tipo]}`;
  await fs.mkdir(dir("media"), { recursive: true });
  await fs.writeFile(dir("media", nombre), bytes, { mode: 0o600 });
  return `/media/f/${nombre}`;
}

// Ruta local de un archivo nuestro a partir de su URL (absoluta o relativa), o null.
export function rutaLocal(url) {
  let pathname = "";
  try {
    pathname = new URL(String(url), "http://local").pathname;
  } catch {
    return null;
  }
  const lib = pathname.match(/^\/media\/publication-library\/([A-Za-z0-9_-]+)\/([^/]+)$/);
  if (lib && nombreSeguro(lib[2])) return dir("publication-library", lib[1], lib[2]);
  const m = pathname.match(/^\/media\/([a-z]+)\/([^/]+)$/);
  if (!m || !CARPETAS[m[1]] || !nombreSeguro(m[2])) return null;
  return dir(CARPETAS[m[1]], m[2]);
}

export function urlPublica(url) {
  if (!url) return "";
  if (/^https?:\/\//.test(url)) return url;
  return `${publicOrigin()}${url.startsWith("/") ? "" : "/"}${url}`;
}

export async function leerMedia(url) {
  const local = rutaLocal(url);
  if (local) {
    const bytes = await fs.readFile(local);
    return { bytes, tipo: EXT_A_TIPO[path.extname(local).toLowerCase()] || "application/octet-stream" };
  }
  const r = await fetch(url, { signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error(`No se pudo descargar el archivo (${r.status}).`);
  return { bytes: Buffer.from(await r.arrayBuffer()), tipo: String(r.headers.get("content-type") || "").split(";")[0].trim() };
}

export function montarMedia(app, requiereSesion) {
  const servir = (carpeta) => async (req, res) => {
    const archivo = req.params.archivo;
    if (!nombreSeguro(archivo)) return res.status(404).end();
    res.sendFile(dir(carpeta, archivo), { maxAge: "30d", dotfiles: "deny" }, (e) => e && !res.headersSent && res.status(404).end());
  };
  for (const [prefijo, carpeta] of Object.entries(CARPETAS)) app.get(`/media/${prefijo}/:archivo`, servir(carpeta));
  app.get("/media/publication-library/:destino/:archivo", (req, res) => {
    if (!/^[A-Za-z0-9_-]+$/.test(req.params.destino)) return res.status(404).end();
    return servir(path.join("publication-library", req.params.destino))(req, res);
  });

  app.post("/api/media", requiereSesion, express.json({ limit: "280mb" }), ruta(async (req) => guardarMedia(req.body?.dataUrl)));
}
