// Piezas comunes de los adaptadores de canal.
import crypto from "node:crypto";
import { marked } from "marked";

export const escapar = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const markdownAHtml = (md) => marked.parse(String(md || ""), { gfm: true, breaks: false });

export function markdownATexto(md) {
  return String(md || "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/(^|[^*])\*([^*]+)\*/g, "$1$2")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function cortarEnPalabra(texto, max) {
  const t = String(texto || "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const corte = t.slice(0, max);
  return `${corte.slice(0, Math.max(corte.lastIndexOf(" "), max - 20)).trim()}…`;
}

export function slugify(texto) {
  return String(texto || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "entrada";
}

// Huella del contenido que se aprueba. Si cambia, la aprobación deja de valer.
export function huella(v) {
  const contenido = {
    canal: v.canal,
    titulo: v.titulo || "",
    texto: v.texto || "",
    imagen: v.imagen_url || "",
    video: v.video_url || "",
    opciones: v.opciones || {},
  };
  return crypto.createHash("sha256").update(JSON.stringify(contenido)).digest("hex");
}

// Marca los enlaces a la web con UTM para poder medir qué pieza trae visitas.
const FUENTE = { linkedin: "linkedin", pinterest: "pinterest", youtube: "youtube", newsletter: "newsletter", instagram: "instagram", tiktok: "tiktok" };

export function conUtm(url, canal, versionId) {
  try {
    const u = new URL(url);
    if (!/(^|\.)aeternal-flow\.es$/i.test(u.hostname) || u.searchParams.has("utm_source")) return url;
    u.searchParams.set("utm_source", FUENTE[canal] || canal);
    u.searchParams.set("utm_medium", canal === "newsletter" ? "email" : "social");
    u.searchParams.set("utm_campaign", "flow");
    u.searchParams.set("utm_content", String(versionId).slice(0, 8));
    return u.toString();
  } catch {
    return url;
  }
}

export function marcarEnlaces(texto, canal, versionId) {
  return String(texto || "").replace(/https?:\/\/(?:www\.)?aeternal-flow\.es[^\s)"'<>\]]*/gi, (u) => conUtm(u, canal, versionId));
}
