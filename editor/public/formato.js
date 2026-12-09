// Formato compatible con LinkedIn.
// - limpiarHtml: deja solo lo que el editor de artículos de LinkedIn entiende.
// - aPublicacion: convierte el artículo en texto para una publicación normal (los posts no admiten
//   formato, así que negritas y cursivas se escriben con letras Unicode, como explica linkedhelper).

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

// ---------- Texto para publicación ----------
const BASES = {
  b: { A: 0x1d5d4, a: 0x1d5ee, d: 0x1d7ec },
  i: { A: 0x1d608, a: 0x1d622, d: null },
  bi: { A: 0x1d63c, a: 0x1d656, d: 0x1d7ec },
};

export function estilizar(texto, est = {}) {
  const clave = est.b && est.i ? "bi" : est.b ? "b" : est.i ? "i" : null;
  if (!clave && !est.u && !est.s) return texto;
  let out = "";
  for (const ch of texto.normalize("NFD")) {
    const c = ch.codePointAt(0);
    let r = ch;
    if (clave) {
      const base = BASES[clave];
      if (c >= 65 && c <= 90) r = String.fromCodePoint(base.A + c - 65);
      else if (c >= 97 && c <= 122) r = String.fromCodePoint(base.a + c - 97);
      else if (c >= 48 && c <= 57 && base.d) r = String.fromCodePoint(base.d + c - 48);
    }
    const esMarca = c >= 0x300 && c <= 0x36f;
    if (!esMarca && ch.trim()) {
      if (est.u) r += "̲";
      if (est.s) r += "̶";
    }
    out += r;
  }
  return out;
}

function enLinea(n, est) {
  if (n.nodeType === 3) return estilizar(n.nodeValue.replace(/\s+/g, " "), est);
  if (n.nodeType !== 1) return "";
  const t = n.tagName;
  if (t === "BR") return "\n";
  if (t === "IMG") return "";
  if (t === "UL" || t === "OL") return "\n" + lista(n, est, "   ");
  const e = { ...est };
  if (t === "STRONG" || t === "B") e.b = true;
  if (t === "EM" || t === "I") e.i = true;
  if (t === "U") e.u = true;
  if (t === "S") e.s = true;
  const dentro = [...n.childNodes].map((c) => enLinea(c, e)).join("");
  if (t === "A") {
    const href = n.getAttribute("href") || "";
    const visible = n.textContent.trim();
    if (href && visible !== href && visible.replace(/^https?:\/\//, "") !== href.replace(/^https?:\/\//, "")) return `${dentro} (${href})`;
  }
  return dentro;
}

function lista(n, est, sangria = "") {
  let i = 0;
  return [...n.children]
    .filter((li) => li.tagName === "LI")
    .map((li) => `${sangria}${n.tagName === "OL" ? `${++i}.` : sangria ? "◦" : "•"} ${[...li.childNodes].map((c) => enLinea(c, est)).join("").trim()}`)
    .join("\n");
}

export function aPublicacion(titulo, html, hashtags = []) {
  const doc = new DOMParser().parseFromString(`<body>${html || ""}</body>`, "text/html");
  const parrafos = [];
  if (titulo?.trim()) parrafos.push(estilizar(titulo.trim(), { b: true }));
  for (const n of doc.body.childNodes) {
    const t = n.nodeType === 1 ? n.tagName : "#";
    let p = "";
    if (t === "H2" || t === "H3") p = enLinea(n, { b: true });
    else if (t === "UL" || t === "OL") p = lista(n, {});
    else if (t === "BLOCKQUOTE") p = `“${enLinea(n, { i: true }).trim()}”`;
    else if (t === "HR") p = "⸻";
    else p = enLinea(n, {});
    p = p.split("\n").map((l) => l.replace(/[ \t]+$/g, "")).join("\n").trim();
    if (p) parrafos.push(p);
  }
  if (hashtags.length) parrafos.push(hashtags.map((h) => "#" + h).join(" "));
  return parrafos.join("\n\n").replace(/\n{3,}/g, "\n\n");
}

export function normalizarHashtag(t) {
  const h = String(t || "").replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "").slice(0, 100);
  return /^\d*$/.test(h) ? "" : h;
}
