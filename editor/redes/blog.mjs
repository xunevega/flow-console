// Blog de aeternal-flow.es: la misma API PHP del hosting que usaba Flow 2 (publicar.php) y aviso a
// buscadores (IndexNow) si hay clave. Token en AETERNAL_BLOG_API_TOKEN (o BLOG_API_TOKEN).
import { pedir } from "./comun.mjs";

export const CATEGORIAS = {
  "Facturación": "cat-amber",
  "Automatización": "cat-blue",
  "IA aplicada": "cat-blue",
  "Datos": "cat-teal",
};

export function slugify(texto) {
  return String(texto || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "entrada";
}

export function cortarEnPalabra(texto, max) {
  const t = String(texto || "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const corte = t.slice(0, max);
  return `${corte.slice(0, Math.max(corte.lastIndexOf(" "), max - 20)).trim()}…`;
}

const textoDeHtml = (html) =>
  String(html || "").replace(/<(br|\/p|\/h[1-6]|\/li|\/blockquote)\b[^>]*>/gi, "\n").replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"');

// Las imágenes de Flow (/imagenes/…) pasan a URL completa para que el blog las pueda mostrar.
const absolutas = (html, base) => String(html || "").replace(/(src|href)="\/(imagenes|videos)\//g, `$1="${base}/$2/`);

export function cuerpoBlog(p, base) {
  const plano = textoDeHtml(p.texto);
  const parrafos = plano.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const palabras = plano.split(/\s+/).filter(Boolean).length;
  const imagen = p.imagen ? base + p.imagen : "";
  const categoria = CATEGORIAS[p.categoria] ? p.categoria : "Datos";
  return {
    slug: p.slug?.trim() ? slugify(p.slug) : `${slugify(p.titulo)}-${String(p.id || "").replace(/-/g, "").slice(0, 6)}`,
    title: p.titulo.trim(),
    category: categoria,
    cat_class: CATEGORIAS[categoria],
    minutes: Math.max(1, Math.min(99, Math.ceil(palabras / 190))),
    excerpt: p.extracto?.trim() || cortarEnPalabra(parrafos.join(" "), 220),
    lede: p.entradilla?.trim() || cortarEnPalabra(parrafos[0] || plano, 300),
    body: absolutas(p.texto, base),
    image_url: imagen,
    media_url: imagen,
    cta_note: "",
    cta_text: "",
    cta_href: "contacto.php",
    published: 1,
  };
}

export function crearBlog({ url = "https://aeternal-flow.es/api/publicar.php", token = "", web = "https://aeternal-flow.es", indexNowKey = "", fetchImpl = fetch }) {
  async function avisarBuscadores(direccion) {
    if (!indexNowKey) return;
    const sitio = new URL(web);
    await fetchImpl("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host: sitio.host, key: indexNowKey, keyLocation: `${sitio.origin}/${indexNowKey}.txt`, urlList: [direccion] }),
      signal: AbortSignal.timeout(30000),
    }).catch(() => {});
  }

  return {
    async estado() {
      return token
        ? { conectado: true, detalle: `Publica en ${new URL(web).host}.` }
        : { conectado: false, detalle: "Falta el token del blog (AETERNAL_BLOG_API_TOKEN) en el servidor." };
    },
    async publicar(p, base) {
      if (!token) throw new Error("Blog: falta el token del blog (AETERNAL_BLOG_API_TOKEN) en el servidor.");
      if (!p.titulo?.trim()) throw new Error("Pon un título.");
      if (!textoDeHtml(p.texto).trim()) throw new Error("El artículo está vacío.");
      const cuerpo = cuerpoBlog(p, base);
      const { cuerpo: r } = await pedir(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "X-Blog-Token": token, "Content-Type": "application/json" },
        body: JSON.stringify(cuerpo),
        fetchImpl,
      }, "Blog");
      if (r.ok === false) throw new Error(`Blog: ${r.message || "no lo ha aceptado"}`);
      const direccion = r.url || `${web.replace(/\/$/, "")}/blog.php?post=${r.slug || cuerpo.slug}`;
      await avisarBuscadores(direccion);
      return { url: direccion };
    },
  };
}
