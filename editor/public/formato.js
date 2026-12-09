// Formato compatible con LinkedIn.
// - limpiarHtml: deja solo lo que el editor de artículos de LinkedIn entiende.

const MAPA = {
  B: "strong", STRONG: "strong", I: "em", EM: "em", U: "u", S: "s", STRIKE: "s", DEL: "s",
  P: "p", DIV: "p", H1: "h2", H2: "h2", H3: "h3", H4: "h3", H5: "h3", H6: "h3",
  UL: "ul", OL: "ol", LI: "li", TR: "p", BLOCKQUOTE: "blockquote", A: "a", BR: "br", IMG: "img", HR: "hr",
};
const FUERA = new Set(["SCRIPT", "STYLE", "META", "LINK", "TITLE", "HEAD", "NOSCRIPT", "IFRAME", "OBJECT", "EMBED", "SVG", "CANVAS", "VIDEO", "AUDIO", "FORM", "INPUT", "BUTTON", "SELECT", "TEXTAREA", "TEMPLATE"]);
const BLOQUES = new Set(["p", "h2", "h3", "ul", "ol", "blockquote", "hr", "img"]);

const esc = (t) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const escAttr = (t) => esc(t).replace(/"/g, "&quot;");

function enlaceSeguro(href) {
  const h = (href || "").trim();
  return /^(https?:|mailto:)/i.test(h) ? h : "";
}
function imagenSegura(src) {
  const s = (src || "").trim();
  if (s.startsWith("/imagenes/")) return s;
  try {
    const u = new URL(s, location.origin);
    if (u.origin === location.origin && u.pathname.startsWith("/imagenes/")) return u.pathname;
    if (u.protocol === "https:") return u.href;
  } catch {}
  return "";
}

function limpiarNodo(n) {
  if (n.nodeType === 3) return esc(n.nodeValue.replace(/ /g, " ").replace(/[ \t\r\n]+/g, " ")).replace(/^ $/, " ");
  if (n.nodeType !== 1 || FUERA.has(n.tagName)) return "";
  const hijos = () => [...n.childNodes].map(limpiarNodo).join("");
  let tag = MAPA[n.tagName];

  if (!tag && (n.tagName === "TD" || n.tagName === "TH")) return hijos() + " ";
  if (!tag) {
    // span y demás: se quitan, pero se respeta la negrita/cursiva que traigan en el estilo (Google Docs, Word).
    let dentro = hijos();
    const st = n.style || {};
    const peso = st.fontWeight;
    if (peso === "bold" || Number(peso) >= 600) dentro = `<strong>${dentro}</strong>`;
    if (st.fontStyle === "italic") dentro = `<em>${dentro}</em>`;
    if ((st.textDecoration || st.textDecorationLine || "").includes("line-through")) dentro = `<s>${dentro}</s>`;
    if (dentro.includes("<strong></strong>") || dentro.includes("<em></em>")) dentro = dentro.replace(/<(strong|em|s)><\/\1>/g, "");
    return dentro;
  }
  if (tag === "br") return "<br>";
  if (tag === "hr") return "<hr>";
  if (tag === "img") {
    const src = imagenSegura(n.getAttribute("src"));
    return src ? `<img src="${escAttr(src)}" alt="${escAttr(n.getAttribute("alt") || "")}">` : "";
  }
  const dentro = hijos();
  if (tag === "a") {
    const href = enlaceSeguro(n.getAttribute("href"));
    return href ? `<a href="${escAttr(href)}">${dentro}</a>` : dentro;
  }
  if (["strong", "em", "u", "s"].includes(tag)) {
    // Google Docs envuelve todo en <b style="font-weight:normal">: eso no es negrita.
    const peso = n.style?.fontWeight;
    if (tag === "strong" && (peso === "normal" || (Number(peso) && Number(peso) < 600))) return dentro;
    if (/<(p|h2|h3|ul|ol|blockquote|hr|img)[ >]/.test(dentro)) return dentro;
    return dentro.trim() ? `<${tag}>${dentro}</${tag}>` : dentro;
  }
  if (tag === "li") return `<li>${dentro}</li>`;
  if (tag === "ul" || tag === "ol") {
    // Sólo <li> dentro de una lista.
    const items = [...n.childNodes].map((c) => (c.nodeType === 1 && c.tagName === "LI" ? limpiarNodo(c) : (limpiarNodo(c).trim() ? `<li>${limpiarNodo(c)}</li>` : ""))).join("");
    return items ? `<${tag}>${items}</${tag}>` : "";
  }
  // Bloques (p, h2, h3, blockquote): si traen otros bloques dentro (p. ej. un div con párrafos), se aplanan.
  if (/<(p|h2|h3|ul|ol|blockquote|hr|img)[ >]/.test(dentro) && tag !== "blockquote") return dentro;
  if (!dentro.trim()) return "";
  return `<${tag}>${dentro}</${tag}>`;
}

export function limpiarHtml(html) {
  const doc = new DOMParser().parseFromString(`<body>${html || ""}</body>`, "text/html");
  const partes = [...doc.body.childNodes].map((n) => ({ html: limpiarNodo(n) })).filter((p) => p.html !== "");
  // Lo que queda suelto en la raíz (texto, negritas…) se agrupa en párrafos.
  let salida = "", suelto = "";
  const cerrar = () => {
    if (suelto.trim() && suelto.trim() !== "<br>") salida += `<p>${suelto.trim()}</p>`;
    suelto = "";
  };
  for (const p of partes) {
    const m = p.html.match(/^<(\w+)/);
    if (m && BLOQUES.has(m[1])) {
      cerrar();
      salida += p.html;
    } else {
      suelto += p.html;
    }
  }
  cerrar();
  return salida;
}

export function normalizarHashtag(t) {
  const h = String(t || "").replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "").slice(0, 100);
  return /^\d*$/.test(h) ? "" : h;
}
