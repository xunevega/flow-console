// HTML de la newsletter mensual («Notas de taller»), con los colores de aeternal-flow.es.
// Correo de tablas y estilos en línea; un bloque <style> solo para apilar en el móvil.
import { NOMBRE_RED } from "./piezas.mjs";

const BG = "#eeeae3", PAPEL = "#fbf9f5", TINTA = "#23211d", GRIS = "#77716a", LINEA = "#ddd7cd", ACENTO = "#b8582f";
const SANS = "Helvetica,Arial,sans-serif";
const SERIF = "Georgia,'Times New Roman',serif";
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const nombreMes = (mes) => (mes === "todo" ? "todo lo publicado" : `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`);
const fechaCorta = (dia) => (dia ? `${Number(dia.slice(8, 10))} ${MESES[Number(dia.slice(5, 7)) - 1].slice(0, 3)} ${dia.slice(0, 4)}` : "");

/** Añade las marcas de campaña a los enlaces propios (web y blog), no a los de las redes. */
export function conUtm(url, campana) {
  if (!url) return "";
  try {
    const u = new URL(url);
    if (!/(^|\.)aeternal-flow\.es$/.test(u.hostname)) return url;
    u.searchParams.set("utm_source", "newsletter");
    u.searchParams.set("utm_medium", "email");
    u.searchParams.set("utm_campaign", campana);
    return u.href;
  } catch {
    return url;
  }
}

const parrafos = (texto) =>
  String(texto || "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
    .map((p) => `<p style="margin:0 0 14px;font:17px/1.65 ${SERIF};color:${TINTA}">${esc(p).replace(/\n/g, "<br>")}</p>`).join("");

function meta(p) {
  const dato = p.min ? `${p.min} min de lectura` : fechaCorta(p.fecha);
  const donde = p.redes?.length ? ` <span style="color:${GRIS};font-weight:400">· ${p.redes.map((r) => NOMBRE_RED[r] || r).join(", ").replace(/, ([^,]*)$/, " y $1")}</span>` : "";
  return `<p style="margin:0 0 6px;font:600 12px/1.4 ${SANS};color:${ACENTO}">${esc(p.categoria)} · ${esc(dato)}${donde}</p>`;
}

const boton = (p) => ({ linkedin: "Leer el artículo", blog: "Leer el artículo", youtube: "Ver el vídeo", pinterest: "Ver el pin", instagram: "Ver en Instagram" })[p.red] || "Ver";

function piezaCorta(p, campana) {
  const url = esc(conUtm(p.url, campana));
  const foto = p.imagen
    ? `<td class="foto" width="150" valign="top" style="padding:0 18px 0 0"><a href="${url}"><img src="${esc(p.imagen)}" width="150" alt="" style="display:block;width:150px;height:auto;border:0;border-radius:6px"></a></td>`
    : "";
  return `<tr><td style="padding:0 0 26px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${foto}
<td class="texto" valign="top">${meta(p)}
<h3 style="margin:0 0 8px;font:700 19px/1.3 ${SANS};color:${TINTA}"><a href="${url}" style="color:${TINTA};text-decoration:none">${esc(p.titulo)}</a></h3>
<p style="margin:0 0 10px;font:16px/1.6 ${SERIF};color:${TINTA}">${esc(p.resumen)}</p>
<a href="${url}" style="font:600 15px/1.4 ${SANS};color:${TINTA};text-decoration:underline">${boton(p)} →</a></td></tr></table></td></tr>`;
}

function seccion(nombre, piezas, campana) {
  if (!piezas.length) return "";
  return `<tr><td style="padding:8px 0 18px"><h2 style="margin:0;padding:0 0 8px;border-bottom:1px solid ${LINEA};font:700 13px/1.4 ${SANS};color:${GRIS}">${esc(nombre)}</h2></td></tr>${piezas.map((p) => piezaCorta(p, campana)).join("")}`;
}

/**
 * b = { numero, mes, asunto, previa, titular, intro, despedida, piezas: [{ ...pieza, incluida }] }
 * La primera pieza incluida con imagen va destacada; el resto, en «Artículos» y «En redes».
 */
export function htmlBoletin(b, { redesPie = REDES_PIE } = {}) {
  const campana = `notas-de-taller-${String(b.numero).padStart(2, "0")}`;
  const elegidas = (b.piezas || []).filter((p) => p.incluida);
  const destacada = elegidas.find((p) => p.imagen && ["linkedin", "blog", "youtube"].includes(p.red)) || null;
  const resto = elegidas.filter((p) => p !== destacada);
  const articulos = resto.filter((p) => ["linkedin", "blog", "youtube"].includes(p.red));
  const enRedes = resto.filter((p) => !["linkedin", "blog", "youtube"].includes(p.red));
  const urlD = destacada ? esc(conUtm(destacada.url, campana)) : "";
  const bloqueDestacado = destacada
    ? `<tr><td class="caja" style="padding:24px 32px 6px"><a href="${urlD}"><img src="${esc(destacada.imagen)}" width="536" alt="" style="display:block;width:100%;max-width:536px;height:auto;border:0;border-radius:8px"></a></td></tr>
<tr><td class="caja" style="padding:16px 32px 30px">${meta(destacada)}
<h2 style="margin:0 0 10px;font:700 24px/1.25 ${SANS};color:${TINTA}"><a href="${urlD}" style="color:${TINTA};text-decoration:none">${esc(destacada.titulo)}</a></h2>
<p style="margin:0 0 20px;font:17px/1.65 ${SERIF};color:${TINTA}">${esc(destacada.resumen)}</p>
<a href="${urlD}" style="display:inline-block;background:${TINTA};color:#fff;text-decoration:none;padding:13px 22px;border-radius:8px;font:600 15px/1 ${SANS}">${boton(destacada)} →</a></td></tr>`
    : "";
  const pie = redesPie.map(([n, u]) => `<a href="${esc(conUtm(u, campana))}" style="color:${GRIS}">${n}</a>`).join(" · ");
  const vacio = elegidas.length ? "" : `<tr><td class="caja" style="padding:0 32px 24px"><p style="margin:0;font:16px/1.6 ${SANS};color:${GRIS}">No hay piezas marcadas.</p></td></tr>`;

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(b.asunto)}</title>
<style>@media (max-width:520px){.foto,.texto{display:block!important;width:100%!important;padding:0!important}.foto img{width:100%!important;margin:0 0 14px}.caja{padding-left:18px!important;padding-right:18px!important}h1{font-size:27px!important}}</style></head>
<body style="margin:0;padding:0;background:${BG}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(b.previa)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BG}"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:${PAPEL};border:1px solid ${LINEA};border-radius:12px">
<tr><td class="caja" style="padding:30px 32px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="font:700 22px/1 ${SERIF};color:${TINTA}">Æ <span style="font:700 12px/1 ${SANS};vertical-align:middle">ÆTERNAL FLOW</span></td>
<td align="right" style="font:13px/1.4 ${SANS};color:${GRIS}">Notas de taller · nº ${esc(b.numero)} · ${esc(nombreMes(b.mes))}</td></tr></table></td></tr>
<tr><td class="caja" style="padding:30px 32px 8px">
<h1 style="margin:0 0 18px;font:700 32px/1.15 ${SANS};color:${TINTA}">${esc(b.titular || b.asunto)}</h1>
${parrafos(b.intro)}</td></tr>
${bloqueDestacado}
<tr><td class="caja" style="padding:0 32px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${seccion("Artículos", articulos, campana)}${seccion("En redes", enRedes, campana)}</table></td></tr>
${vacio}
<tr><td class="caja" style="padding:4px 32px 32px">${parrafos(b.despedida)}
<p style="margin:0;font:14px/1.5 ${SANS};color:${GRIS}">Æternal Flow · Software que elimina trabajo, no que lo añade.</p></td></tr>
</table>
<p style="max-width:600px;margin:16px auto 0;font:12px/1.6 ${SANS};color:${GRIS};text-align:center">${pie}<br>
Recibes este correo porque te apuntaste en aeternal-flow.es. <a href="{{ unsubscribe }}" style="color:${GRIS}">Darse de baja</a>.</p>
</td></tr></table></body></html>`;
}

export const REDES_PIE = [
  ["LinkedIn", "https://www.linkedin.com/in/robertodiazv/"],
  ["Instagram", "https://www.instagram.com/aeternal_flow/"],
  ["Pinterest", "https://es.pinterest.com/AeternalFlow"],
  ["TikTok", "https://www.tiktok.com/@aeternalflow"],
  ["Web", "https://aeternal-flow.es/"],
];
