// Newsletter mensual: junta todo lo publicado en un mes, venga de donde venga.
// - Artículos de LinkedIn publicados desde Flow (articulos.json).
// - Piezas de Instagram, Pinterest, YouTube y blog publicadas desde Flow (publicaciones.json).
// - Entradas del blog de aeternal-flow.es que no salieron de Flow (se leen de blog.php).
// Un mismo texto en varios sitios (el artículo de LinkedIn y su copia en el blog) es UNA pieza
// que dice dónde salió.

export const NOMBRE_RED = { linkedin: "LinkedIn", blog: "blog", pinterest: "Pinterest", instagram: "Instagram", youtube: "YouTube" };
const ORDEN_RED = ["linkedin", "blog", "youtube", "pinterest", "instagram"];

const textoPlano = (html) =>
  String(html || "").replace(/<(br|\/p|\/h[1-6]|\/li)\b[^>]*>/gi, " ").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
    .replace(/\s+/g, " ").trim();

export function resumir(texto, max = 260) {
  const t = textoPlano(texto);
  if (t.length <= max) return t;
  const corte = t.slice(0, max);
  const punto = corte.lastIndexOf(". ");
  if (punto > max * 0.5) return corte.slice(0, punto + 1);
  return `${corte.slice(0, Math.max(corte.lastIndexOf(" "), max - 30)).trim()}…`;
}

const normal = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const minutos = (texto) => Math.max(1, Math.round(textoPlano(texto).split(" ").filter(Boolean).length / 190));
const absoluta = (ruta, base) => (!ruta ? "" : /^https?:\/\//.test(ruta) ? ruta : base ? `${base}${ruta.startsWith("/") ? "" : "/"}${ruta}` : "");

/** Entradas de la portada del blog (blog.php): título, dirección, fecha, categoría, minutos, extracto e imagen. */
export function leerPortadaBlog(html, web = "https://aeternal-flow.es") {
  const entradas = [];
  for (const [, bloque] of String(html || "").matchAll(/<article class="post-card">([\s\S]*?)<\/article>/g)) {
    const enlace = bloque.match(/<h2><a href="([^"]+)">([\s\S]*?)<\/a><\/h2>/);
    if (!enlace) continue;
    const img = bloque.match(/<img src="([^"]+)"/);
    const desdeWeb = (u) => new URL(u.replace(/&amp;/g, "&"), `${web.replace(/\/$/, "")}/`).href;
    entradas.push({
      titulo: textoPlano(enlace[2]),
      url: desdeWeb(enlace[1]),
      fecha: bloque.match(/<time datetime="([\d-]+)"/)?.[1] || "",
      categoria: textoPlano(bloque.match(/<span class="cat[^"]*">([\s\S]*?)<\/span>/)?.[1] || ""),
      min: Number(bloque.match(/<span>(\d+) min<\/span>/)?.[1]) || null,
      resumen: textoPlano(bloque.match(/<p class="excerpt">([\s\S]*?)<\/p>/)?.[1] || ""),
      imagen: img ? desdeWeb(img[1]) : "",
    });
  }
  return entradas;
}

/** Fecha de publicación en Madrid (AAAA-MM-DD). */
export function diaMadrid(iso) {
  if (!iso) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/**
 * Todo lo publicado en el mes «AAAA-MM» (o en todo el tiempo si mes = "todo"), ya unido por pieza.
 * Cada pieza: { clave, titulo, resumen, imagen, url, fecha, redes[], categoria, min, red, newsletterSuelta }
 */
export function piezasDelMes({ mes, articulos = [], publicaciones = [], blogWeb = [], base = "" }) {
  const enMes = (dia) => Boolean(dia) && (mes === "todo" || dia.startsWith(mes));
  const piezas = [];
  const porTitulo = new Map();
  const porUrl = new Map();
  const apuntar = (p) => {
    piezas.push(p);
    porTitulo.set(normal(p.titulo), p);
    for (const u of p.urls) porUrl.set(u, p);
  };
  const juntar = (p, red, url) => {
    if (!p.redes.includes(red)) p.redes.push(red);
    if (url && !p.urls.includes(url)) {
      p.urls.push(url);
      porUrl.set(url, p);
    }
  };

  for (const a of articulos) {
    const dia = diaMadrid(a.publicado?.fecha);
    if (!a.publicado || !enMes(dia) || !a.titulo?.trim()) continue;
    const blog = a.republicado?.redes?.blog?.url || "";
    const p = {
      clave: `linkedin:${a.id}`, red: "linkedin", titulo: a.titulo.trim(), resumen: resumir(a.cuerpo), imagen: absoluta(a.portada, base),
      url: blog || a.publicado.url || "", urls: [a.publicado.url, blog].filter(Boolean), fecha: dia, redes: ["linkedin"],
      categoria: "Artículo", min: minutos(a.cuerpo), newsletterSuelta: Boolean(a.newsletter?.campanaId),
    };
    if (blog) p.redes.push("blog");
    apuntar(p);
  }

  for (const q of publicaciones) {
    const dia = diaMadrid(q.publicado?.fecha);
    if (!q.publicado || !enMes(dia)) continue;
    const url = q.publicado.url || "";
    const titulo = (q.titulo || "").trim() || resumir(q.texto, 70);
    const misma = porUrl.get(url) || porTitulo.get(normal(titulo));
    if (misma) {
      juntar(misma, q.red, url);
      if (q.red === "blog" && url) misma.url = url;
      continue;
    }
    apuntar({
      clave: `${q.red}:${q.id}`, red: q.red, titulo, resumen: resumir(q.extracto || q.texto), imagen: absoluta(q.imagen || q.miniatura, base),
      url, urls: [url].filter(Boolean), fecha: dia, redes: [q.red],
      categoria: q.red === "blog" ? q.categoria || "Blog" : NOMBRE_RED[q.red] || q.red, min: q.red === "blog" ? minutos(q.texto) : null, newsletterSuelta: false,
    });
  }

  for (const e of blogWeb) {
    if (!enMes(e.fecha)) continue;
    const misma = porUrl.get(e.url) || porTitulo.get(normal(e.titulo));
    if (misma) {
      juntar(misma, "blog", e.url);
      misma.url = e.url; // el blog se lee sin cuenta: mejor que LinkedIn o una red
      if (!misma.imagen && e.imagen) misma.imagen = e.imagen;
      if (misma.red !== "linkedin" && e.min) misma.min = e.min;
      continue;
    }
    apuntar({
      clave: `web:${e.url}`, red: "blog", titulo: e.titulo, resumen: e.resumen, imagen: e.imagen, url: e.url, urls: [e.url],
      fecha: e.fecha, redes: ["blog"], categoria: e.categoria || "Blog", min: e.min, newsletterSuelta: false,
    });
  }

  for (const p of piezas) {
    p.redes.sort((a, b) => ORDEN_RED.indexOf(a) - ORDEN_RED.indexOf(b));
    delete p.urls;
  }
  // Lo más largo primero (artículos), y dentro, lo más reciente.
  const peso = (p) => (["linkedin", "blog"].includes(p.red) ? 0 : p.red === "youtube" ? 1 : 2);
  return piezas.sort((a, b) => peso(a) - peso(b) || b.fecha.localeCompare(a.fecha));
}
