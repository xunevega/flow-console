import ContentLibrary from "./ContentLibrary.jsx";
import {groupNoticeList,noticeMatchesId,noticeSearchMatches,selectedNoticeFromGroups} from "./notice-list.mjs";
import {reportOverview} from "./contract-report.mjs";
import useNoticeDraft from "./useNoticeDraft.js";
import useUnsavedChanges, { confirmWorkspaceNavigation } from "./useUnsavedChanges.js";
import "./workspace-ux.css";
import PublicationImageEditor from "./PublicationImageEditor.jsx";
import NotesWorkspace from "./NotesWorkspace.jsx";
import CalendarTimeGrid from "./CalendarTimeGrid.jsx";
import CalendarTaskRelations from "./CalendarTaskRelations.jsx";
import {calendarPublicationState, calendarTaskPublicationId, calendarTaskView, uniqueCalendarEvents} from "./calendar-data.mjs";
import {clock as calendarClock,duration as calendarDuration} from "./calendar-layout.mjs";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";

import Estadisticas from "./Estadisticas.jsx";
import Visibilidad from "./Visibilidad.jsx";
import MiVoz from "./MiVoz.jsx";
import Newsletter from "./Newsletter.jsx";
import { NEWSLETTER_SIGNUP_URL, ensureNewsletterContent, validatePublicationNewsletter, publicationBodyText, publicationTextFromHtml, publicationEditorContent } from "../publication-content.mjs";
import EditorialReview from "./EditorialReview.jsx";
import { Aviso } from "./AvisosFlow.jsx";
import { ETIQUETA } from "./notice-types.mjs";
import {confirmOutboundIntent,withOutboundApproval} from "./outbound-approval.js";
import StalledFolder, {StalledFolderFilter} from "./StalledFolder.jsx";
import {isStalledNotice,noticeInFolder,filterStalledNotices,stalledPublicationPresentation} from "./stalled-notices.mjs";
import {webNoticePresentation} from './web-notice.mjs';
const GROUP_COLORS = ["#4a7ab5", "#4a9e7a", "#7a60a8", "#c47a3a", "#c45050", "#8c8277"];
const GENERATOR_OPTIONS = {
  intencion: ["Crear", "Analizar", "Publicar", "Planificar", "Aprender"],
  objetivo: ["Vender", "Informar", "Enseñar", "Debatir", "Entretener"],
  tono: ["Directo", "Humor", "Polémico"],
  variantes: [1, 2, 3],
  materialTipo: ["Texto", "Imagen", "PDF", "URL", "Idea"],
};
const RAG_TYPES = ["ejemplo_copy", "spec", "nota", "prompt_previo"];
const RAG_UTILITIES = ["alta", "media", "baja"];
const RAG_CHUNKING = ["por secciones", "por párrafos", "documento completo", "por chunks", "descripcion + OCR"];
const RAG_TYPE_LABELS = {
  ejemplo_copy: "Ejemplo de copy",
  spec: "Especificación",
  nota: "Nota o referencia",
  prompt_previo: "Prompt previo",
};
const RAG_UTILITY_LABELS = {
  alta: "Valor alto",
  media: "Valor medio",
  baja: "Valor bajo",
};
const RAG_CHUNKING_LABELS = {
  "por secciones": "Dividir por secciones",
  "por párrafos": "Dividir por párrafos",
  "documento completo": "Guardar como documento completo",
  "por chunks": "Dividir en fragmentos",
  "descripcion + OCR": "Descripción + OCR",
};
const PUBLICATION_TARGET_COLORS = ["#c47a3a", "#4a7ab5", "#4a9e7a", "#7a60a8", "#c45050", "#8c8277"];
const PUBLICATION_PLATFORM_ICONS = {
  instagram: "◎",
  youtube: "▶",
  linkedin: "in",
  tiktok: "♪",
  pinterest: "P",
  blog: "✎",
  forums: "F",
};
const FORUM_WORKFLOW_PATTERN = /hn|hacker|indie hackers|quora|reddit|foro|forum|soroa|sora|community|comunidad/i;
const PUBLICATION_MEDIA_ASPECTS = [
  { id: "original", label: "Original", ratio: null, recommended: "Mantiene el tamaño y proporción del archivo original.", output: "Sin recorte" },
  { id: "1-1", label: "1:1", ratio: 1, width: 1080, height: 1080, recommended: "Recomendado 1080 x 1080 px.", output: "Cuadrado" },
  { id: "4-5", label: "4:5", ratio: 4 / 5, width: 1080, height: 1350, recommended: "Recomendado 1080 x 1350 px.", output: "Vertical feed" },
  { id: "16-9", label: "16:9", ratio: 16 / 9, width: 1920, height: 1080, recommended: "Recomendado 1920 x 1080 px.", output: "Horizontal" },
];
const CAPTION_COLORS = [
  ["#050505", "Negro"],
  ["#d24a4a", "Rojo"],
  ["#4a7ab5", "Azul"],
  ["#4a9e7a", "Verde"],
  ["#d6a536", "Amarillo"],
];

function toDatetimeLocalValue(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 16);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function isPastPublicationTime(value) {
  return new Date(value).getTime() <= Date.now();
}

function fromDatetimeLocalValue(value) {
  const text = String(value || "").trim();
  if (!text) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function formatLimit(value) {
  return Number(value || 0).toLocaleString("es-ES");
}

function readPlainTextFromEditor(editor) {
  return String(editor?.innerText || "").replace(/\n$/, "");
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function plainTextToCaptionHtml(value) {
  return escapeHtml(value).replace(/\n/g, "<br>");
}

function compactText(value) {
  return String(value || "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}


function sanitizeCaptionHtml(value) {
  const template = document.createElement("template");
  template.innerHTML = String(value || "");
  const allowedTags = new Set([
    "B", "STRONG", "I", "EM", "U", "S", "STRIKE", "BR", "DIV", "P", "SPAN", "HR",
    "H1", "H2", "H3", "H4", "BLOCKQUOTE", "A", "UL", "OL", "LI",
    "TABLE", "THEAD", "TBODY", "TFOOT", "TR", "TH", "TD", "FIGURE", "FIGCAPTION", "IMG",
  ]);
  const allowedColors = new Set(CAPTION_COLORS.map(([color]) => color.toLowerCase()));
  template.content.querySelectorAll("*").forEach((node) => {
    if (!allowedTags.has(node.tagName)) {
      node.replaceWith(document.createTextNode(node.textContent || ""));
      return;
    }
    const originalStyle = node.getAttribute("style") || "";
    const fontWeight = node.style?.fontWeight || "";
    const fontStyle = node.style?.fontStyle || "";
    const textDecoration = node.style?.textDecoration || "";
    const fontSize = node.style?.fontSize || "";
    const href = node.tagName === "A" ? node.getAttribute("href") || "" : "";
    const src = node.tagName === "IMG" ? node.getAttribute("src") || "" : "";
    const alt = node.tagName === "IMG" ? node.getAttribute("alt") || "" : "";
    [...node.attributes].forEach((attribute) => {
      if (attribute.name !== "style") node.removeAttribute(attribute.name);
    });
    const color = node.style?.color || "";
    node.removeAttribute("style");
    if (node.tagName === "IMG") {
      const validDataImage = /^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=]+$/i.test(src);
      let validRemoteImage = false;
      try {
        const imageUrl = new URL(src, window.location.origin);
        validRemoteImage = ["http:", "https:"].includes(imageUrl.protocol);
        if (validRemoteImage) node.setAttribute("src", imageUrl.href);
      } catch {
        // Invalid image URLs are removed by the guard below.
      }
      if (!validDataImage && !validRemoteImage) {
        node.remove();
        return;
      }
      if (validDataImage) node.setAttribute("src", src);
      node.setAttribute("alt", alt.slice(0, 120));
      node.setAttribute("loading", "lazy");
      return;
    }
    if (node.tagName === "A") {
      try {
        const url = new URL(href, window.location.origin);
        if (["http:", "https:", "mailto:"].includes(url.protocol)) {
          node.setAttribute("href", url.href);
          node.setAttribute("target", "_blank");
          node.setAttribute("rel", "noreferrer");
        }
      } catch {
        // Los enlaces no válidos se quedan como texto enlazado sin href.
      }
    }
    if (/bold|[6-9]00/.test(fontWeight) || /font-weight\s*:\s*(bold|[6-9]00)/i.test(originalStyle)) node.style.fontWeight = "700";
    if (/italic/.test(fontStyle) || /font-style\s*:\s*italic/i.test(originalStyle)) node.style.fontStyle = "italic";
    if (/underline/.test(textDecoration) || /text-decoration[^;]*underline/i.test(originalStyle)) node.style.textDecoration = "underline";
    if (/line-through/.test(textDecoration) || /text-decoration[^;]*line-through/i.test(originalStyle)) node.style.textDecoration = `${node.style.textDecoration || ""} line-through`.trim();
    const sizeMatch = `${fontSize};${originalStyle}`.match(/font-size\s*:\s*(16|18|20|22|24|28|32)px/i) || fontSize.match(/^(16|18|20|22|24|28|32)px$/i);
    if (sizeMatch) node.style.fontSize = `${sizeMatch[1]}px`;
    if (color) {
      const probe = document.createElement("span");
      probe.style.color = color;
      const normalized = probe.style.color.toLowerCase();
      const known = CAPTION_COLORS.find(([hex]) => {
        probe.style.color = hex;
        return probe.style.color.toLowerCase() === normalized || hex.toLowerCase() === normalized;
      });
      if (known || allowedColors.has(normalized)) node.style.color = known?.[0] || normalized;
    }
  });
  return template.innerHTML;
}

function formatInlineMarkdown(value) {
  return escapeHtml(value)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/__(.*?)__/g, "<strong>$1</strong>")
    .replace(/\*([^*<]+)\*/g, "<em>$1</em>")
    .replace(/`([^`]+)`/g, "<span>$1</span>");
}

function isMarkdownTableDivider(line) {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
}

function markdownTableCells(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function markdownTableToHtml(lines) {
  const header = markdownTableCells(lines[0] || "");
  const bodyRows = lines.slice(2).map(markdownTableCells).filter((row) => row.some(Boolean));
  if (!header.length || !bodyRows.length) return "";
  return [
    "<table><thead><tr>",
    header.map((cell) => `<th>${formatInlineMarkdown(cell)}</th>`).join(""),
    "</tr></thead><tbody>",
    bodyRows.map((row) => `<tr>${header.map((_, index) => `<td>${formatInlineMarkdown(row[index] || "")}</td>`).join("")}</tr>`).join(""),
    "</tbody></table>",
  ].join("");
}

async function copyRichText({ text, html }) {
  const plain = String(text || "");
  const cleanHtml = sanitizeCaptionHtml(html || plainTextToCaptionHtml(plain));
  if (navigator.clipboard?.write && window.ClipboardItem) {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/html": new Blob([cleanHtml], { type: "text/html" }),
        "text/plain": new Blob([plain], { type: "text/plain" }),
      }),
    ]);
    return;
  }
  await navigator.clipboard.writeText(plain);
}

function generatedTextToCaptionHtml(value) {
  const lines = String(value || "").replace(/\r\n/g, "\n").split("\n");
  const chunks = [];
  for (let index = 0; index < lines.length;) {
    const line = lines[index];
    const next = lines[index + 1] || "";
    if (line.includes("|") && isMarkdownTableDivider(next)) {
      const tableLines = [line, next];
      index += 2;
      while (index < lines.length && lines[index].includes("|") && lines[index].trim()) {
        tableLines.push(lines[index]);
        index += 1;
      }
      chunks.push(markdownTableToHtml(tableLines));
      continue;
    }
    const unorderedMatch = line.match(/^\s*(?:[-*•]\s+)(.+)$/);
    const orderedMatch = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (unorderedMatch || orderedMatch) {
      const ordered = Boolean(orderedMatch);
      const items = [];
      while (index < lines.length) {
        const current = lines[index];
        const match = current.match(ordered ? /^\s*\d+[.)]\s+(.+)$/ : /^\s*(?:[-*•]\s+)(.+)$/);
        if (!match) break;
        items.push(`<li>${formatInlineMarkdown(match[1])}</li>`);
        index += 1;
      }
      chunks.push(`<${ordered ? "ol" : "ul"}>${items.join("")}</${ordered ? "ol" : "ul"}>`);
      continue;
    }
    if (!line.trim()) {
      chunks.push("<br>");
      index += 1;
      continue;
    }
    chunks.push(`<div>${formatInlineMarkdown(line)}</div>`);
    index += 1;
  }
  return sanitizeCaptionHtml(chunks.filter(Boolean).join(""));
}

function loadImageFromDataUrl(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("No se pudo preparar la imagen"));
    image.src = dataUrl;
  });
}

// Las fotos del móvil o del Mac (4000 px, 6-15 MB) no van tal cual: LinkedIn e Instagram las
// reducen a su manera (y a veces las recortan o las rechazan) y Flow corta cualquier envío de más
// de 2 MB con un 413. Se dejan a un lado máximo de `maxSide` en JPEG; si ya caben, no se tocan.
const PUBLICATION_MAX_SIDE = 2048;
const GENERATOR_MAX_SIDE = 1600;
const SMALL_DATA_URL = 1.5 * 1024 * 1024;

async function shrinkImageDataUrl(dataUrl, maxSide = PUBLICATION_MAX_SIDE, quality = 0.9) {
  if (!/^data:image\/(jpeg|png|webp)/i.test(String(dataUrl || ""))) return dataUrl;
  const image = await loadImageFromDataUrl(dataUrl);
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (!width || !height) throw new Error("La imagen no tiene dimensiones válidas");
  const scale = Math.min(1, maxSide / Math.max(width, height));
  if (scale === 1 && dataUrl.length <= SMALL_DATA_URL) return dataUrl;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (!context) return dataUrl;
  // JPEG no tiene transparencia: el fondo de un PNG transparente queda blanco, no negro.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", quality);
}

async function formatPublicationImage(dataUrl, aspectId) {
  const format = PUBLICATION_MEDIA_ASPECTS.find((item) => item.id === aspectId);
  if (!format?.ratio) return shrinkImageDataUrl(dataUrl, PUBLICATION_MAX_SIDE);
  const image = await loadImageFromDataUrl(dataUrl);
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (!width || !height) throw new Error("La imagen no tiene dimensiones válidas");
  const sourceRatio = width / height;
  let cropWidth = width;
  let cropHeight = height;
  if (sourceRatio > format.ratio) {
    cropWidth = height * format.ratio;
  } else {
    cropHeight = width / format.ratio;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(format.width || cropWidth));
  canvas.height = Math.max(1, Math.round(format.height || cropHeight));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No se pudo recortar la imagen");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(
    image,
    Math.max(0, (width - cropWidth) / 2),
    Math.max(0, (height - cropHeight) / 2),
    cropWidth,
    cropHeight,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  return canvas.toDataURL("image/jpeg", 0.92);
}

async function fitInstagramImage(dataUrl) {
  const image = await loadImageFromDataUrl(dataUrl);
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (!width || !height) throw new Error("La imagen no tiene dimensiones válidas");
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1080;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No se pudo preparar la imagen para Instagram");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, 1080, 1080);
  context.imageSmoothingQuality = "high";
  const scale = 1080 / Math.max(width, height);
  const w = width * scale, h = height * scale;
  context.drawImage(image, (1080 - w) / 2, (1080 - h) / 2, w, h);
  return canvas.toDataURL("image/jpeg", 0.95);
}

function trainingUrlNotice(value) {
  const trimmed = String(value || "").trim();
  if (!/^https?:\/\/\S+$/i.test(trimmed)) return "";
  let url;
  try {
    url = new URL(trimmed);
  } catch {
    return "";
  }
  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  const pathname = url.pathname.toLowerCase();
  const youtube = /(^|\.)youtube\.com$|(^|\.)youtu\.be$/.test(host);
  const visualGallery = /(^|\.)pinterest\./.test(host) || /\/search\/pins|\/pin\//.test(pathname);
  if (/\.(png|jpe?g|webp|gif|avif)(\?.*)?$/i.test(trimmed)) {
    return "Imagen detectada: se valora contenido visual, texto visible, estilo y temas sin inventar contexto.";
  }
  if (youtube && (/\/(@|channel\/|c\/|user\/)/i.test(url.pathname) || pathname === "/")) {
    return "Canal detectado: perfil contextual del autor, temas, postura y estilo. No se resume todo el canal.";
  }
  if (youtube && (host === "youtu.be" || pathname === "/watch" || pathname.startsWith("/shorts/"))) {
    return "Video detectado: se valora solo este video, con tesis, postura e ideas reutilizables.";
  }
  if (visualGallery) {
    return "Galería visual detectada: se guardan rasgos de estilo, temas visuales y pistas para prompts de imagen.";
  }
  if (/(^|\.)(instagram\.com|tiktok\.com|linkedin\.com|substack\.com|medium\.com)$/.test(host)
    && pathname.split("/").filter(Boolean).length <= 2) {
    return "Perfil detectado: valoración contextual de la cuenta, bio, temas, tono, postura pública y límites de confianza.";
  }
  return "URL detectada: se trata como página completa y se valora qué aporta al generador.";
}

function ragTypeLabel(value) {
  return RAG_TYPE_LABELS[value] || String(value || "Nota o referencia");
}

function ragUtilityLabel(value) {
  return RAG_UTILITY_LABELS[value] || String(value || "Valor medio");
}

function ragChunkingLabel(value) {
  return RAG_CHUNKING_LABELS[value] || String(value || "Dividir por párrafos");
}

function splitCommaText(value) {
  return String(value || "").split(",").map((item) => item.trim()).filter(Boolean);
}

function unwrapGeneratedText(value) {
  let text = typeof value === "string" ? value : JSON.stringify(value ?? "", null, 2);
  text = text.trim();
  const fenced = text.match(/^```(?:json|markdown|md|text)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) text = fenced[1].trim();
  text = text
    .replace(/^```(?:json|markdown|md|text)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed?.variantes)) return parsed.variantes.flatMap(unwrapGeneratedText);
    if (Array.isArray(parsed?.variants)) return parsed.variants.flatMap(unwrapGeneratedText);
    if (typeof parsed?.texto === "string") return unwrapGeneratedText(parsed.texto);
    if (typeof parsed?.text === "string") return unwrapGeneratedText(parsed.text);
    if (typeof parsed?.output === "string") return unwrapGeneratedText(parsed.output);
    if (typeof parsed === "string") return unwrapGeneratedText(parsed);
  } catch {
    // Not JSON; keep cleaning it as plain generated copy.
  }
  const jsonStart = text.indexOf("{");
  const jsonEnd = text.lastIndexOf("}");
  if (jsonStart >= 0 && jsonEnd > jsonStart) {
    try {
      const parsed = JSON.parse(text.slice(jsonStart, jsonEnd + 1));
      if (Array.isArray(parsed?.variantes)) return parsed.variantes.flatMap(unwrapGeneratedText);
      if (Array.isArray(parsed?.variants)) return parsed.variants.flatMap(unwrapGeneratedText);
    } catch {
      // Fall through to partial JSON cleanup.
    }
  }
  const partialVariant = text.match(/["']?variantes?["']?\s*:\s*\[\s*([\s\S]*)$/i)
    || text.match(/["']?variants?["']?\s*:\s*\[\s*([\s\S]*)$/i);
  if (partialVariant) {
    text = partialVariant[1]
      .replace(/^\s*["']/, "")
      .replace(/["']?\s*\]\s*\}?\s*$/i, "")
      .replace(/["']?\s*,\s*["']?$/i, "")
      .trim();
  }
  return [
    text
      .replace(/\\n/g, "\n")
      .replace(/\\"/g, "\"")
      .replace(/\\\\/g, "\\")
      .replace(/^["']|["']$/g, "")
      .trim(),
  ].filter(Boolean);
}

function normalizeGeneratedVariants(values) {
  return (Array.isArray(values) ? values : [values])
    .flatMap(unwrapGeneratedText)
    .map((item) => String(item || "").trim())
    .filter(Boolean);
}

function cleanErrorMessage(value, fallback = "No se pudo completar la operación") {
  const raw = String(value || "").trim();
  if (!raw) return fallback;
  return raw
    .replace(/^Error:\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function api(path, options = {}) {
  return fetch(`/api${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
  }).then(async (response) => {
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = cleanErrorMessage(body.error || body.message || `HTTP ${response.status}`);
      const area = body.area ? `${body.area}: ` : "";
      throw Object.assign(new Error(`${area}${message}`), { response:body, status:response.status });
    }
    return body;
  });
}

function correctionReceiptMessage(receipt) {
  if(receipt?.status === "already_recorded" && receipt.stored)return "La corrección de esta versión ya estaba registrada en Cerebro.";
  if (receipt?.status === "queued" && receipt.stored) return "Corrección guardada en la cola de Cerebro. El análisis está pendiente; puedes consultar su resultado en Mi voz.";
  if (receipt?.status === "learned" && receipt.stored) return `Corrección guardada: ${receipt.lessonCount} ${receipt.lessonCount === 1 ? "lección extraída" : "lecciones extraídas"}. Puedes revisarlas en Mi voz.`;
  if (receipt?.status === "no_lessons" && receipt.stored) return `Corrección guardada, sin lecciones nuevas. ${receipt.reason || "El cambio no aporta una regla general de estilo."}`;
  if (receipt?.status === "unchanged") return "No hay cambios entre el texto original y el corregido.";
  if (receipt?.stored) return "La corrección se guardó, pero el análisis no se completó. Reintenta el feedback para obtener un resultado.";
  return "No se pudo confirmar el registro de la corrección en Cerebro.";
}

function relativeTime(value) {
  if (!value) return "nunca";
  const minutes = Math.floor((Date.now() - new Date(value).getTime()) / 60000);
  if (minutes < 1) return "ahora";
  if (minutes < 60) return `hace ${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours}h`;
  return `hace ${Math.floor(hours / 24)}d`;
}

function duration(start, end) {
  if (!start || !end) return "—";
  return `${Math.max(0, (new Date(end) - new Date(start)) / 1000).toFixed(1)}s`;
}

function statusTone(status) {
  if (["success", "managed"].includes(status)) return "success";
  if (status === "ignored") return "muted";
  if (["error", "crashed", "canceled"].includes(status)) return "error";
  if (["running", "new", "waiting", "schedule", "scheduled", "publishing"].includes(status)) return "running";
  return "muted";
}

const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
// Festivos nacionales y autonómicos de Asturias; sin fiestas municipales.
// BOE-A-2025-21667 (2026) y BOE-A-2026-21254 (2027).
const ASTURIAS_HOLIDAYS = {
  "2026-01-01": "Año Nuevo",
  "2026-01-06": "Epifanía del Señor",
  "2026-04-02": "Jueves Santo",
  "2026-04-03": "Viernes Santo",
  "2026-05-01": "Fiesta del Trabajo",
  "2026-08-15": "Asunción de la Virgen",
  "2026-09-08": "Día de Asturias",
  "2026-10-12": "Fiesta Nacional de España",
  "2026-11-02": "Día siguiente a Todos los Santos",
  "2026-12-07": "Lunes siguiente al Día de la Constitución Española",
  "2026-12-08": "Inmaculada Concepción",
  "2026-12-25": "Natividad del Señor",
  "2027-01-01": "Año Nuevo",
  "2027-01-06": "Epifanía del Señor",
  "2027-03-25": "Jueves Santo",
  "2027-03-26": "Viernes Santo",
  "2027-05-01": "Fiesta del Trabajo",
  "2027-08-16": "Lunes siguiente a asunción de la Virgen",
  "2027-09-08": "Día de Asturias",
  "2027-10-12": "Fiesta Nacional de España",
  "2027-11-01": "Todos los Santos",
  "2027-12-06": "Día de la Constitución Española",
  "2027-12-08": "Inmaculada Concepción",
  "2027-12-25": "Natividad del Señor"
};
const TASK_STATUSES = [
  ["pending", "Pendiente"],
  ["pending_confirmation", "Pendiente confirmación"],
  ["done", "Hecho"],
  ["ignored", "Ignorar"],
  ["blocked", "Bloqueada"],
];
const TASK_REPEATS = [
  ["none", "No repetir"],
  ["weekly", "Cada semana"],
  ["biweekly", "Cada 2 semanas"],
  ["triweekly", "Cada 3 semanas"],
  ["monthly", "Cada mes"],
];
const DEFAULT_TASK_TIME = "12:00";
const DEFAULT_REPEAT_COUNT = 12;
const GENERIC_TASK_PROJECT = "__generic_task__";
const STATS_TEMPLATE_ROWS = [
  { channel: "GA4 Web", publications: 0, impressions: 0, interactions: 0, clicks: 0 },
];
const WEEKDAY_LONG = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
function taskTone(status) {
  if (status === "done") return "success";
  if (status === "ignored") return "muted";
  if (status === "blocked") return "error";
  return "running";
}

function publicationTargetForTask(task, targets) {
  const project = String(task?.project || "").trim().toLowerCase();
  const title = String(task?.title || "").trim().toLowerCase();
  return targets.find((target) => {
    const id = String(target.id || "").toLowerCase();
    const name = String(target.name || "").toLowerCase();
    return project === name || project === id || title.includes(name) || title.includes(id);
  }) || null;
}

function isInstagramTaskClient(task) {
  const text = `${task?.title || ""} ${task?.project || ""}`.toLowerCase();
  return text.includes("instagram");
}

function firstUrlInText(value) {
  return String(value || "").match(/https?:\/\/\S+/i)?.[0] || "";
}

function manualPublicationLabel(target, task) {
  const value = `${target?.id || ""} ${target?.name || ""} ${task?.title || ""}`.toLowerCase();
  if (value.includes("blog")) return "Preparar Blog";
  if (/v[ií]deo|video|short|reel/.test(value)) return "Preparar vídeo";
  if (/art[ií]culo|article/.test(value)) return "Preparar artículo";
  if (/pista|idea|nota/.test(value)) return "Preparar pista";
  return `Preparar ${target?.name || "publicación"}`;
}

function workflowRunMessage(result = {}, fallback = "Workflow lanzado desde Flow Console.") {
  const raw = typeof result.message === "string" ? result.message.trim() : "";
  if (result.nextStep) return result.nextStep;
  if (!raw || /^\{?"?message"?\s*:\s*"?workflow was started"?\}?$/i.test(raw)) return fallback;
  if (/workflow was started|workflow iniciado/i.test(raw)) return fallback;
  return raw;
}

function isHnMonitorNotice(notice = {}) {
  return notice?.workflowId === "hnDataImporterMonitor" || /hn|hacker/i.test(notice?.workflowName || "");
}

function workflowRunButtonLabel(notice = {}, busy = false) {
  if (busy) return "EJECUTANDO...";
  if (isHnMonitorNotice(notice)) return "BUSCAR NUEVAS SEÑALES";
  return "EJECUTAR FLOW";
}

function workflowRunHint(notice = {}) {
  if (isHnMonitorNotice(notice)) {
    return "Ejecuta otra vez el monitor de Hacker News: busca señales nuevas, recalcula avisos y deja un nuevo resultado si encuentra algo útil.";
  }
  return "Ejecuta otra vez el workflow de n8n asociado a este aviso y deja el resultado como nuevo aviso cuando termine.";
}

function publicationTargetIdFromSignal(signal = {}) {
  const payload = signal.payload || {};
  const explicit = String(signal.actionTarget || payload.actionTarget || payload.targetId || "").toLowerCase().trim();
  const value = [
    payload.channel,
    payload.intent,
    payload.what,
    payload.why,
    payload.recommendation,
    payload.platform,
    signal.title,
    signal.subtitle,
    signal.fullText,
  ].join(" ").toLowerCase();
  if (/stats|ga4|metric|medici[oó]n|measurement|utm|landing|p[aá]gina para medir|antes de pagar anuncios|antes de invertir en google ads/.test(`${explicit} ${value}`)) return "";
  if (explicit) return explicit.replace(/^publications?:/, "");
  if (value.includes("pinterest")) return "pinterest";
  if (value.includes("linkedin")) return "linkedin";
  if (value.includes("instagram")) return "instagram";
  if (value.includes("youtube")) return "youtube";
  if (value.includes("tiktok")) return "tiktok";
  if (/\bblog\b/.test(value)) return "blog";
  return "";
}

function publicationTargetLabel(targetId = "") {
  const labels = {
    newsletter: "Newsletter",
    blog: "Blog/Web",
    instagram: "Instagram",
    linkedin: "LinkedIn",
    pinterest: "Pinterest",
    tiktok: "TikTok",
    youtube: "YouTube",
  };
  return labels[targetId] || "publicaciones";
}

function calendarSignalAdvice(signal = {}) {
  const payload = signal.payload || {};
  const text = String(signal.fullText || payload.recommendation || signal.subtitle || "").trim();
  const lines = text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const what = String(payload.what || payload.title || signal.title || "").trim();
  const why = String(payload.why || payload.reason || payload.rationale || "").trim()
    || lines.find((line) => /^por qu[eé]/i.test(line))?.replace(/^por qu[eé]\s*(encaja|hacerlo)?\s*:\s*/i, "")
    || lines.find((line) => /^motivo:/i.test(line))?.replace(/^motivo:\s*/i, "")
    || "";
  const action = lines.find((line) => /^formato recomendado:/i.test(line))
    || lines.find((line) => /^enfoque:/i.test(line))
    || lines[0]
    || "";
  return {
    what: what || action || "Revisar recomendación del cerebro.",
    why,
    summary: lines.slice(0, 4).join(" "),
  };
}

function calendarSignalDetails(signal = {}) {
  const payload = signal.payload || {};
  const text = String(signal.fullText || payload.recommendation || signal.subtitle || "").trim();
  const lines = text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const sourceUrl = firstUrlInText(payload.link)
    || firstUrlInText(payload.url)
    || firstUrlInText(payload.sourceUrl)
    || firstUrlInText(text);
  const newsTitle = String(payload.newsTitle || payload.headline || payload.title || "").trim()
    || lines.find((line) => /noticia|tema|tendencia/i.test(line))?.replace(/^(aprovecha esta noticia\/tema|noticia|tema|tendencia)\s*:\s*/i, "")
    || String(signal.title || "").replace(/^Comentar tendencia:\s*/i, "").trim();
  const sourceName = String(payload.source || payload.publisher || payload.site || "").trim();
  const channel = String(payload.channel || payload.actionTarget || signal.actionTarget || "").trim();
  const recommendation = String(payload.recommendation || "").trim();
  const body = recommendation || text;
  return {
    newsTitle,
    sourceName,
    sourceUrl,
    channel,
    body,
  };
}

function noticeDestinationIssue(notice = {}) {
  const body = String(notice.body || "");
  const text = `${notice.subject || ""}\n${notice.preview || ""}\n${body}`.toLowerCase();
  const recommendsExternalLink = /(enlace|link|url|landing|destino)/i.test(text) && /\b(hn|hacker news)\b/i.test(text);
  const recommendsOwnArticle = /art[ií]culo propio|entrada propia|post propio|borrador divulgativo|publicaci[oó]n propia/i.test(text);
  if (!recommendsExternalLink || !recommendsOwnArticle) return null;
  const explicitDestination = /(?:landing|destino|url final|enlace final|link final|art[ií]culo publicado|publicar en)\s*:\s*https?:\/\//i.test(body);
  const nonSourceUrls = (notice.urls || []).filter((url) => !/news\.ycombinator\.com|ycombinator\.com|hackernews/i.test(url));
  if (explicitDestination || nonSourceUrls.length) return null;
  return {
    title: "Falta URL de destino",
    detail: "El aviso recomienda artículo propio + enlace en HN, pero solo hay fuente/contexto. Antes de ejecutarlo hay que crear o elegir la landing/artículo propio y poner su URL.",
  };
}

function taskStatusLabel(status) {
  return TASK_STATUSES.find(([value]) => value === status)?.[1] || "Pendiente";
}

function signalTone(status, eventStatus) {
  if (status === "managed") return "success";
  if (status === "ignored") return "muted";
  if (statusTone(eventStatus) === "error") return "error";
  return "running";
}

function executionStatusLabel(status) {
  const value = String(status || "").toLowerCase();
  if (value === "success") return "Ejecución OK";
  if (value === "running") return "En ejecución";
  if (["error", "crashed"].includes(value)) return "Error";
  if (value === "canceled") return "Cancelada";
  if (value === "managed") return "Gestionado";
  if (value === "ignored") return "Ignorado";
  return status || "Sin estado";
}

function extractDraftText(body = "") {
  const text = String(body || "").trim();
  const draftMatch = text.match(/(?:^|\n)\s*Borrador\s*\n+([\s\S]*)$/i);
  if (!draftMatch) return text;
  return draftMatch[1]
    .replace(/^\s*(Comentario|Respuesta|Borrador)\s*:\s*/i, "")
    .trim();
}

function forumPublicationUrl(notice = {}, forum = {}) {
  const value = `${forum.name || ""} ${forum.detail || ""} ${notice.workflowName || ""} ${notice.channel || ""} ${notice.subject || ""}`.toLowerCase();
  const explicitForm = String(notice.formUrl || "").trim();
  if (explicitForm) return explicitForm;
  if (/hacker|hn|ycombinator/.test(value)) return "https://news.ycombinator.com/submit";
  if (/indie\s*hackers|indiehackers/.test(value)) return "https://www.indiehackers.com/new-post";
  if (/reddit/.test(value)) return "https://www.reddit.com/submit";
  if (/quora/.test(value)) return "https://www.quora.com/";
  return notice.urls?.find((url) => !/api|webhook|localhost/i.test(url)) || "";
}

function forumPublicationLabel(notice = {}, forum = {}) {
  const value = `${forum.name || ""} ${forum.detail || ""} ${notice.workflowName || ""}`.toLowerCase();
  if (/hacker|hn|ycombinator/.test(value)) return "ABRIR HACKER NEWS";
  if (/indie\s*hackers|indiehackers/.test(value)) return "ABRIR INDIE HACKERS";
  if (/reddit/.test(value)) return "ABRIR REDDIT";
  if (/quora/.test(value)) return "ABRIR QUORA";
  return "ABRIR FORO";
}

function formatStatsNumber(value) {
  return Number(value || 0).toLocaleString("es-ES");
}

function formatStatsPercent(value) {
  return `${Number(value || 0).toLocaleString("es-ES", { maximumFractionDigits: 2 })} %`;
}

function formatStatsSeconds(value) {
  const seconds = Math.round(Number(value || 0));
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return remainingSeconds ? `${minutes} min ${remainingSeconds} s` : `${minutes} min`;
}

function cleanStatsInput(value) {
  return Math.max(0, Math.round(Number(value) || 0));
}

function isConfirmedPublicationStatus(status) {
  return /(^|_)(published|posted|uploaded|created|done|success)(_|$)/i.test(String(status || ""));
}

function isPublicationAwaitingConfirmation(status) {
  return /pending_confirmation|received_by_delivery|received_by_external|sent_to_external_flow|received_by_n8n|queued|ready_for_oauth/i.test(String(status || ""));
}

function externalDeliveryStatuses(value) {
  const legacyExternal = `received_by_${"external"}_${"workflow"}`;
  const legacyWorker = `received_by_${"external"}_${"worker"}`;
  return ["received_by_delivery_service", "sent_to_external_flow", "received_by_n8n", legacyExternal, legacyWorker].includes(value);
}

function publicationStatusLabel(status, action, targetId = "") {
  const value = String(status || "");
  if(value==='authorized_job_ready')return 'Entrega autorizada · preparada';
  if(value==='external_publishing')return 'Publicando en el Mac';
  if(value==='publication_uncertain')return 'Pendiente de comprobar';
  if(value==='publication_failed')return 'Publicación detenida';
  if (targetId === "youtube" && value === "uploaded_to_youtube") return "Subido a YouTube";
  if (targetId === "pinterest" && value === "created_on_pinterest") return "Publicado en Pinterest";
  if (targetId === "tiktok" && value === "pending_confirmation") return "Preparado para revisar";
  if (targetId === "instagram" && value === "pending_confirmation") return "Pendiente de publicar";
  if (value === "robot_queued") return "En cola: lo publica el robot del Mac";
  if (value === "robot_publishing") return "El robot del Mac lo está publicando";
  if (isConfirmedPublicationStatus(value)) return "Publicado";
  if (value === "pending_confirmation") return "Publicación no confirmada";
  if (value === "awaiting_owner_approval" || value === "scheduled_awaiting_approval") return "Pendiente de tu autorización";
  if (action === "schedule" || value === "scheduled") return "Fecha prevista · requiere autorización";
  if (action === "review" || value === "pending_publication") return "Pendiente";
  if (targetId === "youtube" && externalDeliveryStatuses(value)) return "YouTube API pendiente";
  if (targetId === "pinterest" && externalDeliveryStatuses(value)) return "Pinterest API pendiente";
  if (externalDeliveryStatuses(value)) return "Entrega recibida";
  if (["queued", "youtube_ready_for_oauth_upload"].includes(value)) return "En cola";
  if (value === "draft") return "Borrador";
  if (value === "error") return "Error";
  return value || "Registrado";
}

// Fecha de una entrada del historial; sin fecha guardada, no se inventa la de ahora.
function publicationDateLabel(post) {
  const value = post?.scheduledAt || post?.publishedAt || post?.createdAt;
  return value ? ` · ${new Date(value).toLocaleString("es-ES")}` : "";
}

function publicationResultMessage(action, post, targetName) {
  if (action === "draft") return `Borrador guardado en ${targetName}. No aprende hasta publicar o confirmar.`;
  if (action === "schedule") return `Fecha guardada para ${targetName}. La entrega queda retenida: tendrás que revisarla y autorizarla expresamente.`;
  const status = String(post?.status || "");
  const url = post?.publicUrl || post?.result?.publicUrl || post?.result?.url || "";
  const targetId = String(post?.targetId || post?.target?.id || "");
  if(status==='publication_uncertain')return 'Comprueba Instagram antes de volver a publicar. Flow no repetirá esta entrega automáticamente.';
  if(status==='publication_failed')return `Publicación detenida en ${targetName}. ${post.lastError||'Revisa el motivo en Atascos.'}`;
  if (targetId === "youtube" && status === "uploaded_to_youtube") {
    const privacy = post?.result?.privacyStatus ? ` (${post.result.privacyStatus})` : "";
    return url ? `Subido a YouTube${privacy}: ${url}` : `Subido a YouTube${privacy}.`;
  }
  if (targetId === "pinterest" && status === "created_on_pinterest") {
    return url ? `Publicado en Pinterest: ${url}` : "Publicado en Pinterest.";
  }
  if (targetId === "tiktok" && status === "pending_confirmation") {
    return url ? `TikTok preparado para revisar: ${url}` : "TikTok preparado para revisar.";
  }
  if (targetId === "instagram" && post?.deliveryMode === "a mano") {
    return "Paquete guardado. Descarga la imagen y copia el texto desde esta pantalla. Después de publicarlo en Instagram, marca «Ya publicado» en el historial.";
  }
  if (status === "robot_queued") {
    return "Artículo en cola. El robot del Mac lo publicará en LinkedIn en unos minutos (con el Mac encendido) y aquí pondrá el enlace.";
  }
  if (isConfirmedPublicationStatus(status)) {
    return url ? `Publicado en ${targetName}: ${url}` : `Publicado en ${targetName}.`;
  }
  if (isPublicationAwaitingConfirmation(status)) {
    if (targetId === "youtube") return "YouTube API recibió la solicitud, subida no confirmada.";
    if (targetId === "pinterest") return "Pinterest API recibió la solicitud, publicación no confirmada.";
    return `Entrega recibida en ${targetName}. Publicación real no confirmada.`;
  }
  return `${publicationStatusLabel(status, action, targetId)} en ${targetName}. Publicación real no confirmada.`;
}

function StatusMessage({ value }) {
  const text = String(value || "");
  const absolute = text.match(/https?:\/\/\S+/)?.[0] || "";
  const relative = text.match(/\/oauth\/[\w/-]+/)?.[0] || "";
  const url = absolute || relative;
  if (!url) return text;
  const before = text.slice(0, text.indexOf(url)).replace(/:\s*$/, "");
  const after = text.slice(text.indexOf(url) + url.length);
  return (
    <>
      {before ? <span>{before} </span> : null}
      <a href={url} target={absolute ? "_blank" : undefined} rel={absolute ? "noreferrer" : undefined}>
        {absolute ? "Abrir enlace" : url}
      </a>
      {after ? <span>{after}</span> : null}
    </>
  );
}

function publicationIcon(name) {
  const words = String(name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .match(/[a-z0-9]+/gi) || [];
  return `${words[0]?.[0] || "P"}${words[1]?.[0] || words[0]?.[1] || ""}`.toUpperCase();
}

function platformIcon(target) {
  return PUBLICATION_PLATFORM_ICONS[target?.id] || PUBLICATION_PLATFORM_ICONS[String(target?.name || "").toLowerCase()] || target?.icon || publicationIcon(target?.name);
}

function dateKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function sameDate(left, right) {
  return dateKey(left) === dateKey(right);
}

function monthCells(year, month) {
  const first = new Date(year, month, 1);
  const last = new Date(year, month + 1, 0);
  const offset = (first.getDay() + 6) % 7;
  const trailing = 6 - ((last.getDay() + 6) % 7);
  const start = new Date(year, month, 1 - offset);
  const length = offset + last.getDate() + trailing;
  return Array.from({ length }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return date;
  });
}

function StatusDot({ status }) {
  return <span className={`status-dot ${statusTone(status)}`} />;
}

function Button({ children, kind = "ghost", className = "", ...props }) {
  return (
    <button className={`button ${kind} ${className}`} {...props}>
      {children}
    </button>
  );
}

function GroupModal({ group, onSave, onDelete, onClose }) {
  const [name, setName] = useState(group?.name || "");
  const [color, setColor] = useState(group?.color || GROUP_COLORS[0]);

  function submit(event) {
    event.preventDefault();
    if (!name.trim()) return;
    onSave({ id: group?.id || crypto.randomUUID(), name: name.trim(), color });
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <form className="modal-card" onSubmit={submit} onMouseDown={(event) => event.stopPropagation()}>
        <div>
          <div className="eyebrow">ORGANIZACIÓN</div>
          <h3>{group ? "Editar grupo" : "Nuevo grupo"}</h3>
        </div>
        <label>
          Nombre
          <input value={name} onChange={(event) => setName(event.target.value)} autoFocus />
        </label>
        <fieldset>
          <legend>Color</legend>
          <div className="color-picker">
            {GROUP_COLORS.map((option) => (
              <button
                key={option}
                type="button"
                className={color === option ? "selected" : ""}
                style={{ background: option }}
                aria-label={`Color ${option}`}
                onClick={() => setColor(option)}
              />
            ))}
          </div>
        </fieldset>
        <div className="modal-actions">
          {group && <Button type="button" kind="danger" onClick={() => onDelete(group.id)}>ELIMINAR</Button>}
          <span />
          <Button type="button" onClick={onClose}>CANCELAR</Button>
          <Button kind="primary" disabled={!name.trim()}>GUARDAR</Button>
        </div>
      </form>
    </div>
  );
}

function Login({ configured, onLogin }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/login", { method: "POST", body: JSON.stringify({ password }) });
      onLogin();
    } catch (loginError) {
      setError(loginError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-shell">
      <form className="login-card" onSubmit={submit}>
        <div className="eyebrow">OPERACIONES PRIVADAS</div>
        <h1>Flow Console</h1>
        <p>Consola privada de calendario, publicaciones, avisos y memoria editorial.</p>
        {!configured && (
          <div className="notice error">
            Faltan variables del servidor. Revisa <code>.env.example</code>.
          </div>
        )}
        <label>
          Contraseña
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            autoFocus
          />
        </label>
        {error && <div className="form-error">{error}</div>}
        <Button kind="primary" disabled={!configured || busy}>
          {busy ? "ENTRANDO..." : "ENTRAR"}
        </Button>
      </form>
    </main>
  );
}

function WorkflowList({ workflows, selectedId, onSelect, groupConfig, onEditGroup, onCreateGroup }) {
  const groups = useMemo(
    () =>
      groupConfig.groups.map((group) => ({
        ...group,
        workflows: workflows.filter((workflow) => groupConfig.assignments[workflow.id] === group.id),
      })),
    [workflows, groupConfig],
  );
  const ungrouped = workflows.filter((workflow) => !groupConfig.assignments[workflow.id]);

  return (
    <aside className="sidebar">
      <div className="sidebar-heading">
        <div>
          <strong>Workflows</strong>
          <span>{workflows.filter((workflow) => workflow.active).length} activos</span>
        </div>
        <Button onClick={onCreateGroup}>+ GRUPO</Button>
      </div>
      <div className="workflow-groups-scroll">
        <div className="workflow-groups">
          {groups.map((group) => (
            <section key={group.id}>
              <div className="group-heading">
                <i style={{ background: group.color }} />
                <span>{group.name}</span>
                <b>{group.workflows.length}</b>
                <button className="group-edit" onClick={() => onEditGroup(group)} aria-label={`Editar ${group.name}`}>•••</button>
              </div>
              {group.workflows.map((workflow) => (
                <button
                  key={workflow.id}
                  className={`workflow-row ${selectedId === workflow.id ? "selected" : ""}`}
                  onClick={() => onSelect(workflow.id)}
                >
                  <div>
                    <StatusDot status={workflow.active ? "success" : "muted"} />
                    <strong>{workflow.name}</strong>
                  </div>
                  <span>
                    {workflow.lastExecution?.status || "sin ejecuciones"} ·{" "}
                    {relativeTime(workflow.lastExecution?.startedAt)}
                  </span>
                </button>
              ))}
            </section>
          ))}
          {ungrouped.length > 0 && (
            <section>
              <div className="group-heading">
                <i style={{ background: "#aaa096" }} />
                <span>Sin grupo</span>
                <b>{ungrouped.length}</b>
              </div>
              {ungrouped.map((workflow) => (
                <button
                  key={workflow.id}
                  className={`workflow-row ${selectedId === workflow.id ? "selected" : ""}`}
                  onClick={() => onSelect(workflow.id)}
                >
                  <div><StatusDot status={workflow.active ? "success" : "muted"} /><strong>{workflow.name}</strong></div>
                  <span>{workflow.lastExecution?.status || "sin ejecuciones"} · {relativeTime(workflow.lastExecution?.startedAt)}</span>
                </button>
              ))}
            </section>
          )}
        </div>
      </div>
    </aside>
  );
}

function ExecutionList({ executions, selectedId, onSelect }) {
  if (!executions.length) return <div className="empty">Sin ejecuciones registradas.</div>;
  return (
    <div className="execution-list">
      {executions.map((execution) => (
        <button
          key={execution.id}
          className={selectedId === execution.id ? "selected" : ""}
          onClick={() => onSelect(execution.id)}
        >
          <StatusDot status={execution.status} />
          <span>
            <strong>#{execution.id}</strong>
            <small>{new Date(execution.startedAt).toLocaleString("es-ES")}</small>
          </span>
          <b className={statusTone(execution.status)}>{execution.status}</b>
          <em>{duration(execution.startedAt, execution.stoppedAt)}</em>
        </button>
      ))}
    </div>
  );
}

function WorkflowDetail({ workflow, onRefresh, groups, groupId, onAssignGroup, calendarContext, onCloseCalendarContext }) {
  const [executions, setExecutions] = useState([]);
  const [selectedExecutionId, setSelectedExecutionId] = useState(null);
  const [executionError, setExecutionError] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const loadExecutions = useCallback(async () => {
    if (!workflow) return;
    setError("");
    try {
      const result = await api(`/workflows/${workflow.id}/executions`);
      setExecutions(result.executions);
      const nextId = result.executions[0]?.id || null;
      setSelectedExecutionId(nextId);
      if (nextId) {
        const detail = await api(`/executions/${nextId}`);
        setExecutionError(detail.error);
      } else {
        setExecutionError(null);
      }
    } catch (loadError) {
      setError(loadError.message);
    }
  }, [workflow]);

  useEffect(() => {
    setSelectedExecutionId(null);
    setExecutionError(null);
    loadExecutions();
  }, [loadExecutions]);

  async function inspectExecution(id) {
    setSelectedExecutionId(id);
    setExecutionError(null);
    try {
      const result = await api(`/executions/${id}`);
      setExecutionError(result.error);
    } catch (inspectError) {
      setError(inspectError.message);
    }
  }

  async function toggle(event) {
    if(!workflow.active){setError('La activación está bloqueada hasta acreditar los efectos externos del workflow.');return;}
    const action = 'deactivate';
    const intent=confirmOutboundIntent(event,{operation:'workflow.deactivate',resourceId:workflow.id,message:`¿Autorizas desactivar el workflow «${workflow.name}» en n8n?`});
    if(!intent)return;
    setBusy(action);
    setError("");
    try {
      await withOutboundApproval(api,{operation:'workflow.deactivate',resourceId:workflow.id,path:`/workflows/${workflow.id}/${action}`,payload:{}},intent);
      await onRefresh();
    } catch (toggleError) {
      setError(toggleError.message);
    } finally {
      setBusy("");
    }
  }

  async function retry() {
    if (!selectedExecution) return;
    setBusy("retry");
    setError("");
    try {
      await api(`/executions/${selectedExecution.id}/retry`, { method: "POST", body: "{}" });
      await loadExecutions();
    } catch (retryError) {
      setError(retryError.message);
    } finally {
      setBusy("");
    }
  }

  async function runWorkflow() {
    setBusy("run");
    setError("");
    try {
      await api(`/workflows/${workflow.id}/run`, { method: "POST", body: "{}" });
      await loadExecutions();
      await onRefresh();
    } catch (runError) {
      setError(runError.message);
    } finally {
      setBusy("");
    }
  }

  async function closeCalendarContext(status) {
    if (!calendarContext?.signalId) return;
    setBusy(status);
    setError("");
    try {
      await onCloseCalendarContext(status);
    } catch (closeError) {
      setError(closeError.message);
    } finally {
      setBusy("");
    }
  }

  if (!workflow) {
    return <section className="empty-state">Selecciona un workflow.</section>;
  }

  const selectedExecution =
    executions.find((execution) => execution.id === selectedExecutionId) || null;
  const failed = ["error", "crashed", "canceled"].includes(selectedExecution?.status);

  return (
    <section className="detail">
      <header className="detail-header">
        <div>
          <div className="eyebrow">WORKFLOW</div>
          <h2><StatusDot status={workflow.active ? "success" : "muted"} />{workflow.name}</h2>
          <div className="tags">
            {workflow.tags.length ? workflow.tags.map((tag) => <span key={tag}>{tag}</span>) : <span>sin tags</span>}
            <label className="group-select">
              Grupo
              <select value={groupId || ""} onChange={(event) => onAssignGroup(workflow.id, event.target.value)}>
                <option value="">Sin grupo</option>
                {groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
              </select>
            </label>
          </div>
        </div>
        <div className="actions">
          <a className="button ghost" href={workflow.editorUrl} target="_blank" rel="noreferrer">
            ABRIR EN N8N
          </a>
          <Button kind={workflow.active ? "warning" : "primary"} onClick={toggle} disabled={Boolean(busy)}>
            {busy === "activate" || busy === "deactivate"
              ? "GUARDANDO..."
              : workflow.active ? "PAUSAR" : "ACTIVAR"}
          </Button>
          {workflow.canRun && (
            <Button kind="primary" onClick={runWorkflow} disabled={Boolean(busy)}>
              {busy === "run" ? "EJECUTANDO..." : "EJECUTAR"}
            </Button>
          )}
        </div>
      </header>

      {error && <div className="notice error">{error}</div>}

      {calendarContext?.signalId && (
        <div className="notice calendar-management-notice">
          <div>
            <strong>Acción abierta desde Calendario</strong>
            <span>{calendarContext.title || workflow.name}</span>
          </div>
          <div>
            <Button onClick={() => onCloseCalendarContext("return")} disabled={Boolean(busy)}>
              VOLVER AL CALENDARIO
            </Button>
            <Button kind="danger" onClick={() => closeCalendarContext("ignored")} disabled={Boolean(busy)}>
              {busy === "ignored" ? "BORRANDO..." : "BORRAR"}
            </Button>
          </div>
        </div>
      )}

      <div className="metric-grid">
        <article><span>Estado</span><strong className={workflow.active ? "success" : "muted"}>{workflow.active ? "ACTIVO" : "PAUSADO"}</strong></article>
        <article><span>Última ejecución</span><strong>{relativeTime(workflow.lastExecution?.startedAt)}</strong></article>
        <article><span>Duración</span><strong>{duration(workflow.lastExecution?.startedAt, workflow.lastExecution?.stoppedAt)}</strong></article>
        <article><span>Triggers</span><strong>{workflow.triggerCount}</strong></article>
      </div>

      <div className="content-grid">
        <article className="panel">
          <div className="panel-heading">
            <div><span className="section-mark blue" />EJECUCIONES RECIENTES</div>
            <Button onClick={loadExecutions}>ACTUALIZAR</Button>
          </div>
          <ExecutionList
            executions={executions}
            selectedId={selectedExecutionId}
            onSelect={inspectExecution}
          />
        </article>

        <article className="panel">
          <div className="panel-heading">
            <div><span className="section-mark purple" />DETALLE</div>
            {failed && <Button kind="warning" onClick={retry} disabled={Boolean(busy)}>REINTENTAR</Button>}
          </div>
          {!selectedExecution ? (
            <div className="empty">Selecciona una ejecución.</div>
          ) : (
            <div className="execution-detail">
              <dl>
                <div><dt>ID</dt><dd>{selectedExecution.id}</dd></div>
                <div><dt>Estado</dt><dd className={statusTone(selectedExecution.status)}>{selectedExecution.status}</dd></div>
                <div><dt>Modo</dt><dd>{selectedExecution.mode || "—"}</dd></div>
                <div><dt>Inicio</dt><dd>{new Date(selectedExecution.startedAt).toLocaleString("es-ES")}</dd></div>
                <div><dt>Duración</dt><dd>{duration(selectedExecution.startedAt, selectedExecution.stoppedAt)}</dd></div>
              </dl>
              {executionError ? (
                <div className="terminal">
                  <span>ERROR{executionError.node ? ` · ${executionError.node}` : ""}</span>
                  <strong>{executionError.message}</strong>
                  {executionError.description && <p>{executionError.description}</p>}
                </div>
              ) : (
                <div className="terminal muted">Sin error persistido para esta ejecución.</div>
              )}
            </div>
          )}
        </article>
      </div>

      <article className="panel unavailable">
        <div className="panel-heading">
          <div><span className="section-mark amber" />INFLUENCIA Y CONVERSIONES</div>
          <span>ESPERANDO DATOS REALES</span>
        </div>
        <p>
          Esta zona solo se activa cuando los workflows guarden métricas reales de redes, analítica
          o conversiones. Hasta entonces no enseña números inventados.
        </p>
      </article>
    </section>
  );
}

function editorialKarmaScore(notices = []) {
  const helpPattern = /ayuda|aportar|respuesta|responder|gu[ií]a|tutorial|aprende|explica|an[aá]lisis|criterio|reputaci[oó]n|sin promoci[oó]n|divulgaci[oó]n|educativo|valor|comunidad|resolver|soluci[oó]n|consejo|experiencia|caso|herramienta/i;
  const promoPattern = /publicidad|promoci[oó]n|oferta|vender|venta|comprar|contratar|precio|descuento|lead|leads|cta comercial|campaña|anuncio|ads|patrocin/i;
  const items = (notices || []).filter((notice) => !notice.trashed);
  let helpful = 0;
  let promo = 0;
  let neutral = 0;
  for (const notice of items) {
    const text = `${notice.subject || ""} ${notice.preview || ""} ${notice.body || ""} ${notice.workflowName || ""}`;
    const helps = helpPattern.test(text);
    const promotes = promoPattern.test(text);
    if (helps && !promotes) helpful += 1;
    else if (promotes && !helps) promo += 1;
    else if (helps && promotes) {
      helpful += 0.5;
      promo += 0.5;
    } else neutral += 1;
  }
  const total = helpful + promo + neutral;
  const score = total ? Math.round(((helpful + neutral * 0.25) / total) * 100) : 0;
  const tone = score >= 70 ? "good" : score >= 45 ? "mixed" : "low";
  const label = score >= 70 ? "Aporte alto" : score >= 45 ? "Equilibrado" : "Demasiada promo";
  const recommendation = score >= 70 && helpful >= Math.max(2, promo * 2)
    ? "Puedes publicar un anuncio suave: cuenta qué hiciste y pide valoración."
    : score >= 45
      ? "Mejor publica ayuda o caso práctico antes de pedir valoración."
      : "Evita anuncio ahora: primero recupera reputación con aporte útil.";
  return { score, tone, label, recommendation, helpful: Math.round(helpful), promo: Math.round(promo), neutral, total };
}

function forumWorkflowLabel(name = "") {
  const value = String(name || "");
  if (/hn|hacker news/i.test(value)) {
    if (/borrador|divulgativo|semanal/i.test(value)) return "Hacker News semanal";
    if (/data\s*importer/i.test(value)) return /v2/i.test(value) ? "Hacker News DataImporter v2" : "Hacker News DataImporter";
    if (/monitor/i.test(value)) return "Hacker News monitor";
    return "Hacker News";
  }
  if (/indie hackers/i.test(value)) return "Indie Hackers";
  if (/quora/i.test(value)) return "Quora";
  if (/reddit/i.test(value)) return "Reddit";
  if (/soroa/i.test(value)) return "Soroa";
  if (/sora/i.test(value)) return "Sora";
  return value.replace(/\s*(data importer|monitor|workflow|flow)\s*/gi, " ").replace(/\s+/g, " ").trim() || "Foro";
}

function forumSortScore(forum) {
  return (Number(forum.open) || 0) * 1000
    + (Number(forum.unread) || 0) * 100
    + (Number(forum.notices) || 0) * 10
    + (Number(forum.realKarma) || 0);
}

function workflowIsForum(workflow, notices = [], groupConfig = null) {
  if (groupConfig?.assignments?.[workflow.id] === "reputation") return true;
  const text = [
    workflow.name,
    ...notices
      .filter((notice) => notice.workflowId === workflow.id)
      .flatMap((notice) => [notice.workflowName, notice.channel, notice.subject]),
  ].join(" ");
  return FORUM_WORKFLOW_PATTERN.test(text);
}

function noticeIsForum(notice = {}) {
  return FORUM_WORKFLOW_PATTERN.test(`${notice.workflowName || ""} ${notice.channel || ""} ${notice.subject || ""}`);
}

function noticeIsPublicationNotice(notice = {}) {
  const text = [
    notice.workflowName,
    notice.channel,
    notice.subject,
    notice.preview,
    notice.body,
  ].join(" ").toLowerCase();
  const hasPublicationIntent = /\b(publicar|publicaci[oó]n|postear|post|borrador|copy|caption|contenido)\b/i.test(text);
  const hasDestination = /\b(instagram|pinterest|linkedin|youtube|tiktok|blog|hacker\s*news|hn|indie\s*hackers|reddit|quora|foro|forum)\b/i.test(text);
  return hasPublicationIntent && hasDestination;
}

function realKarmaFromForumNotices(notices = []) {
  const candidates = [];
  const metricPattern = /\b(karma\s+(?:real|total)|(?:real|total)\s+karma|real\s+total|karma|points?|puntos?|upvotes?|votos?|likes?)\b\s*(?:actual|total|real)?\s*[:=]?\s*([0-9][0-9.,]*)\s*(?!\/\s*10)/gi;
  [...notices]
    .sort((left, right) => new Date(right.startedAt || 0) - new Date(left.startedAt || 0))
    .forEach((notice, noticeIndex) => {
      const text = `${notice.subject || ""}\n${notice.preview || ""}\n${notice.body || ""}`;
      for (const match of text.matchAll(metricPattern)) {
        const label = String(match[1] || "").toLowerCase();
        const rawValue = String(match[2] || "").replace(/\./g, "").replace(",", ".");
        const value = Math.max(0, Math.round(Number(rawValue) || 0));
        if (!value) continue;
        const confidence = /real|total/.test(label) ? 4 : /karma/.test(label) ? 3 : 2;
        candidates.push({
          value,
          confidence,
          source: notice.workflowName || notice.subject || "monitor",
          updatedAt: notice.startedAt || "",
          noticeIndex,
        });
      }
    });
  candidates.sort((left, right) =>
    right.confidence - left.confidence
    || left.noticeIndex - right.noticeIndex
    || new Date(right.updatedAt || 0) - new Date(left.updatedAt || 0)
  );
  return candidates[0] || null;
}

function forumPromoOpportunity(forum, karma, realKarma = null) {
  const editorialReady = karma.score >= 70 && karma.helpful >= Math.max(2, karma.promo * 2);
  const realReady = realKarma === null || Number(realKarma) >= 30;
  if (!editorialReady || !realReady) {
    return {
      ready: false,
      label: karma.score >= 45 ? "esperar" : "no promo",
      reason: karma.score >= 45
        ? "Mejor suma una o dos respuestas útiles antes de publicar algo propio."
        : "La señal editorial todavía no acompaña: prioriza ayuda, casos y respuestas sin enlace.",
      draft: "",
    };
  }
  const name = forum.name || "este foro";
  const draft = [
    `He estado trabajando en una herramienta pequeña relacionada con ${/hacker|hn/i.test(name) ? "flujos de datos y DX" : "automatización/producto"} y quería pedir criterio antes de seguir empujándola.`,
    "",
    "La idea es simple: reducir una parte concreta del trabajo manual y hacerla menos frágil. Todavía la estoy afinando, así que me interesa más saber si el enfoque tiene sentido que vender nada.",
    "",
    "Qué os parece: ¿esto resuelve un problema real o lo estoy mirando demasiado desde mi propia burbuja?",
  ].join("\n");
  return {
    ready: true,
    label: "promo suave",
    reason: "Buen momento para una mención propia: hay más aporte útil que promo y la señal del foro acompaña.",
    draft,
  };
}

function NoticeHistory({notice,onSelect,busy}) {
  if(!(notice?.relatedNotices?.length>1))return null;
  return <details className="notice-related"><summary>Historial de esta conversación ({notice.relatedNotices.length})</summary><p>Avisos conservados en esta carpeta. Cada acción afecta únicamente al aviso abierto.</p><ul>{notice.relatedNotices.map((item,index)=><li key={item.id}><button type="button" className="button" disabled={busy} aria-pressed={item.id===notice.id} onClick={()=>onSelect(item)}>Aviso {index+1} · {item.startedAt?new Date(item.startedAt).toLocaleString('es-ES'):'Sin fecha original'} · {item.subject}</button></li>)}</ul></details>;
}

function ForumNoticeManager({ forum, notices, initialNoticeId = "", initialPublicationMode = false, onBack, onReload, onSaveForum, sourceStatus="live", sourceError="" }) {
  const incomingNoticeRef=useRef(''), activeNoticeRef=useRef('');
  const [missingRequestedNotice,setMissingRequestedNotice]=useState(false);
  const [feedbackReceipt,setFeedbackReceipt]=useState(null);
  const [noticeConflict,setNoticeConflict]=useState(null);
  const [folder, setFolder] = useState("inbox");
  const [selectedId, setSelectedId] = useState(initialNoticeId || "");
  const [search, setSearch] = useState("");
  const [realKarmaDraft, setRealKarmaDraft] = useState(forum.realKarma ?? "");
  const [realKarmaNoteDraft, setRealKarmaNoteDraft] = useState(forum.realKarmaNote || "");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const [publicationMode, setPublicationMode] = useState(false);

  const forumNotices = useMemo(() => notices.filter((notice) => notice.workflowId === forum.workflowId), [forum.workflowId, notices]);
  const folderNotices = useMemo(() => forumNotices.filter((notice) => {
    if (folder === "archive") return notice.archived && !notice.trashed;
    if (folder === "trash") return notice.trashed;
    if (folder === "executed") return notice.status === "managed" && !notice.archived && !notice.trashed;
    return !notice.archived && !notice.trashed && notice.status !== "managed";
  }), [folder, forumNotices]);
  const visibleNotices = useMemo(() => {
    const query = search.trim().toLowerCase();
    return groupNoticeList(folderNotices.filter(notice => noticeSearchMatches(notice,query)));
  }, [folderNotices, search]);
  const selected = missingRequestedNotice?null:selectedNoticeFromGroups(visibleNotices,selectedId) || selectedNoticeFromGroups(visibleNotices,visibleNotices[0]?.id);
  useEffect(()=>{activeNoticeRef.current=selected?.id || '';},[selected?.id]);
  const selectedDraftText=selected?(selected.publicationDraft ?? extractDraftText(selected.body)):'';
  const {text:publicationDraft,setText:setPublicationDraft,base:publicationDraftBase,dirty:noticeDirty,markSaved,discard:discardNoticeDraft,storageError:noticeStorageError}=useNoticeDraft(selected?.id || '',selectedDraftText);
  const karma = editorialKarmaScore(forumNotices.filter((notice) => !notice.trashed));
  const autoRealKarma = realKarmaFromForumNotices(forumNotices);
  const visibleRealKarma = autoRealKarma?.value ?? forum.realKarma ?? null;
  const visibleRealKarmaSource = autoRealKarma
    ? `auto · ${autoRealKarma.source}`
    : forum.realKarmaNote || "manual / pendiente";
  const promoOpportunity = forumPromoOpportunity(forum, karma, visibleRealKarma);
  const selectedPrimaryUrl = selected?.urls?.[0] || "";
  const selectedIsHnMonitor = selected?.workflowId === "hnDataImporterMonitor" || /hn|hacker/i.test(selected?.workflowName || "");
  const selectedPublicationUrl = selected ? forumPublicationUrl(selected, forum) : "";
  const selectedPublicationLabel = selected ? forumPublicationLabel(selected, forum) : "ABRIR FORO";
  const selectedMatchesInitialNotice = Boolean(selected && (
    noticeMatchesId(selected,initialNoticeId)
  ));
  const folderCounts = {
    inbox: forumNotices.filter((notice) => !notice.archived && !notice.trashed && notice.status !== "managed").length,
    executed: forumNotices.filter((notice) => notice.status === "managed" && !notice.archived && !notice.trashed).length,
    archive: forumNotices.filter((notice) => notice.archived && !notice.trashed).length,
    trash: forumNotices.filter((notice) => notice.trashed).length,
  };

  useEffect(() => {
    setRealKarmaDraft(forum.realKarma ?? "");
    setRealKarmaNoteDraft(forum.realKarmaNote || "");
  }, [forum.realKarma, forum.realKarmaNote]);

  useEffect(() => {
    if (!initialNoticeId || incomingNoticeRef.current===initialNoticeId) return;
    const notice = forumNotices.find(item=>noticeMatchesId(item,initialNoticeId));
    if (!notice) {if(forumNotices.length){incomingNoticeRef.current=initialNoticeId;setMissingRequestedNotice(true);setError("No se puede identificar con seguridad el aviso solicitado. Elige la conversación en la lista.");}return;}
    setMissingRequestedNotice(false);incomingNoticeRef.current=initialNoticeId;
    setFolder(notice.trashed ? "trash" : notice.archived ? "archive" : notice.status === "managed" ? "executed" : "inbox");
    setSelectedId(notice.id);
  }, [forumNotices, initialNoticeId]);

  useEffect(() => {
    setSelectedId((current) => selectedNoticeFromGroups(visibleNotices,current) ? current : visibleNotices[0]?.id || "");
  }, [visibleNotices]);

  useEffect(() => {
    setPublicationMode(Boolean(initialPublicationMode && selectedMatchesInitialNotice));
    setNoticeConflict(null);
  }, [initialPublicationMode, selected?.id, selectedMatchesInitialNotice]);

  useEffect(()=>{setFeedbackReceipt(selected?.feedback || null);},[selected?.id,selected?.feedback]);

  async function patchNoticeGroup(notice,patch) {
    if(!notice?.id || busy)return false;
    const submitted=Object.hasOwn(patch,'publicationDraft')?patch.publicationDraft:null;
    if(submitted===null && noticeDirty && ['archived','trashed','status'].some(key=>Object.hasOwn(patch,key)) && !confirmWorkspaceNavigation())return false;
    setBusy('notice-save');setError('');setMessage('');setNoticeConflict(null);
    try {
      const saved=await api(`/notices/${encodeURIComponent(notice.id)}`,{method:'PATCH',body:JSON.stringify({...patch,...(submitted!==null?{originalDraft:publicationDraftBase}:{} )})});
      if(saved.deleted){await onReload(saved);setMessage('El aviso se borró en otra ventana. No se ha vuelto a crear.');return true;}
      if(submitted!==null){if(saved.publicationDraft===submitted)markSaved(notice.id,submitted);else if(activeNoticeRef.current===notice.id)setNoticeConflict(saved);if(activeNoticeRef.current===notice.id)setFeedbackReceipt(saved.feedback || null);}
      await onReload(saved);
      setMessage([submitted!==null?`Respuesta guardada en Flow${activeNoticeRef.current===notice.id?'':` · ${notice.subject}`}. No se ha publicado en el foro.`:'Aviso actualizado.',saved.feedback?correctionReceiptMessage(saved.feedback):''].filter(Boolean).join(' '));return true;
    } catch(saveError){
      if(saveError.response?.notice){if(activeNoticeRef.current===notice.id)setNoticeConflict(saveError.response.notice);await onReload(saveError.response.notice);}
      setError(saveError.message);return false;
    } finally {setBusy('');}
  }
  function selectNotice(notice) {
    if(!busy && (notice.id===selected?.id || confirmWorkspaceNavigation())){setMissingRequestedNotice(false);setSelectedId(notice.id);setError('');setMessage('');setCopied(false);}
  }
  async function deleteNotice(notice) {
    if(busy || !window.confirm('¿Borrar definitivamente este aviso de Flow? No elimina publicaciones ni ejecuciones de n8n.'))return;
    setBusy('delete');setError('');
    try {await api(`/notices/${encodeURIComponent(notice.id)}`,{method:'DELETE'});try{localStorage.removeItem('flow-notice-edit:'+notice.id);}catch{/* Optional recovery. */}await onReload({id:notice.id,deleted:true});setMessage('Aviso borrado de Flow.');}
    catch(deleteError){setError(deleteError.message);}finally{setBusy('');}
  }

  async function runWorkflow() {
    if (!selected || sourceStatus!=="live") return;
    setBusy("run");
    setError("");
    setMessage("");
    try {
      const result = await api(`/workflows/${selected.workflowId}/run`, {
        method: "POST",
        body: JSON.stringify({
          noticeId: selected.id,
          executionId: selected.executionId,
          subject: selected.subject,
          workflowName: selected.workflowName,
        }),
      });
      await onReload();
      setMessage(workflowRunMessage(result, isHnMonitorNotice(selected)
        ? "Búsqueda lanzada en Hacker News. Si encuentra señales nuevas, aparecerá otro aviso en este foro en unos segundos."
        : `Flow lanzado: ${selected.workflowName}. Revisa la bandeja en unos segundos para ver el nuevo aviso.`));
    } catch (runError) {
      setError(runError.message);
    } finally {
      setBusy("");
    }
  }

  async function copyBody() {
    if (!selected) return;
    try {await navigator.clipboard.writeText(publicationDraft);} catch {setError('No se pudo copiar. Selecciona el texto y cópialo manualmente.');return;}
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  }

  function openPublicationPrep() {
    if (!selected) return;
    setPublicationMode(true);
  }

  async function copyPromoDraft() {
    if (!promoOpportunity.draft) return;
    await navigator.clipboard.writeText(promoOpportunity.draft);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  }

  async function saveRealKarma(event) {
    event.preventDefault();
    setBusy("real-karma");
    setError("");
    setMessage("");
    try {
      await onSaveForum({
        ...forum,
        realKarma: realKarmaDraft === "" ? null : realKarmaDraft,
        realKarmaNote: realKarmaNoteDraft,
        realKarmaLabel: "real total",
      });
      setMessage("Karma real actualizado.");
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="panel forum-manager">
      <header className="forum-manager-header">
        <Button type="button" onClick={()=>{if(confirmWorkspaceNavigation())onBack();}}>VOLVER A FOROS</Button>
        <div>
          <div className="eyebrow">{forum.detail}</div>
          <h3>{forum.name}</h3>
          <p>{folderCounts.inbox} abiertos · {folderCounts.executed} hechos · {folderCounts.archive} archivados</p>
        </div>
        <div className={`forum-manager-karma ${karma.tone}`}>
          <strong>{karma.score || "—"}</strong>
          <small>karma editorial</small>
        </div>
        <form className="forum-real-karma-form" onSubmit={saveRealKarma}>
          <label>
            <strong>{visibleRealKarma ?? "—"}</strong>
            <small>real total</small>
            <input type="number" min="0" value={realKarmaDraft} onChange={(event) => setRealKarmaDraft(event.target.value)} placeholder="Karma real" />
          </label>
          <input value={realKarmaNoteDraft} onChange={(event) => setRealKarmaNoteDraft(event.target.value)} placeholder={visibleRealKarmaSource} />
          <Button type="submit" disabled={busy === "real-karma"}>{busy === "real-karma" ? "GUARDANDO..." : "GUARDAR REAL"}</Button>
        </form>
      </header>
      <div className="forum-manager-tools">
        {[
          ["inbox", "Abiertos"],
          ["executed", "Hechos"],
          ["archive", "Archivados"],
          ["trash", "Papelera"],
        ].map(([id, label]) => (
          <button key={id} type="button" className={folder === id ? "active" : ""} onClick={()=>{if(confirmWorkspaceNavigation())setFolder(id);}}>
            {label} <b>{folderCounts[id]}</b>
          </button>
        ))}
        <input type="search" value={search} onChange={event=>{if(!selected || noticeSearchMatches(selected,event.target.value) || confirmWorkspaceNavigation())setSearch(event.target.value);}} placeholder="Buscar en este foro" />
        <Button type="button" onClick={onReload}>ACTUALIZAR</Button>
      </div>
      {promoOpportunity.ready && (
        <aside className="forum-promo-opportunity">
          <div>
            <strong>Momento para publicación propia</strong>
            <span>{promoOpportunity.reason}</span>
          </div>
          <pre>{promoOpportunity.draft}</pre>
          <Button type="button" kind="primary" onClick={copyPromoDraft}>{copied ? "COPIADO" : "COPIAR TEXTO"}</Button>
        </aside>
      )}
      {sourceStatus!=="live" && <p role="status" className="notice error">Se muestran los avisos conservados. Las automatizaciones no están disponibles hasta actualizar la fuente. {sourceError}</p>}
      {error && <div className="notice error">{error}</div>}
      {message && <div className="notice success">{message}</div>}
      <div className="forum-manager-layout">
        <div className="forum-notice-list">
          {!visibleNotices.length && <div className="mail-empty">No hay avisos en esta carpeta.</div>}
          {visibleNotices.map((notice) => (
            <button key={notice.id} type="button" className={`${notice.id===selected?.id || notice.relatedNotices?.some(item=>item.id===selected?.id) ? "selected" : ""} ${notice.read ? "" : "unread"}`} disabled={Boolean(busy)} onClick={()=>selectNotice(notice)}>
              <span className={`message-status ${statusTone(notice.status)}`} />
              <div>
                <header>
                  <strong>{notice.subject}</strong>
                  <time>{notice.groupCount > 1 ? `${notice.groupCount} avisos` : relativeTime(notice.startedAt)}</time>
                </header>
                <p>{notice.preview}</p>
              </div>
            </button>
          ))}
        </div>
        <article className="forum-notice-reader">
          {!selected ? (
            <div className="reader-empty">Selecciona un aviso de este foro.</div>
          ) : (
            <>
              <header className="reader-header">
                <div>
                  <div className="eyebrow">{selected.workflowName}</div>
                  <h2>{selected.subject}</h2>
                  <p>{new Date(selected.startedAt).toLocaleString("es-ES")} · ejecución #{selected.executionId}</p>
                </div>
                <span className={`reader-status ${statusTone(selected.status)}`}>{executionStatusLabel(selected.status)}</span>
              </header>
              <div className="reader-actions">
                {!publicationMode && <Button disabled={!publicationDraft.trim()} onClick={copyBody}>{copied ? "COPIADO" : "COPIAR RESPUESTA"}</Button>}
                {selected && !selected.trashed && !publicationMode && <Button kind="primary" className="publish-primary" onClick={openPublicationPrep}>EDITAR RESPUESTA</Button>}
                {selectedPrimaryUrl && selectedIsHnMonitor && <a className="button primary" href={selectedPrimaryUrl} target="_blank" rel="noreferrer">ABRIR HN</a>}
                {selected.canRun && <Button onClick={runWorkflow} disabled={Boolean(busy)||sourceStatus!=="live"}>{workflowRunButtonLabel(selected, busy === "run")}</Button>}
                {!selected.trashed && !publicationMode && selected.status!=="managed" && <Button kind="primary" className="done-primary" disabled={Boolean(busy)} onClick={() => patchNoticeGroup(selected, { status: "managed", read: true, archived: false })}>MARCAR ATENDIDO</Button>}
                {selected.status === "managed" && !selected.trashed && <Button disabled={Boolean(busy)} onClick={() => patchNoticeGroup(selected, { status: "success", archived: false })}>REABRIR</Button>}
                {!selected.archived && !selected.trashed && <Button disabled={Boolean(busy)} onClick={() => patchNoticeGroup(selected, { archived: true })}>ARCHIVAR</Button>}
                {selected.archived && !selected.trashed && <Button disabled={Boolean(busy)} onClick={() => patchNoticeGroup(selected, { archived: false })}>MOVER A ABIERTOS</Button>}
                {!selected.trashed && <Button kind="danger" onClick={() => patchNoticeGroup(selected, { trashed: true })}>PAPELERA</Button>}
                {selected.trashed && <Button onClick={() => patchNoticeGroup(selected, { trashed: false, archived: false })}>RESTAURAR</Button>}
                <Button kind="danger" disabled={Boolean(busy)} onClick={()=>deleteNotice(selected)}>BORRAR DEFINITIVAMENTE</Button>
              </div>
<NoticeHistory notice={selected} onSelect={selectNotice} busy={Boolean(busy)} />
              {selected.canRun && <p className="reader-action-hint">{workflowRunHint(selected)}</p>}
              {noticeDirty && !publicationMode && <p role="status" className="notice">Hay una respuesta editada sin guardar. <button type="button" className="button" onClick={()=>setPublicationMode(true)}>Revisar respuesta</button></p>}
              {publicationMode ? (
                <section className="forum-publication-panel">
                  <header>
                    <div>
                      <strong>Respuesta para revisar</strong>
                      <span>Guarda tus cambios, copia la respuesta y abre la conversación para enviarla allí. Marcar atendido solo organiza este aviso.</span>
                    </div>
                    <Button type="button" onClick={()=>{if(!noticeDirty || confirmWorkspaceNavigation())setPublicationMode(false);}}>VOLVER AL AVISO</Button>
                  </header>
                  <textarea
                    value={publicationDraft}
                    onChange={(event) => setPublicationDraft(event.target.value)}
                    aria-label="Borrador editable para publicar"
                  />
                  <p role="status">{busy==='notice-save'?'Guardando…':noticeDirty?noticeStorageError?'Cambios sin guardar · no se pudo crear recuperación local':'Cambios sin guardar · recuperación local':selected.publicationDraft!==undefined?'Respuesta guardada en Flow':'Borrador original sin cambios'}</p>
                  {feedbackReceipt && <p role="status">{correctionReceiptMessage(feedbackReceipt)}</p>}
                  {feedbackReceipt?.status==='failed' && <button type="button" className="button" disabled={Boolean(busy)||noticeDirty} onClick={()=>patchNoticeGroup(selected,{publicationDraft:selected.publicationDraft ?? publicationDraftBase})}>Reintentar feedback del texto guardado</button>}
                  {noticeConflict && <div role="alert" className="notice error">Hay una versión guardada más reciente. Tu edición se conserva: cópiala para compararla antes de descartarla. <button type="button" className="button" onClick={()=>{if(window.confirm('¿Descartar tu edición y cargar la versión guardada en Flow?')){discardNoticeDraft();setNoticeConflict(null);setError('');}}}>Cargar versión guardada</button></div>}
                  <footer>
                    <Button type="button" disabled={Boolean(busy)||!noticeDirty} onClick={()=>patchNoticeGroup(selected,{publicationDraft})}>Guardar respuesta</Button>
                    <Button type="button" onClick={copyBody}>{copied ? "COPIADO" : "COPIAR TEXTO"}</Button>
                    {selectedPublicationUrl && <a className="button primary publish-primary" href={selectedPublicationUrl} target="_blank" rel="noreferrer">{selectedPublicationLabel}</a>}
                    <Button type="button" kind="primary" className="done-primary" disabled={Boolean(busy)} onClick={() => patchNoticeGroup(selected, { status: "managed", read: true, archived: false, publicationDraft })}>MARCAR ATENDIDO</Button>
                  </footer>
                </section>
              ) : (
                <div className="forum-reader-body">{selected.body}</div>
              )}
              {selected.urls.length > 0 && (
                <footer className="reader-links">
                  {selected.urls.map((url, index) => (
                    <a key={url} href={url} target="_blank" rel="noreferrer">
                      ABRIR ENLACE{selected.urls.length > 1 ? ` ${index + 1}` : ""} ↗
                    </a>
                  ))}
                </footer>
              )}
            </>
          )}
        </article>
      </div>
    </section>
  );
}

function ForumHub({ initialWorkflowId = "", initialNoticeId = "", initialPublicationMode = false }) {
  const [notices, setNotices] = useState([]);
  const [noticeSource,setNoticeSource]=useState({status:"loading",error:""});
  const [workflows, setWorkflows] = useState([]);
  const [selectedForumId, setSelectedForumId] = useState(initialWorkflowId);
  const [groupConfig, setGroupConfig] = useState(null);
  const [savedForums, setSavedForums] = useState([]);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ name: "", workflowId: "" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async saved => {
    if(saved?.id){setNotices(current=>saved.deleted?current.filter(item=>item.id!==saved.id):current.map(item=>item.id===saved.id?{...item,...saved}:item));return;}
    setLoading(true);
    setError("");
    try {
      const [noticeResult, groupResult, forumResult] = await Promise.allSettled([api("/notices"), api("/groups"), api("/forums")]);
      if (noticeResult.status === "rejected") throw noticeResult.reason;
      setNotices(noticeResult.value.notices || []);
      setWorkflows(noticeResult.value.workflows || []);
      setNoticeSource({status:noticeResult.value.sourceStatus || "live",error:noticeResult.value.error || ""});
      setGroupConfig(groupResult.status === "fulfilled" ? groupResult.value : null);
      setSavedForums(forumResult.status === "fulfilled" ? forumResult.value.forums || [] : []);
    } catch (loadError) {
      setError(loadError.message);setNoticeSource({status:"unavailable",error:loadError.message});
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (initialWorkflowId) setSelectedForumId(initialWorkflowId);
  }, [initialWorkflowId]);

  async function saveForumConfig(forum) {
    const payload = {
      name: forum.name,
      workflowId: forum.workflowId || "",
      realKarma: forum.realKarma ?? null,
      realKarmaLabel: forum.realKarmaLabel || "real total",
      realKarmaNote: forum.realKarmaNote || "",
    };
    const result = forum.configId
      ? await api(`/forums/${encodeURIComponent(forum.configId)}`, { method: "PATCH", body: JSON.stringify(payload) })
      : await api("/forums", { method: "POST", body: JSON.stringify(payload) });
    setSavedForums(result.forums || []);
    return result.forum;
  }

  async function addForum(event) {
    event.preventDefault();
    const name = draft.name.trim();
    if (!name) return;
    try {
      await saveForumConfig({ name, workflowId: draft.workflowId });
      setDraft({ name: "", workflowId: "" });
    } catch (saveError) {
      setError(saveError.message);
      return;
    }
    setAdding(false);
  }

  const forums = useMemo(() => {
    const configsByWorkflow = new Map(savedForums.filter((forum) => forum.workflowId).map((forum) => [forum.workflowId, forum]));
    const detectedWorkflowIds = new Set();
    const detected = workflows
      .filter((workflow) => workflowIsForum(workflow, notices, groupConfig))
      .map((workflow, index) => {
        detectedWorkflowIds.add(workflow.id);
        const config = configsByWorkflow.get(workflow.id);
        const flowNotices = notices.filter((notice) => notice.workflowId === workflow.id && !notice.trashed);
        const openNotices = flowNotices.filter((notice) => !notice.archived && notice.status !== "managed");
        const karma = editorialKarmaScore(flowNotices);
        const autoRealKarma = realKarmaFromForumNotices(flowNotices);
        const realKarma = autoRealKarma?.value ?? config?.realKarma ?? null;
        return {
          id: config?.id || workflow.id,
          configId: config?.id || "",
          workflowId: workflow.id,
          name: config?.name || forumWorkflowLabel(workflow.name),
          detail: workflow.name,
          notices: flowNotices.length,
          open: openNotices.length,
          unread: flowNotices.filter((notice) => !notice.read).length,
          karma,
          realKarma,
          realKarmaNote: autoRealKarma ? `auto · ${autoRealKarma.source}` : config?.realKarmaNote || "",
          autoRealKarma: Boolean(autoRealKarma),
          promoReady: forumPromoOpportunity({ name: config?.name || forumWorkflowLabel(workflow.name) }, karma, realKarma).ready,
          color: GROUP_COLORS[index % GROUP_COLORS.length],
          manageable: true,
        };
      });
    const extras = savedForums
      .filter((forum) => !forum.workflowId || !detectedWorkflowIds.has(forum.workflowId))
      .map((forum, index) => {
        const workflow = workflows.find((item) => item.id === forum.workflowId);
        const flowNotices = workflow ? notices.filter((notice) => notice.workflowId === workflow.id && !notice.trashed) : [];
        const openNotices = flowNotices.filter((notice) => !notice.archived && notice.status !== "managed");
        const autoRealKarma = realKarmaFromForumNotices(flowNotices);
        const realKarma = autoRealKarma?.value ?? forum.realKarma ?? null;
        const karma = editorialKarmaScore(flowNotices);
        return {
          id: forum.id,
          configId: forum.id,
          workflowId: forum.workflowId || "",
          name: forum.name,
          detail: workflow?.name || "Pendiente de conectar a un workflow de bandeja",
          notices: flowNotices.length,
          open: openNotices.length,
          unread: flowNotices.filter((notice) => !notice.read).length,
          karma,
          realKarma,
          realKarmaNote: autoRealKarma ? `auto · ${autoRealKarma.source}` : forum.realKarmaNote || "",
          autoRealKarma: Boolean(autoRealKarma),
          promoReady: forumPromoOpportunity(forum, karma, realKarma).ready,
          color: PUBLICATION_TARGET_COLORS[index % PUBLICATION_TARGET_COLORS.length],
          manageable: Boolean(workflow),
        };
      });
    return [...detected, ...extras].sort((left, right) =>
      forumSortScore(right) - forumSortScore(left)
      || String(left.name || "").localeCompare(String(right.name || ""), "es", { sensitivity: "base" })
      || String(left.detail || "").localeCompare(String(right.detail || ""), "es", { sensitivity: "base" })
    );
  }, [groupConfig, notices, savedForums, workflows]);

  const selectedForum = forums.find((forum) => forum.workflowId === selectedForumId) || null;

  if (selectedForum) {
    return (
      <ForumNoticeManager
        forum={selectedForum}
        notices={notices}
        sourceStatus={noticeSource.status}
        sourceError={noticeSource.error}
        initialNoticeId={initialNoticeId}
        initialPublicationMode={initialPublicationMode}
        onBack={() => setSelectedForumId("")}
        onReload={load}
        onSaveForum={saveForumConfig}
      />
    );
  }

  return (
    <section className="panel publication-forums">
      <div className="panel-heading">
        <div><span className="section-mark purple" />FOROS Y REPUTACIÓN</div>
        <div className="publication-forum-actions">
          <Button type="button" onClick={load}>{loading ? "LEYENDO..." : "ACTUALIZAR"}</Button>
          <Button type="button" onClick={() => setAdding((current) => !current)}>{adding ? "CERRAR" : "AÑADIR"}</Button>
        </div>
      </div>
      {adding && (
        <form className="publication-forum-form" onSubmit={addForum}>
          <label>
            Foro
            <input value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} placeholder="Nombre del foro" />
          </label>
          <label>
            Avisos
            <select value={draft.workflowId} onChange={(event) => setDraft((current) => ({ ...current, workflowId: event.target.value }))}>
              <option value="">Sin workflow todavía</option>
              {workflows.map((workflow) => <option key={workflow.id} value={workflow.id}>{workflow.name}</option>)}
            </select>
          </label>
          <Button kind="primary" disabled={!draft.name.trim()}>GUARDAR</Button>
        </form>
      )}
      {error && <div className="notice error">{error}</div>}
      <div className="publication-forum-grid">
        {loading && !forums.length ? (
          <div className="mail-empty">Leyendo bandejas de foros...</div>
        ) : forums.length ? forums.map((forum) => (
          <button
            key={forum.id}
            type="button"
            onClick={() => forum.manageable && setSelectedForumId(forum.workflowId)}
            className={forum.manageable ? "" : "disabled"}
          >
            <i style={{ background: forum.color }}>{publicationIcon(forum.name)}</i>
            <strong>{forum.name}</strong>
            <span>{forum.detail}</span>
            <div className="forum-karma-line">
              <div>
                <b className={forum.karma.tone}>{forum.karma.score || "—"}</b>
                <small>karma editorial</small>
              </div>
              <div>
                <b>{forum.realKarma ?? "—"}</b>
                <small>{forum.autoRealKarma ? "real auto" : "real total"}</small>
              </div>
            </div>
            <em>{forum.open} abiertos · {forum.unread} nuevos · {forum.notices} total</em>
            <mark className={forum.promoReady ? "ready" : ""}>{forum.manageable ? forum.promoReady ? "PROMO SUAVE" : "GESTIONAR" : "SIN WORKFLOW"}</mark>
          </button>
        )) : (
          <div className="mail-empty">No he encontrado foros en la bandeja todavía.</div>
        )}
      </div>
    </section>
  );
}

function Inbox({ refreshToken = 0, selectedNoticeId = "", selectedWorkflowId = "", initialPublicationMode = false, ir, onOpenPublication }) {
  const readerRef=useRef(null), listRef=useRef(null), incomingNoticeRef=useRef(''), incomingWorkflowRef=useRef('');
  const loadSequence=useRef({n8n:0,flow:0}), activeNoticeRef=useRef('');
  const [savedView] = useState(() => { try { return JSON.parse(sessionStorage.getItem('flow-inbox-view') || '{}'); } catch { return {}; } });
  const [notices, setNotices] = useState([]);
  const [flowNotices, setFlowNotices] = useState([]);
  const [reviewing, setReviewing] = useState(false);
  const [workflows, setWorkflows] = useState([]);
  const [folder, setFolder] = useState(["inbox","executed","archive","trash","stalled"].includes(savedView.folder) ? savedView.folder : "inbox");
  const [stalledState, setStalledState] = useState(["pending","resolved","archived","trash","all"].includes(savedView.stalledState) ? savedView.stalledState : "pending");
  const [workflowId, setWorkflowId] = useState(savedView.workflowId || "all");
  const [selectedId, setSelectedId] = useState(savedView.selectedId || null);
  const [search, setSearch] = useState(savedView.search || "");
  const [sources, setSources] = useState({n8n:{loading:true},flow:{loading:true}});
  const loading = sources.n8n.loading || sources.flow.loading;
  const [feedbackReceipt,setFeedbackReceipt]=useState(null);
  const [noticeConflict,setNoticeConflict]=useState(null);
  const [missingRequestedNotice,setMissingRequestedNotice]=useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const [publicationMode, setPublicationMode] = useState(false);


  const loadSource = useCallback(async source => {
    const request = ++loadSequence.current[source];
    let settled=false;
    setSources(current => ({...current,[source]:{...current[source],loading:true,error:''}}));
    if(source==='n8n')void api('/notices?cache=only').then(cached=>{
      if(settled || request!==loadSequence.current[source] || !cached.cacheOnly || !cached.notices?.length)return;
      setNotices(cached.notices);setWorkflows(cached.workflows || []);
      setSources(current=>({...current,n8n:{loading:true,sourceStatus:'cache',cacheOnly:true,hasCached:true,lastSync:cached.lastSync || '',identityWarnings:cached.identityWarnings || [],error:''}}));
    }).catch(()=>{/* The independent live request reports any failure. */});
    try {
      const result = await api(source === 'n8n' ? '/notices' : '/avisos-flow');
      settled=true;
      if(request !== loadSequence.current[source]) return;
      if(source === 'n8n') { setNotices(result.notices || []); setWorkflows(result.workflows || []); }
      else setFlowNotices(result.avisos || []);
      setSources(current => ({...current,[source]:{loading:false,error:result.error || '',sourceStatus:result.sourceStatus || 'live',lastSync:result.lastSync || result.ultimaVuelta || '',identityWarnings:result.identityWarnings || []}}));
    } catch(loadError) {
      settled=true;
      if(request === loadSequence.current[source])setSources(current => ({...current,[source]:{...current[source],loading:false,cacheOnly:false,error:loadError.message,sourceStatus:current[source].hasCached?'cache':'unavailable'}}));
    }
  },[]);
  const load = useCallback(async () => { await Promise.allSettled([loadSource('n8n'),loadSource('flow')]); },[loadSource]);
  useEffect(() => { void load(); }, [load,refreshToken]);
  useEffect(() => { try {sessionStorage.setItem('flow-inbox-view',JSON.stringify({folder,stalledState,workflowId,selectedId,search}));} catch { /* Optional view restoration. */ } },[folder,stalledState,workflowId,selectedId,search]);
  const refreshFlowNotice = async saved => {
    if(saved?.id) setFlowNotices(current => saved.deleted ? current.filter(item=>item.id!==saved.id) : current.map(item=>item.id===saved.id?saved:item));
    else await loadSource('flow');
  };

  const allNotices = useMemo(() => [...notices, ...flowNotices.map((a) => {
    const report=a.evidence?.contract&&a.evidence?.report?reportOverview(a.evidence):null;
    const publicationNotice=stalledPublicationPresentation(a);
    const webNotice=webNoticePresentation(a);
    return {
    id: `flow:${a.id}`, workflowId: `flow:${a.tipo}`, workflowName: `Flow · ${ETIQUETA[a.tipo] || a.tipo}`,
    subject: report?.title || publicationNotice?.title || webNotice?.title || a.titulo, preview: report?.shortSummary || publicationNotice?.todo || webNotice?.preview || a.texto || "", body: a.texto || "", startedAt: a.fecha,
    channel: "Flow", status: a.estado === "hecho" ? "managed" : "success",
    trashed: a.estado === "descartado", archived: Boolean(a.archived), read: Boolean(a.read), flow: a,
    ...(a.tipo === 'conversacion' ? {conversationId:a.conversationId || '',conversationUrl:a.conversationUrl || a.threadUrl || a.url || '',urls:a.url?[a.url]:[]} : {}),
  };})], [notices, flowNotices]);

  const folderNotices = useMemo(() => {
    const matching = allNotices.filter(notice => noticeInFolder(notice, folder));
    return folder === 'stalled' ? filterStalledNotices(matching, stalledState) : matching;
  }, [allNotices, folder, stalledState]);

  const visibleNotices = useMemo(() => {
    const query = search.trim();
    const filtered = folderNotices.filter(notice => workflowId === "all" || notice.workflowId === workflowId);
    return groupNoticeList(filtered).filter(notice => noticeSearchMatches(notice,query))
      .sort((a, b) => new Date(b.startedAt || 0) - new Date(a.startedAt || 0));
  }, [folderNotices, search, workflowId]);

  useEffect(() => {
    setSelectedId(current => {
      if(selectedNoticeFromGroups(visibleNotices,current)) return current;
      if(current && sources[current.startsWith('flow:')?'flow':'n8n'].loading) return current;
      return visibleNotices[0]?.id || null;
    });
  },[visibleNotices,sources]);
  useEffect(() => {
    if(!selectedNoticeId) {incomingNoticeRef.current='';return;}
    if(incomingNoticeRef.current===selectedNoticeId)return;
    const notice=allNotices.find(item=>noticeMatchesId(item,selectedNoticeId));
    if(!notice){if(!loading){incomingNoticeRef.current=selectedNoticeId;setMissingRequestedNotice(true);setError('No se puede identificar con seguridad el aviso solicitado. Revisa los textos recuperados o elige una conversación de la lista.');}return;}
    setMissingRequestedNotice(false);incomingNoticeRef.current=selectedNoticeId;
    setFolder(isStalledNotice(notice)?'stalled':notice.trashed?'trash':notice.archived?'archive':notice.status==='managed'?'executed':'inbox');
    if(isStalledNotice(notice))setStalledState('all');
    setWorkflowId('all');setSearch('');setSelectedId(notice.id);
  },[allNotices,selectedNoticeId,loading]);
  useEffect(() => {
    if(!selectedWorkflowId || selectedNoticeId || incomingWorkflowRef.current===selectedWorkflowId)return;
    if(!workflows.some(workflow=>workflow.id===selectedWorkflowId))return;
    incomingWorkflowRef.current=selectedWorkflowId;
    setFolder('inbox');setWorkflowId(selectedWorkflowId);setSearch('');
  },[selectedNoticeId,selectedWorkflowId,workflows]);

  const selected = missingRequestedNotice?null:selectedNoticeFromGroups(visibleNotices,selectedId);
  useEffect(()=>{activeNoticeRef.current=selected?.id || '';},[selected?.id]);
  const selectedDraftText = selected ? (selected.publicationDraft ?? extractDraftText(selected.body)) : '';
  const {text:publicationDraft,setText:setPublicationDraft,base:publicationDraftBase,dirty:noticeDirty,markSaved,discard:discardNoticeDraft,storageError:noticeStorageError}=useNoticeDraft(selected?.flow ? '' : selected?.id || '',selected?.flow?'':selectedDraftText);
  const selectedMatchesRequestedNotice=noticeMatchesId(selected,selectedNoticeId);
  useEffect(() => {
    setPublicationMode(Boolean(initialPublicationMode && selectedMatchesRequestedNotice));
    setNoticeConflict(null);setCopied(false);
  },[initialPublicationMode,selectedMatchesRequestedNotice,selected?.id]);

  useEffect(()=>{setFeedbackReceipt(selected?.feedback || null);},[selected?.id,selected?.feedback]);

  async function patchNoticeGroup(notice, patch) {
    if(!notice?.id || busy)return false;
    const submitted=Object.hasOwn(patch,'publicationDraft')?patch.publicationDraft:null;
    if(submitted===null && noticeDirty && ['archived','trashed','status'].some(key=>Object.hasOwn(patch,key)) && !confirmWorkspaceNavigation())return false;
    setBusy('notice-save');setError('');setMessage('');setNoticeConflict(null);
    try {
      const result=await api(`/notices/${encodeURIComponent(notice.id)}`,{method:'PATCH',body:JSON.stringify({...patch,...(submitted!==null?{originalDraft:publicationDraftBase}:{} )})});
      if(result.deleted){setNotices(current=>current.filter(item=>item.id!==notice.id));setMessage('El aviso se borró en otra ventana. No se ha vuelto a crear.');return true;}
      setNotices(current=>current.map(item=>item.id===notice.id?{...item,...result}:item));
      if(submitted!==null) {if(result.publicationDraft===submitted)markSaved(notice.id,submitted);else if(activeNoticeRef.current===notice.id)setNoticeConflict(result);if(activeNoticeRef.current===notice.id)setFeedbackReceipt(result.feedback || null);}
      setMessage([submitted!==null?`Respuesta guardada en Flow${activeNoticeRef.current===notice.id?'':` · ${notice.subject}`}. No se ha publicado en el foro.`:'Aviso actualizado.',result.feedback?correctionReceiptMessage(result.feedback):''].filter(Boolean).join(' '));
      return true;
    } catch(saveError) {
      if(saveError.status===409 || saveError.response?.notice) {if(activeNoticeRef.current===notice.id)setNoticeConflict(saveError.response?.notice || null);if(saveError.response?.notice)setNotices(current=>current.map(item=>item.id===notice.id?{...item,...saveError.response.notice}:item));}
      setError(saveError.message);return false;
    } finally {setBusy('');}
  }
  async function deleteNoticeGroup(notice) {
    if(busy || !window.confirm('¿Borrar definitivamente este aviso de Flow? No elimina publicaciones ni ejecuciones de n8n.'))return;
    setBusy('delete');setError('');setMessage('');
    try {await api(`/notices/${encodeURIComponent(notice.id)}`,{method:'DELETE'});try{localStorage.removeItem('flow-notice-edit:'+notice.id);}catch{/* Optional recovery. */}setNotices(current=>current.filter(item=>item.id!==notice.id));setMessage('Aviso borrado de Flow.');}
    catch(deleteError){setError(deleteError.message);}finally{setBusy('');}
  }
  async function selectNotice(notice) {
    if(busy || (notice.id!==selected?.id && !confirmWorkspaceNavigation()))return;
    setMissingRequestedNotice(false);setSelectedId(notice.id);setError('');setMessage('');setCopied(false);
    if(window.matchMedia('(max-width:760px)').matches)requestAnimationFrame(()=>readerRef.current?.scrollIntoView({block:'start'}));
    if(!notice.read) {
      if(notice.flow) {
        try {const saved=await api(`/avisos-flow/${encodeURIComponent(notice.flow.id)}`,{method:'PATCH',body:JSON.stringify({read:true})});await refreshFlowNotice(saved);}
        catch(readError){setError(readError.message);}
      } else await patchNoticeGroup(notice,{read:true});
    }
  }

  async function retry() {
    if (!selected || sources.n8n.sourceStatus!=="live") return;
    setBusy("retry");
    setError("");
    setMessage("");
    try {
      await api(`/executions/${selected.executionId}/retry`, { method: "POST", body: "{}" });
      await load();
    } catch (retryError) {
      setError(retryError.message);
    } finally {
      setBusy("");
    }
  }

  async function runWorkflow() {
    if (!selected || sources.n8n.sourceStatus!=="live") return;
    setBusy("run");
    setError("");
    setMessage("");
    try {
      const result = await api(`/workflows/${selected.workflowId}/run`, {
        method: "POST",
        body: JSON.stringify({
          noticeId: selected.id,
          executionId: selected.executionId,
          subject: selected.subject,
          workflowName: selected.workflowName,
        }),
      });
      await load();
      setMessage(workflowRunMessage(result, isHnMonitorNotice(selected)
        ? "Búsqueda lanzada en Hacker News. Si encuentra señales nuevas, aparecerá otro aviso en unos segundos."
        : `Flow lanzado: ${selected.workflowName}. Revisa nuevos avisos en unos segundos; n8n puede tardar en generar el resultado.`));
    } catch (runError) {
      setError(runError.message);
    } finally {
      setBusy("");
    }
  }

  async function copyBody() {
    if (!selected) return;
    try { await navigator.clipboard.writeText(publicationDraft); }
    catch { setError('No se pudo copiar. Selecciona el texto y cópialo manualmente.'); return; }
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  }

  function openPublicationPrep() {
    if (!selected) return;
    setPublicationMode(true);
  }

  const folderCounts = {
    inbox: allNotices.filter(notice => noticeInFolder(notice,"inbox")).length,
    executed: allNotices.filter(notice => noticeInFolder(notice,"executed")).length,
    archive: allNotices.filter(notice => noticeInFolder(notice,"archive")).length,
    trash: allNotices.filter(notice => noticeInFolder(notice,"trash")).length,
  };
  const matchingNoticeCount=folderNotices.filter(notice=>(workflowId==='all'||notice.workflowId===workflowId)&&noticeSearchMatches(notice,search)).length;
  const retainedNoticeCount=visibleNotices.reduce((total,notice)=>total+(notice.groupCount || 1),0);
  const selectedIsHnMonitor = selected?.workflowId === "hnDataImporterMonitor";
  const selectedPrimaryUrl = selected?.urls?.[0] || "";
  const selectedDestinationIssue = selected ? noticeDestinationIssue(selected) : null;
  const selectedPublicationUrl = selected ? forumPublicationUrl(selected) : "";
  const selectedPublicationLabel = selected ? forumPublicationLabel(selected) : "ABRIR FORO";

  return (
    <main className="inbox-workspace">
      <aside className="mailboxes">
        <div className="mailboxes-title">
          <div className="eyebrow">CENTRO DE AVISOS</div>
          <h2>Avisos</h2>
        </div>
        <nav className="mail-folders">
          {[
            ["inbox", "Entrada"],
            ["executed", "Hechos"],
            ["archive", "Archivados"],
            ["trash", "Papelera"],
          ].map(([id, label]) => (
            <button key={id} className={folder === id ? "active" : ""} onClick={() => { if (confirmWorkspaceNavigation()) setFolder(id); }}>
              <span className={`folder-icon ${id}`}>{label.slice(0, 1)}</span>
              <strong>{label}</strong>
              <b>{folderCounts[id]}</b>
            </button>
          ))}
          <StalledFolder notices={allNotices} active={folder==='stalled'} onSelect={()=>{if(confirmWorkspaceNavigation()){setFolder('stalled');setWorkflowId('all');setSearch('');}}}/>
        </nav>
        <div className="mailbox-heading">ORÍGENES</div>
        <nav className="mailbox-list" aria-label="Orígenes de avisos">
          <button className={workflowId === "all" ? "active" : ""} onClick={() => { if (confirmWorkspaceNavigation()) setWorkflowId("all"); }}><span>Todos los avisos</span><b>{folderNotices.length}</b></button>
          {Object.entries(ETIQUETA).filter(([tipo]) => flowNotices.some((a) => a.tipo === tipo)).map(([tipo, label]) => (
            <button key={tipo} className={workflowId === `flow:${tipo}` ? "active" : ""} onClick={() => { if (confirmWorkspaceNavigation()) setWorkflowId(`flow:${tipo}`); }}>
              <span>Flow · {label}</span><b>{folderNotices.filter((n) => n.workflowId === `flow:${tipo}`).length}</b>
            </button>
          ))}
        </nav>
        <div className="buzones-n8n-section">
          <div className="mailbox-heading">BUZONES N8N</div>
          <div className="n8n-workflows-scroll">
            <div className="mailbox-list">
              {workflows.map((workflow, index) => {
                const flowNotices = folderNotices.filter((notice) => notice.workflowId === workflow.id);
                const unread = flowNotices.filter((notice) => !notice.read).length;

                return (
                  <button
                    key={workflow.id}
                    className={workflowId === workflow.id ? "active" : ""}
                    onClick={() => { if (confirmWorkspaceNavigation()) setWorkflowId(workflow.id); }}
                  >
                    <i style={{ background: GROUP_COLORS[index % GROUP_COLORS.length] }} />
                    <span title={workflow.name}>
                      {workflow.name}
                      {unread > 0 && <small>{unread} sin leer</small>}
                    </span>
                    <b title={`${flowNotices.length} avisos · ${unread} sin leer`}>{flowNotices.length}</b>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </aside>

      <section className="message-column" ref={listRef}>
        <header className="message-toolbar">
          {folder==='stalled'&&<StalledFolderFilter value={stalledState} notices={allNotices} onChange={value=>{if(confirmWorkspaceNavigation())setStalledState(value);}}/>}
          <div>
            <strong>{workflowId === "all" ? (folder==='stalled'?'Atascos':"Todos los avisos") : workflowId.startsWith("flow:") ? `Flow · ${ETIQUETA[workflowId.slice(5)] || workflowId.slice(5)}` : workflows.find((item) => item.id === workflowId)?.name}</strong>
            <span>{visibleNotices.length} entradas · {retainedNoticeCount} avisos conservados{search.trim() && matchingNoticeCount!==retainedNoticeCount?` · ${matchingNoticeCount} coinciden`:''}</span>
          </div>
          <input
            type="search"
            value={search}
            onChange={event => {
              const next=event.target.value;
              if(!selected || noticeSearchMatches(selected,next) || confirmWorkspaceNavigation())setSearch(next);
            }}
            placeholder="Buscar"
            aria-label="Buscar avisos"
          />
          <Button disabled={Boolean(busy)||loading} onClick={load}>{loading?"ACTUALIZANDO…":"ACTUALIZAR"}</Button>
          <Button disabled={reviewing||Boolean(busy)} onClick={async () => {
            setReviewing(true);
            setError("");
            try {
              const result=await api("/avisos-flow/revisar", {method:"POST",body:JSON.stringify({web:true})});
              await loadSource('flow');
              const issues=Object.entries(result).filter(([,value])=>typeof value==='string' && /^error:/i.test(value)).map(([key,value])=>`${key}: ${value}`);
              if(issues.length)setError('La revisión terminó con incidencias: '+issues.join(' · '));
              setMessage(Number.isInteger(result.conversaciones)?`Consulta terminada: ${result.conversaciones} conversaciones nuevas en las fuentes consultadas.`:'Consulta terminada. Los resultados disponibles están en la bandeja.');
            }
            catch (reviewError) { setError(reviewError.message); }
            finally { setReviewing(false); }
          }}>{reviewing ? "BUSCANDO…" : "BUSCAR AVISOS"}</Button>
        </header>
        {Object.entries(sources).map(([source,status])=>(status.error || status.sourceStatus==='cache' || status.sourceStatus==='unavailable') && <div key={source} role="status" className={`notice ${status.error?'error':''}`}>{source==='n8n'?'Automatizaciones':'Cerebro'}: {status.loading && status.cacheOnly?'mostrando el historial guardado mientras se actualiza. ':status.sourceStatus==='cache'?'se muestran los avisos conservados; no se ha podido actualizar. ':''}{status.error || (!status.loading?'Fuente no disponible.':'')}{status.lastSync && <small> Última lectura: {new Date(status.lastSync).toLocaleString('es-ES')}.</small>} <button type="button" className="button" disabled={status.loading} onClick={()=>loadSource(source)}>Reintentar</button></div>)}
        {sources.n8n.identityWarnings?.length>0 && <p role="status" className="notice">Hay avisos antiguos cuya conversación original no se puede identificar con seguridad. Las respuestas recuperables se muestran aparte; no se aplican a otros hilos.</p>}
        {error && <div role="alert" className="notice error">{error}</div>}
        {message && <div role="status" className="notice success">{message}</div>}
        <div className="message-list-scroll">
          <div className="message-list">
            {loading && <div className="mail-empty" role="status">Consultando {sources.n8n.loading?"automatizaciones":"Cerebro"}…</div>}
            {!loading && !visibleNotices.length && <div className="mail-empty">{sources.n8n.sourceStatus==='unavailable' || sources.flow.sourceStatus==='unavailable' ? 'No hay avisos disponibles de todas las fuentes. Revisa la conexión indicada arriba.' : search ? 'No hay avisos que coincidan con esta búsqueda.' : 'No hay avisos en esta carpeta.'}</div>}
            {visibleNotices.map((notice) => (
              <button
                key={notice.id}
                className={`${notice.id===selected?.id || notice.relatedNotices?.some(item=>item.id===selected?.id) ? "selected" : ""} ${notice.read ? "" : "unread"}`}
                aria-pressed={notice.id===selected?.id || notice.relatedNotices?.some(item=>item.id===selected?.id)}
                disabled={Boolean(busy)}
                onClick={() => selectNotice(notice)}
              >
                <span className={`message-status ${statusTone(notice.status)}`} />
                <div>
                  <header>
                    <strong>{notice.subject}</strong>
                    <time>{notice.groupCount > 1 ? `${notice.groupCount} avisos` : relativeTime(notice.startedAt)}</time>
                  </header>
                  <span>{notice.workflowName} · {notice.channel}{notice.flow?.cerradoPor === 'sistema' && <em className="auto-mark" title={notice.flow.cerradoMotivo || 'Cerrado automáticamente'}>auto</em>}</span>
                  <p>{notice.preview}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="message-reader" ref={readerRef}>
        <button type="button" className="button notice-back-to-list" onClick={()=>listRef.current?.scrollIntoView({block:'start'})}>← Volver a la lista</button>
        {!selected ? (
          <div className="reader-empty">{missingRequestedNotice?"No se puede identificar el aviso solicitado. Elige un aviso de la lista; no se ha abierto otra conversación en su lugar.":"Selecciona un aviso para leerlo."}</div>
        ) : selected.flow ? (
          <><NoticeHistory notice={selected} onSelect={selectNotice} busy={Boolean(busy)} /><Aviso key={selected.id} a={selected.flow} api={api} recargar={refreshFlowNotice} ir={ir} onOpenPublication={onOpenPublication} reader /></>
        ) : (
          <>
            <header className="reader-header">
              <div>
                <div className="eyebrow">{selected.workflowName}</div>
                <h2>{selected.subject}</h2>
                <p>
                  {selected.startedAt ? new Date(selected.startedAt).toLocaleString("es-ES") : "Sin fecha original"} · {selected.channel}{selected.executionId?` · ejecución #${selected.executionId}`:""}
                </p>
              </div>
              <span className={`reader-status ${statusTone(selected.status)}`}>{executionStatusLabel(selected.status)}</span>
            </header>
            <div className="reader-actions">

              {!publicationMode && <Button disabled={!publicationDraft.trim()} onClick={copyBody}>{copied ? "COPIADO" : "COPIAR RESPUESTA"}</Button>}
              {selected && !selected.trashed && !publicationMode && <Button kind="primary" className="publish-primary" onClick={openPublicationPrep}>EDITAR RESPUESTA</Button>}
              {selectedPrimaryUrl && selectedIsHnMonitor && <a className="button primary" href={selectedPrimaryUrl} target="_blank" rel="noreferrer">ABRIR HN</a>}
              {selected.canRun && <Button kind={selectedIsHnMonitor ? undefined : "primary"} onClick={runWorkflow} disabled={Boolean(busy)||sources.n8n.sourceStatus!=="live"}>{workflowRunButtonLabel(selected, busy === "run")}</Button>}
              {selected.canRetry && <Button kind="warning" onClick={retry} disabled={Boolean(busy)||sources.n8n.sourceStatus!=="live"}>{busy === "retry" ? "REINTENTANDO..." : "REINTENTAR"}</Button>}
              {selected.formUrl && sources.n8n.sourceStatus==="live" && <a className="button ghost" href={selected.formUrl} target="_blank" rel="noreferrer">ABRIR FORMULARIO</a>}
              {!selected.trashed && !publicationMode && selected.status!=="managed" && <Button kind="primary" className="done-primary" disabled={Boolean(busy)} onClick={() => patchNoticeGroup(selected, { status: "managed", read: true, archived: false })}>MARCAR ATENDIDO</Button>}
              {!selected.trashed && <Button kind="danger" disabled={Boolean(busy)} onClick={()=>{ if (window.confirm('¿Mover este aviso a la papelera? Podrás restaurarlo desde Papelera.')) patchNoticeGroup(selected,{trashed:true}); }}>PAPELERA</Button>}
              {selected.trashed && <><Button disabled={Boolean(busy)} onClick={()=>patchNoticeGroup(selected,{trashed:false,archived:false})}>RESTAURAR</Button><Button kind="danger" disabled={Boolean(busy)} onClick={()=>deleteNoticeGroup(selected)}>{busy==='delete'?'BORRANDO…':'BORRAR DEFINITIVAMENTE'}</Button></>}
              <details className="reader-secondary-actions"><summary>Más acciones</summary><Button disabled={Boolean(busy)} onClick={()=>patchNoticeGroup(selected,{read:!selected.read})}>{selected.read?"Marcar no leído":"Marcar leído"}</Button>
              {selected.status === "managed" && !selected.trashed && <Button disabled={Boolean(busy)} onClick={() => patchNoticeGroup(selected, { status: "success", archived: false })}>REABRIR</Button>}
              {!selected.archived && !selected.trashed && <Button disabled={Boolean(busy)} onClick={() => patchNoticeGroup(selected, { archived: true })}>ARCHIVAR</Button>}
              {selected.archived && !selected.trashed && <Button disabled={Boolean(busy)} onClick={() => patchNoticeGroup(selected, { archived: false })}>MOVER A ENTRADA</Button>}


              </details>
            </div>
            {selected.canRun && <p className="reader-action-hint">{workflowRunHint(selected)}</p>}
<NoticeHistory notice={selected} onSelect={selectNotice} busy={Boolean(busy)} />
            {selected.sourceMissing && <p className="notice">Se conserva el texto guardado, pero la conversación original no está disponible. Comprueba el destino antes de usarlo.</p>}
            {selectedDestinationIssue && (
              <div className="reader-warning">
                <strong>{selectedDestinationIssue.title}</strong>
                <span>{selectedDestinationIssue.detail}</span>
              </div>
            )}
            {noticeDirty && !publicationMode && <p role="status" className="notice">Hay una respuesta editada sin guardar. <button type="button" className="button" onClick={()=>setPublicationMode(true)}>Revisar respuesta</button></p>}
            {publicationMode ? (
              <section className="forum-publication-panel inbox-publication-panel">
                <header>
                  <div>
                    <strong>Respuesta para revisar</strong>
                    <span>Guarda tus cambios, copia la respuesta y abre la conversación para enviarla allí. Marcar atendido solo organiza este aviso.</span>
                  </div>
                  <Button type="button" onClick={() => { if (!noticeDirty || confirmWorkspaceNavigation()) setPublicationMode(false); }}>VOLVER AL AVISO</Button>
                </header>
                <textarea
                  value={publicationDraft}
                  onChange={(event) => setPublicationDraft(event.target.value)}
                  aria-label="Borrador editable para publicar"
                />
                <p role="status">{busy === 'notice-save' ? 'Guardando…' : noticeDirty ? noticeStorageError?'Cambios sin guardar · no se pudo crear recuperación local':'Cambios sin guardar · recuperación local' : selected.publicationDraft!==undefined?'Respuesta guardada en Flow':'Borrador original sin cambios'}</p>
                {feedbackReceipt && <p role="status">{correctionReceiptMessage(feedbackReceipt)}</p>}
                  {feedbackReceipt?.status==='failed' && <button type="button" className="button" disabled={Boolean(busy)||noticeDirty} onClick={()=>patchNoticeGroup(selected,{publicationDraft:selected.publicationDraft ?? publicationDraftBase})}>Reintentar feedback del texto guardado</button>}
                {noticeConflict && <div role="alert" className="notice error">Hay una versión guardada más reciente. Tu edición se conserva: cópiala para compararla antes de descartarla. <button type="button" className="button" onClick={()=>{if(window.confirm('¿Descartar tu edición y cargar la versión guardada en Flow?')){discardNoticeDraft();setNoticeConflict(null);setError('');}}}>Cargar versión guardada</button></div>}
                <footer>
                  <Button type="button" disabled={Boolean(busy)||!noticeDirty} onClick={() => patchNoticeGroup(selected, {publicationDraft})}>Guardar respuesta</Button>
                  <Button type="button" onClick={copyBody}>{copied ? "COPIADO" : "COPIAR TEXTO"}</Button>
                  {selectedPublicationUrl && <a className="button primary publish-primary" href={selectedPublicationUrl} target="_blank" rel="noreferrer">{selectedPublicationLabel}</a>}
                  <Button type="button" kind="primary" className="done-primary" disabled={Boolean(busy)} onClick={() => patchNoticeGroup(selected, { status: "managed", read: true, archived: false, publicationDraft })}>MARCAR ATENDIDO</Button>
                </footer>
              </section>
            ) : (
              <article className="reader-content">{selected.body}</article>
            )}
            {selected.urls.length > 0 && (
              <footer className="reader-links">
                {selected.urls.map((url, index) => (
                  <a key={url} href={url} target="_blank" rel="noreferrer">
                    ABRIR ENLACE{selected.urls.length > 1 ? ` ${index + 1}` : ""} ↗
                  </a>
                ))}
              </footer>
            )}
          </>
        )}
      </section>
    </main>
  );
}

function Calendar({ workflows, refreshToken = 0, focusDateKey = "", onOpenWorkflow, onOpenInstagram, onOpenInbox, onOpenForumNotice, onOpenPublicationTarget, onOpenStats }) {
  const today = useMemo(() => new Date(), []);
  const dayPanelRef = useRef(null);
  const dayDetailsRef=useRef(null);
  const taskDraftIdentity=useRef('');
  const taskDraftVersion=useRef(null);
  const [calendarView,setCalendarView]=useState("week");
  const [cursor, setCursor] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState(today);
  const [notices, setNotices] = useState([]);
  const [posts, setPosts] = useState([]);
  const [publicationTargets, setPublicationTargets] = useState([]);
  const [storedTasks, setTasks] = useState([]);
  const tasks = useMemo(() => storedTasks.map(task => calendarTaskView(task, posts)), [storedTasks, posts]);
  const [signalStates, setSignalStates] = useState({});
  const [expandedSignalIds, setExpandedSignalIds] = useState(() => new Set());
  const [selectedTaskId, setSelectedTaskId] = useState("");
  const [taskEditorMode, setTaskEditorMode] = useState("");
  const [taskDirty, setTaskDirty] = useState(false);
  useUnsavedChanges(Boolean(taskEditorMode) && taskDirty, 'la tarea del calendario');
  const [taskDraft, setTaskDraft] = useState(() => ({
    title: "",
    notes: "",
    dueDate: dateKey(today),
    time: DEFAULT_TASK_TIME,
    durationMinutes:60,
    status: "pending_confirmation",
    project: GENERIC_TASK_PROJECT,
    repeat: "none",
    repeatCount: DEFAULT_REPEAT_COUNT,
    repeatUntil: "",
    repeatWeekdays: [],
  }));
  const [loading, setLoading] = useState(true);
  const [savingTask, setSavingTask] = useState(false);
  const [scrollToDay, setScrollToDay] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    setInfo("");
    try {
      const [noticeResult, postResult, taskResult, signalResult, targetResult] = await Promise.allSettled([
        api("/notices"),
        api("/publications/posts?view=summary"),
        api("/calendar/tasks"),
        api("/calendar/signals"),
        api("/publication-targets"),
      ]);
      setNotices(noticeResult.status === "fulfilled" ? noticeResult.value.notices || [] : []);
      setPosts(postResult.status === "fulfilled" ? postResult.value.posts || [] : []);
      setTasks(taskResult.status === "fulfilled" ? taskResult.value.tasks || [] : []);
      setSignalStates(signalResult.status === "fulfilled" ? signalResult.value.signals || {} : {});
      setPublicationTargets(targetResult.status === "fulfilled" ? targetResult.value.targets || [] : []);
      const failures = [noticeResult, postResult, taskResult, signalResult, targetResult]
        .filter((result) => result.status === "rejected")
        .map((result) => result.reason?.message)
        .filter(Boolean);
      if (failures.length) setError(failures[0]);
      const brainSignals = signalResult.status === "fulfilled" ? signalResult.value.editorial_brain : null;
      if (brainSignals?.configured && brainSignals.error) {
        setError(`Cerebro configurado pero no aportó señales: ${brainSignals.error}`);
      } else if (brainSignals?.configured && brainSignals.live && brainSignals.pulled && !brainSignals.received) {
        setInfo("El cerebro respondió y no hay señales nuevas. El calendario sigue con tareas y publicaciones.");
      }
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshToken]);

  useEffect(() => {
    if (!focusDateKey) return;
    const focusedDate = new Date(`${focusDateKey}T12:00:00`);
    if (Number.isNaN(focusedDate.getTime())) return;
    setCursor(new Date(focusedDate.getFullYear(), focusedDate.getMonth(), 1));
    setSelectedDate(focusedDate);
    setScrollToDay(true);
  }, [focusDateKey]);

  const realEvents = useMemo(() => {
    const workflowEvents = workflows
      .filter((workflow) => workflow.lastExecution?.startedAt)
      .map((workflow) => {
        const matchingNotice = notices.find((notice) =>
          notice.workflowId === workflow.id
          && String(notice.executionId || "") === String(workflow.lastExecution.id || "")
          && !notice.trashed
        );
        if (matchingNotice) {
          const forumNotice = noticeIsForum(matchingNotice) || workflowIsForum(workflow, [matchingNotice]);
          const publicationNotice = noticeIsPublicationNotice(matchingNotice);
          return {
            id: `notice:${matchingNotice.id}`,
            date: matchingNotice.startedAt || workflow.lastExecution.startedAt,
            title: matchingNotice.subject || workflow.name,
            subtitle: `${matchingNotice.workflowName || workflow.name} · ${matchingNotice.channel || "aviso"}`,
            status: matchingNotice.status || workflow.lastExecution.status,
            source: "inbox",
            kind: "Aviso",
            signalStatus: ["managed", "ignored"].includes(matchingNotice.status) ? matchingNotice.status : undefined,
            actionLabel: publicationNotice ? "Ir a publicar" : forumNotice ? "Abrir foro" : "Abrir bandeja",
            action: () => forumNotice
              ? onOpenForumNotice(matchingNotice.workflowId, matchingNotice.id, { publicationMode: publicationNotice })
              : onOpenInbox(matchingNotice.id, { publicationMode: publicationNotice }),
          };
        }
        if (statusTone(workflow.lastExecution.status) !== "error") return null;
        const eventId = `workflow:${workflow.id}:${workflow.lastExecution.id}`;
        return {
          id: eventId,
          date: workflow.lastExecution.startedAt,
          title: workflow.name,
          subtitle: `Última ejecución #${workflow.lastExecution.id}`,
          status: workflow.lastExecution.status,
          source: "n8n",
          kind: "Ejecución",
          actionLabel: "Ver técnica",
          action: () => onOpenWorkflow(workflow.id, { signalId: eventId, title: workflow.name }),
        };
      })
      .filter(Boolean);

    const noticeEvents = groupNoticeList(notices.filter((notice) => !notice.archived && !notice.trashed))
      .map((notice) => {
        const forumNotice = noticeIsForum(notice);
        const publicationNotice = noticeIsPublicationNotice(notice);
        return {
          id: `notice:${notice.id}`,
          date: notice.startedAt,
          title: notice.subject,
          subtitle: notice.groupCount > 1
            ? `${notice.workflowName} · ${notice.groupCount} avisos agrupados`
            : `${notice.workflowName} · ${notice.channel}`,
          status: notice.status,
          source: "inbox",
          kind: "Aviso",
          noticeIds: notice.groupedNoticeIds || [notice.id],
          groupCount: notice.groupCount || 1,
          signalStatus: ["managed", "ignored"].includes(notice.status) ? notice.status : undefined,
          actionLabel: publicationNotice ? "Ir a publicar" : forumNotice ? "Abrir foro" : "Abrir bandeja",
          action: () => forumNotice
            ? onOpenForumNotice(notice.workflowId, notice.id, { publicationMode: publicationNotice })
            : onOpenInbox(notice.id, { publicationMode: publicationNotice }),
        };
      });

    const postEvents = posts
      .filter((post) => post.scheduledAt || post.createdAt || post.publishedAt)
      .flatMap((post) => {
        const calendarState = calendarPublicationState(post);
        const scheduled = calendarState.scheduled;
        const pendingPublication = post.action === "review" || post.status === "pending_publication";
        const awaitingConfirmation = isPublicationAwaitingConfirmation(post.status);
        const targetName = post.target?.name || "Publicación";
        const label = publicationStatusLabel(post.status, post.action);
        const fullText = String(post.caption || post.result?.youtube?.title || "").replace(/\s+/g, " ").trim();
        const baseEvent = {
          title: pendingPublication ? `${targetName} pendiente` : scheduled ? `${targetName} programado` : `${targetName} · ${label}`,
          subtitle: fullText || "Sin texto",
          fullText,
          status: post.status,
          source: post.target?.id || "publicaciones",
          kind: pendingPublication ? "Pendiente de publicación" : scheduled ? "Programación" : calendarState.confirmed && calendarState.dateBasis !== 'published' ? "Registro de publicación · fecha real no disponible" : "Publicación",
          actionLabel: pendingPublication ? "Revisar y publicar" : "Abrir publicaciones",
          action: () => onOpenInstagram(post),
          pendingPublication,
          postId: post.id,
          awaitingConfirmation,
        };
        const publishEvent = {
          ...baseEvent,
          id: `publication:${post.id}`,
          date: calendarState.date,
        };
        if (!pendingPublication || !post.createdAt || sameDate(post.createdAt, publishEvent.date)) {
          return [publishEvent];
        }
        return [
          {
            ...baseEvent,
            id: `publication-prepared:${post.id}`,
            date: post.createdAt,
            title: `${targetName} preparado`,
            status: "done",
            kind: "Preparado para publicar",
            actionLabel: "Abrir preparación",
            pendingPublication: false,
            preparedPublication: true,
          },
          publishEvent,
        ];
      });
    const brainEvents = Object.entries(signalStates)
      .filter(([id, signal]) =>
        id.startsWith("brain:")
        && !id.startsWith("brain:ads:campaign:")
        && signal?.kind !== "Campaña candidata"
        && signal?.date
        && !["managed", "ignored"].includes(signal.status)
      )
      .map(([id, signal]) => {
        const view = signal.actionView || "";
        const targetId = publicationTargetIdFromSignal(signal);
        const targetLabel = publicationTargetLabel(targetId);
        const advice = calendarSignalAdvice(signal);
        return {
          id,
          date: signal.date,
          title: signal.title || "Consejo del cerebro",
          subtitle: signal.subtitle || "Editorial Brain",
          fullText: signal.fullText || "",
          advice,
          publicationTargetId: targetId,
          status: signal.status || "pending",
          source: signal.source || "editorial-brain",
          kind: signal.kind || "Consejo",
          signalStatus: signal.status || "pending",
          actionLabel: targetId ? `Abrir ${targetLabel}` : view === "stats" ? "Abrir estadísticas" : "Abrir consejo",
          action: () => {
            if (targetId) {
              onOpenPublicationTarget?.(targetId, {
                title: signal.title || "Consejo del cerebro",
                project: targetLabel,
                notes: [
                  advice.what,
                  advice.why ? `Por qué: ${advice.why}` : "",
                  signal.fullText || signal.subtitle || "",
                ].filter(Boolean).join("\n\n"),
              });
              return;
            }
            if (view === "instagram") {
              onOpenInstagram({ text: signal.fullText || signal.subtitle || "", notes: signal.fullText || signal.subtitle || "", source: "editorial-brain" });
              return;
            }
            onOpenStats?.();
          },
        };
      });

    return uniqueCalendarEvents([...workflowEvents, ...noticeEvents, ...postEvents, ...brainEvents])
      .map((event) => ({
        ...event,
        signalStatus: signalStates[event.id]?.status || event.signalStatus || (event.preparedPublication ? "managed" : event.pendingPublication ? "pending" : event.source !== "n8n" && event.source !== "inbox" && !/programado/i.test(event.title) ? "managed" : "pending"),
      }))
      .sort((left, right) => new Date(left.date) - new Date(right.date));
  }, [notices, onOpenForumNotice, onOpenInbox, onOpenInstagram, onOpenPublicationTarget, onOpenStats, onOpenWorkflow, posts, signalStates, workflows]);

  const selectedKey = dateKey(selectedDate);
  const selectedTasks = tasks
    .filter((task) => task.dueDate === selectedKey)
    .sort((left, right) => `${left.time || "99:99"} ${left.createdAt}`.localeCompare(`${right.time || "99:99"} ${right.createdAt}`));
  const visibleRealEvents = realEvents.filter((event) => !["ignored", "managed"].includes(event.signalStatus));
  const selectedEvents = visibleRealEvents.filter((event) => sameDate(event.date, selectedDate));
  const cells = monthCells(cursor.getFullYear(), cursor.getMonth());
  const editingTask = tasks.find((task) => task.id === selectedTaskId) || null;
  const editingActivity = Boolean(editingTask?.sourcePublicationId || editingTask?.recordKind === 'publication');
  const editingSeriesTasks = useMemo(() => {
    if (!editingTask) return [];
    const groupId = editingTask.recurrence?.groupId || editingTask.id;
    return tasks
      .filter((task) => task.id === editingTask.id || task.recurrence?.groupId === groupId)
      .sort((left, right) => `${left.dueDate} ${left.createdAt}`.localeCompare(`${right.dueDate} ${right.createdAt}`));
  }, [editingTask, tasks]);
  const defaultPublicationTarget = publicationTargets[0]?.name || "";
  const repeatDescription = (() => {
    const date = new Date(`${taskDraft.dueDate || selectedKey}T12:00:00`);
    if (taskDraft.repeat === "none") return "Se crea solo una vez.";
    if (taskDraft.repeat === "weekly") return `Se crea cada ${WEEKDAY_LONG[date.getDay()]} hasta la fecha final.`;
    if (taskDraft.repeat === "biweekly") return `Se crea cada 2 semanas, siempre en ${WEEKDAY_LONG[date.getDay()]}.`;
    if (taskDraft.repeat === "triweekly") return `Se crea cada 3 semanas, siempre en ${WEEKDAY_LONG[date.getDay()]}.`;
    if (taskDraft.repeat === "monthly") return `Se crea el día ${date.getDate()} de cada mes hasta la fecha final.`;
    return "Elige cada cuánto se repite la programación.";
  })();
  const editingSeriesSummary = (() => {
    if (!editingTask?.recurrence?.groupId) return "";
    const recurrence = editingTask.recurrence || {};
    const first = editingSeriesTasks[0] || editingTask;
    const last = editingSeriesTasks.at(-1) || editingTask;
    const start = recurrence.startDate || first.dueDate;
    const until = recurrence.until || last.dueDate;
    const count = recurrence.count || editingSeriesTasks.length;
    const baseDate = new Date(`${start || editingTask.dueDate}T12:00:00`);
    const weekday = recurrence.weekdays?.length
      ? recurrence.weekdays.map((day) => WEEKDAY_LONG[day]).join(", ")
      : WEEKDAY_LONG[baseDate.getDay()];
    const repeatLabel = TASK_REPEATS.find(([value]) => value === recurrence.type)?.[1] || "Repetición";
    const endText = recurrence.until ? `hasta ${until}` : `${count} veces`;
    if (recurrence.type === "monthly") return `${repeatLabel}: día ${baseDate.getDate()} de cada mes, ${endText}.`;
    return `${repeatLabel}: ${weekday}, ${endText}.`;
  })();
  useEffect(() => {
    if (editingTask) {
      if (taskDraftIdentity.current === editingTask.id && taskDirty) return;
      taskDraftIdentity.current = editingTask.id;
      taskDraftVersion.current = editingTask.updatedAt || editingTask.createdAt || null;
      const recurrence = editingTask.recurrence || {};
      setTaskDraft({
        title: editingTask.title || "",
        notes: editingTask.notes || "",
        dueDate: editingTask.dueDate || selectedKey,
        time: editingTask.time ?? "",
        durationMinutes:editingTask.recordKind === "publication" ? "" : calendarDuration(editingTask.durationMinutes),
        status: editingTask.status || "pending",
        project: editingTask.project === "Tarea" ? GENERIC_TASK_PROJECT : editingTask.project || "",
        repeat: recurrence.type || "none",
        repeatCount: recurrence.count || editingSeriesTasks.length || DEFAULT_REPEAT_COUNT,
        repeatUntil: recurrence.until || "",
        repeatWeekdays: recurrence.weekdays || [],
      });
      setTaskDirty(false);
      setTaskEditorMode("edit");
      return;
    }
    taskDraftIdentity.current = '';
    if (!taskDirty) setTaskDraft((current) => ({ ...current, dueDate: selectedKey }));
  }, [editingTask, editingSeriesTasks, selectedKey, taskDirty]);

  useEffect(() => {
    if (!scrollToDay) return;
    const target = dayPanelRef.current;
    if(dayDetailsRef.current)dayDetailsRef.current.open=true;
    window.setTimeout(() => {
      target?.scrollIntoView({ behavior: "smooth", block: "start" });
      setScrollToDay(false);
    }, 40);
  }, [scrollToDay, selectedEvents.length, selectedKey]);

  function moveMonth(amount) {
    if(calendarView==='month'){setCursor(current=>new Date(current.getFullYear(),current.getMonth()+amount,1));return;}
    const next=new Date(selectedDate);next.setDate(next.getDate()+amount*(calendarView==='week'?7:1));setSelectedDate(next);setCursor(new Date(next.getFullYear(),next.getMonth(),1));
  }
  function createAt(day,time){if(selectDay(day)===false)return;resetTaskDraft(day);setTaskDraft(current=>({...current,time}));setTaskEditorMode('new');}
  async function moveCalendarTask(task,dueDate,time,durationMinutes){
    setSavingTask(true);setError('');
    try{const r=await api(`/calendar/tasks/${encodeURIComponent(task.id)}`,{method:'PATCH',body:JSON.stringify({dueDate,time,durationMinutes,expectedUpdatedAt:task.updatedAt||task.createdAt||null})});acceptCalendarTask(r.task,r);setSelectedDate(new Date(dueDate+'T12:00:00'));setCursor(new Date(dueDate+'T12:00:00'));if(task.publicationPostId)await load();}
    catch(e){setError(e.message);}finally{setSavingTask(false);}
  }

  function selectDay(day) {
    if (taskEditorMode && !closeTaskEditor()) return false;
    setSelectedDate(day);
    if(calendarView!=="month")setCursor(new Date(day.getFullYear(),day.getMonth(),1));
    setSelectedTaskId("");
    setScrollToDay(calendarView==="month");
    if (taskEditorMode === "edit") setTaskEditorMode("");
    return true;
  }

  function openCalendarTask(task) {
    const id = typeof task === 'string' ? task : task.id;
    if (savingTask || (id !== selectedTaskId && taskDirty && !window.confirm('Hay cambios sin guardar. ¿Descartarlos y abrir la otra tarea?'))) return;
    if (id !== selectedTaskId) setTaskDirty(false);
    setSelectedTaskId(id);
    setTaskEditorMode('edit');
  }

  function acceptCalendarTask(task, result = {}) {
    const updates = new Map((result.tasks || []).map(value => [value.id, value]));
    if (task) updates.set(task.id, task);
    setTasks(current => current.map(value => updates.get(value.id) || value));
    const cancelled = new Set(result.cancelledPublicationIds || []);
    if (cancelled.size) setPosts(current => current.map(post => cancelled.has(post.id) ? {...post, action:'draft', status:'draft', scheduledAt:null} : post));
  }

  function resetTaskDraft(day = selectedDate) {
    setTaskDirty(false);
    setSelectedTaskId("");
    setTaskDraft({
      title: "",
      notes: "",
      dueDate: dateKey(day),
      time: DEFAULT_TASK_TIME,
      durationMinutes:60,
      status: "pending_confirmation",
      project: GENERIC_TASK_PROJECT,
      repeat: "none",
      repeatCount: DEFAULT_REPEAT_COUNT,
      repeatUntil: "",
      repeatWeekdays: [],
    });
  }

  function openNewTask(repeat = "none") {
    if (taskEditorMode && !closeTaskEditor()) return;
    resetTaskDraft(selectedDate);
    setTaskDraft((current) => ({ ...current, repeat }));
    setTaskEditorMode("new");
  }

  function closeTaskEditor() {
    if (savingTask) return false;
    if (taskDirty && !window.confirm('Hay cambios sin guardar en esta tarea. ¿Descartarlos y cerrar?')) return false;
    resetTaskDraft(); setTaskEditorMode("");
    return true;
  }
  function viewSelectedDayTasks() {
    if (closeTaskEditor()) setScrollToDay(true);
  }
  function taskModalKeys(event) {
    if (event.key === 'Escape') { event.preventDefault(); closeTaskEditor(); }
    if (event.key === 'Tab') {
      const nodes = [...event.currentTarget.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]')].filter(node => node.getClientRects().length);
      const first = nodes[0], last = nodes.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
  }

  async function saveTask(event) {
    event.preventDefault();
    const genericTask = taskDraft.project === GENERIC_TASK_PROJECT;
    setSavingTask(true);
    setError("");
    try {
      const payload = {
        ...taskDraft,
        ...(editingTask ? {expectedUpdatedAt:taskDraftVersion.current} : {}),
        project: genericTask ? "Tarea" : taskDraft.project,
        title: taskDraft.title.trim() || (genericTask ? 'Tarea' : `Publicar en ${taskDraft.project || defaultPublicationTarget || "Publicaciones"}`),
        notes: taskDraft.notes,
        repeatWeekdays: [],
      };
      const result = editingTask
        ? await api(`/calendar/tasks/${encodeURIComponent(editingTask.id)}`, {
            method: "PATCH",
            body: JSON.stringify(payload),
          })
        : await api("/calendar/tasks", {
            method: "POST",
            body: JSON.stringify(payload),
          });
      setTasks((current) => {
        if (editingTask) return current.map((task) => task.id === result.task.id ? result.task : task);
        return [...current, ...(result.tasks || [result.task])];
      });
      setSelectedDate(new Date(`${result.task.dueDate}T12:00:00`));
      resetTaskDraft(new Date(`${result.task.dueDate}T12:00:00`));
      setTaskEditorMode("");
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSavingTask(false);
    }
  }

  async function saveTaskSeries() {
    if (!editingTask?.recurrence?.groupId) return;
    const genericTask = taskDraft.project === GENERIC_TASK_PROJECT || taskDraft.project === "Tarea";
    const confirmed = window.confirm(`Vas a modificar toda esta programación: ${editingSeriesTasks.length} ${genericTask ? "tareas" : "publicaciones"}. ¿Continuar?`);
    if (!confirmed) return;
    setSavingTask(true);
    setError("");
    try {
      const payload = {
        ...taskDraft,
        expectedUpdatedAt:taskDraftVersion.current,
        project: genericTask ? "Tarea" : taskDraft.project,
        title: genericTask ? taskDraft.title.trim() : taskDraft.title || `Publicar en ${taskDraft.project || defaultPublicationTarget || "Publicaciones"}`,
        notes: taskDraft.notes,
        repeatWeekdays: [],
      };
      const result = await api(`/calendar/tasks/${encodeURIComponent(editingTask.id)}/series`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      const updatedTasks = result.tasks || [];
      const updatedIds = new Set(updatedTasks.map((task) => task.id));
      setTasks((current) => current.map((task) => updatedIds.has(task.id) ? updatedTasks.find((item) => item.id === task.id) : task));
      if (result.task?.dueDate) setSelectedDate(new Date(`${result.task.dueDate}T12:00:00`));
      resetTaskDraft(result.task?.dueDate ? new Date(`${result.task.dueDate}T12:00:00`) : selectedDate);
      setTaskEditorMode("");
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSavingTask(false);
    }
  }

  async function updateTaskStatus(task, status) {
    if (savingTask) return;
    setSavingTask(true);
    setError("");
    try {
      const path = `/calendar/tasks/${encodeURIComponent(task.id)}`;
      const payload = {source:{kind:'manual'}, expectedUpdatedAt:task.updatedAt || task.createdAt || null};
      let result;
      if (status === 'done') {
        try {result = await api(path+'/complete', {method:'POST', body:JSON.stringify(payload)});}
        catch (error) {
          if (!error.response?.needsCancellation || !window.confirm('Esta tarea tiene un envío programado. ¿Completar la tarea y cancelar ese envío? La pieza quedará como borrador.')) throw error;
          result = await api(path+'/complete', {method:'POST', body:JSON.stringify({...payload,cancelScheduledPublication:true})});
        }
      } else result = await api(path, {method:'PATCH', body:JSON.stringify({status,expectedUpdatedAt:task.updatedAt||task.createdAt||null})});
      acceptCalendarTask(result.task,result);
    } catch (statusError) {
      if (statusError.response?.task) acceptCalendarTask(statusError.response.task);
      setError(statusError.message);
    } finally {setSavingTask(false);}
  }

  async function openTaskPublication(task) {
    const target = publicationTargetForTask(task, publicationTargets);
    if (!target) {
      openCalendarTask(task);
      setTaskEditorMode("edit");
      return;
    }
    const targetId = String(target.id || "").toLowerCase();
    onOpenPublicationTarget?.(targetId || "instagram", task);
  }

  async function prepareInstagramTask(task) {
    setError("");
    try {
      await api(`/calendar/tasks/${encodeURIComponent(task.id)}/prepare-instagram`, { method: "POST" });
      await openTaskPublication(task);
    } catch (prepareError) {
      setError(prepareError.message);
    }
  }

  async function deleteTask() {
    if (!editingTask) return;
    await deleteTaskById(editingTask.id);
  }

  async function deleteTaskById(taskId) {
    const task = tasks.find((item) => item.id === taskId);
    if (!task) return;
    const linked = task.publicationPostId || task.publicationId || task.id.startsWith('publication-scheduled-');
    if (!window.confirm(linked ? `¿Cancelar la publicación programada «${task.title}» y quitarla del calendario? La pieza quedará como borrador en Publicación.` : `¿Borrar la tarea «${task.title}»? No podrás deshacerlo.`)) return;
    setError("");
    try {
      const result = await api(`/calendar/tasks/${encodeURIComponent(taskId)}`, { method: "DELETE" });
      setTasks(result.tasks || tasks.filter(item => item.id !== taskId));
      setSelectedTaskId("");
      setInfo(result.cancelledPublicationIds?.length ? 'Programación cancelada. La pieza está en Borradores y publicaciones.' : 'Tarea borrada.');
      resetTaskDraft();
      setTaskEditorMode("");
    } catch (deleteError) {
      setError(deleteError.message);
    }
  }

  async function deleteTaskSeriesById(taskId) {
    const task = tasks.find((item) => item.id === taskId);
    if (!task) return;
    const groupId = task.recurrence?.groupId || task.id;
    const series = tasks.filter((item) => item.id === task.id || item.recurrence?.groupId === groupId);
    const confirmed = window.confirm(`Vas a borrar toda esta programación: ${series.length} tareas. ¿Continuar?`);
    if (!confirmed) return;
    setError("");
    try {
      const result = await api(`/calendar/tasks/${encodeURIComponent(taskId)}/series`, { method: "DELETE" });
      setTasks(result.tasks || tasks.filter(item => item.id !== task.id && item.recurrence?.groupId !== groupId));
      setSelectedTaskId("");
      resetTaskDraft();
      setTaskEditorMode("");
    } catch (deleteError) {
      setError(deleteError.message);
    }
  }

  async function updateSignalStatus(event, status) {
    const previous = signalStates;
    setSignalStates((current) => ({
      ...current,
      [event.id]: { ...(current[event.id] || {}), status },
    }));
    setError("");
    try {
      if (event.source === "inbox" && event.id.startsWith("notice:")) {
        const noticeIds = event.noticeIds?.length ? event.noticeIds : [event.id.replace(/^notice:/, "")];
        const removeNotice = status === "ignored";
        await Promise.all(noticeIds.map((noticeId) => api(`/notices/${encodeURIComponent(noticeId)}`, {
          method: "PATCH",
          body: JSON.stringify(removeNotice
            ? { status, read: true, archived: false, trashed: true }
            : { status, read: true, archived: false }),
        })));
        setNotices((current) => current.map((notice) =>
          noticeIds.includes(notice.id)
            ? { ...notice, status, read: true, archived: false, trashed: removeNotice }
            : notice
        ));
        return;
      }
      const result = await api(`/calendar/signals/${encodeURIComponent(event.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setSignalStates((current) => ({ ...current, [event.id]: result.signal }));
    } catch (signalError) {
      setSignalStates(previous);
      setError(signalError.message);
    }
  }

  function toggleSignalDetails(signalId) {
    setExpandedSignalIds((current) => {
      const next = new Set(current);
      if (next.has(signalId)) next.delete(signalId);
      else next.add(signalId);
      return next;
    });
  }

  async function confirmPublicationPost(postId) {
    setError("");
    setInfo("");
    try {
      const result = await api(`/publications/posts/${encodeURIComponent(postId)}/confirm`, { method: "POST", body:JSON.stringify({confirmedByUser:true}) });
      await load();
      if (result.learned) {
        setInfo(result.trainingSource === "editorial-brain"
          ? "Publicación confirmada. El cerebro la recibió para aprender."
          : "Publicación confirmada. Guardada en la memoria local.");
      } else if (result.trainingError) {
        setError(`Publicación confirmada. El cerebro no recibió el aprendizaje: ${result.trainingError}`);
      } else {
        setInfo("Publicación confirmada. No hay aprendizaje editorial que enviar.");
      }
    } catch (confirmError) {
      setError(confirmError.message);
    }
  }

  const hoyPreparacion = dateKey(new Date());
  const proximasAcciones = tasks.filter(task => !["done","ignored","prepared","cancelled","canceled"].includes(task.status) && /^\d{4}-\d{2}-\d{2}$/.test(task.dueDate || "")).map(task => {
    const target = publicationTargetForTask(task,publicationTargets);
    const desc = `${task.title || ""} ${task.project || ""} ${target?.name || ""}`.toLowerCase();
    const editorial = target || /publica|art[ií]culo|newsletter|substack|medium|reddit|linkedin|pinterest|instagram|youtube|tiktok|reels|v[ií]deo|shorts/.test(desc);
    const anticipacion = /v[ií]deo|youtube|tiktok|shorts|reels/.test(desc) ? 5 : /art[ií]culo|newsletter|substack|medium|blog/.test(desc) ? 3 : /pinterest|instagram|imagen/.test(desc) ? 2 : 1;
    const fecha = new Date(task.dueDate+"T12:00:00");
    fecha.setDate(fecha.getDate() - (editorial ? anticipacion : 1));
    const inicio = dateKey(fecha);
    const asociado = posts.find(post => String(post.calendarTaskId || post.taskId || "") === String(task.id) && (post.caption || post.videoUrl || post.imageUrl) && !/error|failed|cancel/i.test(post.status || "") && (post.action === "review" || post.action === "schedule" || post.action === "publish"));
    return {task,target,editorial,inicio,asociado,anticipacion};
  }).filter(item => !item.asociado).sort((a,b)=>a.inicio.localeCompare(b.inicio)||a.task.dueDate.localeCompare(b.task.dueDate));
  const limitePreparacion = new Date(); limitePreparacion.setDate(limitePreparacion.getDate()+14);
  const accionesVisibles = proximasAcciones.filter(item=>item.inicio<=dateKey(limitePreparacion));
  const selectedTitle = selectedDate.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
  const selectedDayItems = [
    ...selectedTasks.map((task) => ({ type: "task", task, date: `${task.dueDate}T${task.time || DEFAULT_TASK_TIME}:00` })),
    ...selectedEvents.map((event) => ({ type: "event", event, date: event.date })),
  ].sort((left, right) => new Date(left.date) - new Date(right.date));

  return (
    <main className="calendar-workspace dashboard-calendar-workspace flow-planner">
      <section className="dashboard-calendar-shell">
        <header className="dashboard-calendar-header">
          <div className="dashboard-calendar-title">
            <div className="dashboard-calendar-title-row">
              <button type="button" className="calendar-nav-icon" aria-label={calendarView==="month"?"Mes anterior":calendarView==="week"?"Semana anterior":"Día anterior"} onClick={() => moveMonth(-1)}>‹</button>
              <button type="button" className="calendar-nav-icon" aria-label={calendarView==="month"?"Mes siguiente":calendarView==="week"?"Semana siguiente":"Día siguiente"} onClick={() => moveMonth(1)}>›</button>
              <h2>{calendarView==="day"?selectedDate.toLocaleDateString("es-ES",{day:"numeric",month:"long",year:"numeric"}):`${MONTHS[cursor.getMonth()]} de ${cursor.getFullYear()}`}</h2>
            </div>
            <span className="eyebrow">Calendario</span>
          </div>
          <div className="dashboard-calendar-actions"><Button kind="primary" onClick={()=>openNewTask('none')}>+ Crear</Button><select aria-label="Vista del calendario" value={calendarView} onChange={e=>setCalendarView(e.target.value)}><option value="day">Día</option><option value="week">Semana</option><option value="month">Mes</option></select>
            <Button onClick={() => {
              setCursor(new Date(today.getFullYear(), today.getMonth(), 1));
              setSelectedDate(today);
            }}>Hoy</Button>
            <Button onClick={load} disabled={loading}>{loading ? "Sync..." : "Sync"}</Button><Button disabled={loading} onClick={async()=>{setLoading(true);setError('');try{const r=await api('/calendar/signals/proponer',{method:'POST',body:'{}'});await load();setInfo(`${r.saved.length} propuestas del cerebro, pendientes de tu revisión.`);}catch(e){setError(e.message);}finally{setLoading(false);}}}>Proponer semana</Button>
          </div>
        </header>
        {error && <div className="notice error">{error}</div>}
        {info && <div className="notice success">{info}</div>}

        <div className={`calendar-dashboard-layout ${calendarView!=="month"?"flow-planner-layout":"flow-month-layout"}`}>
          <section className="dashboard-month panel">
            <div className="dashboard-month-head">
              <strong>{MONTHS[cursor.getMonth()]}</strong>
              <span>{cursor.getFullYear()}</span>
            </div>
            <div className="dashboard-weekdays">
              {WEEKDAYS.map((day) => <span key={day}>{day}</span>)}
            </div>
            <div className="dashboard-month-grid">
              {cells.map((cell) => {
                const dayEvents = visibleRealEvents.filter((event) => sameDate(event.date, cell));
                const dayTasks = tasks.filter((task) => task.dueDate === dateKey(cell));
                const actionCount = dayEvents.length + dayTasks.length;
                const currentMonth = cell.getMonth() === cursor.getMonth();
                const holiday = ASTURIAS_HOLIDAYS[dateKey(cell)];
                if(calendarView==='month'){
                  const entries=[...dayTasks.filter(t=>t.status!=='ignored').map(task=>({id:'task:'+task.id,title:task.title,time:task.time,kind:calendarTaskPublicationId(task,posts)?'publication':'task',action:()=>openCalendarTask(task)})),...dayEvents.filter(e=>!e.postId||!dayTasks.some(t=>t.status!=='ignored'&&calendarTaskPublicationId(t,posts)===e.postId)).map(event=>({id:event.id,title:event.title,time:/^\d{4}-\d{2}-\d{2}$/.test(event.date)?'':new Date(event.date).toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'}),kind:event.id.startsWith('brain:')?'idea':event.postId?'publication':'notice',action:event.action}))];
                  const openDay=()=>{setSelectedDate(cell);setCursor(new Date(cell.getFullYear(),cell.getMonth(),1));setCalendarView('day');setSelectedTaskId('');};
                  return <div key={dateKey(cell)} className={`flow-month-tile ${currentMonth?'':'outside'} ${holiday||cell.getDay()===0||cell.getDay()===6?'is-holiday':''} ${sameDate(cell,today)?'is-today':''}`}>
                    <button type="button" className="flow-month-date" aria-label={`Ver el día ${cell.toLocaleDateString('es-ES',{day:'numeric',month:'long'})}`} onClick={openDay}>{cell.getDate()}</button>
                    <button type="button" className="flow-month-add" aria-label={`Crear tarea el ${cell.toLocaleDateString('es-ES',{day:'numeric',month:'long'})}`} onClick={()=>createAt(cell,DEFAULT_TASK_TIME)}>+</button>
                    {holiday&&<span className="flow-month-holiday" title={holiday}>{holiday}</span>}
                    {entries.slice(0,3).map(entry=><button type="button" key={entry.id} className={`flow-month-event group-${entry.kind}`} onClick={()=>{setSelectedDate(cell);entry.action?.();}} title={entry.title}>{entry.time&&<time>{entry.time} </time>}{entry.title}</button>)}
                    {entries.length>3&&<button type="button" className="flow-month-more" onClick={openDay}>+{entries.length-3} más</button>}
                  </div>;
                }
                return (
                  <button
                    key={dateKey(cell)}
                    type="button"
                    title={holiday || undefined}
                    aria-label={`${cell.toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}${holiday ? ` · ${holiday}` : ""}${actionCount ? ` · ${actionCount} anotaciones` : ""}`}
                    className={`${holiday ? "holiday" : ""} ${currentMonth ? "" : "outside"} ${sameDate(cell, selectedDate) ? "selected" : ""} ${sameDate(cell, today) ? "today" : ""}`}
                    onClick={() => selectDay(cell)}
                  >
                    <span className="day-number">{cell.getDate()}</span>
                    {actionCount > 0 && <span className="day-action-count">{actionCount}</span>}
                  </button>
                );
              })}
            </div>
          </section>

          {calendarView!=="month"&&<CalendarTimeGrid date={selectedDate} mode={calendarView} tasks={tasks} events={visibleRealEvents.filter(e=>!e.postId||!tasks.some(t=>t.status!=="ignored"&&calendarTaskPublicationId(t,posts)===e.postId))} holidays={ASTURIAS_HOLIDAYS} onCreate={createAt} onEdit={openCalendarTask} onMove={moveCalendarTask} onEvent={event=>event.action?.()} onSelect={day=>{setSelectedDate(day);}} saving={savingTask}/>}
          <details className="flow-day-details" ref={dayDetailsRef} hidden={calendarView==="month"}><summary>Agenda y acciones · {selectedTitle}</summary>
          <aside className="dashboard-events panel" ref={dayPanelRef}>
            <header>
              <div>
                <span>Acciones</span>
                <h3>{selectedTitle}</h3>
                {ASTURIAS_HOLIDAYS[dateKey(selectedDate)] && <p className="calendar-holiday-name">{ASTURIAS_HOLIDAYS[dateKey(selectedDate)]}</p>}
              </div>
              <div>
                <Button kind="primary" onClick={() => openNewTask("none")}>Tarea puntual</Button>
                <Button onClick={() => openNewTask("weekly")}>Tarea repetitiva</Button>
              </div>
            </header>
            <div className="dashboard-event-list">
              {loading && <div className="empty">Leyendo acciones...</div>}
              {!loading && !selectedDayItems.length && <div className="empty">Sin acciones para este día.</div>}
              {selectedDayItems.map((item) => {
                if (item.type === "task") {
                  const task = item.task;
                  const publicationTarget = publicationTargetForTask(task, publicationTargets);
                  return (
                    <article key={`dash-${task.id}`} className={`dashboard-event-card ${taskTone(task.status)}`}>
                      <time>
                        <strong>{new Date(`${task.dueDate}T12:00:00`).getDate()}</strong>
                        <span>{new Date(`${task.dueDate}T12:00:00`).toLocaleDateString("es-ES", { weekday: "short" })}</span>
                      </time>
                      <div>
                        <strong>{task.title}</strong>
                        <p>{task.time ? `${task.time}–${calendarClock((Number(task.time.slice(0,2))*60+Number(task.time.slice(3))+calendarDuration(task.durationMinutes))%1440)}` : "Sin hora"} · {taskStatusLabel(task.status)}{task.project ? ` · ${task.project}` : ""}</p>
                        {task.notes && <p className="dashboard-task-hint">Pista: {task.notes}</p>}
                        {publicationTarget && (
                          <p className="dashboard-task-help">
                            {manualPublicationLabel(publicationTarget, task)} abre la pantalla de Publicaciones. Al terminar, pulsa Hecho o Borrar si ya está cerrado.
                          </p>
                        )}
                        <footer>
                          {publicationTarget && <button type="button" onClick={() => openTaskPublication(task)}>{manualPublicationLabel(publicationTarget, task)}</button>}
                          {isInstagramTaskClient(task) && (
                            <button type="button" onClick={() => prepareInstagramTask(task)}>Dejar listo en Instagram</button>
                          )}
                          {task.status !== "done" && <button type="button" disabled={savingTask} onClick={() => updateTaskStatus(task, "done")}>Hecho</button>}
                          <button type="button" onClick={() => deleteTaskById(task.id)}>Borrar</button>
                          <button type="button" onClick={() => openCalendarTask(task)}>Editar</button>
                        </footer>
                      </div>
                    </article>
                  );
                }
                const event = item.event;
                const advice = event.advice || calendarSignalAdvice(event);
                const details = calendarSignalDetails(event);
                const expanded = expandedSignalIds.has(event.id);
                return (
                  <article key={`dash-${event.id}`} className={`dashboard-event-card ${signalTone(event.signalStatus, event.status)}`}>
                    <time>
                      <strong>{new Date(event.date).getDate()}</strong>
                      <span>{new Date(event.date).toLocaleDateString("es-ES", { weekday: "short" })}</span>
                    </time>
                    <div>
	                      <strong>{event.title}</strong>
	                      <p>{/^\d{4}-\d{2}-\d{2}$/.test(event.date)||event.kind==="Propuesta editorial"?"Sin hora":new Date(event.date).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })} · {event.kind}</p>
	                      {event.groupCount > 1 && <p className="dashboard-task-hint">Seguimiento: {event.groupCount} avisos agrupados del mismo tema.</p>}
	                      {event.source === "editorial-brain" && (
                        <div className="dashboard-brain-advice">
                          <span>Qué hacer</span>
                          <strong>{advice.what}</strong>
                          {advice.why && (
                            <>
                              <span>Por qué</span>
                              <em>{advice.why}</em>
                            </>
                          )}
                          {!advice.why && advice.summary && <em>{advice.summary}</em>}
                        </div>
                      )}
                      {event.source === "editorial-brain" && expanded && (
                        <div className="dashboard-brain-details">
                          {details.newsTitle && (
                            <section>
                              <span>Noticia</span>
                              <strong>{details.newsTitle}</strong>
                            </section>
                          )}
                          {(details.sourceName || details.sourceUrl) && (
                            <section>
                              <span>Fuente</span>
                              {details.sourceUrl
                                ? <a href={details.sourceUrl} target="_blank" rel="noreferrer">{details.sourceName || details.sourceUrl}</a>
                                : <strong>{details.sourceName}</strong>}
                            </section>
                          )}
                          {details.channel && (
                            <section>
                              <span>Canal sugerido</span>
                              <strong>{publicationTargetLabel(details.channel.toLowerCase())}</strong>
                            </section>
                          )}
                          {details.body && (
                            <section>
                              <span>Detalle</span>
                              <p>{details.body}</p>
                            </section>
                          )}
                        </div>
                      )}
                        <footer>
                          {event.source === "editorial-brain" && (
                            <button type="button" onClick={() => toggleSignalDetails(event.id)}>{expanded ? "Cerrar info" : "Ampliar"}</button>
                          )}
                          <button type="button" onClick={event.action}>{event.actionLabel || "Gestionar"}</button>
                          {event.awaitingConfirmation && event.postId && (
                            <button type="button" onClick={() => confirmPublicationPost(event.postId)}>Confirmar publicado</button>
                          )}
                          {!String(event.id || "").startsWith("publication") && (
                            <>
                              <button type="button" onClick={() => updateSignalStatus(event, "managed")}>Hecho</button>
                              <button type="button" onClick={() => updateSignalStatus(event, "ignored")}>Borrar</button>
                            </>
                          )}
                        </footer>
                    </div>
                  </article>
                );
              })}
            </div>
          </aside>
          </details>
        </div>
      </section>

      <section className="panel" style={{marginTop:24,padding:"24px 32px"}}>
        <div className="est-panel-cab"><h3>Próximas acciones</h3><small>Preparación · próximos 14 días</small></div>
        <p className="est-pie">Organizado por cuándo empezar, no solo por cuándo publicar. Las tareas vencidas permanecen visibles.</p>
        {!loading && !accionesVisibles.length && <p className="est-vacio">No hay preparaciones pendientes para las próximas dos semanas.</p>}
        <div className="dashboard-event-list">
          {accionesVisibles.map(({task,target,editorial,inicio,anticipacion})=>{
            const urgente=inicio<=hoyPreparacion;
            const vencida=task.dueDate<hoyPreparacion;
            const fechaHumana=(v)=>new Date(v+"T12:00:00").toLocaleDateString("es-ES",{day:"numeric",month:"short"});
            return <article key={task.id} className="dashboard-event-card">
              <time><strong>{new Date(inicio+"T12:00:00").getDate()}</strong><span>{new Date(inicio+"T12:00:00").toLocaleDateString("es-ES",{month:"short"})}</span></time>
              <div><strong>{task.title}</strong>
                <p>{vencida?"Vencida":urgente?"Preparar hoy":"Empezar el "+fechaHumana(inicio)} · {editorial?"Publicación":"Fecha prevista"}: {fechaHumana(task.dueDate)} · {task.time||"12:00"}</p>
                {task.notes && <p className="dashboard-task-hint">{task.notes}</p>}
                <footer>
                  {target && <button type="button" onClick={()=>openTaskPublication(task)}>Preparar contenido</button>}
                  <button type="button" onClick={()=>selectDay(new Date(task.dueDate+"T12:00:00"))}>Ver en calendario</button>
                  <button type="button" onClick={()=>updateTaskStatus(task,"done")}>Hecho</button>
                </footer>
              </div>
            </article>;
          })}
        </div>
      </section>

      {taskEditorMode && (
        <div className="calendar-modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            closeTaskEditor();
          }
        }}>
          <section className="calendar-task-modal" role="dialog" aria-modal="true" aria-label={editingTask?"Editar tarea":"Crear tarea"} onKeyDown={taskModalKeys}>
            <header>
              <strong>{editingTask ? 'Editar tarea' : 'Crear tarea'}</strong>
              <button type="button" className="icon-button" aria-label="Cerrar editor de tarea" onClick={closeTaskEditor}>×</button>
            </header>
            <form onSubmit={saveTask} onChange={() => setTaskDirty(true)}>
              <input
                className="task-title-input"
                autoFocus
                aria-label="Título de la tarea"
                type="text"
                value={taskDraft.title}
                onChange={(event) => setTaskDraft((current) => ({ ...current, title: event.target.value }))}
                placeholder="Añade un título"
              />
              <div className="task-kind-tabs">
                <button type="button" className={taskDraft.repeat === "none" ? "active" : ""} disabled={editingActivity} onClick={() => { setTaskDirty(true); setTaskDraft((current) => ({ ...current, repeat: "none" })); }}>Tarea puntual</button>
                <button type="button" className={taskDraft.repeat !== "none" ? "active" : ""} disabled={editingActivity} onClick={() => { setTaskDirty(true); setTaskDraft((current) => ({ ...current, repeat: current.repeat === "none" ? "weekly" : current.repeat })); }}>Tarea repetitiva</button>
              </div>
              <div className="task-form-grid">
                <label>
                  Día
                  <input type="date" disabled={editingActivity} value={taskDraft.dueDate} onChange={(event) => setTaskDraft((current) => ({ ...current, dueDate: event.target.value }))} />
                </label>
                <label>
                  Hora
                  <input type="time" disabled={editingActivity} value={taskDraft.time} onChange={(event) => setTaskDraft((current) => ({ ...current, time: event.target.value }))} /><small>{editingActivity ? "Hora real de publicación" : !taskDraft.time ? "Sin hora asignada" : <>Fin: {calendarClock((Number((taskDraft.time||"00:00").slice(0,2))*60+Number((taskDraft.time||"00:00").slice(3))+calendarDuration(taskDraft.durationMinutes))%1440)}</>}</small>
                </label>
              </div>
              {editingActivity ? <p className="calendar-relation-note">Registro de publicación: no reserva una duración de trabajo.</p> : <label>Duración (minutos)<input type="number" min="5" max="720" step="5" disabled={editingActivity} value={taskDraft.durationMinutes} onChange={e=>setTaskDraft(current=>({...current,durationMinutes:e.target.value}))}/><small>La hora indica el inicio; la duración reserva el bloque de tiempo.</small></label>}
              {taskDraft.repeat !== "none" && !editingTask && (
                <>
                  <label>
                    Repetir
                    <select value={taskDraft.repeat} onChange={(event) => setTaskDraft((current) => ({ ...current, repeat: event.target.value }))}>
                      {TASK_REPEATS.filter(([value]) => value !== "none").map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>
                  <p className="repeat-explain">{repeatDescription}</p>
                  <div className="task-form-grid">
                    <label>
                      Hasta
                      <input type="date" value={taskDraft.repeatUntil} onChange={(event) => setTaskDraft((current) => ({ ...current, repeatUntil: event.target.value }))} />
                    </label>
                    <label>
                      Veces si no pones fecha final
                      <input type="number" min="1" max="366" value={taskDraft.repeatCount} onChange={(event) => setTaskDraft((current) => ({ ...current, repeatCount: event.target.value }))} />
                    </label>
                  </div>
                </>
              )}
              <label>
                Destino
                <select disabled={editingActivity} value={taskDraft.project} onChange={(event) => {
                  const value = event.target.value;
                  const target = publicationTargets.find((item) => item.name === value);
                  setTaskDraft((current) => ({
                    ...current,
                    project: value,
                    title: current.title.trim() || (value !== GENERIC_TASK_PROJECT && target ? `Publicar en ${target.name}` : current.title),
                  }));
                }}>
                  <option value={GENERIC_TASK_PROJECT}>Tarea</option>
                  {publicationTargets.map((target) => <option key={target.id} value={target.name}>{target.name}</option>)}
                </select>
              </label>
              <label>
                Descripción
                <textarea value={taskDraft.notes} onChange={(event) => setTaskDraft((current) => ({ ...current, notes: event.target.value }))} placeholder="Descripción opcional..." />
              </label>
              {editingTask && (
                <label>
                  Estado
                  <select disabled={editingActivity || editingTask?.status === "done"} value={taskDraft.status} onChange={(event) => setTaskDraft((current) => ({ ...current, status: event.target.value }))}>
                    {TASK_STATUSES.filter(([value]) => value !== "done" || editingTask?.status === "done").map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
              )}
              {editingTask?.recurrence?.groupId && <div className="task-series-info"><strong>Serie</strong><span>{editingSeriesSummary}</span></div>}
              <footer>
                {editingTask && <Button type="button" kind="danger" onClick={deleteTask}>Borrar esta</Button>}
                {editingTask?.recurrence?.groupId && <Button type="button" kind="danger" onClick={() => deleteTaskSeriesById(editingTask.id)}>Borrar serie</Button>}
                <span />
                <Button type="button" onClick={viewSelectedDayTasks}>Ver tareas</Button>
                <Button type="button" onClick={closeTaskEditor}>Cancelar</Button>
                {editingTask?.recurrence?.groupId && editingTask.status !== 'done' && <Button type="button" kind="primary" disabled={savingTask} onClick={saveTaskSeries}>{savingTask ? "Guardando..." : "Guardar serie"}</Button>}
                <Button kind="primary" disabled={!taskDraft.title.trim() || savingTask}>{savingTask ? "Guardando..." : editingTask ? "Guardar" : "Crear"}</Button>
              </footer>
            </form>
            {editingTask && <CalendarTaskRelations key={editingTask.id} task={editingTask} tasks={tasks} posts={posts} api={api} onTaskUpdated={acceptCalendarTask} onOpenTask={openCalendarTask} disabled={savingTask || taskDirty} onNotice={({type,message}) => {if(type==='error')setError(message);else {setError('');setInfo(message);}}}/>}
          </section>
        </div>
      )}
    </main>
  );
}

function NotesNotebook() {
  return <NotesWorkspace api={api} />;
}

function OptionGroup({ options, value, onChange, multi = false }) {
  return (
    <div className="generator-options">
      {options.map((option) => {
        const selected = multi ? value.includes(option) : value === option;
        return (
          <button
            key={option}
            type="button"
            className={selected ? "selected" : ""}
            onClick={() => {
              if (!multi) return onChange(option);
              onChange(selected ? value.filter((item) => item !== option) : [...value, option]);
            }}
          >
            {option}
          </button>
        );
      })}
    </div>
  );
}

function memoryReady(status) {
  return Boolean(status?.ready || status?.live || status?.chatgpt);
}

function memoryReadyLabel(status) {
  if (status?.externalBrain && memoryReady(status) && status?.live !== false) return "CEREBRO ACTIVO";
  if (status?.externalBrain) return status?.chatgpt ? "CEREBRO CAÍDO · CHATGPT" : "CEREBRO NO ACTIVO";
  if (status?.ready && status?.workflow) return "RAG n8n ACTIVO";
  if (status?.chatgpt) return "CHATGPT LOCAL";
  if (status?.ready) return "MEMORIA LOCAL";
  return "SIN ALMACÉN";
}

function generatorSourceLabel(source, brain) {
  if (source === "editorial-brain" || brain?.wroteText) return "escrito por el cerebro";
  if (brain?.applied && source === "n8n") return "vía n8n; se le envió instrucción del cerebro";
  if (source === "n8n") return "vía n8n, sin cerebro";
  if (source === "chatgpt") return brain?.applied ? "ChatGPT, con instrucción del cerebro" : "ChatGPT, sin cerebro";
  return source ? `vía ${source}` : "";
}

function VisualAnalysisPanel({ analysis, busy = false, title = "Análisis visual" }) {
  if (busy) {
    return (
      <div className="visual-analysis-panel">
        <strong>{title}</strong>
        <p>Analizando la imagen...</p>
      </div>
    );
  }
  if (!analysis) return null;
  if (analysis.error) {
    return (
      <div className="visual-analysis-panel error">
        <strong>{title}</strong>
        <p>{analysis.error}</p>
      </div>
    );
  }
  const lines = [
    analysis.summary,
    analysis.subjects?.length ? `Sujetos: ${analysis.subjects.join(", ")}` : "",
    analysis.palette ? `Paleta: ${analysis.palette}` : "",
    analysis.visibleText ? `Texto visible: ${analysis.visibleText}` : "",
    analysis.style ? `Estilo: ${analysis.style}` : "",
    analysis.warnings?.length ? `Avisos: ${analysis.warnings.join("; ")}` : "",
  ].filter(Boolean);
  if (!lines.length) return null;
  return (
    <div className="visual-analysis-panel">
      <strong>{title}</strong>
      {lines.map((line) => <p key={line.slice(0, 48)}>{line}</p>)}
    </div>
  );
}

function RagEntryConsole({ prefill }) {
  const [text, setText] = useState("");
  const [description, setDescription] = useState("");
  const [preferredUtility, setPreferredUtility] = useState("alta");
  const [file, setFile] = useState(null);
  const [assessment, setAssessment] = useState(null);
  const [tagsText, setTagsText] = useState("");
  const [topicsText, setTopicsText] = useState("");
  const [textPreferencesText, setTextPreferencesText] = useState("");
  const [styleTagsText, setStyleTagsText] = useState("");
  const [promptHintsText, setPromptHintsText] = useState("");
  const [authorProfileText, setAuthorProfileText] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [ingestedDocument, setIngestedDocument] = useState(null);
  const [ragStatus, setRagStatus] = useState(null);
  const [visualAnalysis, setVisualAnalysis] = useState(null);

  const loadRagStatus = useCallback(async () => {
    try {
      const result = await api("/rag/status");
      setRagStatus(result);
    } catch (statusError) {
      setRagStatus({ ready: false, error: statusError.message });
    }
  }, []);

	  useEffect(() => {
	    loadRagStatus();
	  }, [loadRagStatus]);

	  useEffect(() => {
	    if (!prefill?.text && !prefill?.description) return;
	    resetResult();
	    setFile(null);
	    setText(prefill.text || "");
	    setDescription(prefill.description || "");
	    setPreferredUtility(prefill.utility || "alta");
	    setMessage(prefill.message || "Material recibido. Valora y confirma si quieres que pase a memoria.");
	  }, [prefill]);

  function resetResult() {
    setAssessment(null);
    setTagsText("");
    setTopicsText("");
    setTextPreferencesText("");
    setStyleTagsText("");
    setPromptHintsText("");
    setAuthorProfileText("");
    setTitle("");
    setIngestedDocument(null);
    setVisualAnalysis(null);
    setMessage("");
    setError("");
  }

  function readFile(selectedFile) {
    if (!selectedFile) return;
    resetResult();
    const reader = new FileReader();
    reader.onload = () => {
      setFile({
        name: selectedFile.name,
        type: selectedFile.type || "application/octet-stream",
        size: selectedFile.size,
        dataUrl: String(reader.result || ""),
      });
    };
    reader.onerror = () => setError("No se pudo leer el archivo");
    reader.readAsDataURL(selectedFile);
  }

  function inputPayload() {
    const trimmedText = text.trim();
    const urlOnly = !file && /^https?:\/\/\S+$/i.test(trimmedText);
    return {
      inputType: file ? "file" : urlOnly ? "url" : "text",
      project: "generador-contenido",
      description: description.trim(),
      preferredUtility,
      text: urlOnly ? "" : text,
      url: urlOnly ? trimmedText : "",
      file,
    };
  }

  async function evaluate(event) {
    event.preventDefault();
    setBusy("evaluate");
    setError("");
    setMessage("");
    setIngestedDocument(null);
    try {
      const result = await api("/rag/valorar", {
        method: "POST",
        body: JSON.stringify(inputPayload()),
      });
      setAssessment({ ...result.assessment, proyecto: "generador-contenido", utilidad_rag: preferredUtility });
      setTagsText((result.assessment?.tags || []).join(", "));
      setTopicsText((result.assessment?.topics || result.assessment?.temas || []).join(", "));
      setTextPreferencesText((result.assessment?.textPreferences || result.assessment?.preferencias_texto || []).join(", "));
      setStyleTagsText((result.assessment?.styleTags || result.assessment?.estilos || []).join(", "));
      setPromptHintsText((result.assessment?.promptHints || result.assessment?.prompt_hints || []).join(", "));
      setAuthorProfileText(result.assessment?.authorProfile || result.assessment?.perfil_autor || result.assessment?.perfil || "");
      setTitle(result.assessment?.resumen || file?.name || text.trim() || "Documento RAG");
      setVisualAnalysis(result.visual_analysis || result.input?.visualAnalysis || null);
      setMessage(result.externalBrain
        ? "Valoración del cerebro. Revisa estilo y temas antes de guardar."
        : "Valoración de n8n RAG. Revisa estilo y temas antes de guardar.");
    } catch (evaluateError) {
      setError(evaluateError.message);
    } finally {
      setBusy("");
    }
  }

  async function ingest() {
    if (!assessment) return;
    setBusy("ingest");
    setError("");
    setMessage("");
    try {
      const tags = tagsText.split(",").map((tag) => tag.trim()).filter(Boolean);
      const topics = topicsText.split(",").map((item) => item.trim()).filter(Boolean);
      const textPreferences = textPreferencesText.split(",").map((item) => item.trim()).filter(Boolean);
      const styleTags = styleTagsText.split(",").map((item) => item.trim()).filter(Boolean);
      const promptHints = promptHintsText.split(",").map((item) => item.trim()).filter(Boolean);
      const result = await api("/rag/ingestar", {
        method: "POST",
        body: JSON.stringify({
          input: inputPayload(),
          assessment: {
            ...assessment,
            topics,
            textPreferences,
            styleTags,
            promptHints,
            authorProfile: authorProfileText.trim(),
          },
          title,
          tags,
        }),
      });
      setIngestedDocument(result.document);
      setMessage(result.externalBrain
        ? "Guardado en el cerebro como estilo."
        : "Guardado en la memoria RAG de n8n.");
    } catch (ingestError) {
      setError(ingestError.message);
    } finally {
      setBusy("");
    }
  }

  function discard() {
    resetResult();
    setText("");
    setDescription("");
    setFile(null);
  }

  const canEvaluate = text.trim() || file?.dataUrl;
  const fileLabel = file ? `${file.name} · ${(file.size / 1024).toFixed(1)} KB` : "Opcional: imagen JPG/PNG/WebP, PDF, TXT, Markdown, CSV o JSON";
  const urlNotice = !file ? trainingUrlNotice(text) : "";
  const previewTags = splitCommaText(tagsText);
  const previewTopics = splitCommaText(topicsText);
  const previewTextPreferences = splitCommaText(textPreferencesText);
  const previewStyleTags = splitCommaText(styleTagsText);
  const previewPromptHints = splitCommaText(promptHintsText);
  const savePreview = assessment ? [
    {
      label: "Documento",
      status: "yes",
      detail: `${ragTypeLabel(assessment.tipo)} · ${title || assessment.resumen || "sin título"}`,
    },
    {
      label: "Texto fuente",
      status: text.trim() || file?.dataUrl ? "yes" : inputPayload().url ? "partial" : "no",
      detail: text.trim()
        ? "Se guarda el texto pegado como contenido base."
        : file?.dataUrl
          ? /^image\//.test(file.type || "") || /\.(jpe?g|png|webp|gif)$/i.test(file.name)
            ? `Se envía la imagen ${file.name}. ChatGPT la analiza si hay OPENAI_API_KEY; si no, el hueco se ve.`
            : `Se envía el archivo ${file.name}; si se puede extraer texto, genera chunks.`
          : inputPayload().url
            ? "Se guarda la URL y lo que n8n consiga valorar; si no hay contenido extraído, puede quedar como perfil/referencia."
            : "No hay material principal.",
    },
    {
      label: "Tags",
      status: previewTags.length ? "yes" : "no",
      detail: previewTags.length ? previewTags.slice(0, 8).join(" · ") : "No se guardarán tags si no añades o aceptas etiquetas.",
    },
    {
      label: "Temas",
      status: previewTopics.length ? "yes" : "partial",
      detail: previewTopics.length ? previewTopics.slice(0, 6).join(" · ") : "No hay temas explícitos; la memoria pesará menos este material.",
    },
    {
      label: "Texto y estilo",
      status: previewTextPreferences.length || previewStyleTags.length ? "yes" : "partial",
      detail: [...previewTextPreferences, ...previewStyleTags].length
        ? [...previewTextPreferences, ...previewStyleTags].slice(0, 6).join(" · ")
        : "No se guardan preferencias de voz/estilo salvo que n8n las proponga o las añadas.",
    },
    {
      label: "Perfil / autor",
      status: authorProfileText.trim() ? "yes" : inputPayload().url ? "partial" : "no",
      detail: authorProfileText.trim()
        ? authorProfileText.trim().slice(0, 160)
        : inputPayload().url
          ? "No hay perfil de autor revisable; para canales/perfiles conviene completarlo antes de enviarlo al cerebro."
          : "No aplica si no es una fuente/persona/perfil.",
    },
    {
      label: "Chunks + embeddings",
      status: "yes",
      detail: ragStatus?.externalBrain
        ? "Al confirmar, el cerebro guarda este material como estilo."
        : `${ragChunkingLabel(assessment.sugerencia_chunking)}; n8n genera embeddings y pgvector los guarda al confirmar.`,
    },
    {
      label: "Memoria del generador",
      status: previewTags.length || previewTopics.length || previewPromptHints.length || authorProfileText.trim() ? "yes" : "partial",
      detail: previewPromptHints.length
        ? previewPromptHints.slice(0, 4).join(" · ")
        : "Se actualiza con tags/temas/perfil disponibles; cuantos menos campos, menos señal para el generador.",
    },
  ] : [];
  const saveSuggestions = assessment ? [
    previewTags.length < 3 ? "Añade 3-6 tags claros; son lo que más pesa al generar." : "",
    previewTopics.length < 2 ? "Añade temas si quieres que esto aparezca bien agrupado en la memoria." : "",
    inputPayload().url && !authorProfileText.trim() ? "Si es canal, cuenta o autor, completa Perfil / autor antes de guardar." : "",
    assessment.utilidad_rag === "baja" ? "Valor bajo: confirma solo si quieres guardar una referencia débil o incompleta." : "",
    assessment.aviso ? `Revisa aviso antes de enviar al cerebro: ${assessment.aviso}` : "",
  ].filter(Boolean) : [];

  return (
    <main className="rag-workspace">
      <section className="rag-shell">
        <header className="rag-header">
          <div>
            <h2>Añadir estilo</h2>
            <p>Valora y guarda estilo. Si el cerebro está vivo, va allí. Si no, ChatGPT o la memoria local. Flow no finge que el cerebro escribió.</p>
          </div>
          <div className="rag-header-right">
            <button type="button" className={`rag-ready ${memoryReady(ragStatus) ? "ready" : "not-ready"}`} onClick={loadRagStatus}>
              {memoryReadyLabel(ragStatus)}
            </button>
            <div className="rag-pipeline">
              <span className={assessment ? "done" : "active"}>1 Valoración</span>
              <span className={assessment ? "active" : ""}>2 Revisión</span>
              <span className={ingestedDocument ? "done" : ""}>3 Guardar</span>
            </div>
          </div>
        </header>

        {ragStatus && !memoryReady(ragStatus) && (
          <div className="notice error">
            {ragStatus.externalBrain
              ? `El cerebro no responde. ${ragStatus.error || ""} Sin él no se guarda estilo.`
              : `No hay almacén de estilo activo. ${ragStatus.error || ""}`}
          </div>
        )}

        {(message || error) && <div className={`instagram-status ${error ? "error" : "success"}`}><StatusMessage value={error || message} /></div>}
        <LearningFlow active={assessment ? "review" : "add"} />

        <div className="rag-layout">
          <form className="panel rag-input-panel" onSubmit={evaluate}>
            <div className="panel-heading">
              <div><span className="section-mark blue" />ENTRADA</div>
              <span>VALORACIÓN ASISTIDA</span>
            </div>

            <label className="rag-material">
              Material para aprender
              <textarea
                value={text}
                onChange={(event) => {
                  setText(event.target.value);
                  resetResult();
                }}
                rows={12}
                placeholder="Pega texto, una URL, una nota, copy, una spec, un prompt previo o material de referencia..."
              />
              {urlNotice && <span className="rag-url-hint">{urlNotice}</span>}
            </label>

            <label
              className="rag-dropzone compact"
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                readFile(event.dataTransfer.files?.[0]);
              }}
            >
              <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,.pdf,.txt,.md,.json,.csv,text/*,application/pdf" onChange={(event) => readFile(event.target.files?.[0])} />
              <strong>{file ? "Archivo cargado" : "Añadir archivo"}</strong>
              <span>{fileLabel}</span>
            </label>

            <label className="rag-material compact">
              Descripción de ayuda
              <textarea
                className="rag-help-textarea"
                value={description}
                onChange={(event) => {
                  setDescription(event.target.value);
                  resetResult();
                }}
                rows={6}
                maxLength={1200}
                placeholder="Opcional: una pista breve para orientar la valoración. Ej: Laissez faire, laissez passer."
              />
              <span className="rag-url-hint">No sustituye al material. Sirve para aclarar enfoque, postura, tags o intención.</span>
            </label>

            <div className="rag-utility-picker" aria-label="Valor para el generador">
              <span>Valor para el generador</span>
              <div>
                {RAG_UTILITIES.map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={preferredUtility === value ? "selected" : ""}
                    onClick={() => {
                      setPreferredUtility(value);
                      setAssessment((current) => current ? { ...current, utilidad_rag: value } : current);
                    }}
                  >
                    {ragUtilityLabel(value).replace("Valor ", "")}
                  </button>
                ))}
              </div>
            </div>

            <Button kind="primary" disabled={!canEvaluate || Boolean(busy)}>
              {busy === "evaluate"
                ? (ragStatus?.externalBrain ? "VALORANDO EN EL CEREBRO..." : "VALORANDO...")
                : "VALORAR"}
            </Button>
          </form>

          <section className="panel rag-review-panel">
            <div className="panel-heading">
              <div><span className="section-mark purple" />VALORACIÓN</div>
              <span>NO GUARDA HASTA CONFIRMAR</span>
            </div>
            {!assessment ? (
              <div className="rag-empty">
                <strong>Esperando valoración.</strong>
                <span>El resultado debe indicar qué es, cuánto aporta, cómo dividirlo y qué etiquetas guardar.</span>
              </div>
            ) : (
              <div className="rag-assessment">
                <label>
                  Título
                  <input value={title} onChange={(event) => setTitle(event.target.value)} />
                </label>
                <div className="rag-edit-grid">
                  <label>
                    Qué es
                    <select value={assessment.tipo} onChange={(event) => setAssessment((current) => ({ ...current, tipo: event.target.value }))}>
                      {RAG_TYPES.map((value) => <option key={value} value={value}>{ragTypeLabel(value)}</option>)}
                    </select>
                  </label>
                  <label>
                    Valor para el generador
                    <select value={assessment.utilidad_rag} onChange={(event) => setAssessment((current) => ({ ...current, utilidad_rag: event.target.value }))}>
                      {RAG_UTILITIES.map((value) => <option key={value} value={value}>{ragUtilityLabel(value)}</option>)}
                    </select>
                  </label>
                  <label>
                    Cómo dividirlo
                    <select value={assessment.sugerencia_chunking} onChange={(event) => setAssessment((current) => ({ ...current, sugerencia_chunking: event.target.value }))}>
                      {RAG_CHUNKING.map((value) => <option key={value} value={value}>{ragChunkingLabel(value)}</option>)}
                    </select>
                  </label>
                </div>
                <label>
                  Resumen
                  <textarea value={assessment.resumen} rows={3} onChange={(event) => setAssessment((current) => ({ ...current, resumen: event.target.value }))} />
                </label>
                <label>
                  Aviso
                  <textarea value={assessment.aviso || ""} rows={2} onChange={(event) => setAssessment((current) => ({ ...current, aviso: event.target.value || null }))} />
                </label>
                <VisualAnalysisPanel analysis={visualAnalysis} title="Análisis visual del archivo" />
                <label>
                  Etiquetas
                  <input value={tagsText} onChange={(event) => setTagsText(event.target.value)} placeholder="copy, violet moon, ads..." />
                </label>
                <details className="rag-memory-editor">
                  <summary>Memoria para generador</summary>
                  <div className="rag-memory-edit-grid">
                    <label>
                      Temas para recordar
                      <input value={topicsText} onChange={(event) => setTopicsText(event.target.value)} placeholder="IA, ecommerce, márgenes..." />
                    </label>
                    <label>
                      Preferencias de texto
                      <input value={textPreferencesText} onChange={(event) => setTextPreferencesText(event.target.value)} placeholder="directo, frases cortas, sin jerga..." />
                    </label>
                    <label>
                      Estilos
                      <input value={styleTagsText} onChange={(event) => setStyleTagsText(event.target.value)} placeholder="tono cercano, CTA final..." />
                    </label>
                    <label>
                      Hints de prompt
                      <input value={promptHintsText} onChange={(event) => setPromptHintsText(event.target.value)} placeholder="usar como ejemplo, evitar promesas..." />
                    </label>
                    <label className="wide">
                      Perfil / autor
                      <textarea
                        value={authorProfileText}
                        rows={3}
                        onChange={(event) => setAuthorProfileText(event.target.value)}
                        placeholder="Ideas, postura, políticas, obsesiones, límites de confianza..."
                      />
                    </label>
                  </div>
                </details>

                <div className="rag-card-summary">
                  <strong>
                    Esto se guardará como {ragTypeLabel(assessment.tipo).toLowerCase()}, con {ragUtilityLabel(assessment.utilidad_rag).toLowerCase()}.
                  </strong>
                  <span>{ragChunkingLabel(assessment.sugerencia_chunking)}.</span>
                  <span>{assessment.aviso || "Sin avisos de duplicado o datos sensibles."}</span>
                </div>

                <div className="rag-actions">
                  <Button kind="primary" type="button" onClick={ingest} disabled={busy === "ingest"}>
                    {busy === "ingest" ? "ENVIANDO..." : "CONFIRMAR Y ENVIAR AL CEREBRO"}
                  </Button>
                  <Button kind="danger" type="button" onClick={discard}>DESCARTAR</Button>
                </div>
              </div>
            )}
          </section>

          <section className="panel rag-ingest-panel">
            <div className="panel-heading">
              <div><span className="section-mark amber" />QUÉ SE GUARDA</div>
              <span>NO HAY ENVÍO HASTA CONFIRMAR</span>
            </div>
            {!assessment ? (
              <div className="rag-save-empty">
                <strong>Sin decisión todavía.</strong>
                <span>Valora el material para ver qué estilo se enviará, qué falta y qué conviene completar.</span>
              </div>
            ) : (
              <div className="rag-save-preview">
                <div className="rag-save-preview-heading">
                  <strong>Previsualización de envío</strong>
                  <span>{ragUtilityLabel(assessment.utilidad_rag)} · {ragChunkingLabel(assessment.sugerencia_chunking)}</span>
                </div>
                <div className="rag-save-items">
                  {savePreview.map((item) => (
                    <article key={item.label} className={item.status}>
                      <b>{item.status === "yes" ? "Sí" : item.status === "partial" ? "Parcial" : "No"}</b>
                      <div>
                        <strong>{item.label}</strong>
                        <span>{item.detail}</span>
                      </div>
                    </article>
                  ))}
                </div>
                {saveSuggestions.length > 0 && (
                  <div className="rag-save-suggestions">
                    <strong>Propuestas antes de confirmar</strong>
                    {saveSuggestions.map((suggestion) => <span key={suggestion}>{suggestion}</span>)}
                  </div>
                )}
              </div>
            )}
            {ingestedDocument && (
              <div className="rag-ingested">
                <strong>{ingestedDocument.nombre || ingestedDocument.title || "Documento ingerido"}</strong>
                <span>ID: {ingestedDocument.id || "devuelto por n8n"}</span>
              </div>
            )}
          </section>
        </div>
      </section>
    </main>
  );
}

function hasRagMemory(memory) {
  return Boolean(
    memory?.updatedAt
    || memory?.tags?.length
    || memory?.topics?.length
    || memory?.textPreferences?.length
    || memory?.styleTags?.length
    || memory?.promptHints?.length
    || memory?.tagSummary?.length
    || memory?.topicSummary?.length
    || memory?.recentDocuments?.length
  );
}

function normalizeUiMemoryLabel(value) {
  return String(value || "")
    .replace(/^(?:\s*refuerzo\s*:\s*)+/gi, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[-_/]+/g, " ")
    .replace(/[()"'“”]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function looksLikeStyleNoise(value) {
  const text = normalizeUiMemoryLabel(value);
  if (!text) return true;
  return /^(instagram|linkedin|youtube|pinterest|tiktok|facebook|blog|twitter|x|publish|published|draft|manual|publicaciones|success|done)$/.test(text)
    || /received by/.test(text)
    || /^con (imagen|video|url|archivo)/.test(text)
    || /^con-/.test(text);
}

function memoryItemLabel(item) {
  return String(item?.label || item?.tag || "").trim();
}

function asMemoryItems(values) {
  return uniqueUiStrings(values).map((label) => ({ label, count: 1, score: 40 }));
}

function uniqueUiStrings(values) {
  const seen = new Set();
  const result = [];
  for (const value of values || []) {
    const label = String(value || "").trim();
    const key = normalizeUiMemoryLabel(label);
    if (!label || seen.has(key)) continue;
    seen.add(key);
    result.push(label);
  }
  return result;
}

function editableStyleCategories(memory) {
  const fromSummary = Array.isArray(memory?.topicSummary) ? memory.topicSummary.filter((category) => category?.items?.length) : [];
  if (fromSummary.length) {
    const known = new Set(fromSummary.map((item) => item.id));
    const extras = [];
    if (!known.has("style") && (memory?.textPreferences?.length || memory?.styleTags?.length)) {
      extras.push({
        id: "style",
        title: "Estilo y voz",
        description: "Cómo debe escribir las entradas.",
        items: asMemoryItems([...(memory.textPreferences || []), ...(memory.styleTags || [])]),
      });
    }
    if (!known.has("topics") && memory?.topics?.length) {
      extras.push({ id: "topics", title: "Temas", description: "Conceptos para las entradas.", items: asMemoryItems(memory.topics) });
    }
    if (!known.has("influences") && memory?.promptHints?.length) {
      extras.push({ id: "influences", title: "Pistas", description: "Instrucciones reutilizables.", items: asMemoryItems(memory.promptHints) });
    }
    if (!known.has("tags") && memory?.tags?.length) {
      extras.push({
        id: "tags",
        title: "Etiquetas",
        description: "Rótulos sueltos. Quita ruido operativo.",
        items: (memory.tagSummary || []).map((item) => ({ label: item.tag, count: item.count, score: item.score }))
          .concat(asMemoryItems((memory.tags || []).filter((tag) => !(memory.tagSummary || []).some((item) => normalizeUiMemoryLabel(item.tag) === normalizeUiMemoryLabel(tag))))),
      });
    }
    return [...fromSummary, ...extras];
  }
  return [
    { id: "style", title: "Estilo y voz", description: "Cómo debe escribir las entradas.", items: asMemoryItems([...(memory?.textPreferences || []), ...(memory?.styleTags || [])]) },
    { id: "topics", title: "Temas", description: "Conceptos para las entradas.", items: asMemoryItems(memory?.topics) },
    { id: "influences", title: "Pistas", description: "Instrucciones reutilizables.", items: asMemoryItems(memory?.promptHints) },
    { id: "tags", title: "Etiquetas", description: "Rótulos sueltos. Quita ruido operativo.", items: asMemoryItems(memory?.tags) },
  ].filter((category) => category.items.length);
}

function RagCorrectConsole() {
  const [memory, setMemory] = useState(null);
  const [ragStatus, setRagStatus] = useState(null);
  const [query, setQuery] = useState("");
  const [rename, setRename] = useState(null);
  const [busyAction, setBusyAction] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const [statusResult, memoryResult] = await Promise.all([
      api("/rag/status").catch((statusError) => ({ ready: false, error: statusError.message })),
      api("/rag/memory?view=correct"),
    ]);
    setRagStatus(statusResult);
    setMemory(memoryResult.memory || memoryResult);
  }, []);

  useEffect(() => {
    load().catch((loadError) => {
      setError(loadError.message);
      setMemory(null);
    });
  }, [load]);

  async function runClean(body, successMessage) {
    const key = `${body.action}:${body.value || body.tag || body.documentId || ""}`;
    setBusyAction(key);
    setError("");
    setMessage("");
    try {
      await api("/rag/memory/clean", {
        method: "POST",
        body: JSON.stringify(body),
      });
      await load();
      setMessage(successMessage);
      setRename(null);
    } catch (cleanError) {
      setError(cleanError.message);
    } finally {
      setBusyAction("");
    }
  }

  async function deleteDocument(documentId) {
    if (!documentId || !window.confirm("¿Retirar esta ingesta del almacén de estilo?")) return;
    await runClean({ action: "delete-document", documentId }, "Ingesta retirada.");
  }

  const needle = normalizeUiMemoryLabel(query);
  const categories = editableStyleCategories(memory).map((category) => ({
    ...category,
    items: (category.items || [])
      .map((item) => ({ ...item, label: memoryItemLabel(item) }))
      .filter((item) => item.label && (!needle || normalizeUiMemoryLabel(item.label).includes(needle))),
  })).filter((category) => category.items.length || !needle);
  const documents = (memory?.recentDocuments || []).filter((document) => {
    if (!needle) return true;
    const haystack = normalizeUiMemoryLabel(`${document.title || ""} ${(document.tags || []).join(" ")} ${document.type || ""}`);
    return haystack.includes(needle);
  });
  const busy = Boolean(busyAction);

  return (
    <main className="rag-workspace">
      <section className="rag-shell">
        <header className="rag-header">
          <div>
            <h2>Corregir estilo</h2>
            <p>
              El cerebro es el almacén de estilo. Aquí subes, bajas, quitas o renombras lo que ya aprendió,
              para que genere mejores entradas. Flow no es el cerebro: solo lo corrige.
            </p>
          </div>
          <button type="button" className={`rag-ready ${memoryReady(ragStatus) ? "ready" : "not-ready"}`} onClick={() => {
            setError("");
            load().catch((loadError) => {
              setError(loadError.message);
              setMemory(null);
            });
          }}>
            {memoryReadyLabel(ragStatus)}
          </button>
        </header>
        {ragStatus && !memoryReady(ragStatus) && (
          <div className="notice error">
            {ragStatus.externalBrain
              ? `El cerebro no responde. ${ragStatus.error || ""} Sin él no se corrige el estilo.`
              : `No hay almacén de estilo activo. ${ragStatus.error || ""}`}
          </div>
        )}
        {message && <div className="instagram-status success"><StatusMessage value={message} /></div>}
        {error && <div className="instagram-status error"><StatusMessage value={error} /></div>}

        <section className="panel rag-memory-screen">
          <div className="panel-heading">
            <div><span className="section-mark green" />ESTILO GUARDADO</div>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar ruido, tema o estilo"
              aria-label="Buscar en el estilo guardado"
            />
          </div>
          {!hasRagMemory(memory) ? (
            <div className="rag-empty">
              <strong>Sin estilo guardado todavía.</strong>
              <span>Añade material y confirma. Lo publicado y las ediciones del generador también alimentan el cerebro si está vivo.</span>
            </div>
          ) : (
            <>
              <div className="rag-memory-stats">
                <article><span>Ingestas</span><strong>{memory?.documentCount || documents.length}</strong></article>
                <article><span>Estilo</span><strong>{(memory?.textPreferences || []).length + (memory?.styleTags || []).length}</strong></article>
                <article><span>Temas</span><strong>{(memory?.topics || []).length}</strong></article>
                <article><span>Actualizada</span><strong>{memory?.updatedAt ? relativeTime(memory.updatedAt) : "nunca"}</strong></article>
              </div>
              <div className="rag-topic-groups rag-correct-groups">
                {categories.map((category, index) => (
                  <details key={category.id} open={index < 3 || Boolean(needle)}>
                    <summary>
                      <span>{category.title}</span>
                      <b>{category.items.length}</b>
                    </summary>
                    <p>{category.description}</p>
                    <div>
                      {category.items.map((item) => {
                        const value = item.label;
                        const actionKey = (action) => `${action}:${value}`;
                        const renaming = rename?.category === category.id && rename?.value === value;
                        return (
                          <article key={`${category.id}-${value}`} className={looksLikeStyleNoise(value) ? "noise" : ""}>
                            <span title={value}>{value}</span>
                            <b>{item.count} · {item.score}</b>
                            <i className="score-donut blue" style={{ "--tag-score": `${Math.max(8, item.score)}%` }} aria-label={`Peso ${item.score}`} />
                            <div className="rag-item-actions">
                              <button type="button" disabled={busy} onClick={() => runClean({ action: "raise-item", category: category.id, value }, `Subido: ${value}.`)}>
                                {busyAction === actionKey("raise-item") ? "..." : "Subir"}
                              </button>
                              <button type="button" disabled={busy} onClick={() => runClean({ action: "lower-item", category: category.id, value }, `Bajado: ${value}.`)}>
                                {busyAction === actionKey("lower-item") ? "..." : "Bajar"}
                              </button>
                              <button type="button" disabled={busy} onClick={() => setRename({ category: category.id, value, next: value })}>
                                Renombrar
                              </button>
                              <button
                                type="button"
                                className="danger"
                                disabled={busy}
                                onClick={() => {
                                  if (!window.confirm(`¿Quitar “${value}” del estilo?`)) return;
                                  runClean({ action: "remove-item", category: category.id, value }, `Quitado: ${value}.`);
                                }}
                              >
                                {busyAction === actionKey("remove-item") ? "..." : "Quitar"}
                              </button>
                            </div>
                            {renaming && (
                              <form
                                className="rag-rename-row"
                                onSubmit={(event) => {
                                  event.preventDefault();
                                  const next = String(rename.next || "").trim();
                                  if (!next || next === value) return;
                                  runClean(
                                    { action: "rename-item", category: category.id, value, replacement: next },
                                    `Renombrado: ${value} → ${next}.`,
                                  );
                                }}
                              >
                                <input
                                  value={rename.next}
                                  onChange={(event) => setRename((current) => ({ ...current, next: event.target.value }))}
                                  autoFocus
                                />
                                <button type="submit" disabled={busy || !String(rename.next || "").trim()}>Guardar</button>
                                <button type="button" onClick={() => setRename(null)}>Cancelar</button>
                              </form>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  </details>
                ))}
              </div>
              {documents.length > 0 && (
                <div className="rag-recent-docs">
                  <strong>Ingestas</strong>
                  {documents.map((document) => (
                    <article key={document.id}>
                      <div>
                        <span>{document.title}</span>
                        <b>{document.tags?.slice(0, 5).join(" · ") || document.type}</b>
                      </div>
                      <Button type="button" kind="danger" disabled={busy} onClick={() => deleteDocument(document.id)}>
                        BORRAR
                      </Button>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      </section>
    </main>
  );
}

function LearningFlow({ active = "add" }) {
  const steps = [
    {
      id: "add",
      title: "Material",
      detail: "Texto, URL, archivo o referencia que el cerebro debe aprender como estilo.",
    },
    {
      id: "review",
      title: "Revisar",
      detail: "Temas, voz y utilidad. Si está mal etiquetado, no lo confirmes.",
    },
    {
      id: "generate",
      title: "Usar",
      detail: "El generador pide ese estilo al cerebro para escribir entradas.",
    },
  ];
  return (
    <div className="learning-flow" aria-label="Flow de aprendizaje">
      {steps.map((step) => (
        <article key={step.id} className={step.id === active ? "active" : ""}>
          <strong>{step.title}</strong>
          <span>{step.detail}</span>
        </article>
      ))}
    </div>
  );
}

function FormattedTextarea({
  value,
  onChange,
  html = "",
  onHtmlChange,
  maxLength,
  rows,
  placeholder,
  id,
  className = "",
  allowInlineImages = true,
  compact = false,
}) {
  const editorRef = useRef(null);
  const imageInputRef = useRef(null);
  const selectionRangeRef = useRef(null);
  const lastPlainValueRef = useRef("");
  const lastHtmlValueRef = useRef("");

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (html && html !== lastHtmlValueRef.current) {
      editor.innerHTML = sanitizeCaptionHtml(html);
      lastHtmlValueRef.current = editor.innerHTML;
      lastPlainValueRef.current = readPlainTextFromEditor(editor);
      return;
    }
    if (value === lastPlainValueRef.current) return;
    editor.textContent = value || "";
    lastPlainValueRef.current = value || "";
    lastHtmlValueRef.current = editor.innerHTML;
  }, [html, value]);

  function readPlainText() {
    return readPlainTextFromEditor(editorRef.current);
  }

  function selectionBelongsToEditor(range) {
    const editor = editorRef.current;
    if (!editor || !range) return false;
    return editor.contains(range.commonAncestorContainer);
  }

  function rememberSelection() {
    const selection = window.getSelection();
    if (!selection?.rangeCount) return;
    const range = selection.getRangeAt(0);
    if (selectionBelongsToEditor(range)) selectionRangeRef.current = range.cloneRange();
  }

  function restoreSelection() {
    const range = selectionRangeRef.current;
    if (!selectionBelongsToEditor(range)) return false;
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    return true;
  }

  function moveCaretToEnd() {
    const editor = editorRef.current;
    if (!editor) return;
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function emitPlainText() {
    const editor = editorRef.current;
    if (!editor) return;
    const plain = readPlainText();
    if (maxLength && plain.length > maxLength) {
      const clipped = plain.slice(0, maxLength);
      editor.textContent = clipped;
      lastPlainValueRef.current = clipped;
      onChange(clipped);
      requestAnimationFrame(moveCaretToEnd);
      return;
    }
    lastPlainValueRef.current = plain;
    lastHtmlValueRef.current = sanitizeCaptionHtml(editor.innerHTML);
    onChange(plain);
    onHtmlChange?.(lastHtmlValueRef.current);
  }

  function normalizeLinkUrl(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    try {
      return new URL(raw).href;
    } catch {
      try {
        return new URL(`https://${raw}`).href;
      } catch {
        return "";
      }
    }
  }

  function applyLink() {
    editorRef.current?.focus();
    restoreSelection();
    const selection = window.getSelection();
    const selectedText = selection?.toString().trim() || "";
    if (!selectedText) {
      alert("Selecciona primero el texto que quieres convertir en enlace.");
      return;
    }
    const href = normalizeLinkUrl(prompt("Pega el enlace") || "");
    if (!href) return;
    editorRef.current?.focus();
    restoreSelection();
    document.execCommand("createLink", false, href);
    emitPlainText();
  }

  function formatSelection(command, commandValue = null) {
    editorRef.current?.focus();
    restoreSelection();
    document.execCommand(command, false, commandValue);
    emitPlainText();
  }

  function applyFontSize(size) {
    editorRef.current?.focus();
    restoreSelection();
    document.execCommand("fontSize", false, "7");
    const editor = editorRef.current;
    editor?.querySelectorAll("font[size='7']").forEach((node) => {
      const span = document.createElement("span");
      span.style.fontSize = `${size}px`;
      span.innerHTML = node.innerHTML;
      node.replaceWith(span);
    });
    emitPlainText();
  }

  function insertDivider() {
    editorRef.current?.focus();
    restoreSelection();
    document.execCommand("insertHTML", false, "<hr><div><br></div>");
    emitPlainText();
  }

  function insertImageFile(file) {
    if (!file || !file.type?.startsWith("image/")) return;
    if (file.size > 4 * 1024 * 1024) {
      alert("La imagen es demasiado grande para insertarla en el texto. Usa una de menos de 4 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const src = String(reader.result || "");
      const alt = escapeHtml(file.name.replace(/\.[^.]+$/, "").slice(0, 120));
      editorRef.current?.focus();
      restoreSelection();
      document.execCommand(
        "insertHTML",
        false,
        sanitizeCaptionHtml(`<figure><img src="${src}" alt="${alt}"><figcaption></figcaption></figure><div><br></div>`),
      );
      emitPlainText();
    };
    reader.readAsDataURL(file);
  }

  function pickImage(event) {
    const file = event.target.files?.[0];
    insertImageFile(file);
    event.target.value = "";
  }

  function pasteFormattedText(event) {
    event.preventDefault();
    const htmlText = event.clipboardData.getData("text/html");
    const pasted = event.clipboardData.getData("text/plain");
    const current = readPlainText();
    const remaining = maxLength ? Math.max(0, maxLength - current.length) : pasted.length;
    if (htmlText && (!maxLength || pasted.length <= remaining)) {
      document.execCommand("insertHTML", false, sanitizeCaptionHtml(htmlText));
    } else {
      document.execCommand("insertText", false, pasted.slice(0, remaining));
    }
    emitPlainText();
  }

  return (
    <div className="caption-editor">
      <details className="caption-format-menu" open={!compact}>
        <summary>FORMATO</summary>
        <div className="caption-toolbar" aria-label="Opciones de edición de texto">
          <button type="button" title="Negrita" onClick={() => formatSelection("bold")}>B</button>
          <button type="button" title="Cursiva" onClick={() => formatSelection("italic")}><i>I</i></button>
          <button type="button" title="Subrayado" onClick={() => formatSelection("underline")}><u>U</u></button>
          <button type="button" title="Tachado" onClick={() => formatSelection("strikeThrough")}><s>S</s></button>
          <button
            type="button"
            className="caption-link-button"
            title="Insertar enlace"
            onMouseDown={(event) => {
              event.preventDefault();
              rememberSelection();
            }}
            onClick={applyLink}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M10.6 13.4a4 4 0 0 0 5.7 0l2.1-2.1a4 4 0 0 0-5.7-5.7l-1.2 1.2" />
              <path d="M13.4 10.6a4 4 0 0 0-5.7 0l-2.1 2.1a4 4 0 0 0 5.7 5.7l1.2-1.2" />
            </svg>
          </button>
          <button type="button" title="Fuente normal" onClick={() => applyFontSize(16)}>A</button>
          <button type="button" title="Fuente grande" onClick={() => applyFontSize(20)}>A+</button>
          <button type="button" title="Fuente muy grande" onClick={() => applyFontSize(24)}>A++</button>
          {CAPTION_COLORS.map(([color, label]) => (
            <button
              key={color}
              type="button"
              className="caption-color-button"
              title={`Color ${label.toLowerCase()}`}
              onClick={() => formatSelection("foreColor", color)}
            >
              <span style={{ backgroundColor: color }} />
            </button>
          ))}
          {allowInlineImages&&<button type="button" title="Insertar imagen" onClick={() => imageInputRef.current?.click()}>IMAGEN</button>}
          {allowInlineImages&&<button type="button" title="Insertar línea divisoria" onClick={insertDivider}>LÍNEA</button>}
          <input
            ref={imageInputRef}
            className="caption-image-input"
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={pickImage}
          />
        </div>
      </details>
      <div
        ref={editorRef}
        id={id}
        className={`formatted-textarea ${className}`.trim()}
        contentEditable
        role="textbox"
        aria-label={placeholder || "Contenido del texto"}
        aria-multiline="true"
        data-placeholder={placeholder}
        style={{ minHeight: `${Math.max(120, Number(rows || 6) * 28)}px` }}
        onInput={emitPlainText}
        onKeyUp={rememberSelection}
        onMouseUp={rememberSelection}
        onFocus={rememberSelection}
        onPaste={pasteFormattedText}
        suppressContentEditableWarning
      />
    </div>
  );
}

function captionHashtags(text) {
  return [...new Set(String(text || "").match(/#[\p{L}\p{N}_-]+/gu) || [])];
}

function hashtagToken(value) {
  const normalized = String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s_-]/gu, " ")
    .trim();
  if (!normalized) return "";
  return `#${normalized
    .split(/[\s_-]+/)
    .filter(Boolean)
    .slice(0, 4)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join("")}`;
}

const hashtagStopWords = new Set("ademas ahora algo aqui aunque cada casi como con contra cuando desde donde durante ella ellas ellos entre eran esta estas este estos forma formas hacia hasta hay hace hacen hacer hizo la las los mas mientras mucha muchas mucho muchos nada para pero poco por porque puede pueden que quien quienes sin sobre solo son su sus todo todos tras una unas uno unos usar usos valor version vez texto generado generar variante material contenido buenos malas malos bueno".split(" "));

const broadHashtagRules = [
  { pattern: /\b(?:ia|inteligencia artificial|openai|claude|rag|prompt|agente|agentes|automatizaci[oó]n|automatizar|workflow|n8n|api)\b/iu, tags: ["#InteligenciaArtificial", "#Automatizacion", "#Productividad"] },
  { pattern: /\b(?:marketing|contenido|publicaci[oó]n|copy|seo|marca|branding|redes|social media|instagram|linkedin|youtube|pinterest)\b/iu, tags: ["#MarketingDigital", "#Contenido", "#RedesSociales"] },
  { pattern: /\b(?:vender|ventas?|cliente|clientes|producto|ecommerce|negocio|empresa|emprender|emprendimiento)\b/iu, tags: ["#Ventas", "#Negocios", "#Emprendimiento"] },
  { pattern: /\b(?:facturae|facturaci[oó]n|csv|excel|datos|importaci[oó]n|dataimporter|validaci[oó]n|backend|software|saas)\b/iu, tags: ["#Software", "#Datos", "#SaaS"] },
  { pattern: /\b(?:liberalismo|marxismo|keynesianismo|econom[ií]a|mercado|pol[ií]tica|sociedad|estado|regulaci[oó]n)\b/iu, tags: ["#Economia", "#Politica", "#Sociedad"] },
  { pattern: /\b(?:realismo m[aá]gico|literatura|narrativa|ensayo|historia|cultura|arte|creatividad|pensamiento)\b/iu, tags: ["#Cultura", "#Literatura", "#Creatividad"] },
  { pattern: /\b(?:aprender|ense[nñ]ar|educaci[oó]n|formaci[oó]n|tutorial|gu[ií]a|documentaci[oó]n)\b/iu, tags: ["#Aprendizaje", "#Educacion", "#Conocimiento"] },
];

const internalHashtagNoise = new Set([
  "analizar",
  "aprender",
  "crear",
  "debatir",
  "directo",
  "entretener",
  "idea",
  "imagen",
  "informar",
  "pdf",
  "planificar",
  "publicar",
  "texto",
  "url",
  "vender",
]);

const channelHashtagRules = [
  { pattern: /\b(?:youtube|shorts|video)\b/u, tags: ["#VideoMarketing"] },
  { pattern: /\b(?:linkedin|articulo|profesional|b2b)\b/u, tags: ["#LinkedIn", "#B2B"] },
  { pattern: /\b(?:instagram|reels|foto|visual)\b/u, tags: ["#Instagram", "#ContenidoVisual"] },
  { pattern: /\b(?:blog|articulo|post)\b/u, tags: ["#Blog", "#ContenidoDigital"] },
];

function broadHashtagsFromText(text) {
  const source = String(text || "");
  const tags = [];
  for (const rule of broadHashtagRules) {
    if (!rule.pattern.test(source)) continue;
    tags.push(...rule.tags);
  }
  const lower = source
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  for (const rule of channelHashtagRules) {
    if (rule.pattern.test(lower)) tags.push(...rule.tags);
  }
  return tags;
}

function hashtagsFromMemory(memory) {
  if (!memory) return [];
  const labels = [
    ...(memory.styleTags || []),
    ...(memory.tags || []),
    ...(memory.topics || []),
  ];
  return [...new Set(labels
    .map((item) => hashtagToken(item))
    .filter((tag) => tag.length > 2 && tag.length <= 32 && !internalHashtagNoise.has(normalizeUiMemoryLabel(tag.replace(/^#/, "")))))]
    .slice(0, 8);
}

function hashtagsFromGeneratedResults(results = [], form = {}, memory = null) {
  const resultText = results.join("\n");
  const materialText = [form.material, form.instrucciones].filter(Boolean).join("\n");
  const hasUserMaterial = compactText(materialText).length >= 12;
  if (!hasUserMaterial && !compactText(resultText) && !memory) return [];
  const primaryText = [resultText, materialText].filter(Boolean).join("\n");
  const contextText = [
    form.formato,
    form.objetivo,
    form.tono,
  ].filter(Boolean).join("\n");
  const existing = (String(primaryText).match(/#[\p{L}\p{N}_]+/gu) || [])
    .filter((tag) => !internalHashtagNoise.has(normalizeUiMemoryLabel(tag.replace(/^#/, ""))));
  const primaryPhrases = broadHashtagsFromText(primaryText);
  const contextPhrases = resultText || hasUserMaterial ? broadHashtagsFromText(contextText).slice(0, 2) : [];
  const words = String(primaryText)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .match(/\b[\p{L}\p{N}]{4,24}\b/gu) || [];
  const frequent = [...words.reduce((counts, word) => {
    if (!hashtagStopWords.has(word) && !internalHashtagNoise.has(word)) counts.set(word, (counts.get(word) || 0) + 1);
    return counts;
  }, new Map()).entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .filter(([word]) => !internalHashtagNoise.has(word))
    .slice(0, 5)
    .map(([word]) => word);
  const generated = [...existing, ...primaryPhrases, ...frequent.map(hashtagToken), ...contextPhrases]
    .filter(Boolean);
  const memoryTags = hashtagsFromMemory(memory);
  if (memoryTags.length) return [...new Set([...memoryTags, ...generated])].slice(0, 10);
  return [...new Set(generated)].slice(0, 10);
}

const PUBLICATION_DRAFT_STORAGE_KEY = "flow-console-publication-draft-v2";

function readPublicationDraft() {
  try {
    return JSON.parse(window.localStorage.getItem(PUBLICATION_DRAFT_STORAGE_KEY) || "null");
  } catch {
    return null;
  }
}

function writePublicationDraft(draft) {
  window.localStorage.setItem(PUBLICATION_DRAFT_STORAGE_KEY, JSON.stringify(draft));
}

function deletePublicationDraft() {
  window.localStorage.removeItem(PUBLICATION_DRAFT_STORAGE_KEY);
}

function editableResultValue(result) {
  return typeof result === "object" && result !== null ? result.edited : String(result || "");
}

function originalResultValue(result) {
  return typeof result === "object" && result !== null ? result.original : String(result || "");
}

function Generator({ embedded = false, onBack, onUseText, targetFormat = "", targetId = "", seedText = "" }) {
  const [form, setForm] = useState({
    intencion: "Crear",
    formato: targetFormat || "Publicación",
    objetivo: "Vender",
    tono: "Directo",
    variantes: 3,
    materialTipo: "Texto",
    material: "",
    analisis: [],
    creatividad: [],
    instrucciones: "",
  });
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(null);
  const [learned, setLearned] = useState(null);
  const [ragMemory, setRagMemory] = useState(null);
  const [generationMemory, setGenerationMemory] = useState(null);
  const [materialFile, setMaterialFile] = useState(null);
  const [materialFilePayload, setMaterialFilePayload] = useState(null);
  const [generatorStatus, setGeneratorStatus] = useState(null);
  const [resultSource, setResultSource] = useState("");
  const [brainReport, setBrainReport] = useState(null);
  const [visualAnalysis, setVisualAnalysis] = useState(null);

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  useEffect(() => {
    if (!targetFormat) return;
    set("formato", targetFormat);
  }, [targetFormat]);

  function readBrowserFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("No se pudo leer el archivo"));
      reader.readAsDataURL(file);
    });
  }

  async function setGeneratorFile(file) {
    if (!file) return;
    const allowed = form.materialTipo === "PDF"
      ? ["application/pdf"]
      : ["image/jpeg", "image/png", "image/webp"];
    const validExtension = form.materialTipo === "PDF"
      ? /\.pdf$/i.test(file.name)
      : /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!allowed.includes(file.type) && !validExtension) {
      setError(form.materialTipo === "PDF" ? "Selecciona un PDF" : "Selecciona una imagen JPG, PNG o WebP");
      return;
    }
    try {
      setError("");
      const read = await readBrowserFile(file);
      // Para que la IA vea la foto basta con 1600 px; entera se pasaba de 2 MB y Flow la cortaba (413).
      const dataUrl = form.materialTipo === "PDF" ? read : await shrinkImageDataUrl(read, GENERATOR_MAX_SIDE, 0.85);
      setMaterialFile(file);
      setMaterialFilePayload({
        name: file.name,
        type: dataUrl.match(/^data:([^;,]+)/)?.[1] || file.type || (form.materialTipo === "PDF" ? "application/pdf" : "image/*"),
        size: Math.round((dataUrl.length - dataUrl.indexOf(",") - 1) * 0.75),
        dataUrl,
      });
      const size = `${(file.size / 1024 / 1024).toFixed(file.size > 1024 * 1024 ? 1 : 3)} MB`;
      set("material", [
        `${form.materialTipo} adjunto: ${file.name}`,
        `Formato: ${file.type || "desconocido"} · Tamaño: ${size}`,
        form.materialTipo === "PDF"
          ? "El servidor extraerá texto real del PDF y lo añadirá al material antes de generar."
          : "La imagen se envía adjunta para análisis visual real antes de escribir el texto.",
        form.material.trim() ? `\nNotas:\n${form.material.trim()}` : "",
      ].filter(Boolean).join("\n"));
    } catch (readError) {
      setError(readError.message);
      setMaterialFile(null);
      setMaterialFilePayload(null);
    }
  }

  async function selectGeneratorFile(event) {
    await setGeneratorFile(event.target.files?.[0]);
    event.target.value = "";
  }

  async function dropGeneratorFile(event) {
    event.preventDefault();
    await setGeneratorFile(event.dataTransfer.files?.[0]);
  }

  useEffect(() => {
    api("/rag/memory")
      .then((result) => setRagMemory(result.memory || null))
      .catch(() => setRagMemory(null));
    api("/generator/status")
      .then(setGeneratorStatus)
      .catch(() => setGeneratorStatus({ brain: false, brainLive: false, configured: false, n8n: false }));
  }, []);

  async function generate(event) {
    event.preventDefault();
    const material = form.material.trim() || String(seedText || "").trim();
    if (!material && !materialFilePayload) return;
    setBusy(true);
    setError("");
    setMessage("");
    setResults([]);
    setGenerationMemory(null);
    setResultSource("");
    setBrainReport(null);
    setVisualAnalysis(null);
    try {
      const response = await api("/generator", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          material: material || form.material,
          materialFile: materialFilePayload,
          destino: targetFormat,
          targetId,
          currentCaption: seedText || "",
        }),
      });
      if (!Array.isArray(response.variantes)) throw new Error("No se devolvieron variantes de texto");
      setResults(normalizeGeneratedVariants(response.variantes).map((text) => ({ original: text, edited: text })));
      setResultSource(String(response.source || ""));
      setBrainReport(response.editorial_brain || null);
      setVisualAnalysis(response.visual_analysis || null);
      if (response.rag_memory) setRagMemory(response.rag_memory);
      if (response.rag_memory) setGenerationMemory(response.rag_memory);
    } catch (generationError) {
      setError(generationError.message);
    } finally {
      setBusy(false);
    }
  }

  function loadEditorText() {
    const next = String(seedText || "").trim();
    if (!next) {
      setError("No hay texto en el editor de publicación.");
      return;
    }
    set("materialTipo", "Texto");
    setMaterialFile(null);
    setMaterialFilePayload(null);
    set("material", next.slice(0, 20000));
    setError("");
    setMessage("Texto del editor cargado para reescribirlo.");
  }

  async function copy(text, index) {
    await copyRichText({ text, html: generatedTextToCaptionHtml(text) });
    setCopied(index);
    setTimeout(() => setCopied(null), 1400);
  }

  function updateResult(index, value) {
    setResults((current) => current.map((result, itemIndex) =>
      itemIndex === index ? { ...result, edited: value } : result,
    ));
  }

  function queueLookupResult(result) {
    const queuedText = formatLookupResultForMaterial(result);
    if (!queuedText) return;
    set("materialTipo", "Texto");
    setMaterialFile(null);
    setMaterialFilePayload(null);
    set("material", [form.material.trim(), queuedText].filter(Boolean).join("\n\n---\n\n").slice(0, 20000));
    setMessage("Búsqueda añadida al material del generador.");
  }

  async function learnEdit(result, index) {
    const original = originalResultValue(result).trim();
    const edited = editableResultValue(result).trim();
    if (!original || !edited || original === edited) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const receipt = await api("/generator/feedback", { method:"POST", body:JSON.stringify({ original, edited, context:{ ...form, targetId, material:String(form.material || "").slice(0,2000), instrucciones:String(form.instrucciones || "").slice(0,2000) } }) });
      if (!receipt.ok || !receipt.stored) throw new Error(correctionReceiptMessage(receipt));
      setLearned(receipt.status === "learned" ? index : null);
      setMessage(correctionReceiptMessage(receipt));
      setResults(current => current.map((item, itemIndex) => itemIndex === index && originalResultValue(item).trim() === original && editableResultValue(item).trim() === edited ? { ...item, original:edited } : item));
    } catch (feedbackError) {
      setError(feedbackError.response?.stored ? `${correctionReceiptMessage(feedbackError.response)} ${feedbackError.message}` : feedbackError.message);
    } finally { setBusy(false); }
  }

  const fileMaterial = ["Imagen", "PDF"].includes(form.materialTipo);
  const hasMaterial = fileMaterial ? Boolean(materialFilePayload) : Boolean(form.material.trim() || String(seedText || "").trim());
  const generatorDisabled = busy || !hasMaterial;
  const GeneratorWrapper = embedded ? "div" : "main";
  const generatedHashtags = embedded ? captionHashtags(results.map(editableResultValue).join("\n")) : hashtagsFromGeneratedResults(results.map(editableResultValue), form, generationMemory || ragMemory);

  return (
    <GeneratorWrapper className={`generator-workspace ${embedded ? "embedded-generator" : ""}`}>
      <section className="generator-shell">
        <header className="generator-header">
          <div>
            <h2>{targetFormat ? `Texto para ${targetFormat}` : "Texto para esta publicación"}</h2>
            <p>
              {embedded ? "Prepara una propuesta y pulsa Usar para llevarla al editor. " : targetFormat ? `Sale listo para ${targetFormat}. ` : ""}
              {!embedded && (generatorStatus?.brain
                ? "El cerebro escribe o orienta con el estilo guardado. Si no aporta texto, se usa n8n o ChatGPT y se dice."
                : generatorStatus?.configured
                  ? "El cerebro está configurado pero no responde. Se genera con n8n o ChatGPT, no como si el cerebro hubiera escrito."
                  : generatorStatus?.n8n
                    ? "Sin cerebro. Genera con n8n y se dice."
                    : generatorStatus?.chatgpt
                      ? "Sin cerebro ni n8n. ChatGPT escribe el texto y se etiqueta como ChatGPT."
                      : "Falta cerebro, n8n y OPENAI_API_KEY. No hay de dónde sacar texto.")}
            </p>
          </div>
          <button
            type="button"
            className={`rag-ready ${generatorStatus?.brain ? "ready" : "not-ready"}`}
            onClick={() => api("/generator/status").then(setGeneratorStatus).catch(() => {})}
          >
            {generatorStatus?.brain ? "CEREBRO ACTIVO" : generatorStatus?.configured ? "CEREBRO NO RESPONDE" : generatorStatus?.chatgpt ? "CHATGPT LOCAL" : generatorStatus?.n8n ? "N8N" : "SIN GENERADOR"}
          </button>
          {embedded && onBack && (
            <Button type="button" onClick={onBack}>← PUBLICACIONES</Button>
          )}
        </header>
        {generatorStatus?.configured && !generatorStatus?.brain && (
          <div className="notice error">
            El cerebro está configurado pero no responde. {generatorStatus.error || ""} Se genera con n8n o ChatGPT, no como cerebro.
          </div>
        )}

        <div className="generator-layout">
          <form className="generator-form panel" onSubmit={generate}>
            <details className="generator-lookup-optional"><summary>Buscar en mis materiales · opcional</summary><Last30DaysLookupPanel className="generator-lookup-panel" onQueueResult={queueLookupResult}/></details>
            <div className="generator-field">
              <label>Variables</label>
              <OptionGroup options={GENERATOR_OPTIONS.variantes} value={form.variantes} onChange={(value) => set("variantes", value)} />
            </div>
            <div className="generator-field">
              <label>Material</label>
              <OptionGroup options={GENERATOR_OPTIONS.materialTipo} value={form.materialTipo} onChange={(value) => {
                set("materialTipo", value);
                setMaterialFile(null);
                setMaterialFilePayload(null);
                if (["Imagen", "PDF"].includes(value)) set("material", "");
              }} />
              {["Imagen", "PDF"].includes(form.materialTipo) && (
                <label
                  className={`generator-file-dropzone ${materialFile ? "loaded" : ""}`}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={dropGeneratorFile}
                >
                  <input
                    type="file"
                    accept={form.materialTipo === "PDF" ? "application/pdf,.pdf" : "image/jpeg,image/png,image/webp"}
                    onChange={selectGeneratorFile}
                  />
                  <span className="generator-file-icon">{form.materialTipo === "PDF" ? "PDF" : "IMG"}</span>
                  <strong>{materialFile ? materialFile.name : `Arrastra ${form.materialTipo === "PDF" ? "un PDF" : "una imagen"} aquí`}</strong>
                  <em>{form.materialTipo === "PDF" ? "PDF" : "JPG, PNG o WebP"}</em>
                  <b>{materialFile ? "Cambiar archivo" : "Seleccionar del ordenador"}</b>
                </label>
              )}
              {!["Imagen", "PDF"].includes(form.materialTipo) && (
                <>
                  <textarea
                    value={form.material}
                    onChange={(event) => set("material", event.target.value)}
                    maxLength={20000}
                    rows={8}
                    placeholder={form.materialTipo === "URL" ? "Pega la URL y, si puedes, el texto relevante..." : "Pega aquí el material bruto..."}
                  />
                  <small>{form.material.length.toLocaleString("es-ES")} / 20.000</small>
                </>
              )}
            </div>
            <div className="generator-field">
              <label htmlFor="generator-instructions">Instrucciones adicionales</label>
              <textarea
                id="generator-instructions"
                value={form.instrucciones}
                onChange={(event) => set("instrucciones", event.target.value)}
                maxLength={4000}
                rows={3}
                placeholder="Restricciones, contexto o llamada a la acción..."
              />
            </div>
            <Button kind="primary" className="generator-submit" disabled={generatorDisabled}>
              {busy ? "GENERANDO..." : `GENERAR ${form.variantes} VARIANTE${form.variantes > 1 ? "S" : ""}`}
            </Button>
            {embedded && (
              <Button type="button" disabled={!String(seedText || "").trim() || busy} onClick={loadEditorText}>
                USAR TEXTO DEL EDITOR
              </Button>
            )}
          </form>

          <section className="generator-results">
            <div className="generator-results-heading">
              <h3>Texto generado</h3>
              {resultSource ? <small>{generatorSourceLabel(resultSource, brainReport)}</small> : null}
            </div>
            <div className="generated-hashtags-panel">
              <label>{embedded ? "Hashtags incluidos en el texto generado" : (generationMemory || ragMemory) ? "Hashtags del estilo y del texto" : "Hashtags generados"}</label>
              <div>
                {generatedHashtags.length ? generatedHashtags.join(" ") : "Se generan del estilo guardado y del texto."}
              </div>
            </div>
            <VisualAnalysisPanel analysis={visualAnalysis} title="Análisis visual del material" />
            {error && <div className="notice error">{error}</div>}
            {message && <div className="notice success">{message}</div>}
            {busy && (
              <div className="generator-empty">
                {generatorStatus?.brain ? "El cerebro editorial está trabajando." : generatorStatus?.n8n ? "n8n está generando el texto. El cerebro no participa." : "ChatGPT está generando el texto."}
              </div>
            )}
            {!busy && !error && !results.length && (
              <div className="generator-empty">
                <strong>Sin variantes todavía.</strong>
                <span>
                  {generatorStatus?.brain
                    ? "Pega material o usa el texto del editor. Si el cerebro no escribe, n8n o ChatGPT lo harán y se verá la fuente."
                    : generatorStatus?.configured
                      ? "El cerebro no responde. Se genera con n8n o ChatGPT si están."
                      : generatorStatus?.n8n
                        ? "Sin cerebro. Genera con n8n y se etiquetará como n8n."
                        : generatorStatus?.chatgpt
                          ? "ChatGPT escribirá el texto. No es el cerebro."
                          : "Falta cerebro, n8n y ChatGPT. No hay de dónde sacar texto."}
                </span>
              </div>
            )}
            {results.map((result, index) => (
              <article className="result-card" key={`${index}-${originalResultValue(result).slice(0, 24)}`}>
                <textarea
                  className="result-edit-textarea"
                  value={editableResultValue(result)}
                  onChange={(event) => updateResult(index, event.target.value)}
                  rows={Math.max(5, Math.min(14, editableResultValue(result).split("\n").length + 3))}
                />
                <p className="muted">Borrador para revisar. Sus afirmaciones no se han verificado.</p>
                <p className="muted">{originalResultValue(result).trim() === editableResultValue(result).trim() ? "Corrige esta variante para enviar un antes y un después a Cerebro." : "Hay una edición pendiente de analizar. Cerebro puede extraer lecciones o conservarla sin añadir reglas."}</p>
                <div className="result-actions">
                  <Button type="button" className="result-copy-button" onClick={() => copy(editableResultValue(result), index)}>
                    {copied === index ? "COPIADO" : "COPIAR"}
                  </Button>
	                  <Button
	                    type="button"
	                    className="result-copy-button"
	                    disabled={busy || originalResultValue(result).trim() === editableResultValue(result).trim()}
	                    onClick={() => learnEdit(result, index)}
	                  >
	                    {learned === index
	                      ? "LECCIÓN GUARDADA"
	                      : "ENVIAR CORRECCIÓN"}
	                  </Button>
                  {onUseText && (
                    <Button type="button" className="result-copy-button" onClick={() => onUseText({
                      text: editableResultValue(result),
                      original: originalResultValue(result),
                      html: generatedTextToCaptionHtml(editableResultValue(result)),
                      hashtags: captionHashtags(editableResultValue(result)),
                    })}>
                      USAR
                    </Button>
                  )}
                </div>
              </article>
            ))}
            {!busy && !error && results.length > 0 && (
            <GeneratorWhy memory={generationMemory || ragMemory} brain={brainReport} />
            )}
          </section>
        </div>
      </section>
    </GeneratorWrapper>
  );
}

function GeneratorWhy({ memory, brain }) {
  const tags = memory?.tags || [];
  const topics = memory?.topics || [];
  const styleTags = memory?.styleTags || [];
  const promptHints = memory?.promptHints || [];
  const recent = memory?.recentDocuments || [];
    const used = [
    tags.length ? { label: "Tags disponibles", value: tags.slice(0, 8).join(" · ") } : null,
    topics.length ? { label: "Temas disponibles", value: topics.slice(0, 6).join(" · ") } : null,
    styleTags.length ? { label: "Estilo disponible", value: styleTags.slice(0, 6).join(" · ") } : null,
    promptHints.length ? { label: "Pistas de prompt", value: promptHints.slice(0, 4).join(" · ") } : null,
    recent.length ? { label: "Memoria reciente", value: recent.slice(0, 3).map((item) => item.title).join(" · ") } : null,
    brain?.wroteText ? { label: "Cerebro", value: "Escribió el texto." } : null,
    brain?.applied && !brain?.wroteText ? {
      label: "Cerebro",
      value: brain.documentCount
        ? `Se envió memoria a n8n (${brain.documentCount} ingestas). No se afirma que n8n la usara.`
        : "Se envió instrucción a n8n. No se afirma que n8n la usara.",
    } : null,
    brain && !brain.applied ? { label: "Cerebro", value: "No participó en esta generación." } : null,
    brain?.usageRecorded === true ? { label: "Uso", value: "El cerebro registró que se usó esta memoria." } : null,
    brain?.usageRecorded === false && brain?.applied ? {
      label: "Uso",
      value: brain.usageError
        ? `No se registró el uso en el cerebro: ${brain.usageError}`
        : "No se registró el uso en el cerebro.",
    } : null,
  ].filter(Boolean);
	return (
	  <details className="generator-why">
	    <summary>Qué se usó de verdad</summary>
      <div>
        {used.length ? used.map((item) => (
          <article key={item.label}>
            <strong>{item.label}</strong>
            <p>{item.value}</p>
          </article>
        )) : (
          <article>
            <strong>Sin memoria ni cerebro</strong>
            <p>Esta generación no usó cerebro ni memoria confirmada.</p>
          </article>
        )}
	    <article>
	      <strong>Límite</strong>
	      <p>
            {brain?.wroteText
              ? "El texto lo escribió el cerebro editorial."
              : brain?.applied
                ? "n8n escribió el texto. Se le envió instrucción o memoria del cerebro; no se puede afirmar que n8n la usara."
                : "n8n escribió el texto. El cerebro no participó."}
          </p>
	    </article>
      </div>
    </details>
  );
}

function LearningPreview({ title = "Qué aprende", signals = [], empty = "Sin señales nuevas todavía." }) {
  return (
    <div className="learning-preview">
      <strong>{title}</strong>
      {signals.length ? (
        <ul>
          {signals.map((signal) => <li key={signal}>{signal}</li>)}
        </ul>
      ) : (
        <p>{empty}</p>
      )}
    </div>
  );
}


function InstagramPublisher({ draftCaption, onCaptionConsumed, onPublicationSaved, initialForumWorkflowId = "", initialForumNoticeId = "", initialForumPublicationMode = false }) {
  const [composeStep,setComposeStep]=useState("content");
  const [composeRevision, setComposeRevision] = useState(0);
  const [imageEditorOpen,setImageEditorOpen]=useState(false);
  const generatorDetailsRef=useRef(null),flowStepsRef=useRef(null),historyRef=useRef(null),libraryRef=useRef(null),preflightRef=useRef(null);
  const [publicationDirty, setPublicationDirty] = useState(false);
  const [caption, setCaptionState] = useState("");
  function setCaption(value) { setPublicationDirty(true); setCaptionState(value); setError(''); }
  const [captionHtml, setCaptionHtml] = useState("");
  const [brainHashtags, setBrainHashtags] = useState([]);
  const [feedbackOriginal, setFeedbackOriginal] = useState("");
  const [feedbackNote, setFeedbackNote] = useState("");
  const [feedbackReceipt, setFeedbackReceipt] = useState(null);
  const [manualDestination,setManualDestination]=useState(null);
  const [publicationContext,setPublicationContext]=useState({});
  const [manualPublicUrl,setManualPublicUrl]=useState("");
  const traceOf=value=>Object.fromEntries(["opportunityId","sourcePieceId","sourceVersionId","visibilityDraftId","sourceUrl","contextUrl"].map(key=>[key,value?.[key]||""]));
  const manualOf=value=>(value?.manual||value?.options?.manual)?{id:value.targetId||value.target?.id||"manual",name:value.targetName||value.target?.name||"Comunidad",communityUrl:value.communityUrl||value.options?.communityUrl||value.contextUrl||value.sourceUrl||"",rulesUrl:value.rulesUrl||value.options?.rulesUrl||"",participationType:value.participationType||"post",manual:true,webhookPath:""}:null;
  const [imageUrl, setImageUrlState] = useState("");
  const passiveReviewMedia=useRef(null);
  function setImageUrl(value) { passiveReviewMedia.current=null; setPublicationDirty(true); setImageUrlState(value); setError(''); }
  const [publicationTitle, setPublicationTitle] = useState("");
  const [preparedInstagramUrl, setPreparedInstagramUrl] = useState("");
  const [publicationScheduledAt, setPublicationScheduledAt] = useState("");
  const [publicationLinkUrl, setPublicationLinkUrl] = useState("");
  const [linkedinMode, setLinkedinMode] = useState("post");
  const [tiktokMode, setTiktokMode] = useState("draft");
  const [posts, setPosts] = useState([]);
  const [publicationLoading, setPublicationLoading] = useState({ posts:true, targets:true });
  const [publicationLoadErrors, setPublicationLoadErrors] = useState({});
  const [deliveryResult, setDeliveryResult] = useState(null);
  const [libraryLimit, setLibraryLimit] = useState(12);
  const [editingPostId, setEditingPostId] = useState("");
  const [libraryItems, setLibraryItems] = useState([]);
  const [savedDraft, setSavedDraft] = useState(readPublicationDraft);
  const [blogArticles, setBlogArticles] = useState([]);
  const [blogArticleDraft, setBlogArticleDraft] = useState({
    slug: "",
    title: "",
    category: "Datos",
    cat_class: "cat-teal",
    excerpt: "",
    lede: "",
    minutes: 5,
    published: 1,
  });
  const [targets, setTargets] = useState([]);
  const [channelStatus, setChannelStatus] = useState(null);
  const [selectedTargetId, setSelectedTargetId] = useState("");
  const [publisherScreen, setPublisherScreen] = useState("hub");
  useEffect(()=>{if(['editor','result'].includes(publisherScreen))flowStepsRef.current?.scrollIntoView({block:'start'});},[composeStep,publisherScreen]);

  const [newsletterBrief,setNewsletterBrief]=useState("");
  const [newsletterOpportunityId,setNewsletterOpportunityId]=useState("");
  const [targetDraft, setTargetDraft] = useState({
    name: "",
    handle: "",
    kind: "red social",
    webhookPath: "",
    color: PUBLICATION_TARGET_COLORS[1],
  });
  const [targetEditorOpen, setTargetEditorOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [mediaBusy, setMediaBusy] = useState(false);
  const [mediaLoadFailed, setMediaLoadFailed] = useState(false);
  const [mediaAspect, setMediaAspect] = useState("original");
  const [mediaSource, setMediaSource] = useState(null);
  const [mediaFit, setMediaFit] = useState("cover");
  const [mediaPosition, setMediaPosition] = useState({ x: 0, y: 0 });
  const [preflight, setPreflight] = useState(null);
  const [preflightRevision, setPreflightRevision] = useState(0);
  const [visualAnalysis, setVisualAnalysis] = useState(null);
  const [visualBusy, setVisualBusy] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const mediaInputRef = useRef(null);
  const selectedTarget = useMemo(
    () => manualDestination || targets.find((target) => target.id === selectedTargetId)
      || (selectedTargetId ? { id:selectedTargetId, name:`Destino ${selectedTargetId} (no disponible)`, kind:"destino no disponible", icon:"", color:"#687684", webhookPath:"", unavailable:true } : null)
      || targets.find((target) => target.id === "instagram")
      || {
        id: "instagram",
        name: "Instagram",
        handle: "",
        kind: "red social",
        icon: "IG",
        color: "#c47a3a",
        webhookPath: "/webhook/publicar-instagram",
      },
    [targets, selectedTargetId, manualDestination],
  );
  const editorialReviewPayload = useMemo(() => selectedTarget.id === 'blog' && blogArticleDraft.slug ? {
    targetId:'blog',caption:publicationTextFromHtml(sanitizeCaptionHtml(captionHtml||generatedTextToCaptionHtml(caption))),captionHtml:sanitizeCaptionHtml(captionHtml||generatedTextToCaptionHtml(caption)),imageUrl,
    options:{blogArticleDraft:{...blogArticleDraft,minutes:Number(blogArticleDraft.minutes||5),published:Number(blogArticleDraft.published?1:0)}},
  } : {
    action:'publish',targetId:selectedTarget.id,target:selectedTarget,caption,captionHtml,imageUrl,videoUrl:['youtube','tiktok'].includes(selectedTarget.id)?imageUrl:'',manual:Boolean(manualDestination),
    communityUrl:manualDestination?.communityUrl,rulesUrl:manualDestination?.rulesUrl,participationType:manualDestination?.participationType,...publicationContext,
    options:{title:publicationTitle,linkUrl:publicationLinkUrl,blogArticleDraft:selectedTarget.id==='blog'?blogArticleDraft:undefined,linkedinMode:selectedTarget.id==='linkedin'?linkedinMode:undefined,tiktokMode:selectedTarget.id==='tiktok'?tiktokMode:undefined},
  }, [selectedTarget,blogArticleDraft,caption,captionHtml,imageUrl,manualDestination,publicationContext,publicationTitle,publicationLinkUrl,linkedinMode,tiktokMode]);
  const clearEditorialFeedback=useCallback(()=>{setError('');setMessage('');},[]);

  const clearPublicationPending = useUnsavedChanges(publisherScreen === 'editor' && publicationDirty, 'la publicación');
  const recoveryJson = JSON.stringify({postId:editingPostId,targetId:selectedTarget.id,targetName:selectedTarget.name,caption,captionHtml,feedbackOriginal,feedbackNote,manualDestination,publicationContext,manualPublicUrl,imageUrl,publicationTitle,publicationLinkUrl,publicationScheduledAt,linkedinMode,tiktokMode,mediaAspect,mediaFit,mediaPosition,blogArticleDraft});
  const latestPublicationSnapshot = useRef(recoveryJson);
  useEffect(() => { latestPublicationSnapshot.current = recoveryJson; }, [recoveryJson]);
  useEffect(() => {
    if (!publicationDirty || (!caption.trim() && !imageUrl)) return;
    const draft = { ...JSON.parse(recoveryJson), updatedAt: new Date().toISOString() };
    writePublicationDraft(draft); setSavedDraft(draft);
  }, [publicationDirty, caption, imageUrl, recoveryJson]);

  const resumeIncomingPublication = useEffectEvent(post => { void resumePublication(post); });
  useEffect(() => {
    if (draftCaption?.source !== "publication") return;
    if(draftCaption.openLibrary){setPublisherScreen('library');onCaptionConsumed?.();return;}
    if(draftCaption.targetId==='newsletter'){setNewsletterOpportunityId(draftCaption.opportunityId||'');setNewsletterBrief(String(draftCaption.caption||draftCaption.text||''));setPublisherScreen('newsletter');onCaptionConsumed?.();return;}
    setComposeRevision(revision=>revision+1);
    if (draftCaption.id && !draftCaption.reviewOnly && !draftCaption.publishedAt && !isConfirmedPublicationStatus(draftCaption.status)) {
      resumeIncomingPublication(draftCaption);
      onCaptionConsumed?.();
      return;
    }
    setEditingPostId(!draftCaption.publishedAt && !isConfirmedPublicationStatus(draftCaption.status) ? (draftCaption.id || draftCaption.postId || '') : '');
    setManualDestination(manualOf(draftCaption)); setPublicationContext(traceOf(draftCaption)); setManualPublicUrl("");
    setPublicationTitle(draftCaption.options?.title || draftCaption.publicationTitle || '');
    const incomingText=String(draftCaption.caption || draftCaption.text || '');
    const incomingHtml=draftCaption.captionHtml||((draftCaption.targetId||draftCaption.target?.id)==='blog'?sanitizeCaptionHtml(generatedTextToCaptionHtml(incomingText)):'');
    const prepared=draftCaption.reviewOnly?{text:incomingText,html:String(incomingHtml)}:ensureNewsletterContent(incomingText,String(incomingHtml));
    setCaption(prepared.text);
    setFeedbackOriginal(String(draftCaption.originalCaption ?? draftCaption.caption ?? draftCaption.text ?? "")); setBrainHashtags([]); setFeedbackNote(String(draftCaption.feedbackNote || "")); setFeedbackReceipt(draftCaption.feedback || null);
    setCaptionHtml(prepared.html);
    const nextMediaUrl = draftCaption.reviewOnly?(draftCaption.videoUrl||draftCaption.imageUrl||draftCaption.media?.url||''):draftCaption.imageUrl || draftCaption.videoUrl || "";
    setImageUrl(nextMediaUrl);
    setPublicationLinkUrl(draftCaption.linkUrl || draftCaption.options?.linkUrl || "");
    setMediaSource(null);
    setMediaAspect("original");
    setPublicationScheduledAt(toDatetimeLocalValue(draftCaption.scheduledAt || draftCaption.options?.draftScheduledAt || draftCaption.publicationScheduledAt || ""));
    setBlogArticleDraft({slug:'',title:'',category:'Datos',cat_class:'cat-teal',excerpt:'',lede:'',minutes:5,published:1,...(draftCaption.options?.blogArticleDraft || draftCaption.blogArticleDraft || {})});
    setMediaAspect(draftCaption.options?.mediaAspect || 'original');
    setMediaFit(draftCaption.options?.mediaFit || 'contain');
    setMediaPosition(draftCaption.options?.mediaPosition || {x:0,y:0});
    if(draftCaption.reviewOnly)passiveReviewMedia.current={imageUrl:nextMediaUrl,targetId:draftCaption.targetId||draftCaption.target?.id||'instagram',aspect:draftCaption.options?.mediaAspect||'original'};
    setLinkedinMode(draftCaption.linkedinMode || draftCaption.options?.linkedinMode || "post");
    setTiktokMode(draftCaption.tiktokMode || draftCaption.options?.tiktokMode || "draft");
    setSelectedTargetId(draftCaption.targetId || draftCaption.target?.id || "instagram");
    setPublisherScreen("editor");
    if(draftCaption.reviewOnly)setPublicationDirty(false);
    onCaptionConsumed?.();
  }, [draftCaption, onCaptionConsumed]);

  useEffect(() => {
    if (!initialForumWorkflowId && !initialForumNoticeId) return;
    setPublisherScreen("forums");
  }, [initialForumNoticeId, initialForumWorkflowId]);

  useEffect(() => {
    setMediaLoadFailed(false);
  }, [imageUrl]);

  // El análisis se dispara por cambio de imagen/canal, no por cada tecla del texto.
  const visionCaption=useRef(caption);
  useEffect(()=>{visionCaption.current=caption;},[caption]);
  useEffect(() => {
    const video = ["youtube", "tiktok"].includes(selectedTarget.id);
    if (publisherScreen !== "editor" || !imageUrl || video) {
      setVisualAnalysis(null);
      setVisualBusy(false);
      return undefined;
    }
    const passive=passiveReviewMedia.current;
    if(passive&&passive.imageUrl===imageUrl&&passive.targetId===selectedTarget.id&&passive.aspect===mediaAspect){setVisualBusy(false);return undefined;}
    passiveReviewMedia.current=null;
    const controller = new AbortController();
    setVisualBusy(true);
    api("/publications/vision", {
      method: "POST",
      body: JSON.stringify({
        imageUrl,
        caption:visionCaption.current,
        targetId: selectedTarget.id,
        aspect: mediaAspect,
      }),
    })
      .then((result) => {
        if (!controller.signal.aborted) setVisualAnalysis(result.analysis || null);
      })
      .catch((visionError) => {
        if (!controller.signal.aborted) {
          setVisualAnalysis({ error: visionError.message, configured: true, live: false });
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setVisualBusy(false);
      });
    return () => controller.abort();
  }, [publisherScreen, imageUrl, selectedTarget.id, mediaAspect]);

  const loadPublicationResource = useCallback(async (resource, signal) => {
    setPublicationLoading(current => ({ ...current, [resource]:true }));
    setPublicationLoadErrors(current => ({ ...current, [resource]:'' }));
    try {
      const path = { posts:'/publications/posts?view=summary', targets:'/publication-targets', channels:'/publications/channels/status' }[resource];
      const result = await api(path, { signal });
      if (resource === 'posts') setPosts(result.posts || []);
      if (resource === 'targets') setTargets(result.targets || []);
      if (resource === 'channels') setChannelStatus(result);
    } catch (loadError) {
      if (loadError.name !== 'AbortError') setPublicationLoadErrors(current => ({ ...current, [resource]:loadError.message }));
    } finally {
      if (!signal?.aborted) setPublicationLoading(current => ({ ...current, [resource]:false }));
    }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    for (const resource of ['posts','targets','channels']) void loadPublicationResource(resource, controller.signal);
    return () => controller.abort();
  }, [loadPublicationResource]);

  const loadBlogArticles = useCallback(async () => {
    if (selectedTargetId !== "blog") return;
    try {
      const result = await api("/blog/articles");
      setBlogArticles(Array.isArray(result.articles) ? result.articles : []);
    } catch (loadError) {
      setError(loadError.message);
    }
  }, [selectedTargetId]);

  useEffect(() => {
    if (publisherScreen === "editor" && ["blog", "linkedin"].includes(selectedTargetId)) loadBlogArticles();
  }, [loadBlogArticles, publisherScreen, selectedTargetId]);

  useEffect(() => {
    if (publisherScreen !== "editor") return;
    setLibraryLimit(12);
    api(`/publications/library?target=${encodeURIComponent(selectedTarget.id)}`)
      .then((result) => setLibraryItems(Array.isArray(result.items) ? result.items : []))
      .catch(() => setLibraryItems([]));
  }, [publisherScreen, selectedTarget.id]);

  useEffect(() => {
    if (publisherScreen !== "editor" || composeStep !== 'review' || !selectedTarget?.id || selectedTarget.manual || selectedTarget.unavailable) { setPreflight(null); return; }
    setPreflight({level:"checking",checks:[]});
    const controller = new AbortController();
    const mediaUrl = imageUrl;
    const timer = window.setTimeout(() => {
      api("/publications/preflight", {
        method: "POST",
        signal: controller.signal,
        body: JSON.stringify({
          action: "publish",
          targetId: selectedTarget.id,
          target: selectedTarget,
          caption,
          captionHtml,
          imageUrl: mediaUrl,
          videoUrl: ["youtube", "tiktok"].includes(selectedTarget.id) ? mediaUrl : "",
          options: {
            title: publicationTitle,
            linkUrl: publicationLinkUrl,
            blogArticleDraft: selectedTarget.id === "blog" ? blogArticleDraft : undefined,
            linkedinMode: selectedTarget.id === "linkedin" ? linkedinMode : undefined,
            tiktokMode: selectedTarget.id === "tiktok" ? tiktokMode : undefined,
          },
        }),
      })
        .then(setPreflight)
        .catch((preflightError) => {
          if (preflightError.name !== "AbortError") {
            setPreflight({ ok: false, level: "block", checks: [{ id: "diagnostic", label: "Diagnóstico no disponible", level: "warn", detail: preflightError.message }] });
          }
        });
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [publisherScreen, composeStep, selectedTarget, caption, captionHtml, imageUrl, linkedinMode, tiktokMode, channelStatus, publicationTitle, publicationLinkUrl, blogArticleDraft, preflightRevision]);

  async function createTarget(event) {
    event.preventDefault();
    if (!targetDraft.name.trim()) return;
    setBusy("target");
    setError("");
    setMessage("");
    try {
      const result = await api("/publication-targets", {
        method: "POST",
        body: JSON.stringify({
          ...targetDraft,
          icon: publicationIcon(targetDraft.name),
        }),
      });
      setTargets(result.targets || []);
      setTargetDraft({
        name: "",
        handle: "",
        kind: "red social",
        webhookPath: "",
        color: PUBLICATION_TARGET_COLORS[(targets.length + 1) % PUBLICATION_TARGET_COLORS.length],
      });
      setTargetEditorOpen(false);
      setMessage(`Destino creado: ${result.target.name}`);
    } catch (targetError) {
      setError(targetError.message);
    } finally {
      setBusy("");
    }
  }

  async function uploadMediaFile(file) {
    if (!file) return;
    setMediaBusy(true);
    setError("");
    setMessage("");
    try {
      const videoTarget = ["youtube", "tiktok"].includes(selectedTarget.id);
      const allowedTypes = videoTarget
        ? ["video/mp4", "video/webm", "video/quicktime"]
        : ["image/jpeg", "image/png", "image/webp"];
      if (!allowedTypes.includes(file.type)) {
        throw new Error(videoTarget ? "Sube un vídeo MP4, WebM o MOV" : "Sube una imagen JPG, PNG o WebP");
      }
      // Las imágenes se reducen antes de subir (formatPublicationImage), así que una foto grande del móvil vale.
      const maxSize = videoTarget ? 100 * 1024 * 1024 : 40 * 1024 * 1024;
      if (file.size > maxSize) {
        throw new Error(videoTarget ? "El vídeo debe pesar menos de 100 MB" : "La imagen debe pesar menos de 40 MB");
      }
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("No se pudo leer el archivo"));
        reader.readAsDataURL(file);
      });
      const nextSource = {
        name: file.name,
        type: file.type,
        dataUrl,
      };
      const uploadDataUrl = videoTarget ? dataUrl : await formatPublicationImage(dataUrl, selectedTarget.id === "instagram" ? "original" : mediaAspect);
      const result = await api("/publications/media", {
        method: "POST",
        body: JSON.stringify({
          name: file.name,
          type: file.type,
          dataUrl: uploadDataUrl,
          targetId: selectedTarget.id,
          scheduledAt: publicationScheduledAt || null,
        }),
      });
      setMediaSource(nextSource);
      setImageUrl(result.url);
      setMediaPosition({ x: 0, y: 0 });
      setMessage(result.hosted?.url
        ? `Imagen subida al hosting: ${result.hosted.fileName}`
        : `Archivo cargado en Flow Console: ${result.fileName || file.name}`);
    } catch (uploadError) {
      setError(uploadError.message);
    } finally {
      setMediaBusy(false);
    }
  }

  async function applyEditedImage({dataUrl,aspect}){
    setMediaBusy(true);setError('');try{const result=await api('/publications/media',{method:'POST',body:JSON.stringify({name:'imagen-editada.jpg',type:'image/jpeg',dataUrl,targetId:selectedTarget.id})});setImageUrl(result.url);setMediaSource({name:'imagen-editada.jpg',type:'image/jpeg',dataUrl});setMediaAspect(aspect);setImageEditorOpen(false);setMediaLoadFailed(false);setMessage('Imagen editada aplicada. Esta es la versión que se usará al publicar.');requestAnimationFrame(()=>flowStepsRef.current?.scrollIntoView({block:'start'}));}catch(e){setError(e.message);}finally{setMediaBusy(false);}
  }
  async function generatePublicationImage() {
    if (!caption.trim()) {
      setError("Escribe el texto de la pieza para pedir el brief visual.");
      return;
    }
    setImageBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await api("/publications/generate-image", {
        method: "POST",
        body: JSON.stringify({
          caption,
          targetId: selectedTarget.id,
          aspect: mediaAspect,
          analysis: visualAnalysis && !visualAnalysis.error ? visualAnalysis : null,
        }),
      });
      setImageUrl(result.url);
      setMediaSource(null);
      setMediaLoadFailed(false);
      if (Array.isArray(result.items)) setLibraryItems(result.items);
      const briefNote = result.brief?.applied
        ? (result.brief.source === "editorial-brain" ? "Brief del cerebro." : "Brief del estilo guardado.")
        : "";
      const sourceNote = result.model ? `ChatGPT (${result.model}).` : "ChatGPT.";
      setMessage(["Imagen generada y guardada en la biblioteca.", sourceNote, briefNote].filter(Boolean).join(" "));
    } catch (generateError) {
      setError(generateError.message);
    } finally {
      setImageBusy(false);
    }
  }

  async function uploadMedia(event) {
    await uploadMediaFile(event.target.files?.[0]);
    event.target.value = "";
  }

  function dropPublicationMedia(event) {
    event.preventDefault();
    uploadMediaFile(event.dataTransfer.files?.[0]);
  }

  function publicationMediaActions({ failed = false } = {}) {
    return (
      <div className="publication-media-action-row">
        <label className="publication-upload-action" htmlFor="publication-media-input">
          {mediaBusy ? "Subiendo..." : failed ? "Subir desde ordenador" : "Seleccionar del ordenador"}
        </label>
        {!isVideoTarget && (
          <button
            type="button"
            className="publication-generate-image"
            disabled={imageBusy || mediaBusy || !caption.trim()}
            onClick={generatePublicationImage}
          >
            {imageBusy ? "GENERANDO IMAGEN..." : "GENERAR IMAGEN"}
          </button>
        )}
      </div>
    );
  }

  function updateBlogArticleDraft(field, value) {
    setBlogArticleDraft((current) => ({ ...current, [field]: value }));
  }

  async function editBlogArticle(article) {
    const slug = String(article?.slug || "").trim();
    if (!slug) return;
    if (publicationDirty && !window.confirm('¿Abrir este artículo y sustituir el contenido sin guardar del editor?')) return;
    const openingSnapshot = latestPublicationSnapshot.current;
    setBusy(`blog-edit-${slug}`);
    setError("");
    setMessage("");
    try {
      const result = await api(`/blog/articles?slug=${encodeURIComponent(slug)}`);
      if (latestPublicationSnapshot.current !== openingSnapshot) { setMessage('El artículo no se ha abierto porque has seguido editando. Guarda tus cambios y vuelve a abrirlo.'); return; }
      const next = result.article || article;
      setComposeRevision(revision=>revision+1);
      setEditingPostId(''); setPublicationContext(next.url ? {sourceUrl:next.url} : {});
      setPublicationTitle(''); setPublicationLinkUrl(''); setPublicationScheduledAt('');
      deletePublicationDraft(); setSavedDraft(null);
      setBlogArticleDraft({
        slug: next.slug || slug,
        title: next.title || "",
        category: next.category || "Datos",
        cat_class: next.cat_class || "cat-teal",
        excerpt: next.excerpt || "",
        lede: next.lede || "",
        minutes: Number(next.minutes || 5),
        published: Number(next.published ?? 1),
      });
      const articleText=publicationTextFromHtml(sanitizeCaptionHtml(next.body||''));
      const prepared=ensureNewsletterContent(articleText,sanitizeCaptionHtml(next.body || ""));
      setCaption(prepared.text);
      setCaptionHtml(prepared.html);
      setFeedbackOriginal(articleText); setFeedbackNote(''); setFeedbackReceipt(null);
      setImageUrl(next.image_url || "");
      setMediaSource(null);
      setMediaAspect("original");
      setPublicationDirty(prepared.text!==articleText||prepared.html!==sanitizeCaptionHtml(next.body||'')); clearPublicationPending();
      setMessage(`Editando artículo: ${next.title || slug}`);
    } catch (editError) {
      setError(editError.message);
    } finally {
      setBusy("");
    }
  }

  async function saveBlogArticleEdit(event) {
    if (!blogArticleDraft.slug) return;
    if (!publicationBodyText(caption)) { setError("Añade el contenido del artículo antes de guardarlo."); return; }
    const newsletter=validatePublicationNewsletter(caption,captionHtml,{id:'blog'});
    if(!newsletter.ok){setError(newsletter.checks.find(check=>check.level==='block').detail);setComposeStep('review');return;}
    const intent=confirmOutboundIntent(event,{operation:'blog.update',resourceId:blogArticleDraft.slug,message:`¿Autorizas expresamente actualizar «${blogArticleDraft.title||blogArticleDraft.slug}» en el blog con el texto y la imagen revisados?`});
    if(!intent)return;
    const submittedSnapshot = latestPublicationSnapshot.current;
    const correction = {original:feedbackOriginal.trim(), edited:caption.trim(), context:{targetId:'blog', material:feedbackNote.trim(), origen:'editor-publicacion', ...publicationContext}};
    setBusy("blog-save");
    setError("");
    setMessage("");
    try {
      const body = sanitizeCaptionHtml(captionHtml || generatedTextToCaptionHtml(caption));
      await withOutboundApproval(api,{operation:'blog.update',resourceId:blogArticleDraft.slug,path:`/blog/articles/${encodeURIComponent(blogArticleDraft.slug)}`,method:'PUT',payload:{
          ...blogArticleDraft,
          minutes: Number(blogArticleDraft.minutes || 5),
          published: Number(blogArticleDraft.published ? 1 : 0),
          body,
          image_url: imageUrl || "",
      }},intent);
      await loadBlogArticles();
      let feedbackMessage = '';
      if (correction.original && correction.edited && correction.original !== correction.edited) {
        try {
          const receipt = await api('/generator/feedback', {method:'POST', body:JSON.stringify(correction)});
          setFeedbackReceipt(receipt); feedbackMessage = correctionReceiptMessage(receipt);
          if (receipt.ok && receipt.stored) { setFeedbackOriginal(correction.edited); setFeedbackNote(current => current.trim() === correction.context.material ? '' : current); }
        } catch (feedbackError) {
          setFeedbackReceipt(feedbackError.response || {status:'failed', stored:false});
          feedbackMessage = 'El artículo quedó actualizado. No se pudo registrar el feedback; puedes reintentarlo en «Mis correcciones».';
        }
      }
      const editedWhileSaving = latestPublicationSnapshot.current !== submittedSnapshot;
      if (!editedWhileSaving) { setPublicationDirty(false); clearPublicationPending(); deletePublicationDraft(); setSavedDraft(null); }
      onPublicationSaved?.();
      setMessage([editedWhileSaving ? 'Artículo actualizado con la versión enviada. Tus cambios posteriores siguen pendientes en el editor.' : 'Artículo del blog actualizado.', feedbackMessage].filter(Boolean).join(' '));
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setBusy("");
    }
  }

  async function changeComposeStep(step) {
    if (busy || mediaBusy || imageBusy) return;
    setError('');
    if(step==='review'){
      const current=publicationEditorContent(caption,captionHtml,{id:selectedTarget.id,options:{linkedinMode}});
      const prepared=ensureNewsletterContent(current.text,current.html||(supportsRichCaption?generatedTextToCaptionHtml(current.text):''));
      if(prepared.text!==caption||prepared.html!==captionHtml){setCaption(prepared.text);setCaptionHtml(prepared.html);}
    }
    if (step === "review" && selectedTarget.id === "instagram" && imageUrl && imageUrl !== preparedInstagramUrl) {
      setMediaBusy(true); setError("");
      try {
        let source;
        try { source = (await api("/publications/media/edit-source", { method: "POST", body: JSON.stringify({ imageUrl }) })).dataUrl; }
        catch (error) { if (!mediaSource?.dataUrl) throw error; source = mediaSource.dataUrl; }
        const dataUrl = await fitInstagramImage(source);
        const result = await api("/publications/media", { method: "POST", body: JSON.stringify({ name: "instagram-final.jpg", type: "image/jpeg", dataUrl, targetId: "instagram" }) });
        setImageUrl(result.url); setPreparedInstagramUrl(result.url);
        setMediaSource({ name: "instagram-final.jpg", type: "image/jpeg", dataUrl });
        setMediaAspect("1-1"); setMediaFit("contain");
        setMessage("Imagen completa preparada para Instagram. Esta revisión muestra el archivo que se enviará, con márgenes donde hacen falta.");
      } catch (error) { setError(error.message); return; }
      finally { setMediaBusy(false); }
    }
    setComposeStep(step);
  }

  async function submit(action, options = {}) {
    if (selectedTarget.unavailable) { setError("El destino de este borrador ya no está configurado. Vuelve a Destinos y elige expresamente dónde publicarlo."); return; }
    if (action !== "draft" && !publicationBodyText(caption)) { setError("Añade el contenido de la publicación: el cierre de newsletter es solo la plantilla."); setComposeStep("content"); return; }
    if(action!=='draft'){
      const newsletter=validatePublicationNewsletter(caption,captionHtml,{...selectedTarget,options:{linkedinMode,title:publicationTitle}});
      if(!newsletter.ok){setError(newsletter.checks.find(check=>check.level==='block').detail);setComposeStep('content');return;}
    }
    if (action !== "draft" && selectedTarget.id === "instagram" && caption.length > 2200) {
      setError("El pie de foto supera los 2200 caracteres de Instagram. Acórtalo antes de enviar; no se recortará automáticamente.");
      setComposeStep("content"); return;
    }
    if (action !== "draft" && selectedTarget.id === "instagram" && imageUrl && imageUrl !== preparedInstagramUrl) {
      await changeComposeStep("review");
      return;
    }
    const busyKey = options.busyKey || action;
    const mediaUrl = imageUrl;
    const submittedSnapshot = latestPublicationSnapshot.current;
    const scheduledAt = action === "schedule" ? fromDatetimeLocalValue(publicationScheduledAt) : null;
    if (action === "schedule" && !scheduledAt) {
      setError("Elige fecha y hora para programar.");
      return;
    }
    if (action === "schedule" && isPastPublicationTime(scheduledAt)) {
      setError("La programación tiene que ser futura.");
      return;
    }
    const intent=action==='publish'?confirmOutboundIntent(options.event,{operation:'publication.publish',resourceId:editingPostId||'',message:`¿Autorizas expresamente publicar ahora en ${selectedTarget.name} el texto y el archivo que has revisado? Esta autorización sirve para una sola entrega.`}):null;
    if(action==='publish'&&!intent)return;
    setBusy(busyKey);
    setError("");
    setMessage(action === "publish" && selectedTarget.id === "instagram" ? "Se está abriendo Instagram en el Mac publicador. Si te pide entrar, introduce tu clave en esa ventana. Flow espera y continúa después; no cierres esta pantalla." : "");
    try {
      const payload = {
          action,
          postId: editingPostId || undefined,
          targetId: selectedTarget.id,
          target: selectedTarget,
          manual:Boolean(manualDestination),
          communityUrl:manualDestination?.communityUrl, rulesUrl:manualDestination?.rulesUrl, participationType:manualDestination?.participationType,
          ...publicationContext,
          caption,
          captionHtml,
          originalCaption: feedbackOriginal,
          feedbackNote,
          imageUrl: mediaUrl,
          videoUrl: ["youtube", "tiktok"].includes(selectedTarget.id) ? mediaUrl : "",
          location: "",
          tag: "",
          audience: "public",
          scheduledAt,
          force: Boolean(options.force),
          options: {
            linkUrl: publicationLinkUrl,
            title: publicationTitle,
            draftScheduledAt: action === 'draft' ? fromDatetimeLocalValue(publicationScheduledAt) : null,
            blogArticleDraft: selectedTarget.id === 'blog' ? blogArticleDraft : undefined,
            hideLikes: false,
            noComments: false,
            shareThreads: false,
            linkedinMode: selectedTarget.id === "linkedin" ? linkedinMode : undefined,
            tiktokMode: selectedTarget.id === "tiktok" ? tiktokMode : undefined,
            mediaAspect,
            mediaFit,
            mediaPosition,
          },
        };
      const result = action==='publish'
        ? await withOutboundApproval(api,{operation:'publication.publish',resourceId:editingPostId||'',payload,path:'/publications/post?view=summary'},intent)
        : await api('/publications/post?view=summary',{method:'POST',body:JSON.stringify(payload)});
	      if(historyRef.current)historyRef.current.open=true;
          const confirmed = action === "publish" && (result.post.publishedAt || isConfirmedPublicationStatus(result.post.status));
          setEditingPostId(confirmed ? "" : result.post.id);
          setPosts((current) => [result.post, ...current.filter((post) => post.id !== result.post.id)]);
          const editedWhileSaving = latestPublicationSnapshot.current !== submittedSnapshot;
          if (!editedWhileSaving) {
            setPublicationDirty(false); clearPublicationPending();
            if (!feedbackOriginal.trim()) setFeedbackOriginal(result.post.originalCaption || result.post.caption || "");
            setFeedbackReceipt(result.feedback || null);
            deletePublicationDraft(); setSavedDraft(null);
          }
          if (confirmed && !editedWhileSaving) {
            discardPublishedWorkspaceDraft(result.post);
            reset();
          }
          if (action === 'publish' && !editedWhileSaving) { setDeliveryResult(result.post); setPublisherScreen('result'); }
	      onPublicationSaved?.();
	      const learned = Boolean(result.learned);

	      const n8nBrain = result.result?.editorial_brain || result.post?.result?.editorial_brain;
	      setMessage([
	        editedWhileSaving ? 'Se guardó la versión enviada. Los cambios que hiciste mientras tanto siguen pendientes en el editor.' : action === "draft" ? "Cambios guardados en Flow. La entrega sigue sin publicar." : publicationResultMessage(action, result.post, selectedTarget.name),
	        learned
            ? "Publicación conservada como referencia en la memoria editorial."
            : "",
          n8nBrain?.sentToN8n ? "Memoria del cerebro enviada a n8n. No se afirma que n8n la usara." : "",
          result.feedback ? correctionReceiptMessage(result.feedback) : "",
	      ].filter(Boolean).join(" "));
	    } catch (submitError) {
      setMessage("");
      setError(submitError.message);
    } finally {
      setBusy("");
    }
  }

  async function registerManualPublication() {
    if(!manualPublicUrl.trim()||!caption.trim())return;
    const submittedSnapshot = latestPublicationSnapshot.current;
    setBusy("manual-register");setError("");setMessage("");
    try {
      const result=await api("/publications/manual-delivery",{method:"POST",body:JSON.stringify({postId:editingPostId||undefined,targetId:selectedTarget.id,targetName:selectedTarget.name,caption,originalCaption:feedbackOriginal,feedbackNote,publicUrl:manualPublicUrl,communityUrl:manualDestination?.communityUrl,rulesUrl:manualDestination?.rulesUrl,participationType:manualDestination?.participationType,...publicationContext})});
      setPosts(current=>[result.post,...current.filter(p=>p.id!==result.post.id)]);
      const editedWhileSaving = latestPublicationSnapshot.current !== submittedSnapshot;
      if (!editedWhileSaving) { reset(); setDeliveryResult(result.post); setPublisherScreen('result'); }
      else if (editingPostId === result.post.id) setEditingPostId('');
      onPublicationSaved?.();
      setMessage(["Publicación manual registrada en Flow.",editedWhileSaving?'Los cambios que has hecho durante el registro siguen pendientes en el editor.':'',result.feedback?correctionReceiptMessage(result.feedback):"",result.calendarError?"El enlace está guardado; no se pudo actualizar el calendario: "+result.calendarError:""].filter(Boolean).join(" "));
    } catch(error){setError(error.message);}finally{setBusy("");}
  }

  async function copyPostCaption(post) {
    try {
      await navigator.clipboard.writeText(String(post.caption || ""));
      setError("");
      setMessage("Texto copiado.");
    } catch {
      setError("No se pudo copiar; selecciona el texto y cópialo a mano.");
    }
  }

  async function requestBrainHashtags() {
    const text = caption.trim();
    if (!text) return;
    setBusy("brain-hashtags"); setError("");
    try {
      const result = await api("/generator", { method: "POST", body: JSON.stringify({
        intencion: "Crear", formato: selectedTarget.name, destino: selectedTarget.name, targetId: selectedTarget.id,
        variantes: 1, materialTipo: "Texto", material: text, currentCaption: text,
        instrucciones: "Esta petición es SOLO de hashtags para el texto proporcionado. Devuelve una variante con entre 3 y 8 hashtags pertinentes, separados por espacios. No reescribas el texto, no añadas explicación ni etiquetas genéricas por defecto. Respeta las correcciones y el estilo guardados en Cerebro.",
      }) });
      if (!/brain/i.test(String(result.source || ""))) throw new Error("No se ha recibido una respuesta de Cerebro. No se añadirán hashtags de otra fuente.");
      const tags = captionHashtags(normalizeGeneratedVariants(result.variantes || []).join("\n"));
      setBrainHashtags(tags);
      setMessage(tags.length ? "Hashtags propuestos por Cerebro. Revísalos y añádelos al texto si encajan." : "Cerebro no ha propuesto hashtags para este texto.");
    } catch (error) { setError(error.message); }
    finally { setBusy(""); }
  }

  function addBrainHashtags() {
    const existing = new Set(captionHashtags(caption).map(tag => tag.toLowerCase()));
    const tags = brainHashtags.filter(tag => !existing.has(tag.toLowerCase()));
    if (!tags.length) { setMessage("Estos hashtags ya están en el texto."); return; }
    const next = `${caption.trim()}\n\n${tags.join(" ")}`;
    setCaption(next);
    setCaptionHtml(sanitizeCaptionHtml(`${captionHtml || generatedTextToCaptionHtml(caption)}${generatedTextToCaptionHtml(tags.join(" "))}`));
    if (caption.trim() === feedbackOriginal.trim()) setFeedbackOriginal(next);
    setMessage("Hashtags añadidos al texto. Puedes corregirlos antes de publicar.");
  }

  async function teachEditorCorrection() {
    const original = feedbackOriginal.trim(), edited = caption.trim(), note = feedbackNote.trim();
    if (!original || !edited || original === edited) return;
    setBusy("brain-feedback"); setError(""); setMessage("");
    try {
      const receipt = await api("/generator/feedback", { method:"POST", body:JSON.stringify({
        original, edited, context:{ targetId:selectedTarget.id, material:note, origen:"editor-publicacion", ...publicationContext },
      }) });
      setFeedbackReceipt(receipt);
      if (!receipt.ok || !receipt.stored) throw new Error(correctionReceiptMessage(receipt));
      setFeedbackOriginal(edited);
      setFeedbackNote(current => current.trim() === note ? "" : current);
      setMessage(correctionReceiptMessage(receipt));
    } catch (error) {
      if (error.response) setFeedbackReceipt(error.response);
      setError(error.response?.stored ? `${correctionReceiptMessage(error.response)} ${error.message}` : error.message);
    } finally { setBusy(""); }
  }

  async function resumePublication(post) {
    if (caption.trim() && !window.confirm("¿Abrir esta entrega en el editor? Se sustituirá el contenido que tienes abierto.")) return;
    setBusy(`resume-${post.id}`); setError("");
    try {
      const result = await api(`/publications/posts/${encodeURIComponent(post.id)}/resume`, { method: "POST" });
      const draft = result.post;
      setEditingPostId(draft.id);
      setManualDestination(manualOf(draft)); setPublicationContext(traceOf(draft)); setManualPublicUrl("");
      setSelectedTargetId(draft.target?.id || draft.targetId || selectedTarget.id);
      setFeedbackOriginal(String(draft.originalCaption ?? draft.caption ?? "")); setBrainHashtags([]); setFeedbackNote(String(draft.feedbackNote || "")); setFeedbackReceipt(null);
      const prepared=ensureNewsletterContent(String(draft.caption || ""),String(draft.captionHtml || ""));
      setCaption(prepared.text); setCaptionHtml(prepared.html);
      setImageUrl(String(draft.videoUrl || draft.imageUrl || draft.media?.url || "")); setMediaSource(null); setImageEditorOpen(false);
      setPublicationScheduledAt(toDatetimeLocalValue(draft.scheduledAt || draft.options?.draftScheduledAt || ''));
      setPublicationLinkUrl(draft.options?.linkUrl || ""); setLinkedinMode(draft.options?.linkedinMode || "post"); setTiktokMode(draft.options?.tiktokMode || "draft");
      setMediaAspect(draft.options?.mediaAspect || "original"); setMediaFit(draft.options?.mediaFit || "contain"); setMediaPosition(draft.options?.mediaPosition || {x:0,y:0});
      setPublicationTitle(draft.options?.title || '');
      setBlogArticleDraft({slug:"",title:"",category:"Datos",cat_class:"cat-teal",excerpt:"",lede:"",minutes:5,published:1,...(draft.options?.blogArticleDraft || {})});
      setPublicationDirty(prepared.text!==String(draft.caption||'')||prepared.html!==String(draft.captionHtml||'')); clearPublicationPending();
      setPosts(current => current.map(item => item.id === draft.id ? draft : item));
      setComposeStep("content"); setPublisherScreen("editor");
      setMessage(result.wasScheduled ? "Entrega recuperada. La programación está pausada mientras editas; podrás volver a programarla o publicarla." : "Entrega recuperada. Edita el texto y la imagen, y después guarda o publica esta misma entrada.");
      onPublicationSaved?.();
      requestAnimationFrame(() => flowStepsRef.current?.scrollIntoView({block:"start"}));
    } catch (error) { setError(error.message); }
    finally { setBusy(""); }
  }

  async function removePublication(post) {
    const scheduled = post.action === "schedule" && ["schedule", "scheduled"].includes(post.status);
    if (!window.confirm(scheduled
      ? "¿Eliminar esta entrega y cancelar su programación? No se podrá deshacer."
      : "¿Eliminar esta entrada de Flow? No se podrá deshacer. Lo ya publicado en la red se conserva.")) return;
    setBusy(`delete-${post.id}`);
    setError("");
    try {
      await api(`/publications/posts/${encodeURIComponent(post.id)}`, { method: "DELETE" });
      setPosts(current => current.filter(item => item.id !== post.id));
      setMessage(scheduled ? "Entrega eliminada y programación cancelada." : "Entrada eliminada de Flow.");
      onPublicationSaved?.();
    } catch (error) { setError(error.message); }
    finally { setBusy(""); }
  }

  function discardPublishedWorkspaceDraft(post) {
    const draft = savedDraft || readPublicationDraft();
    if (draft && (draft.postId === post.id || (String(draft.caption || "").trim() === String(post.caption || "").trim() && String(draft.imageUrl || "") === String(post.videoUrl || post.imageUrl || "")))) {
      deletePublicationDraft(); setSavedDraft(null);
    }
  }

  async function confirmPublication(postId) {
    if (!window.confirm('Confirma solo si has abierto la red y comprobado que esta publicación está publicada. Flow la contará como publicada y la incorporará a estadísticas y newsletter. ¿Ya lo has comprobado?')) return;
    const post = posts.find(item => item.id === postId);
    const publicUrl = post?.publicUrl || post?.finalUrl || '';
    setBusy("confirm");
    setError("");
    setMessage("");
    try {
      const result = await api(`/publications/posts/${encodeURIComponent(postId)}/confirm?view=summary`, { method: "POST", body:JSON.stringify({confirmedByUser:true, publicUrl}) });
      setPosts((current) => current.map((post) => post.id === postId ? result.post : post));
      discardPublishedWorkspaceDraft(result.post);
      if (editingPostId === postId || (caption.trim() === String(result.post.caption || "").trim() && imageUrl === String(result.post.videoUrl || result.post.imageUrl || ""))) reset();
      onPublicationSaved?.();
      if (result.learned) {
        setMessage(result.trainingSource === "editorial-brain"
          ? "Publicación confirmada. El cerebro la recibió para aprender."
          : "Publicación confirmada. Guardada en la memoria local.");
      } else {
        // La memoria editorial está parada (19/11/2026): no se avisa de que no aprendió.
        setMessage("Publicación confirmada.");
      }
    } catch (confirmError) {
      setError(confirmError.message);
    } finally {
      setBusy("");
    }
  }

  async function checkDeliveryResult() {
    if (!deliveryResult?.id) return;
    setBusy('delivery-check'); setError('');
    try {
      const { post } = await api(`/publications/posts/${encodeURIComponent(deliveryResult.id)}`);
      setPosts(current => [post, ...current.filter(item => item.id !== post.id)]);
      if (post.publishedAt || isConfirmedPublicationStatus(post.status)) { discardPublishedWorkspaceDraft(post); reset(); }
      setDeliveryResult(post);
      setMessage(publicationResultMessage('publish', post, post.target?.name || selectedTarget.name));
      onPublicationSaved?.();
    } catch (checkError) { setError(`No se pudo actualizar el estado: ${checkError.message}`); }
    finally { setBusy(''); }
  }

  function startNextPublication() {
    const targetId = deliveryResult?.targetId || deliveryResult?.target?.id || selectedTarget.id;
    const manual = manualOf(deliveryResult);
    reset(); setSelectedTargetId(targetId); setManualDestination(manual);
    const emptyTemplate = ensureNewsletterContent('');
    setCaptionState(emptyTemplate.text); setCaptionHtml(emptyTemplate.html);
    setPublisherScreen('editor');
  }

  async function saveWorkspaceDraft() {
    await submit('draft');
  }

  function recoverWorkspaceDraft() {
    const draft = savedDraft || readPublicationDraft();
    if (!draft) return;
    setEditingPostId(draft.postId || "");
    setManualDestination(draft.manualDestination || null); setPublicationContext(draft.publicationContext || {}); setManualPublicUrl(draft.manualPublicUrl || "");
    setSelectedTargetId(draft.targetId || "instagram");
    const prepared=ensureNewsletterContent(String(draft.caption || ""),String(draft.captionHtml || ""));
    setCaption(prepared.text);
    setFeedbackOriginal(String(draft.feedbackOriginal ?? draft.caption ?? "")); setBrainHashtags([]); setFeedbackNote(String(draft.feedbackNote || "")); setFeedbackReceipt(null);
    setCaptionHtml(prepared.html);
    setImageUrl(String(draft.imageUrl || ""));
    setPublicationTitle(draft.publicationTitle || '');
    setPublicationLinkUrl(draft.publicationLinkUrl || "");
    setPublicationScheduledAt(String(draft.publicationScheduledAt || ""));
    setLinkedinMode(draft.linkedinMode || "post");
    setTiktokMode(draft.tiktokMode || "draft");
    setMediaAspect(draft.mediaAspect || "original");
    setMediaFit(draft.mediaFit || "cover");
    setMediaPosition(draft.mediaPosition || { x: 0, y: 0 });
    setBlogArticleDraft((current) => ({ ...current, ...(draft.blogArticleDraft || {}) }));
    setMediaSource(null);
    setPublisherScreen("editor");
    setMessage(`Borrador recuperado${draft.targetName ? ` para ${draft.targetName}` : ""}.`);
    setError("");
  }

  function clearWorkspaceDraft() {
    deletePublicationDraft();
    setSavedDraft(null);
    setMessage("Borrador eliminado.");
    setError("");
  }

  function reset() {
    setDeliveryResult(null);
    deletePublicationDraft(); setSavedDraft(null); clearPublicationPending();
    setPublicationTitle(''); setPreparedInstagramUrl('');
    setManualDestination(null);setPublicationContext({});setManualPublicUrl("");
    setComposeRevision(current => current + 1);
    setComposeStep("content"); setImageEditorOpen(false);
    setFeedbackOriginal(""); setBrainHashtags([]); setFeedbackNote(""); setFeedbackReceipt(null);
    setEditingPostId(""); setPublicationLinkUrl(""); setPublicationScheduledAt("");
    setCaption(""); setCaptionHtml(""); setImageUrl(""); setMediaSource(null);
    setMediaAspect("original"); setMediaFit("contain"); setMediaPosition({ x: 0, y: 0 });
    setMediaLoadFailed(false); setPreflight(null); setLinkedinMode("post"); setTiktokMode("draft");
    setBlogArticleDraft({ slug: "", title: "", category: "Datos", cat_class: "cat-teal", excerpt: "", lede: "", minutes: 5, published: 1 });
    if (generatorDetailsRef.current) generatorDetailsRef.current.open = false;
    if (libraryRef.current) libraryRef.current.open = false;
    setMessage(""); setError(""); setPublicationDirty(false);
    requestAnimationFrame(() => flowStepsRef.current?.scrollIntoView({ block: "start" }));
  }

  function addNewsletterFooter() {
    const next = ensureNewsletterContent(caption, captionHtml);
    setCaption(next.text);
    setCaptionHtml(next.html);
  }

  function openTarget(targetId) {
    const changing = Boolean(selectedTargetId && targetId !== selectedTarget.id);
    const hasContent = Boolean(publicationBodyText(caption) || imageUrl || publicationTitle || blogArticleDraft.title);
    if (changing && hasContent && !window.confirm("¿Reutilizar el contenido abierto para este destino? El texto y el archivo se trasladan sin adaptación automática. Para empezar vacío, cancela y usa «Nueva publicación».")) return;
    if (changing && !hasContent) reset();
    setManualDestination(null); setManualPublicUrl("");
    if (targetId !== selectedTarget.id) setEditingPostId("");
    addNewsletterFooter();
    if (!hasContent) setPublicationDirty(false);
    setSelectedTargetId(targetId);
    setPublisherScreen("editor");
    setComposeStep("content");
    setError("");
    setMessage("");
  }

  async function useLibraryPublication(item) {
    let post = item.raw;
    if (['publishing','robot_publishing','robot_queued'].includes(post.status)) { setError('Esta publicación se está enviando. Espera al resultado antes de abrirla.'); return; }
    if (!post.publishedAt && !isConfirmedPublicationStatus(post.status)) { await resumePublication(post); return; }
    if (publicationDirty && !window.confirm('¿Usar este contenido como una publicación nueva? Sustituye el borrador abierto.')) return;
    if (post.detailAvailable) {
      setBusy('open-publication'); setError('');
      try { post = (await api(`/publications/posts/${encodeURIComponent(post.id)}`)).post; }
      catch (loadError) { setError(`No se pudo abrir la publicación completa: ${loadError.message}`); return; }
      finally { setBusy(''); }
    }
    reset(); setSelectedTargetId(post.target?.id || post.targetId || 'instagram');
    setManualDestination(manualOf(post));setPublicationContext(traceOf(post));
    const prepared=ensureNewsletterContent(String(post.caption || ''),String(post.captionHtml || ''));
    setCaption(prepared.text); setCaptionHtml(prepared.html);
    setFeedbackOriginal(String(post.caption || ''));
    setImageUrl(String(post.videoUrl || post.imageUrl || '')); setPublicationTitle(post.options?.title || '');
    setPublicationLinkUrl(post.options?.linkUrl || post.publicUrl || post.finalUrl || '');
    setLinkedinMode(post.options?.linkedinMode || 'post'); setTiktokMode(post.options?.tiktokMode || 'draft');
    setBlogArticleDraft(current => ({...current,...(post.options?.blogArticleDraft || {}),slug:''}));
    setPublisherScreen('editor'); setMessage('Contenido cargado como pieza nueva. La publicación original se conserva.');
  }

  const isVideoTarget = ["youtube", "tiktok"].includes(selectedTarget.id);
  const deliveryConfirmed = Boolean(deliveryResult?.publishedAt || isConfirmedPublicationStatus(deliveryResult?.status));
  const deliveryTargetName = deliveryResult?.target?.name || deliveryResult?.targetName || selectedTarget.name;
  const blockingCheck = preflight?.checks?.find(check => check.level === 'block');
  const supportsRichCaption = selectedTarget.id === 'blog' || (selectedTarget.id === 'linkedin' && linkedinMode === 'article');
  const selectedChannel = (channelStatus?.channels || []).find((channel) => channel.id === selectedTarget.id);
  const selectedConnectionCheck = preflight?.checks?.find(check => check.id === selectedTarget.id);
  const targetPending = ["pending", "attention"].includes(selectedChannel?.level || "") && ["pinterest", "instagram"].includes(selectedTarget.id) && selectedConnectionCheck?.level !== 'ok';
  const preflightChecking = !preflight || preflight.level === 'checking';
  const preflightBlocked = preflightChecking || preflight?.level === 'block' || preflight?.checks?.some((check) => check.level === "block");
  const blockField=/title/.test(blockingCheck?.id||'')?'title':/^(?:caption|newsletter-)/.test(blockingCheck?.id||'')?'text':/^(?:media|image|video)$/.test(blockingCheck?.id||'')?'media':'checks';
  function focusPublicationBlock(){
    if(blockField==='checks'){preflightRef.current?.scrollIntoView({block:'center'});preflightRef.current?.focus({preventScroll:true});return;}
    void changeComposeStep(blockField==='media'?'media':'content');
    requestAnimationFrame(()=>{
      if(blockField==='title')document.querySelector('.publication-title-field input')?.focus();
      else if(blockField==='text')[...document.querySelectorAll('.publication-editor-layout textarea.instagram-caption, .publication-editor-layout [contenteditable="true"]')].find(element=>element.offsetParent!==null)?.focus();
      else document.querySelector('.publication-media-actions')?.scrollIntoView({block:'center'});
    });
  }
  const previewMediaFit = "contain";
  const publishButtonLabel = (() => {
    if (selectedTarget.unavailable) return "DESTINO NO DISPONIBLE";
    if (!selectedTarget.webhookPath) return "CONFIGURA ENTREGA";
    if (targetPending) return selectedTarget.id === "instagram" ? "REVISAR PUBLICADOR DE INSTAGRAM" : "PENDIENTE CONFIG";
    if (selectedTarget.id === "tiktok" && tiktokMode === "draft") return "PREPARAR PARA REVISAR";
    if (selectedTarget.id === "tiktok" && tiktokMode === "publish") return "INTENTAR PUBLICAR";
    if (selectedTarget.id === "youtube") return "PUBLICAR EN YOUTUBE";
    if (selectedTarget.id === "pinterest") return "PUBLICAR EN PINTEREST";
    if (selectedTarget.id === "linkedin" && linkedinMode === "article") return "PUBLICAR ARTÍCULO";
    if (selectedTarget.id === "linkedin") return "PUBLICAR EN LINKEDIN";
    if (selectedTarget.id === "instagram") return "PUBLICAR EN INSTAGRAM";
    if (selectedTarget.id === "blog") return "PUBLICAR EN BLOG";
    return `ENVIAR A ${selectedTarget.name.toUpperCase()}`;
  })();
  const disabled = !caption.trim() || Boolean(busy) || Boolean(selectedTarget.unavailable);
  const publishContentMissing = !publicationBodyText(caption);
  const newsletterValidation = validatePublicationNewsletter(caption,captionHtml,{...selectedTarget,options:{linkedinMode,title:publicationTitle}});
  const newsletterStructureReady = newsletterValidation.checks.filter(check=>['newsletter-invitation','newsletter-section','newsletter-url'].includes(check.id)).every(check=>check.level==='ok');
  const newsletterPanel = <details className="publication-draft-panel"><summary>Newsletter · invitación y cierre obligatorios{newsletterStructureReady?' incluidos':''}</summary><p>La política actual los exige en todas las publicaciones. Se completan en el editor antes de revisar; no se añade texto al enviar.</p><p><a href={NEWSLETTER_SIGNUP_URL} target="_blank" rel="noreferrer">Dirección real de suscripción ↗</a></p>{!newsletterValidation.ok&&<p>{newsletterValidation.checks.find(check=>check.level==='block')?.detail}</p>}<button type="button" onClick={addNewsletterFooter} disabled={Boolean(busy)||newsletterStructureReady}>{newsletterStructureReady?'Invitación y cierre incluidos':'Completar invitación y cierre'}</button></details>;
  const finalPublishAction = (
                  <Button
                    type="button"
                    kind="primary"
                    disabled={disabled || mediaBusy || imageBusy || publishContentMissing || !newsletterValidation.ok || !selectedTarget.webhookPath || targetPending || preflightBlocked}
                    onClick={event => (selectedTarget.id === "blog" && blogArticleDraft.slug ? saveBlogArticleEdit(event) : submit("publish",{event}))}
                  >
                    {busy === "publish" || busy === "blog-save"
                      ? (selectedTarget.id === "tiktok" && tiktokMode === "draft" ? "PREPARANDO..." : "PUBLICANDO...")
                      : preflightChecking ? 'COMPROBANDO ENTREGA…' : selectedTarget.id === "blog" && blogArticleDraft.slug ? "ACTUALIZAR BLOG" : publishButtonLabel}
                  </Button>
  );
  const brainTools = (<section className="publication-brain-tools" aria-label="Hashtags y feedback de Cerebro">
                  <div><h4>Hashtags de Cerebro</h4><button type="button" disabled={Boolean(busy)||!caption.trim()} onClick={requestBrainHashtags}>{busy==="brain-hashtags"?"Consultando Cerebro…":"Pedir hashtags a Cerebro"}</button></div>
                  {brainHashtags.length>0&&<><p>{brainHashtags.join(" ")}</p><button type="button" disabled={Boolean(busy)} onClick={addBrainHashtags}>Añadir hashtags al texto</button></>}
                  <details><summary>Feedback · mis correcciones</summary>
                    <p>Al guardar, programar o publicar se envían a Cerebro las diferencias respecto a la versión original. Puedes analizarlas ahora con este botón y revisar el resultado en Mi voz.</p>
                    {!feedbackOriginal.trim() && <p>Esta pieza aún no tiene una versión anterior. Guarda un primer borrador o usa un texto generado para poder comparar tus correcciones.</p>}
                    <label>Contexto de la corrección (opcional)<textarea rows={2} maxLength={2000} value={feedbackNote} onChange={event=>{setFeedbackNote(event.target.value);setPublicationDirty(true);}} placeholder="Explica el motivo de tus cambios" /></label>
                    <button type="button" disabled={Boolean(busy)||!feedbackOriginal.trim()||!caption.trim()||caption.trim()===feedbackOriginal.trim()} onClick={teachEditorCorrection}>{busy==="brain-feedback"?"Analizando en Cerebro…":feedbackReceipt?.status==="failed"?"Reintentar análisis":"Enviar correcciones a Cerebro"}</button>
                    {feedbackReceipt && <p role="status">{correctionReceiptMessage(feedbackReceipt)}</p>}
                  </details>
                </section>);
  const workspaceDraftPanel = (
    <div className="linkedin-article-adapter publication-draft-panel">
      <header>
        <strong>Borrador actual</strong>
        <span>{savedDraft ? 'Recuperación local disponible' : 'Sin recuperación local'}</span>
      </header>
      <p>
        {savedDraft
          ? `${savedDraft.targetName || "Publicaciones"} · ${savedDraft.updatedAt ? new Date(savedDraft.updatedAt).toLocaleString("es-ES") : "sin fecha"}`
          : "Los cambios sin guardar se recuperan en este navegador. Guardar borrador crea una pieza en Flow, visible en la biblioteca."}
      </p>
      {savedDraft?.caption ? <p className="draft-snippet">{savedDraft.caption}</p> : null}
      <div className="history-row-actions">
        <button type="button" onClick={saveWorkspaceDraft} disabled={!caption.trim() && !imageUrl}>Guardar actual</button>
        <button type="button" onClick={recoverWorkspaceDraft} disabled={!savedDraft}>Recuperar</button>
        <button type="button" className="danger" onClick={clearWorkspaceDraft} disabled={!savedDraft}>Borrar</button>
      </div>
    </div>
  );

  return (
    <main className="instagram-workspace" onChangeCapture={() => { if (publisherScreen === "editor") setPublicationDirty(true); }} onInputCapture={() => { if (publisherScreen === "editor") setPublicationDirty(true); }}>
      <section className="instagram-shell">
        <header ref={publisherScreen === 'editor' ? flowStepsRef : undefined} className={`instagram-header${publisherScreen === 'editor' ? ' publication-editor-header' : ''}`}>
          <div>
            <div className="eyebrow">PUBLICACIONES</div>
            <h2>{publisherScreen === 'editor' ? `Preparar para ${selectedTarget.name}` : 'Publicaciones'}</h2>
            {publisherScreen !== 'editor' && <p>Elige un destino, prepara el contenido y revisa lo que vas a publicar.</p>}
          </div>
          {publisherScreen === "editor" && (
            <div className="publication-editor-header-actions"><button type="button" className="button" disabled={Boolean(busy)||mediaBusy||imageBusy} onClick={() => setPublisherScreen('hub')}>← Destinos</button><button type="button" className="button" disabled={Boolean(busy)||mediaBusy||imageBusy} onClick={() => { if (!publicationDirty || window.confirm('¿Empezar una publicación nueva y descartar el contenido del editor?')) reset(); }}>Nueva publicación</button></div>
          )}
        </header>

        {publisherScreen !== 'editor' && publisherScreen !== 'result' && <>{message && <p role="status" className="notice success">{message}</p>}{error && <p role="alert" className="notice error">{error}</p>}</>}
        {Object.entries(publicationLoadErrors).filter(([,detail]) => detail).map(([resource, detail]) => <p key={resource} role="alert" className="notice error">No se pudo cargar {resource === 'posts' ? 'el historial' : resource === 'targets' ? 'los destinos' : 'el estado de las conexiones'}: {detail} <button type="button" className="button" disabled={publicationLoading[resource]} onClick={() => loadPublicationResource(resource)}>Reintentar</button></p>)}

        {savedDraft && (publisherScreen === "hub" || (publisherScreen === "editor" && !caption.trim() && !imageUrl)) && <details className="publication-recovery"><summary>Continuar el borrador anterior · {savedDraft.targetName || 'Publicaciones'}</summary>{workspaceDraftPanel}</details>}

        {publisherScreen === "hub" ? (
          <section className="panel publication-hub">
            {publicationLoading.targets && <p role="status">Cargando destinos…</p>}
            <div className="panel-heading">
              <div><span className="section-mark blue" />PANTALLAS DE PUBLICACIÓN</div>
              <Button type="button" onClick={() => setTargetEditorOpen((current) => !current)}>
                {targetEditorOpen ? "CERRAR" : "NUEVO DESTINO"}
              </Button>
            </div>
            {targetEditorOpen && (
              <form className="publication-target-form" onSubmit={createTarget}>
                <label>
                  Sitio
                  <input
                    value={targetDraft.name}
                    onChange={(event) => setTargetDraft((current) => ({ ...current, name: event.target.value }))}
                    placeholder="LinkedIn, Blog, Pinterest..."
                  />
                </label>
                <label>
                  Usuario / cuenta
                  <input
                    value={targetDraft.handle}
                    onChange={(event) => setTargetDraft((current) => ({ ...current, handle: event.target.value }))}
                    placeholder="@cuenta o URL"
                  />
                </label>
                <label>
                  Entrega
                  <input
                    value={targetDraft.webhookPath}
                    onChange={(event) => setTargetDraft((current) => ({ ...current, webhookPath: event.target.value }))}
                    placeholder="Ruta de entrega"
                  />
                </label>
                <label>
                  Color
                  <select
                    value={targetDraft.color}
                    onChange={(event) => setTargetDraft((current) => ({ ...current, color: event.target.value }))}
                  >
                    {PUBLICATION_TARGET_COLORS.map((color) => <option key={color} value={color}>{color}</option>)}
                  </select>
                </label>
                <Button kind="primary" disabled={busy === "target" || !targetDraft.name.trim()}>
                  {busy === "target" ? "CREANDO..." : `CREAR ${publicationIcon(targetDraft.name)}`}
                </Button>
              </form>
            )}
            <div className="publication-workspace-entry"><div><h3>Borradores y publicaciones</h3><p>Busca lo que ya tienes, retoma un borrador o reutiliza contenido publicado.</p></div><button type="button" className="button primary" onClick={() => setPublisherScreen('library')}>Abrir biblioteca</button></div>
            <div className="publication-hub-grid">
              <button type="button" onClick={() => setPublisherScreen("newsletter")}>
                <i className="publication-platform-icon" style={{ background: "#a88135" }}>N</i>
                <strong>Newsletter</strong>
                <span>Prepara el correo, revisa la vista previa y envía a tus suscriptores con Brevo.</span>
                <b>ABRIR</b>
              </button>
              <button type="button" onClick={() => setPublisherScreen("forums")} className="publication-forums-entry">
                <i className="publication-platform-icon" style={{ background: "#4a9e7a" }}>{PUBLICATION_PLATFORM_ICONS.forums}</i>
                <strong>Foros</strong>
                <span>Gestiona Hacker, Soroa y el resto de bandejas de reputación.</span>
                <b>ABRIR</b>
              </button>
              {targets.map((target) => (
                <button key={target.id} type="button" onClick={() => openTarget(target.id)} className={(channelStatus?.channels || []).find((channel) => channel.id === target.id)?.level === "pending" ? "pending" : ""}>
                  <i className="publication-platform-icon" style={{ background: target.color }}>{platformIcon(target)}</i>
                  <strong>{target.name}</strong>
                  <span>
                    {target.id === "youtube"
                      ? "Prepara un vídeo y publícalo en tu canal."
                      : target.id === "instagram"
                        ? ((channelStatus?.channels||[]).find(c=>c.id===target.id)?.level==='attention'?"El publicador necesita atención.":"Prepara una imagen, revisa el resultado y publica con tu sesión.")
                        : target.id === "tiktok"
                          ? "Prepara el vídeo para revisarlo en TikTok."
                        : target.id === "pinterest"
                          ? "Prepara una imagen, un título y su descripción."
                      : target.webhookPath ? "Prepara el contenido y revisa cómo quedará antes de publicar." : "Configura la entrega para activar publicaciones."}
                  </span>
                  <b>{(channelStatus?.channels || []).find((channel) => channel.id === target.id)?.level === "pending" ? "PENDIENTE" : target.webhookPath ? "ABRIR" : "CONFIGURAR"}</b>
                </button>
              ))}
            </div>
          </section>
        ) : publisherScreen === "library" ? (
          <section className="panel publication-library-screen"><button type="button" className="button" onClick={() => setPublisherScreen('hub')}>← Destinos de publicación</button>
            {publicationLoading.posts && <p role="status">Cargando historial…</p>}
            <ContentLibrary posts={posts} busy={Boolean(busy)} onUse={useLibraryPublication} onUseLabel="Abrir en el editor" renderActions={item => <div className="history-row-actions"><button type="button" disabled={Boolean(busy)} onClick={() => removePublication(item.raw)}>Eliminar de Flow</button>{isPublicationAwaitingConfirmation(item.raw.status) && <button type="button" disabled={Boolean(busy)} onClick={() => confirmPublication(item.raw.id)}>Confirmar publicación manual</button>}</div>} />
          </section>
        ) : publisherScreen === 'result' && deliveryResult ? (
          <section ref={flowStepsRef} className="panel publication-delivery-result" aria-labelledby="publication-delivery-title">
            <span className="eyebrow">{deliveryConfirmed ? 'PUBLICACIÓN CONFIRMADA' : 'ENTREGA PENDIENTE DE CONFIRMAR'}</span>
            <h3 id="publication-delivery-title">{deliveryConfirmed ? deliveryResult.targetId === 'youtube' || deliveryResult.target?.id === 'youtube' ? 'Subido a ' : 'Publicado en ' : 'Enviado a '}{deliveryTargetName}</h3>
            <p role="status">{message}</p>
            {error && <p role="alert" className="notice error">{error}</p>}
            {deliveryConfirmed && (deliveryResult.publicUrl || deliveryResult.finalUrl) && <a className="button primary" href={deliveryResult.publicUrl || deliveryResult.finalUrl} target="_blank" rel="noreferrer">Ver publicación ↗</a>}
            <p>{deliveryConfirmed ? 'La entrega queda guardada en el historial. El editor está limpio para la siguiente.' : 'La solicitud está guardada en el historial. No se volverá a enviar al comprobar el estado. Flow aún no tiene confirmación de publicación.'}</p>
            <div className="publication-result-actions">{!deliveryConfirmed && <button type="button" className="button primary" disabled={Boolean(busy)} onClick={checkDeliveryResult}>{busy === 'delivery-check' ? 'Consultando estado…' : 'Comprobar estado'}</button>}<button type="button" className="button" disabled={Boolean(busy)} onClick={startNextPublication}>Nueva publicación en {deliveryTargetName}</button><button type="button" className="button" disabled={Boolean(busy)} onClick={() => { setMessage(''); setError(''); setPublisherScreen('library'); }}>Ver historial</button><button type="button" className="button" disabled={Boolean(busy)} onClick={() => { setMessage(''); setError(''); setPublisherScreen('hub'); }}>Elegir otro destino</button></div>
          </section>
        ) : publisherScreen === "newsletter" ? (
          <section className="stats-shell est">
            <div><Button type="button" onClick={() => setPublisherScreen("hub")}>← Destinos de publicación</Button></div>
            <Newsletter key={newsletterOpportunityId||"newsletter"} api={api} initialBrief={newsletterBrief} initialOpportunityId={newsletterOpportunityId} />
          </section>
        ) : publisherScreen === "forums" ? (
          <section><button type="button" className="button" onClick={() => setPublisherScreen("hub")}>← Destinos de publicación</button><ForumHub
            initialWorkflowId={initialForumWorkflowId}
            initialNoticeId={initialForumNoticeId}
            initialPublicationMode={initialForumPublicationMode}
          /></section>
        ) : manualDestination ? (
          <section className="panel publication-manual-editor">
            <div className="instagram-phone-head"><button type="button" className="button" onClick={()=>setPublisherScreen('hub')}>← Destinos</button><h3>Revisar para {selectedTarget.name}</h3></div>
            <p>Entrega manual. Revisa y corrige aquí, copia el texto y abre la comunidad. Cuando lo hayas publicado, registra su enlace real.</p>
            {message&&<p role="status" className="notice success">{message}</p>}{error&&<p role="alert" className="notice error">{error}</p>}
            {publicationContext.contextUrl&&<p><a href={publicationContext.contextUrl} target="_blank" rel="noreferrer">Ver conversación original ↗</a></p>}
            {manualDestination.rulesUrl&&<p><a href={manualDestination.rulesUrl} target="_blank" rel="noreferrer">Consultar normas del sitio ↗</a></p>}
            <label>Texto para revisar<textarea aria-label="Texto para la comunidad" className="publication-text-document" rows={12} value={caption} onChange={event=>setCaption(event.target.value)} /></label>
            {newsletterPanel}
            <p>Comprueba las normas antes de compartir. Si prohíben promoción o enlaces de suscripción, esta política es incompatible con ese destino; no se habilita un envío automático.</p>
            {imageUrl&&<p><a href={imageUrl} target="_blank" rel="noreferrer">Abrir archivo de acompañamiento</a></p>}
            {brainTools}
            <EditorialReview key={composeRevision+':'+editingPostId} api={api} payload={editorialReviewPayload} disabled={Boolean(busy)} onAction={clearEditorialFeedback}/>
            <div className="vis-acciones"><button type="button" className="button" disabled={Boolean(busy)||!caption.trim()} onClick={saveWorkspaceDraft}>Guardar borrador</button><button type="button" className="button" disabled={!caption.trim()||!newsletterValidation.ok} onClick={()=>copyPostCaption({caption})}>Copiar texto</button>{manualDestination.communityUrl&&<a className="button" href={manualDestination.communityUrl} target="_blank" rel="noreferrer">Abrir comunidad para revisar ↗</a>}</div>
            <label>Enlace de lo que ya publiqué<input type="url" value={manualPublicUrl} onChange={event=>setManualPublicUrl(event.target.value)} placeholder="https://…" /></label>
            <div className="vis-acciones"><button type="button" className="button primary" disabled={Boolean(busy)||!caption.trim()||!/^https?:\/\//i.test(manualPublicUrl)} onClick={registerManualPublication}>{busy==='manual-register'?'Registrando…':'Registrar publicación manual'}</button><button type="button" className="button" disabled={Boolean(busy)} onClick={()=>{if(!publicationDirty||window.confirm('¿Empezar una publicación nueva y descartar el contenido del editor?'))reset();}}>Nueva publicación</button></div>
          </section>
        ) : (
          <div className="publication-editor-layout publication-flow" data-step={composeStep}>
            {selectedTarget.unavailable && <p role="alert" className="publication-flow-feedback notice error">El destino original «{selectedTarget.id}» ya no está configurado. El contenido se conserva en el editor. Vuelve a Destinos y elige dónde continuar.</p>}
            <nav className="publication-flow-steps" aria-label="Pasos de la publicación">{[['content','1 · Contenido'],['media',isVideoTarget?'2 · Vídeo':['linkedin','blog'].includes(selectedTarget.id)?'2 · Imagen (opcional)':'2 · Imagen'],['review','3 · Revisar y publicar']].map(([id,label])=><button type="button" key={id} aria-current={composeStep===id?'step':undefined} disabled={Boolean(busy)||mediaBusy||imageBusy} onClick={()=>changeComposeStep(id)}>{label}</button>)}</nav>
            {message&&<div className="publication-flow-feedback notice success" role="status">{message}</div>}{error&&<div className="publication-flow-feedback notice error" role="alert">{error}</div>}
            <section className="publication-editor-generator" hidden={composeStep!=="content"}><details ref={generatorDetailsRef}><summary>Cerebro · generar o revisar texto</summary>
              <Generator
                key={composeRevision}
                embedded
                targetFormat={selectedTarget.name}
                targetId={selectedTarget.id}
                seedText={caption}
                onUseText={(value) => {
                  const nextText = typeof value === "object" && value !== null ? value.text : value;
                  const nextHtml = typeof value === "object" && value !== null ? value.html : "";
                  const formatted = ensureNewsletterContent(String(nextText || ""),nextHtml);
                  setCaption(formatted.text);
                  const original = typeof value === "object" && value !== null ? String(value.original ?? nextText ?? "") : String(nextText || "");
                  setFeedbackOriginal(original); setFeedbackNote(""); setFeedbackReceipt(null);
                  setBrainHashtags(captionHashtags(formatted.text));
                  setCaptionHtml(sanitizeCaptionHtml(formatted.html || generatedTextToCaptionHtml(formatted.text)));
                  setMessage(`Texto aplicado al editor de ${selectedTarget.name}. Puedes revisarlo aquí.`);
                  if(generatorDetailsRef.current)generatorDetailsRef.current.open=false;
                  setError("");
                }}
              />
            </details></section>

            <div className="instagram-layout">
              <section className="instagram-phone panel">
                <div className="instagram-phone-head">
                  <strong>{targetPending ? `${selectedTarget.name} pendiente` : `Publicar en ${selectedTarget.name}`}</strong>
                </div>
                {targetPending && (
                  <div className="publication-target-warning">
                    {selectedChannel?.detail || "Este destino necesita credenciales antes de publicar."}
                  </div>
                )}
                <div className="publication-flow-media" hidden={composeStep!=="media"}>
                <h3>{isVideoTarget?'Vídeo de la publicación':'Imagen de la publicación'}</h3><p>{isVideoTarget?'Selecciona un MP4, WebM o MOV.':'Selecciona una imagen JPG, PNG o WebP.'} Este archivo acompaña al texto. El material del generador solo se utiliza como referencia.</p>
                <input
                  id="publication-media-input"
                  ref={mediaInputRef}
                  className="publication-file-input"
                  type="file"
                  accept={isVideoTarget ? "video/mp4,video/webm,video/quicktime" : "image/jpeg,image/png,image/webp"}
                  onChange={uploadMedia}
                />
                {imageUrl ? (
                  <div
                    className={`instagram-preview has-media ${!isVideoTarget ? "draggable" : ""} aspect-${mediaAspect}`}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={dropPublicationMedia}
                  >
                    {isVideoTarget ? (
                    <video src={imageUrl} controls muted playsInline style={{ objectFit: mediaFit }} />
                    ) : mediaLoadFailed ? (
                    <div className="instagram-drop-content media-fallback">
                      <span className="publication-media-icon">IMG</span>
                      <strong>No se pudo cargar la imagen</strong>
                      <em>{imageUrl}</em>
                    </div>
                    ) : (
                    <img
                      src={imageUrl}
                      alt={`Vista previa de ${selectedTarget.name}`}
                      draggable={false}
                      onError={() => setMediaLoadFailed(true)}
                      onLoad={() => setMediaLoadFailed(false)}
                      style={{
                        objectFit: previewMediaFit,
                        transform: "none",
                      }}
                    />
                    )}
                  </div>
                ) : (
                  <div
                    className={`instagram-preview empty-dropzone aspect-${mediaAspect}`}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={dropPublicationMedia}
                  >
                    <div className="instagram-drop-content">
                      <span className="publication-media-icon">{isVideoTarget ? "VID" : "IMG"}</span>
                      <strong>{isVideoTarget ? "Arrastra el vídeo aquí" : "Arrastra las fotos aquí"}</strong>
                      <p>O usa los botones de debajo.</p>
                    </div>
                  </div>
                )}
                <div className="publication-media-actions">
                  {publicationMediaActions({ failed: mediaLoadFailed })}
                </div>
                {imageUrl&&!isVideoTarget&&<div className="publication-image-edit-actions"><button type="button" disabled={mediaBusy} onClick={()=>{setImageEditorOpen(true);if(libraryRef.current)libraryRef.current.open=false;}}>Editar imagen</button><button type="button" onClick={()=>{setImageUrl('');setMediaSource(null);}}>Quitar imagen</button></div>}
                {imageEditorOpen&&imageUrl&&!isVideoTarget&&<PublicationImageEditor imageUrl={imageUrl} original={mediaSource?.dataUrl} api={api} busy={mediaBusy} onApply={applyEditedImage} onClose={()=>setImageEditorOpen(false)}/>}
                {!isVideoTarget&&<details className="publication-analysis-details"><summary>Detalles del análisis visual</summary><VisualAnalysisPanel analysis={visualAnalysis} busy={visualBusy} title="Análisis visual"/></details>}
                <details ref={libraryRef} className="publication-library">
                  <summary>{isVideoTarget?'Elegir otro vídeo de la biblioteca':'Elegir otra imagen de la biblioteca'}</summary>
                  {libraryItems.length ? (
                    <div className="publication-library-list">
                      {libraryItems.slice(0, libraryLimit).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className={imageUrl === item.url ? "active" : ""}
                          onClick={() => {
                            setImageUrl(item.url);
                            if(libraryRef.current)libraryRef.current.open=false;
                            setMediaSource(null);
                            setMediaLoadFailed(false);
                          }}
                        >
                          {item.kind === "image"
                            ? <img src={item.url} alt={item.name} />
                            : <span>{item.name}</span>}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p>Sin archivos en la biblioteca de este destino.</p>
                  )}
                  {libraryItems.length > libraryLimit && <button type="button" className="button" onClick={() => setLibraryLimit(current => current + 12)}>Ver más archivos ({libraryItems.length - libraryLimit} restantes)</button>}
                </details>
                </div>
                <div className="publication-flow-text" hidden={composeStep!=="content"}>
                <h3>Contenido para {selectedTarget.name}</h3><p>Escribe o pega el texto final. Si usas la ayuda de redacción, pulsa «Usar» para traer la variante a este editor.</p>
                {selectedTarget.id === "linkedin" && (
                  <div className="linkedin-publisher-tools">
                    <div className="publication-mode-toggle">
                      <span>LinkedIn</span>
                      <button
                        type="button"
                        className={linkedinMode === "post" ? "active" : ""}
                        aria-pressed={linkedinMode === "post"}
                        onClick={() => { setLinkedinMode("post"); setPublicationDirty(true); }}
                      >
                        Crear publicación
                      </button>
                      <button
                        type="button"
                        className={linkedinMode === "article" ? "active" : ""}
                        aria-pressed={linkedinMode === "article"}
                        onClick={() => { const html=sanitizeCaptionHtml(captionHtml||generatedTextToCaptionHtml(caption)); const current=publicationEditorContent(caption,html,{id:'linkedin',options:{linkedinMode:'article'}}); setCaption(current.text); setCaptionHtml(current.html); setLinkedinMode("article"); setPreflight(null); setPublicationDirty(true); }}
                      >
                        Escribir artículo
                      </button>
                    </div>
                  </div>
                )}
                {selectedTarget.id === "tiktok" && (
                  <div className="publication-mode-toggle">
                    <span>TikTok</span>
                    <button
                      type="button"
                      className={tiktokMode === "draft" ? "active" : ""}
                      aria-pressed={tiktokMode === "draft"}
                      onClick={() => { setTiktokMode("draft"); setPublicationDirty(true); }}
                    >
                      Dejar listo
                    </button>
                    <button
                      type="button"
                      className={tiktokMode === "publish" ? "active" : ""}
                      aria-pressed={tiktokMode === "publish"}
                      onClick={() => { setTiktokMode("publish"); setPublicationDirty(true); }}
                    >
                      Intentar publicar
                    </button>
                    <p>Modo recomendado: deja el vídeo en la pantalla de subida para revisarlo en la app.</p>
                  </div>
                )}
                {selectedTarget.id === "blog" && (
                  <div className="blog-article-editor">
                    <div className="blog-article-fields">
                      <label>
                        Título
                        <input
                          value={blogArticleDraft.title}
                          onChange={(event) => updateBlogArticleDraft("title", event.target.value)}
                          placeholder="Título del artículo"
                        />
                      </label>
                      <label>
                        Categoría
                        <input
                          value={blogArticleDraft.category}
                          onChange={(event) => updateBlogArticleDraft("category", event.target.value)}
                          placeholder="Automatización"
                        />
                      </label>
                      <label>
                        Resumen tarjeta
                        <textarea
                          value={blogArticleDraft.excerpt}
                          onChange={(event) => updateBlogArticleDraft("excerpt", event.target.value)}
                          placeholder="Texto corto para la tarjeta del blog"
                          rows={3}
                        />
                      </label>
                      <label>
                        Entradilla
                        <textarea
                          value={blogArticleDraft.lede}
                          onChange={(event) => updateBlogArticleDraft("lede", event.target.value)}
                          placeholder="Primer párrafo visible dentro del artículo"
                          rows={3}
                        />
                      </label>
                    </div>
                    <div className="blog-article-list">
                      <header>
                        <strong>Artículos del blog</strong>
                        <button type="button" onClick={loadBlogArticles} disabled={busy === "blog-refresh"}>Actualizar</button>
                      </header>
                      {blogArticles.length ? blogArticles.map((article) => (
                        <article key={article.slug} className={blogArticleDraft.slug === article.slug ? "editing" : ""}>
                          <div>
                            <strong>{article.title}</strong>
                            <span>{article.category} · {article.created_at ? new Date(article.created_at).toLocaleDateString("es-ES") : "sin fecha"}</span>
                          </div>
                          <a href={`https://aeternal-flow.es/blog.php?post=${encodeURIComponent(article.slug)}`} target="_blank" rel="noreferrer">Abrir</a>
                          <button type="button" onClick={() => editBlogArticle(article)} disabled={Boolean(busy)}>Editar</button>
                        </article>
                      )) : (
                        <p>Sin artículos cargados.</p>
                      )}
                    </div>
                  </div>
                )}
                {selectedTarget.id === "pinterest" && <label>Enlace de destino del pin<input type="url" value={publicationLinkUrl} onChange={e => setPublicationLinkUrl(e.target.value)} placeholder="https://…" /></label>}
                {['pinterest','youtube'].includes(selectedTarget.id) && <label className="publication-title-field">{selectedTarget.id === 'pinterest' ? 'Título del pin' : 'Título del vídeo'}<input value={publicationTitle} maxLength={100} onChange={event => setPublicationTitle(event.target.value)} placeholder="Título que aparecerá en el destino" /></label>}
                {publishContentMissing&&<p>Escribe tu publicación antes de la invitación. El cierre ya está preparado y no cuenta como contenido propio.</p>}
                {!supportsRichCaption ? <div className="caption-editor"><p>{selectedTarget.name} recibe texto, saltos de línea, emojis y hashtags. Los colores y tamaños no se envían.</p><textarea aria-label={['pinterest','youtube'].includes(selectedTarget.id) ? 'Descripción de la publicación' : 'Texto de la publicación'} className="instagram-caption publication-text-document" value={caption} maxLength={selectedTarget.id === 'instagram' ? 2200 : undefined} rows={7} placeholder={`Escribe el texto para ${selectedTarget.name}…`} onChange={event => { setCaption(event.target.value); setCaptionHtml(""); }} /></div> : (
                <FormattedTextarea
                  className="instagram-caption publication-text-document"
                  compact
                  allowInlineImages={selectedTarget.id==='blog'||(selectedTarget.id==='linkedin'&&linkedinMode==='article')}
                  value={caption}
                  html={captionHtml}
                  rows={7}
                  placeholder={`Escribe el contenido para ${selectedTarget.name}...`}
                  onChange={setCaption}
                  onHtmlChange={setCaptionHtml}
                />
                )}
                {newsletterPanel}
                {brainTools}
                <div className="instagram-caption-meta">
                  <button type="button" onClick={() => {
                    setCaption((current) => `${current}${current ? " " : ""}✨`);
                    setCaptionHtml("");
                  }}>
                    :)
                  </button>
                  <span>{formatLimit(caption.length)} caracteres</span>
                </div>
                </div>
              </section>

              <section className="instagram-controls" hidden={composeStep!=="review"}>
                <section className="panel publication-final-preview"><h3>Revisión final · {selectedTarget.name}</h3>{selectedTarget.id === "instagram" && <p>Al pulsar Publicar se abre Instagram en el Mac publicador. Si te pide iniciar sesión, entra allí: el envío continúa automáticamente cuando estés dentro.</p>}
                  {preflight?.preview?.title && <h4>{preflight.preview.title}</h4>}
                  {preflight?.preview?.kind==='blog' && <><p><strong>Resumen de la tarjeta:</strong> {preflight.preview.excerpt}</p><p><strong>Entradilla:</strong> {preflight.preview.lede}</p></>}
                  {imageUrl&&preflight?.preview?.kind!=='blog'&&(isVideoTarget?<video src={imageUrl} controls/>:<img src={imageUrl} alt="Imagen final de la publicación"/>)}
                  {publicationTitle && !preflight?.preview?.title && ['pinterest','youtube'].includes(selectedTarget.id) && <h4>{publicationTitle}</h4>}
                  {(preflight?.preview?.linkUrl||publicationLinkUrl) && selectedTarget.id === 'pinterest' && <p>Enlace de destino: <a href={preflight?.preview?.linkUrl||publicationLinkUrl} target="_blank" rel="noreferrer">{preflight?.preview?.linkUrl||publicationLinkUrl}</a></p>}
                  {preflight?.preview ? <div className="publication-final-caption publication-text-document" dangerouslySetInnerHTML={{__html:sanitizeCaptionHtml(preflight.preview.bodyHtml || generatedTextToCaptionHtml(preflight.preview.text || 'Falta el texto de la publicación.'))}}/> : !supportsRichCaption ? <div className="publication-final-caption publication-text-document" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{caption || "Falta el texto de la publicación."}</div> : <div className="publication-final-caption publication-text-document" dangerouslySetInnerHTML={{ __html: sanitizeCaptionHtml(captionHtml || generatedTextToCaptionHtml(caption || 'Falta el texto de la publicación.')) }} />}
                  {publishContentMissing && <p role="alert">Falta contenido: el cierre de newsletter es solo la plantilla.</p>}
                  <button type="button" onClick={()=>changeComposeStep('content')}>Editar texto</button><button type="button" onClick={()=>changeComposeStep('media')}>{isVideoTarget?'Cambiar vídeo':'Editar imagen'}</button></section>


                {preflightChecking && <p className="notice publication-checking" role="status">Comprobando texto, archivo y conexión de entrega…</p>}
                {preflight?.checks?.length ? (
                  <div ref={preflightRef} tabIndex={-1} className={`panel publication-preflight ${preflight.level || "ok"}`}>
                    <div className="panel-heading compact">
                      <div><span className="section-mark green" />Diagnóstico antes de publicar</div>
                      <span>{preflight.level === "block" ? "BLOQUEADO" : preflight.level === "warn" ? "REVISAR" : "OK"}</span>
                    </div>
                    <div className="preflight-grid">
                      {preflight.checks.map((check) => (
                        <article key={check.id} className={check.level}>
                          <strong>{check.label}</strong>
                          {check.detail ? <p>{check.detail}</p> : null}
                          {check.action?.href ? <a className="publication-upload-action" href={check.action.href}>{check.action.label}</a> : null}
                          {check.id === "youtube" && check.level === "block" && (
                            <a href="/oauth/youtube/start" target="_blank" rel="noreferrer">Autorizar YouTube ↗</a>
                          )}
                        </article>
                      ))}
                    </div>
                    <button type="button" className="button" disabled={Boolean(busy)} onClick={() => { setPreflightRevision(current => current + 1); void loadPublicationResource('channels'); }}>Volver a comprobar</button>
                  </div>
                ) : null}

                <EditorialReview key={composeRevision+':'+editingPostId} api={api} payload={editorialReviewPayload} active={composeStep==='review'} disabled={Boolean(busy)||mediaBusy||imageBusy} onAction={clearEditorialFeedback}/>
                <div className="instagram-actions panel">
                  <details className="publication-schedule-options"><summary>Programar para otra fecha</summary>
                  <label className="publication-schedule-field">
                    Programar
                    <input
                      type="datetime-local"
                      value={publicationScheduledAt}
                      onChange={(event) => setPublicationScheduledAt(event.target.value)}
                    />
                  </label>
                  {selectedTarget.id === "blog" && blogArticleDraft.slug ? (
                    <Button type="button" kind="primary" disabled={Boolean(busy) || !blogArticleDraft.title.trim() || !caption.trim()} onClick={saveBlogArticleEdit}>
                      {busy === "blog-save" ? "GUARDANDO..." : "GUARDAR CAMBIOS BLOG"}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    disabled={disabled || publishContentMissing || !selectedTarget.webhookPath || targetPending || preflightBlocked || !publicationScheduledAt || busy === "schedule"}
                    onClick={() => submit("schedule")}
                  >
                    {busy === "schedule" ? "GUARDANDO FECHA..." : "GUARDAR FECHA · SIN ENVÍO AUTOMÁTICO"}
                  </Button>
                  </details>

                </div>
                <details ref={historyRef} className="instagram-history panel"><summary>Historial de entregas de {selectedTarget.name}</summary>
                  <div className="panel-heading compact">
                    <div><span className="section-mark" />Historial reciente</div>
                    <span>Eliminar una entrega cancela su programación</span>
                  </div>
                  <button type="button" className="button" onClick={() => setPublisherScreen('library')}>Ver todas y buscar en la biblioteca</button>
                  {posts.some(post => (post.target?.id||post.targetId) === selectedTarget.id) ? posts.filter(post=>(post.target?.id||post.targetId)===selectedTarget.id).slice(0, 12).map((post) => (
                    <article key={post.id}>
                      <header>
                        <div>
                          <strong>{post.target?.name || post.targetId || "Destino"}</strong>
                          <span>{publicationStatusLabel(post.status, post.action, post.target?.id || post.targetId)}{publicationDateLabel(post)}</span>
                        </div>
                        <div className="history-row-actions">
                          {!post.publishedAt && !isConfirmedPublicationStatus(post.status) && !["publishing","robot_publishing","robot_queued"].includes(post.status) && <button type="button" disabled={Boolean(busy)} onClick={() => resumePublication(post)}>{busy===`resume-${post.id}`?"Abriendo…":"Editar y retomar"}</button>}
                          <button type="button" className="publication-delete-action" disabled={Boolean(busy)||["publishing","robot_publishing"].includes(post.status)} onClick={() => removePublication(post)}>{busy===`delete-${post.id}`?"Eliminando…":"Eliminar"}</button>
                          {post.deliveryMode === "a mano" && isPublicationAwaitingConfirmation(post.status) && (post.videoUrl || post.imageUrl) && (
                            <a href={post.videoUrl || post.imageUrl} download target="_blank" rel="noreferrer">{post.videoUrl ? "Descargar vídeo" : "Descargar imagen"}</a>
                          )}
                          {post.deliveryMode === "a mano" && isPublicationAwaitingConfirmation(post.status) && (
                            <button type="button" onClick={() => copyPostCaption(post)}>Copiar texto</button>
                          )}
                          {isPublicationAwaitingConfirmation(post.status) && (
                            <button type="button" disabled={Boolean(busy)} onClick={() => confirmPublication(post.id)}>
                              {busy === "confirm" ? "..." : post.deliveryMode === "a mano" ? "Ya publicado" : "Confirmar"}
                            </button>
                          )}
                        </div>
                      </header>
                      {post.caption ? <p className="draft-snippet">{post.caption}</p> : null}
                      {post.lastError ? <p className="draft-snippet">{post.lastError}</p> : null}
                      {(post.publicUrl || post.finalUrl) && isConfirmedPublicationStatus(post.status) ? (
                        <p className="draft-snippet"><a href={post.publicUrl || post.finalUrl} target="_blank" rel="noreferrer">Ver publicación</a></p>
                      ) : null}
                      {post.training?.learned ? (
                        <p className="draft-snippet">Aprendida en {post.training.source === "editorial-brain" ? "el cerebro editorial" : "la memoria local"}.</p>
                      ) : post.training?.error ? (
                        <p className="draft-snippet">No se aprendió: {post.training.error}</p>
                      ) : null}
                    </article>
                  )) : (
                    <p>Aún no hay entregas registradas.</p>
                  )}
                </details>

              </section>
            </div>
            <footer className="publication-flow-navigation" aria-label="Acciones de la publicación">
              {error && <p className="publication-action-error" role="alert">{error}</p>}
              {composeStep === 'review' && !preflightChecking && blockingCheck && <p className="publication-action-hint">La entrega está bloqueada por: {blockingCheck.label}. {blockingCheck.detail} <button type="button" onClick={focusPublicationBlock}>{blockField==='title'?'Editar título':blockField==='text'?'Editar texto':blockField==='media'?'Revisar archivo':'Ver conexión y comprobaciones'}</button></p>}
              {composeStep==='review'&&!preflightChecking&&!blockingCheck&&<p className="publication-action-hint">Publicar autoriza esta entrega. No tienes que aceptar sugerencias de Mi voz.</p>}
              <span className="publication-save-status" role="status">{busy === 'draft' ? 'Guardando en Flow…' : mediaBusy ? 'Preparando el archivo final…' : publicationDirty ? 'Cambios sin guardar · recuperación local' : editingPostId ? 'Guardado en Flow' : blogArticleDraft.slug ? 'Artículo del blog cargado' : 'Nueva publicación'}</span>
              <button type="button" disabled={Boolean(busy)||mediaBusy||imageBusy||(!caption.trim()&&!imageUrl)} onClick={saveWorkspaceDraft}>{editingPostId ? "Guardar cambios" : "Guardar borrador"}</button>
              {composeStep!=='content' && <button type="button" disabled={Boolean(busy)||mediaBusy||imageBusy} onClick={()=>changeComposeStep(composeStep==='review'?'media':'content')}>Anterior</button>}
              {composeStep==='content' && ['linkedin','blog'].includes(selectedTarget.id) && !imageUrl && <button type="button" disabled={Boolean(busy)||mediaBusy||imageBusy} onClick={()=>changeComposeStep('media')}>Añadir imagen (opcional)</button>}
              {composeStep==='review' && finalPublishAction}
              {composeStep!=='review' && <button type="button" className="publication-next-step" disabled={Boolean(busy)||mediaBusy||imageBusy} onClick={()=>changeComposeStep(composeStep==='content' && !(['linkedin','blog'].includes(selectedTarget.id)&&!imageUrl)?'media':'review')}>{mediaBusy ? 'Preparando imagen…' : composeStep==='content' && !(['linkedin','blog'].includes(selectedTarget.id)&&!imageUrl) ? (isVideoTarget?'Siguiente: Vídeo':'Siguiente: Imagen') : 'Revisar publicación'}</button>}
            </footer>
          </div>
        )}
      </section>
    </main>
  );
}

function emptyStatsRows() {
  return STATS_TEMPLATE_ROWS.map((row) => ({ ...row }));
}

function emptyStatsRow(channel) {
  return { channel, publications: 0, impressions: 0, interactions: 0, clicks: 0 };
}

function isStatsImportedDimensionNoise(channel) {
  return /(?:^|·\s*)\((referral|organic|not set|direct|none)\)$/i.test(String(channel || "").trim());
}

function normalizeStatsChannelLabel(channel) {
  const source = String(channel || "").trim();
  const text = source
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (/instagram|instagr/.test(text)) return "Instagram";
  if (/pinterest/.test(text)) return "Pinterest";
  if (/linkedin/.test(text)) return "LinkedIn";
  if (/youtube|youtu/.test(text)) return "YouTube";
  if (/tiktok/.test(text)) return "TikTok";
  if (/facebook|fb\.com/.test(text)) return "Facebook";
  if (/ga4|google analytics|web/.test(text)) return source === "GA4 Web" ? source : "GA4 Web";
  return source;
}

function mergeStatsRowsByChannel(rows = []) {
  const byChannel = new Map();
  for (const row of rows) {
    const channel = normalizeStatsChannelLabel(row.channel);
    const key = channel.toLowerCase();
    if (!key || isStatsImportedDimensionNoise(channel)) continue;
    const current = byChannel.get(key);
    if (!current) {
      byChannel.set(key, { ...row, channel });
      continue;
    }
    byChannel.set(key, {
      ...current,
      publications: cleanStatsInput(current.publications) + cleanStatsInput(row.publications),
      impressions: cleanStatsInput(current.impressions) + cleanStatsInput(row.impressions),
      interactions: cleanStatsInput(current.interactions) + cleanStatsInput(row.interactions),
      clicks: cleanStatsInput(current.clicks) + cleanStatsInput(row.clicks),
    });
  }
  return [...byChannel.values()];
}

function campaignStatsChannel(campaign) {
  const source = normalizeStatsChannelLabel(campaign?.source);
  if (source) return source;
  const destination = campaignDestinationLabel(campaign?.url);
  const normalizedDestination = normalizeStatsChannelLabel(destination);
  return normalizedDestination || destination;
}

function statsRowsWithCampaignChannels(rows = [], campaigns = []) {
  const byChannel = new Map(rows.map((row) => [normalizeStatsChannelLabel(row.channel).toLowerCase(), row]));
  for (const campaign of campaigns) {
    const channel = campaignStatsChannel(campaign);
    const key = normalizeStatsChannelLabel(channel).toLowerCase();
    if (!key || byChannel.has(key)) continue;
    byChannel.set(key, emptyStatsRow(channel));
  }
  return [...byChannel.values()]
    .filter((row) => String(row.channel || "").trim())
    .sort((left, right) => String(left.channel || "").localeCompare(String(right.channel || ""), "es", { sensitivity: "base" }));
}

function configuredStatsChannelKeys(campaigns = []) {
  return new Set([
    ...STATS_TEMPLATE_ROWS.map((row) => normalizeStatsChannelLabel(row.channel).toLowerCase()),
    ...campaigns.map((campaign) => normalizeStatsChannelLabel(campaign.source).toLowerCase()).filter(Boolean),
  ]);
}

function isAllowedStatsRow(row = {}, campaigns = []) {
  const channel = normalizeStatsChannelLabel(row.channel);
  const key = channel.toLowerCase();
  if (!key || isStatsImportedDimensionNoise(channel)) return false;
  if (key === "ga4 web") return true;
  return configuredStatsChannelKeys(campaigns).has(key);
}

function statsRowsForMonth(entries, year, month, campaigns = []) {
  const savedRows = mergeStatsRowsByChannel(entries
    .filter((entry) => Number(entry.year) === year && Number(entry.month) === month)
    .filter((entry) => isAllowedStatsRow(entry, campaigns))
    .filter((entry) => !isStatsImportedDimensionNoise(entry.channel))
    .sort((left, right) => String(left.channel || "").localeCompare(String(right.channel || ""))));
  if (!savedRows.length) return statsRowsWithCampaignChannels(emptyStatsRows(), campaigns);
  const hasRealData = savedRows.some((row) =>
    cleanStatsInput(row.publications)
    || cleanStatsInput(row.impressions)
    || cleanStatsInput(row.interactions)
    || cleanStatsInput(row.clicks),
  );
  const rows = hasRealData
    ? savedRows.filter((row) =>
      normalizeStatsChannelLabel(row.channel).toLowerCase() === "ga4 web"
      || cleanStatsInput(row.publications)
      || cleanStatsInput(row.impressions)
      || cleanStatsInput(row.interactions)
      || cleanStatsInput(row.clicks),
    )
    : savedRows;
  return statsRowsWithCampaignChannels(rows, campaigns);
}

function last30DaysDisplayValue(value) {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value, null, 2);
}

function formatLookupResultForMaterial(result = {}) {
  const items = Array.isArray(result.items) ? result.items : [];
  return [
    `Búsqueda externa: ${result.keyword || result.query || "consulta"}`,
    result.label ? `Label: ${result.label}` : "",
    result.text ? `Resumen: ${result.text}` : "",
    items.length ? "Resultados:" : "",
    ...items.slice(0, 8).map((item, index) => [
      `${index + 1}. ${item.title || item.url || "Resultado"}`,
      item.summary ? `   ${item.summary}` : "",
      item.url ? `   ${item.url}` : "",
    ].filter(Boolean).join("\n")),
  ].filter(Boolean).join("\n");
}

function Last30DaysLookupPanel({ className = "", onQueueResult }) {
  const [keyword, setKeyword] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function lookup() {
    const cleanKeyword = keyword.trim();
    if (!cleanKeyword) {
      setError("Escribe una palabra o una instrucción para consultar");
      return;
    }
    setLoading(true);
    setResult(null);
    setError("");
    setMessage("");
    try {
      const found = await api("/brain/knowledge/query", {method:"POST",body:JSON.stringify({query:cleanKeyword})});
      const response={keyword:cleanKeyword,label:cleanKeyword,source:'cerebro',receivedAt:new Date().toISOString(),items:found.references||[],text:(found.references||[]).map(r=>r.title+'\n'+r.text).join('\n\n')||'No hay referencias relevantes para esta consulta.'};
      setResult(response);
      setMessage(`Consulta lista para "${response.keyword || cleanKeyword}"`);
    } catch (lookupError) {
      setError(lookupError.message);
    } finally {
      setLoading(false);
    }
  }

  function addResultToMaterial() {
    if (!result) return;
    onQueueResult?.(result);
    setMessage(`Resultado añadido al material para "${result.keyword || keyword.trim()}"`);
  }

  return (
    <section className={`last30days-panel ${className}`}>
      <div className="panel-heading">
        <span className="section-mark blue" />
        <div>
          <strong>Buscar material relacionado</strong>
          <small>Referencias de la memoria compartida del cerebro</small>
        </div>
        <Button type="button" kind="primary" disabled={loading} onClick={lookup}>
          {loading ? "CONSULTANDO..." : "CONSULTAR"}
        </Button>
      </div>
      <label className="last30days-field">
        Palabra
        <input
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              lookup();
            }
          }}
          placeholder="por ejemplo últimos 30 días"
        />
      </label>
      {(error || message) && (
        <div className={error ? "publication-feedback error" : "publication-feedback success"}>
          <span>{error || message}</span>
        </div>
      )}
      {result && (
        <div className="last30days-result">
          <header>
            <strong>{result.label || result.keyword}</strong>
            <span>{result.provider || result.source || "n8n"} · {result.receivedAt ? relativeTime(result.receivedAt) : "recibido"}</span>
          </header>
          <Button type="button" onClick={addResultToMaterial}>AÑADIR A MATERIAL</Button>
          {result.text && result.text !== result.label && <p>{result.text}</p>}
          {Array.isArray(result.items) && result.items.length > 0 && (
            <div className="last30days-items">
              {result.items.map((item, index) => (
                <article key={`${result.keyword}-${index}`}>
                  <strong>{item.title || item.url || `Resultado ${index + 1}`}</strong>
                  {item.summary && <p>{item.summary}</p>}
                  <span>{[item.source, item.publishedAt, item.language || item.country].filter(Boolean).join(" · ")}</span>
                  {item.url && <a href={item.url} target="_blank" rel="noreferrer">Abrir resultado</a>}
                </article>
              ))}
            </div>
          )}
          {!result.text && result.raw && (
            <pre>{last30DaysDisplayValue(result.raw)}</pre>
          )}
        </div>
      )}
    </section>
  );
}

function sumStatsRows(rows) {
  return rows.reduce((totals, row) => ({
    publications: totals.publications + cleanStatsInput(row.publications),
    impressions: totals.impressions + cleanStatsInput(row.impressions),
    interactions: totals.interactions + cleanStatsInput(row.interactions),
    clicks: totals.clicks + cleanStatsInput(row.clicks),
  }), { publications: 0, impressions: 0, interactions: 0, clicks: 0 });
}

function datesBetween(startDate, endDate) {
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return [];
  const dates = [];
  for (let cursor = start; cursor <= end; cursor = new Date(cursor.getTime() + 86400000)) {
    dates.push(cursor.toISOString().slice(0, 10));
  }
  return dates;
}

function shortDateLabel(value) {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("es-ES", { day: "2-digit", month: "short", timeZone: "UTC" }).replace(".", "");
}

function buildGa4TrafficChartData(stats) {
  const seriesRows = Array.isArray(stats?.trafficSeries) ? stats.trafficSeries : [];
  const dates = datesBetween(stats?.startDate, stats?.endDate);
  if (!seriesRows.length || !dates.length) return null;
  const totalsBySource = new Map();
  for (const row of seriesRows) {
    const sourceMedium = row.sourceMedium || `${row.source || ""} / ${row.medium || ""}`;
    totalsBySource.set(sourceMedium, (totalsBySource.get(sourceMedium) || 0) + cleanStatsInput(row.sessions));
  }
  const topSources = [...totalsBySource.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], "es", { sensitivity: "base" }))
    .slice(0, 5)
    .map(([source]) => source);
  const totalByDate = new Map(dates.map((date) => [date, 0]));
  const sourceDateMap = new Map(topSources.map((source) => [source, new Map(dates.map((date) => [date, 0]))]));
  for (const row of seriesRows) {
    const sessions = cleanStatsInput(row.sessions);
    totalByDate.set(row.date, (totalByDate.get(row.date) || 0) + sessions);
    const sourceMedium = row.sourceMedium || `${row.source || ""} / ${row.medium || ""}`;
    const dateMap = sourceDateMap.get(sourceMedium);
    if (dateMap) dateMap.set(row.date, (dateMap.get(row.date) || 0) + sessions);
  }
  const lines = [
    {
      key: "Total",
      label: "Total",
      color: "#0b85c4",
      values: dates.map((date) => totalByDate.get(date) || 0),
      dashed: true,
    },
    ...topSources.map((source, index) => ({
      key: source,
      label: source,
      color: ["#2774dd", "#7ac143", "#e42d90", "#f2b705", "#4858b8"][index] || "#4a7ab5",
      values: dates.map((date) => sourceDateMap.get(source)?.get(date) || 0),
    })),
  ];
  return { dates, lines, maxValue: Math.max(1, ...lines.flatMap((line) => line.values)) };
}

function Ga4TrafficChart({ stats }) {
  const chart = buildGa4TrafficChartData(stats);
  if (!chart) return null;
  const width = 960;
  const height = 330;
  const padding = { top: 24, right: 36, bottom: 56, left: 32 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const xFor = (index) => padding.left + (chart.dates.length <= 1 ? 0 : (index / (chart.dates.length - 1)) * plotWidth);
  const yFor = (value) => padding.top + plotHeight - (value / chart.maxValue) * plotHeight;
  const gridValues = [0, Math.ceil(chart.maxValue / 2), chart.maxValue];
  return (
    <section className="panel ga4-chart-panel">
      <div className="panel-heading">
        <span className="section-mark blue" />
        <div>
          <strong>Sesiones por Fuente/medio de la sesión a lo largo del tiempo</strong>
          <small>Día · {stats.startDate} - {stats.endDate}</small>
        </div>
      </div>
      <div className="ga4-chart-scroll">
        <svg className="ga4-traffic-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Sesiones por fuente y medio a lo largo del tiempo">
          {gridValues.map((value) => (
            <g key={value}>
              <line x1={padding.left} x2={width - padding.right} y1={yFor(value)} y2={yFor(value)} />
              <text x={width - padding.right + 8} y={yFor(value) + 4}>{formatStatsNumber(value)}</text>
            </g>
          ))}
          {chart.dates.map((date, index) => index % 2 === 0 || index === chart.dates.length - 1 ? (
            <text key={date} x={xFor(index)} y={height - 20} textAnchor="middle">{shortDateLabel(date)}</text>
          ) : null)}
          {chart.lines.map((line) => {
            const points = line.values.map((value, index) => `${xFor(index)},${yFor(value)}`).join(" ");
            return (
              <polyline
                key={line.key}
                points={points}
                fill="none"
                stroke={line.color}
                strokeWidth={line.key === "Total" ? 3 : 2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={line.dashed ? "4 4" : ""}
              />
            );
          })}
        </svg>
      </div>
      <div className="ga4-chart-legend">
        {chart.lines.map((line) => (
          <span key={line.key}>
            <i style={{ background: line.color }} />
            {line.label}
          </span>
        ))}
      </div>
    </section>
  );
}

function buildCampaignUrl(campaign) {
  const rawUrl = String(campaign?.url || "").trim();
  if (!rawUrl) return "";
  try {
    const url = new URL(rawUrl);
    [
      ["utm_source", campaign.source],
      ["utm_medium", campaign.medium],
      ["utm_campaign", campaign.campaign],
      ["utm_content", campaign.content],
      ["utm_term", campaign.term],
    ].forEach(([key, value]) => {
      const clean = String(value || "").trim();
      if (clean) url.searchParams.set(key, clean);
      else url.searchParams.delete(key);
    });
    return url.toString();
  } catch {
    return "";
  }
}

function cleanUtmValue(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9._~-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function campaignDestinationLabel(value) {
  try {
    const url = new URL(String(value || ""));
    const hostname = url.hostname.replace(/^www\./, "").toLowerCase();
    const pathname = decodeURIComponent(url.pathname || "/").replace(/\/+$/, "");
    return `${hostname}${pathname && pathname !== "/" ? pathname : ""}`;
  } catch {
    return "destino sin URL";
  }
}

const CAMPAIGN_SOURCE_ORDER = ["linkedin", "pinterest", "instagram", "youtube", "blog", "google", "facebook", "tiktok", "reddit", "quora", "newsletter", "email"];

function campaignSourceKey(campaign = {}) {
  return String(campaign.source || "sin-origen").trim().toLowerCase() || "sin-origen";
}

function campaignSourceLabel(campaignOrSource = {}) {
  const source = typeof campaignOrSource === "string" ? campaignOrSource : campaignSourceKey(campaignOrSource);
  const labels = {
    "sin-origen": "Sin origen",
    blog: "Blog",
    email: "Email",
    facebook: "Facebook",
    google: "Google",
    instagram: "Instagram",
    linkedin: "LinkedIn",
    newsletter: "Newsletter",
    pinterest: "Pinterest",
    quora: "Quora",
    reddit: "Reddit",
    tiktok: "TikTok",
    youtube: "YouTube",
  };
  return labels[source] || source.replace(/[-_]+/g, " ");
}

function campaignSourceSort(left = "", right = "") {
  const leftIndex = CAMPAIGN_SOURCE_ORDER.indexOf(left);
  const rightIndex = CAMPAIGN_SOURCE_ORDER.indexOf(right);
  if (leftIndex >= 0 || rightIndex >= 0) {
    return (leftIndex >= 0 ? leftIndex : 999) - (rightIndex >= 0 ? rightIndex : 999);
  }
  return campaignSourceLabel(left).localeCompare(campaignSourceLabel(right), "es", { sensitivity: "base" });
}

async function copyText(value) {
  const text = String(value || "");
  if (!text) return;
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand("copy");
  textarea.remove();
}

function StatsDashboard() {
  const campaignBuilderRef = useRef(null);
  const currentYear = new Date().getFullYear();
  const [entries, setEntries] = useState([]);
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [draftRows, setDraftRows] = useState(emptyStatsRows);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [importingGa4, setImportingGa4] = useState(false);
  const [ga4Stats, setGa4Stats] = useState(null);
  const [importingSearch, setImportingSearch] = useState(false);
  const [searchConsoleStats, setSearchConsoleStats] = useState(null);
  const [utmDraft, setUtmDraft] = useState({
    id: "",
    name: "",
    url: "https://aeternal-flow.es/",
    source: "instagram",
    medium: "social",
    campaign: "",
    content: "",
    term: "",
  });
  const [campaigns, setCampaigns] = useState([]);
  const [savingCampaign, setSavingCampaign] = useState(false);
  const [campaignActionId, setCampaignActionId] = useState("");
  const [generatedCampaignUrl, setGeneratedCampaignUrl] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let alive = true;
    async function loadStats() {
      setLoading(true);
      setError("");
      try {
        const [statsResult, campaignsResult] = await Promise.all([
          api("/stats/monthly"),
          api("/stats/campaigns"),
        ]);
        if (alive) {
          setEntries(Array.isArray(statsResult.entries) ? statsResult.entries : []);
          setCampaigns(Array.isArray(campaignsResult.campaigns) ? campaignsResult.campaigns : []);
        }
      } catch (loadError) {
        if (alive) setError(loadError.message);
      } finally {
        if (alive) setLoading(false);
      }
    }
    loadStats();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    setDraftRows(statsRowsForMonth(entries, selectedYear, selectedMonth, campaigns));
  }, [campaigns, entries, selectedYear, selectedMonth]);

  const monthlyTotals = useMemo(() => MONTHS.map((monthName, index) => {
    const month = index + 1;
    const rows = entries.filter((entry) => Number(entry.year) === selectedYear && Number(entry.month) === month);
    const totals = sumStatsRows(rows);
    return { month, monthName, ...totals, hasData: rows.length > 0 };
  }), [entries, selectedYear]);

  const currentTotals = useMemo(() => sumStatsRows(draftRows), [draftRows]);
  const ga4TrafficRows = useMemo(() => Array.isArray(ga4Stats?.trafficRows)
    ? ga4Stats.trafficRows
    : [], [ga4Stats]);
  const displayTotals = ga4Stats ? {
    publications: currentTotals.publications,
    impressions: ga4Stats.pageViews,
    interactions: ga4Stats.engagedSessions,
    clicks: ga4Stats.sessions,
  } : currentTotals;
  const years = [...new Set([
    ...entries.map((entry) => Number(entry.year)).filter(Boolean),
    currentYear,
    selectedYear,
  ])].sort((left, right) => right - left);

  async function saveStats(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const rows = mergeStatsRowsByChannel(draftRows)
        .filter((row) => String(row.channel || "").trim());
      const result = await api("/stats/monthly", {
        method: "PUT",
        body: JSON.stringify({ year: selectedYear, month: selectedMonth, rows }),
      });
      setEntries(Array.isArray(result.entries) ? result.entries : []);
      setMessage("Datos mensuales guardados");
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  }

  const campaignUrl = useMemo(() => buildCampaignUrl(utmDraft), [utmDraft]);
  const campaignsBySource = useMemo(() => {
    const groups = new Map();
    campaigns.forEach((campaign) => {
      const sourceKey = campaignSourceKey(campaign);
      if (!groups.has(sourceKey)) groups.set(sourceKey, []);
      groups.get(sourceKey).push(campaign);
    });
    return Array.from(groups.entries())
      .map(([source, items]) => ({
        source,
        label: campaignSourceLabel(source),
        items: [...items].sort((left, right) =>
          campaignDestinationLabel(left.url).localeCompare(campaignDestinationLabel(right.url), "es", { sensitivity: "base" })
          || String(left.campaign || "").localeCompare(String(right.campaign || ""), "es", { sensitivity: "base" })
          || String(left.content || "").localeCompare(String(right.content || ""), "es", { sensitivity: "base" })
        ),
      }))
      .sort((first, second) => campaignSourceSort(first.source, second.source));
  }, [campaigns]);

  function mergeGa4Rows(rows) {
    setDraftRows((current) => {
      const incoming = mergeStatsRowsByChannel((Array.isArray(rows) ? rows : [])
        .filter((row) => String(row.channel || "").trim())
        .filter((row) => isAllowedStatsRow(row, campaigns))
        .filter((row) => !isStatsImportedDimensionNoise(row.channel)));
      if (!incoming.length) return current;
      const byChannel = new Map(incoming.map((row) => [normalizeStatsChannelLabel(row.channel).toLowerCase(), row]));
      const currentRows = current.filter((row) => {
        const channel = normalizeStatsChannelLabel(row.channel).toLowerCase();
        const isEmpty = !cleanStatsInput(row.publications)
          && !cleanStatsInput(row.impressions)
          && !cleanStatsInput(row.interactions)
          && !cleanStatsInput(row.clicks);
        return channel === "ga4 web" || !isEmpty;
      });
      const next = currentRows.map((item) => {
        const key = normalizeStatsChannelLabel(item.channel).toLowerCase();
        const imported = byChannel.get(key);
        if (!imported) return item;
        byChannel.delete(key);
        return {
          ...item,
          ...imported,
          publications: Number(item.publications || 0) || Number(imported.publications || 0),
        };
      });
      for (const row of byChannel.values()) {
        if (normalizeStatsChannelLabel(row.channel).toLowerCase() === "ga4 web") {
          next.unshift(row);
        } else {
          next.push(row);
        }
      }
      return next;
    });
  }

  async function importGa4Stats() {
    setImportingGa4(true);
    setError("");
    setMessage("");
    try {
      const result = await api(`/stats/ga4?year=${selectedYear}&month=${selectedMonth}`);
      setGa4Stats(result);
      mergeGa4Rows(result.rows || [result.row]);
      setMessage(`GA4 importado: ${formatStatsNumber(result.sessions)} sesiones, ${formatStatsNumber(result.pageViews)} vistas, ${(result.utmRows || []).length} entradas UTM y ${(result.outboundRows || []).length} salidas`);
    } catch (importError) {
      setGa4Stats(null);
      setError(importError.message.includes("GA4 no está configurado")
        ? "Falta configurar GA4. Abre /oauth/ga4/start y guarda el refresh token en Railway."
        : importError.message);
    } finally {
      setImportingGa4(false);
    }
  }

  async function importSearchConsoleStats() {
    setImportingSearch(true);
    setError("");
    setMessage("");
    try {
      const result = await api(`/stats/google-search?year=${selectedYear}&month=${selectedMonth}`);
      setSearchConsoleStats(result);
      if (result.row) mergeGa4Rows([result.row]);
      setMessage(`Search Console importado: ${formatStatsNumber(result.clicks)} clics, ${formatStatsNumber(result.impressions)} impresiones, CTR ${(Number(result.ctr || 0) * 100).toFixed(1)}%`);
    } catch (importError) {
      setSearchConsoleStats(null);
      setError(importError.message.includes("Search Console no está configurado")
        ? "Falta configurar Search Console. Abre /oauth/search-console/start y guarda el refresh token en Railway."
        : importError.message);
    } finally {
      setImportingSearch(false);
    }
  }

  async function copyCampaignUrl() {
    if (!generatedCampaignUrl) return;
    try {
      await copyText(generatedCampaignUrl);
      setMessage("URL de campaña copiada");
    } catch (copyError) {
      setError(`No se pudo copiar la URL: ${copyError.message}`);
    }
  }

  async function copySavedCampaignUrl(campaign) {
    const url = buildCampaignUrl(campaign);
    if (!url) return;
    setCampaignActionId(`copy-${campaign.id}`);
    setError("");
    setMessage("");
    try {
      await copyText(url);
      setMessage(`URL copiada: ${campaign.name || campaign.campaign}`);
    } catch (copyError) {
      setError(`No se pudo copiar la URL: ${copyError.message}`);
    } finally {
      setCampaignActionId("");
    }
  }

  function updateUtmDraft(patch) {
    setGeneratedCampaignUrl("");
    setUtmDraft((current) => ({ ...current, ...patch, id: "" }));
  }

  async function saveCampaignUrl() {
    if (!generatedCampaignUrl) {
      setError("Pulsa GENERAR URL antes de guardar");
      return;
    }
    setSavingCampaign(true);
    setError("");
    setMessage("");
    try {
      const result = await api("/stats/campaigns", {
        method: "POST",
        body: JSON.stringify({ ...utmDraft, id: "" }),
      });
      setCampaigns(Array.isArray(result.campaigns) ? result.campaigns : []);
      setUtmDraft((current) => ({ ...current, id: "" }));
      setMessage("Campaña UTM guardada");
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSavingCampaign(false);
    }
  }

  function generateCampaignUrl() {
    const inferredContent = utmDraft.content || utmDraft.name;
    const nextDraft = {
      ...utmDraft,
      source: cleanUtmValue(utmDraft.source),
      medium: cleanUtmValue(utmDraft.medium),
      campaign: cleanUtmValue(utmDraft.campaign),
      content: cleanUtmValue(inferredContent),
      term: cleanUtmValue(utmDraft.term),
    };
    const nextUrl = buildCampaignUrl(nextDraft);
    if (!nextUrl) {
      setGeneratedCampaignUrl("");
      setError("Revisa la URL base");
      return;
    }
    if (!nextDraft.source || !nextDraft.medium || !nextDraft.campaign) {
      setGeneratedCampaignUrl("");
      setError("Source, Medium y Campaign son obligatorios");
      return;
    }
    setError("");
    setMessage("URL UTM generada");
    setUtmDraft(nextDraft);
    setGeneratedCampaignUrl(nextUrl);
  }

  function loadCampaignUrl(campaign) {
    const nextDraft = {
      id: "",
      name: campaign.name || "",
      url: campaign.url || "https://aeternal-flow.es/",
      source: campaign.source || "",
      medium: campaign.medium || "",
      campaign: campaign.campaign || "",
      content: campaign.content || "",
      term: campaign.term || "",
    };
    setUtmDraft(nextDraft);
    setGeneratedCampaignUrl(buildCampaignUrl(nextDraft));
    setMessage(`Campaña cargada como copia: ${campaign.name || campaign.campaign}`);
    campaignBuilderRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  async function deleteCampaignUrl(campaignId) {
    const campaign = campaigns.find((item) => item.id === campaignId);
    if (campaign && !window.confirm(`Borrar campaña "${campaign.name || campaign.campaign}"?`)) return;
    setCampaignActionId(`delete-${campaignId}`);
    setError("");
    setMessage("");
    try {
      const result = await api(`/stats/campaigns/${campaignId}`, { method: "DELETE" });
      setCampaigns(Array.isArray(result.campaigns) ? result.campaigns : []);
      setMessage("Campaña borrada");
      if (utmDraft.id === campaignId) setUtmDraft((current) => ({ ...current, id: "" }));
    } catch (deleteError) {
      setError(deleteError.message);
    } finally {
      setCampaignActionId("");
    }
  }

  return (
    <main className="stats-workspace">
      <section className="stats-shell">
        <header className="generator-header">
          <div>
            <span className="eyebrow">Métricas mensuales</span>
            <h2>Clics web/redes</h2>
            <p>Registro mensual de publicaciones, impresiones, interacciones y clics hacia tu web u otras redes.</p>
          </div>
          <div className="stats-period-picker">
            <label>
              Año
              <select value={selectedYear} onChange={(event) => setSelectedYear(Number(event.target.value))}>
                {years.map((year) => <option key={year} value={year}>{year}</option>)}
              </select>
            </label>
            <label>
              Mes
              <select value={selectedMonth} onChange={(event) => setSelectedMonth(Number(event.target.value))}>
                {MONTHS.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}
              </select>
            </label>
          </div>
        </header>

        <section className="stats-summary-grid">
          <article><span>Publicaciones</span><strong>{formatStatsNumber(displayTotals.publications)}</strong></article>
          <article><span>Vistas GA4</span><strong>{formatStatsNumber(displayTotals.impressions)}</strong></article>
          <article><span>Sesiones con interacción</span><strong>{formatStatsNumber(displayTotals.interactions)}</strong></article>
          <article><span>Sesiones</span><strong>{formatStatsNumber(displayTotals.clicks)}</strong></article>
        </section>

        {(error || message) && (
          <div className={error ? "publication-feedback error" : "publication-feedback success"}>
            <StatusMessage value={error || message} />
          </div>
        )}

        <section className="stats-layout">
          <div className="stats-left-column">
          <form className="panel stats-editor" onSubmit={saveStats}>
            <div className="panel-heading">
              <span className="section-mark" />
              <div>
                <strong>{MONTHS[selectedMonth - 1]} {selectedYear}</strong>
                <small>GA4 mide visitas por UTM; aquí se muestran canales configurados y datos importados</small>
              </div>
              <Button type="button" kind="primary" onClick={importGa4Stats} disabled={importingGa4}>
                {importingGa4 ? "IMPORTANDO..." : "IMPORTAR GA4"}
              </Button>
              <Button type="button" onClick={importSearchConsoleStats} disabled={importingSearch}>
                {importingSearch ? "IMPORTANDO..." : "IMPORTAR SEARCH CONSOLE"}
              </Button>
            </div>
            {ga4Stats && (
              <div className="stats-source-note">
                <span>GA4</span>
                <b>{ga4Stats.startDate} - {ga4Stats.endDate}</b>
                <strong>{formatStatsNumber(ga4Stats.activeUsers)} usuarios activos</strong>
                <strong>{formatStatsNumber(ga4Stats.engagedSessions)} sesiones con interacción</strong>
                <strong>{formatStatsNumber((ga4Stats.utmRows || []).length)} entradas UTM</strong>
                <strong>{formatStatsNumber((ga4Stats.outboundRows || []).length)} salidas</strong>
              </div>
            )}
            {searchConsoleStats && (
              <div className="stats-source-note">
                <span>Search Console</span>
                <b>{searchConsoleStats.startDate} - {searchConsoleStats.endDate}</b>
                <strong>{formatStatsNumber(searchConsoleStats.clicks)} clics</strong>
                <strong>{formatStatsNumber(searchConsoleStats.impressions)} impresiones</strong>
                <strong>{(Number(searchConsoleStats.ctr || 0) * 100).toFixed(1)}% CTR</strong>
                <strong>pos. {Number(searchConsoleStats.position || 0).toFixed(1)}</strong>
              </div>
            )}
            {ga4TrafficRows.length ? (
              <div className="stats-table ga4-traffic-table">
                <div className="stats-table-head">
                  <span>Fuente/medio de la sesión</span>
                  <span>Sesiones</span>
                  <span>Sesiones con interacción</span>
                  <span>% interacción</span>
                  <span>Tiempo medio</span>
                  <span>Eventos</span>
                </div>
                <div className="stats-table-row stats-total-row">
                  <div className="stats-channel-cell">Total</div>
                  <div className="stats-number-cell">{formatStatsNumber(ga4Stats.sessions)}</div>
                  <div className="stats-number-cell">{formatStatsNumber(ga4Stats.engagedSessions)}</div>
                  <div className="stats-number-cell">{formatStatsPercent(ga4Stats.sessions ? (ga4Stats.engagedSessions / ga4Stats.sessions) * 100 : 0)}</div>
                  <div className="stats-number-cell">{formatStatsSeconds(ga4Stats.sessions ? ga4Stats.engagementSeconds / ga4Stats.sessions : 0)}</div>
                  <div className="stats-number-cell">{formatStatsNumber(ga4Stats.eventCount)}</div>
                </div>
                {ga4TrafficRows.map((row, index) => (
                  <div className="stats-table-row" key={`${row.sourceMedium}-${index}`}>
                    <div className="stats-channel-cell">{row.sourceMedium}</div>
                    <div className="stats-number-cell">{formatStatsNumber(row.sessions)}</div>
                    <div className="stats-number-cell">{formatStatsNumber(row.engagedSessions)}</div>
                    <div className="stats-number-cell">{formatStatsPercent(row.engagementRate)}</div>
                    <div className="stats-number-cell">{formatStatsSeconds(row.averageEngagementSeconds)}</div>
                    <div className="stats-number-cell">{formatStatsNumber(row.eventCount)}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="stats-table">
                <div className="stats-table-head">
                  <span>Canal</span>
                  <span>Publicaciones</span>
                  <span>Impresiones</span>
                  <span>Interacciones</span>
                  <span>Clics</span>
                </div>
                {draftRows.map((row, index) => (
                  <div className="stats-table-row" key={`${row.channel}-${index}`}>
                    <div className="stats-channel-cell">{row.channel}</div>
                    <div className="stats-number-cell">{formatStatsNumber(row.publications)}</div>
                    <div className="stats-number-cell">{formatStatsNumber(row.impressions)}</div>
                    <div className="stats-number-cell">{formatStatsNumber(row.interactions)}</div>
                    <div className="stats-number-cell">{formatStatsNumber(row.clicks)}</div>
                  </div>
                ))}
              </div>
            )}
            <footer className="stats-editor-actions">
              <span>{loading ? "Cargando datos..." : "Importar GA4 muestra la adquisición real por fuente/medio. Guardar mes conserva el resumen para comparar campañas."}</span>
              <Button className="primary" disabled={saving}>{saving ? "GUARDANDO..." : "GUARDAR MES"}</Button>
            </footer>
          </form>

          <section className="panel stats-year">
            <div className="panel-heading">
              <span className="section-mark" />
              <div>
                <strong>Calendario {selectedYear}</strong>
                <small>12 meses de rendimiento</small>
              </div>
            </div>
            <div className="stats-month-grid">
              {monthlyTotals.map((month) => (
                <button
                  type="button"
                  key={month.month}
                  className={month.month === selectedMonth ? "selected" : ""}
                  onClick={() => setSelectedMonth(month.month)}
                >
                  <strong>{month.monthName}</strong>
                  <span>{month.hasData ? `${formatStatsNumber(month.clicks)} clics` : "sin datos guardados"}</span>
                  <small>{formatStatsNumber(month.impressions)} impresiones · {formatStatsNumber(month.interactions)} interacciones</small>
                </button>
              ))}
            </div>
          </section>
          </div>

          <div className="stats-right-column">
          <section className="panel campaign-url-builder" ref={campaignBuilderRef}>
            <div className="panel-heading">
              <span className="section-mark" />
              <div>
                <strong>Campaign URL Builder</strong>
                <small>Enlaces UTM para GA4</small>
              </div>
            </div>
            <div className="campaign-url-grid">
              <label>
                Nombre
                <input value={utmDraft.name} onChange={(event) => updateUtmDraft({ name: event.target.value })} placeholder="Instagram blog inicio" />
              </label>
              <label>
                URL destino
                <input value={utmDraft.url} onChange={(event) => updateUtmDraft({ url: event.target.value })} />
              </label>
              <label>
                Origen
                <input value={utmDraft.source} onChange={(event) => updateUtmDraft({ source: event.target.value })} placeholder="instagram" />
              </label>
              <label>
                Medio
                <input value={utmDraft.medium} onChange={(event) => updateUtmDraft({ medium: event.target.value })} placeholder="social" />
              </label>
              <label>
                Campaña
                <input value={utmDraft.campaign} onChange={(event) => updateUtmDraft({ campaign: event.target.value })} placeholder="lanzamiento-junio" />
              </label>
              <label>
                Pieza
                <input value={utmDraft.content} onChange={(event) => updateUtmDraft({ content: event.target.value })} placeholder="post-1" />
              </label>
              <label>
                Term
                <input value={utmDraft.term} onChange={(event) => updateUtmDraft({ term: event.target.value })} placeholder="opcional" />
              </label>
            </div>
            <div className="campaign-url-output">
              <code>{generatedCampaignUrl || "Pulsa GENERAR URL para crear el enlace"}</code>
              <div className="campaign-url-actions">
                <Button type="button" kind="primary" disabled={!campaignUrl} onClick={generateCampaignUrl}>GENERAR URL</Button>
                <Button type="button" disabled={!generatedCampaignUrl || savingCampaign} onClick={saveCampaignUrl}>{savingCampaign ? "GUARDANDO..." : "GUARDAR"}</Button>
                <Button type="button" disabled={!generatedCampaignUrl} onClick={copyCampaignUrl}>COPIAR URL</Button>
              </div>
            </div>
            <div className="campaign-url-history">
              <header>
                <strong>Enlaces por origen</strong>
                <span>{campaigns.length ? `${campaigns.length} enlaces` : "sin enlaces"}</span>
              </header>
              {campaignsBySource.length ? (
                <div className="campaign-source-groups">
                  {campaignsBySource.map((group, index) => (
                    <details key={group.source} open={index === 0}>
                      <summary>
                        <span>{group.label}</span>
                        <b>{group.items.length} enlaces</b>
                      </summary>
                      <div className="campaign-source-items">
                        {group.items.map((campaign) => (
                          <article key={campaign.id}>
                            <div>
                              <strong>{campaign.name || campaign.campaign}</strong>
                              <span>Destino: {campaignDestinationLabel(campaign.url)}</span>
                              <span>UTM: {[campaign.source, campaign.medium, campaign.campaign, campaign.content].filter(Boolean).join(" / ")}</span>
                            </div>
                            <div className="campaign-url-row-actions">
                              <button type="button" onClick={(event) => { event.preventDefault(); event.stopPropagation(); loadCampaignUrl(campaign); }}>RECUPERAR</button>
                              <button type="button" disabled={campaignActionId === `copy-${campaign.id}`} onClick={(event) => { event.preventDefault(); event.stopPropagation(); copySavedCampaignUrl(campaign); }}>
                                {campaignActionId === `copy-${campaign.id}` ? "..." : "COPIAR"}
                              </button>
                              <button type="button" className="danger" disabled={campaignActionId === `delete-${campaign.id}`} onClick={(event) => { event.preventDefault(); event.stopPropagation(); deleteCampaignUrl(campaign.id); }}>
                                {campaignActionId === `delete-${campaign.id}` ? "..." : "BORRAR"}
                              </button>
                            </div>
                          </article>
                        ))}
                      </div>
                    </details>
                  ))}
                </div>
              ) : (
                <div className="empty">Guarda las URLs que uses en publicaciones para poder repetir o comparar campañas.</div>
              )}
            </div>
          </section>
          </div>
        </section>

        {ga4Stats ? (
          <Ga4TrafficChart stats={ga4Stats} />
        ) : (
          <section className="panel ga4-chart-panel">
            <div className="panel-heading">
              <span className="section-mark blue" />
              <div>
                <strong>Sesiones por Fuente/medio de la sesión a lo largo del tiempo</strong>
                <small>Importa GA4 para ver la evolución diaria</small>
              </div>
            </div>
            <div className="empty">Pulsa Importar GA4 para pintar la gráfica con datos reales.</div>
          </section>
        )}
      </section>
    </main>
  );
}

export default function App() {
  const [session, setSession] = useState({ loading: true, authenticated: false, configured: false });
  const [workflows, setWorkflows] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [connection, setConnection] = useState("loading");
  const [error, setError] = useState("");
  const [showConnectionError,setShowConnectionError]=useState(false);
  const [view, setView] = useState("calendar");
  const [, setViewHistory] = useState([]);
  const [inboxRefresh, setInboxRefresh] = useState(0);
  const [inboxSelectedNoticeId, setInboxSelectedNoticeId] = useState("");
  const [inboxSelectedWorkflowId, setInboxSelectedWorkflowId] = useState("");
  const [calendarRefresh, setCalendarRefresh] = useState(0);
		  const [groupConfig, setGroupConfig] = useState({ groups: [], assignments: {} });
		  const [groupModal, setGroupModal] = useState(undefined);
		  const [instagramDraft, setInstagramDraft] = useState(null);
  const [calendarFocusDateKey, setCalendarFocusDateKey] = useState("");
  const [managementContext, setManagementContext] = useState(null);
  const [publicationForumContext, setPublicationForumContext] = useState({ workflowId: "", noticeId: "", publicationMode: false });
  const [inboxPublicationMode, setInboxPublicationMode] = useState(false);

  const saveGroups = useCallback(async (next) => {
    const saved = await api("/groups", { method: "PUT", body: JSON.stringify(next) });
    setGroupConfig(saved);
  }, []);

  const loadWorkflows = useCallback(async () => {
    setConnection("loading");
    setShowConnectionError(false);
    setError("");
    try {
      const [result, savedGroups] = await Promise.all([api("/workflows"), api("/groups")]);
      const assignments = { ...savedGroups.assignments };
      let changed = false;
      for (const workflow of result.workflows) {
        if (assignments[workflow.id]) continue;
        const fallback = /HN|Indie Hackers|Quora/i.test(workflow.name)
          ? "reputation"
          : /Borrador|Check-in|Contenido|LinkedIn/i.test(workflow.name)
            ? "content"
            : "other";
        if (savedGroups.groups.some((group) => group.id === fallback)) {
          assignments[workflow.id] = fallback;
          changed = true;
        }
      }
      const nextGroups = { ...savedGroups, assignments };
      setGroupConfig(nextGroups);
      if (changed) api("/groups", { method: "PUT", body: JSON.stringify(nextGroups) }).catch(() => {});
      setWorkflows(result.workflows);
      setSelectedId((current) =>
        result.workflows.some((workflow) => workflow.id === current)
          ? current
          : result.workflows[0]?.id || null,
      );
      setConnection("live");
    } catch (loadError) {
      if (/autorizado/i.test(loadError.message)) {
        setSession((current) => ({ ...current, authenticated: false }));
      }
      setConnection("error");
      setError(loadError.message);
    }
  }, []);

  useEffect(() => {
    api("/session")
      .then((result) => {
        setSession({ loading: false, ...result });
        if (result.authenticated) loadWorkflows();
      })
      .catch(() => setSession({ loading: false, authenticated: false, configured: false }));
  }, [loadWorkflows]);

  async function logout() {
    if (!confirmWorkspaceNavigation()) return;
    await api("/logout", { method: "POST", body: "{}" });
    setSession((current) => ({ ...current, authenticated: false }));
  }

  const navigate = useCallback((nextView) => {
    if (!confirmWorkspaceNavigation()) return false;
    setView((current) => {
      if (current === nextView) return current;
      setViewHistory((history) => [...history, current].slice(-12));
      return nextView;
    });
    return true;
  }, []);

  const goBack = useCallback(() => {
    if (!confirmWorkspaceNavigation()) return;
    setViewHistory((history) => {
      const previous = history.at(-1) || "calendar";
      setView(previous);
      return history.slice(0, -1);
    });
  }, []);

  function syncCurrentView() {
    if (view === "inbox") setInboxRefresh((current) => current + 1);
    else if (view === "calendar") setCalendarRefresh((current) => current + 1);
    else if (view === "stats" || view === "visibilidad" || view === "mivoz" || view === "add" || view === "correct") return;
    else loadWorkflows();
  }

  async function upsertGroup(group) {
    const exists = groupConfig.groups.some((item) => item.id === group.id);
    await saveGroups({
      ...groupConfig,
      groups: exists
        ? groupConfig.groups.map((item) => item.id === group.id ? group : item)
        : [...groupConfig.groups, group],
    });
    setGroupModal(undefined);
  }

  async function deleteGroup(groupId) {
    const assignments = Object.fromEntries(
      Object.entries(groupConfig.assignments).filter(([, assigned]) => assigned !== groupId),
    );
    await saveGroups({
      groups: groupConfig.groups.filter((group) => group.id !== groupId),
      assignments,
    });
    setGroupModal(undefined);
  }

  async function assignGroup(workflowId, groupId) {
    const assignments = { ...groupConfig.assignments };
    if (groupId) assignments[workflowId] = groupId;
    else delete assignments[workflowId];
    await saveGroups({ ...groupConfig, assignments });
  }

  const openPublication = useCallback((post = null, options = {}) => {
    if (!navigate('instagram')) return;
    if (post) {
      setInstagramDraft({ ...post, reviewOnly:options.reviewOnly===true, source: "publication", updatedAt: Date.now() });
      const sourceDate = post.scheduledAt || post.publishedAt || post.createdAt || "";
      if (sourceDate) setCalendarFocusDateKey(dateKey(new Date(sourceDate)));
    }
    else if(options.library)setInstagramDraft({source:'publication',openLibrary:true,updatedAt:Date.now()});
    setPublicationForumContext({ workflowId: "", noticeId: "", publicationMode: false });
  }, [navigate]);

  const openPublicationTarget = useCallback(async (targetId, task = null) => {
    if (!navigate('instagram')) return;
    if (task?.dueDate) setCalendarFocusDateKey(task.dueDate);
    setPublicationForumContext({ workflowId: "", noticeId: "", publicationMode: false });
    let draft = {
      source: "publication",
      targetId,
      caption: task?.notes || "",
      text: task?.notes || "",
      publicationScheduledAt: task?.dueDate && task?.time ? `${task.dueDate}T${task.time}` : "",
      scheduledAt: task?.dueDate && task?.time ? `${task.dueDate}T${task.time}:00` : "",
      updatedAt: Date.now(),
    };
    if (task?.publicationPostId) {
      try {
        const result = await api("/publications/posts");
        const post = (result.posts || []).find((item) => item.id === task.publicationPostId);
        if (post) draft = { ...post, source: "publication", updatedAt: Date.now() };
      } catch {
        // Keep the task draft if the post cannot be read.
      }
    }
    setInstagramDraft(draft);
  }, [navigate]);

  const consumeInstagramCaption = useCallback(() => {
    setInstagramDraft((current) => current ? { ...current, source: "instagram" } : current);
  }, []);

  const openWorkflow = useCallback((workflowId, context = null) => {
    if (!navigate('management')) return;
    setSelectedId(workflowId);
    setManagementContext(context?.signalId ? context : null);
  }, [navigate]);

  const closeManagementFromCalendar = useCallback(async (status) => {
    if (!managementContext?.signalId) return;
    if (status !== "return") {
      await api(`/calendar/signals/${encodeURIComponent(managementContext.signalId)}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
    }
    setManagementContext(null);
    setCalendarRefresh((current) => current + 1);
    navigate("calendar");
  }, [managementContext, navigate]);

	  const openInbox = useCallback((noticeId = "", options = {}) => {
        if (!navigate('inbox')) return;
	    setInboxSelectedNoticeId(String(noticeId || ""));
	    setInboxSelectedWorkflowId("");
	    setInboxPublicationMode(Boolean(options.publicationMode));
	    setInboxRefresh((current) => current + 1);
	  }, [navigate]);

  const openForumNotice = useCallback((workflowId = "", noticeId = "", options = {}) => {
    if (!navigate('instagram')) return;
    setPublicationForumContext({
      workflowId: String(workflowId || ""),
      noticeId: String(noticeId || ""),
      publicationMode: Boolean(options.publicationMode),
    });
    setInstagramDraft(null);
  }, [navigate]);

  if (session.loading) return <div className="boot">INICIANDO FLOW CONSOLE...</div>;
  if (!session.authenticated) {
    return (
      <Login
        configured={session.configured}
        onLogin={() => {
          setSession((current) => ({ ...current, authenticated: true }));
          loadWorkflows();
        }}
      />
    );
  }

  const selected = workflows.find((workflow) => workflow.id === selectedId) || null;

  return (
    <div className="app-shell" data-view={view}>
      {groupModal !== undefined && (
        <GroupModal
          group={groupModal || null}
          onSave={upsertGroup}
          onDelete={deleteGroup}
          onClose={() => setGroupModal(undefined)}
        />
      )}
      <header className="topbar">
        <div className="brand">
          <strong>Flow Console</strong>
          <button type="button" className={`connection-status ${connection}`} disabled={!error} aria-label={error ? "Ver error de conexión de automatizaciones" : connection === "live" ? "Automatizaciones conectadas" : "Conectando automatizaciones"} aria-expanded={error ? showConnectionError : undefined} onClick={()=>setShowConnectionError(v=>!v)}>{connection === "live" ? "● LIVE" : connection === "error" ? "● SIN CONEXIÓN" : "● SYNC"}</button>
        </div>
        <nav>
          <button
            className={view === "calendar" ? "active" : ""}
            data-sec="calendario"
            onClick={() => navigate("calendar")}
          >
            CALENDARIO
          </button>
          <button
            className={view === "inbox" ? "active" : ""}
            data-sec="avisos"
            onClick={() => openInbox()}
          >
            AVISOS
          </button>
          <button
            className={view === "notebook" ? "active" : ""}
            data-sec="libreta"
            onClick={() => navigate("notebook")}
          >
            LIBRETA
          </button>
          <button
            className={view === "instagram" ? "active" : ""}
            data-sec="publicaciones"
            onClick={() => {
              setPublicationForumContext({ workflowId: "", noticeId: "", publicationMode: false });
              navigate("instagram");
            }}
          >
            PUBLICACIÓN
          </button>
          <button
            className={view === "visibilidad" ? "active" : ""}
            data-sec="visibilidad"
            onClick={() => navigate("visibilidad")}
          >
            VISIBILIDAD
          </button>
          <button
            className={view === "mivoz" ? "active" : ""}
            data-sec="mivoz"
            onClick={() => navigate("mivoz")}
          >
            MI VOZ
          </button>
          <button
            className={view === "stats" ? "active" : ""}
            data-sec="estadisticas"
            onClick={() => navigate("stats")}
          >
            ESTADÍSTICAS
          </button>
        </nav>
        <div className="top-actions">
          <Button onClick={goBack}>ATRÁS</Button>
          {["calendar", "inbox"].includes(view) && <Button onClick={() => { if (confirmWorkspaceNavigation()) syncCurrentView(); }}>Actualizar</Button>}
          <Button onClick={logout}>SALIR</Button>
        </div>
      </header>
      {error && showConnectionError && <div role="alert" className="global-error">Automatizaciones: {error}<button type="button" className="button compact" onClick={()=>setShowConnectionError(false)}>Cerrar</button></div>}
      {view === "calendar" ? (
        <Calendar
          workflows={workflows}
          refreshToken={calendarRefresh}
          focusDateKey={calendarFocusDateKey}
          onOpenWorkflow={openWorkflow}
          onOpenInstagram={openPublication}
          onOpenInbox={openInbox}
          onOpenForumNotice={openForumNotice}
          onOpenPublicationTarget={openPublicationTarget}
          onOpenStats={() => navigate("stats")}
        />
	      ) : view === "notebook" ? (
		        <NotesNotebook />
      ) : view === "add" ? (
        <RagEntryConsole />
      ) : view === "correct" ? (
        <RagCorrectConsole />
      ) : view === "inbox" ? (
        <main className="stats-workspace avf-envoltura">
          <Inbox
            ir={navigate}
            onOpenPublication={openPublication}
            refreshToken={inboxRefresh}
            selectedNoticeId={inboxSelectedNoticeId}
            selectedWorkflowId={inboxSelectedWorkflowId}
            initialPublicationMode={inboxPublicationMode}
          />
        </main>
      ) : view === "management" ? (
        <main className="workspace">
	          <WorkflowList
	            workflows={workflows}
	            selectedId={selectedId}
	            onSelect={(workflowId) => {
	              setSelectedId(workflowId);
	              setManagementContext(null);
	            }}
	            groupConfig={groupConfig}
            onCreateGroup={() => setGroupModal(null)}
            onEditGroup={setGroupModal}
          />
	          <WorkflowDetail
	            workflow={selected}
	            onRefresh={loadWorkflows}
	            groups={groupConfig.groups}
	            groupId={selected ? groupConfig.assignments[selected.id] : ""}
	            onAssignGroup={assignGroup}
	            calendarContext={managementContext}
	            onCloseCalendarContext={closeManagementFromCalendar}
	          />
        </main>
      ) : view === "instagram" ? (
        <InstagramPublisher
          draftCaption={instagramDraft}
          onCaptionConsumed={consumeInstagramCaption}
          onPublicationSaved={() => setCalendarRefresh((current) => current + 1)}
          initialForumWorkflowId={publicationForumContext.workflowId}
          initialForumNoticeId={publicationForumContext.noticeId}
          initialForumPublicationMode={publicationForumContext.publicationMode}
        />
      ) : view === "mivoz" ? (
        <MiVoz api={api} />
      ) : view === "visibilidad" ? (
        <Visibilidad api={api} onOpenPublication={draft => { if (navigate('instagram')) setInstagramDraft(draft); }} />
      ) : view === "stats" ? (
        <Estadisticas api={api} Antiguo={StatsDashboard} />
      ) : (
        <Calendar
          workflows={workflows}
          refreshToken={calendarRefresh}
          focusDateKey={calendarFocusDateKey}
          onOpenWorkflow={openWorkflow}
          onOpenInstagram={openPublication}
          onOpenInbox={openInbox}
          onOpenForumNotice={openForumNotice}
          onOpenPublicationTarget={openPublicationTarget}
          onOpenStats={() => navigate("stats")}
        />
      )}
    </div>
  );
}
