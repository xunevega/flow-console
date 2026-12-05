// Blog de aeternal-flow.es: API PHP del hosting (publicar.php) y aviso a buscadores (IndexNow).
import { config } from "../config.mjs";
import { urlPublica } from "../media.mjs";
import { cortarEnPalabra, escapar, huella, markdownAHtml, markdownATexto, slugify } from "./comun.mjs";

const CATEGORIAS = [
  [/factur|facturae|xml|fiscal|impuesto|tribut/i, "Facturación", "cat-amber"],
  [/automat|workflow|flujo|proceso/i, "Automatización", "cat-blue"],
  [/\bia\b|inteligencia|modelo|llm|claude|openai|gener/i, "IA aplicada", "cat-blue"],
];

function categoria(v) {
  if (v.opciones?.categoria) return { category: v.opciones.categoria, cat_class: v.opciones.cat_class || "cat-teal" };
  const t = `${v.titulo} ${v.texto}`;
  const hit = CATEGORIAS.find(([re]) => re.test(t));
  return hit ? { category: hit[1], cat_class: hit[2] } : { category: "Datos", cat_class: "cat-teal" };
}

export function cuerpoBlog(v) {
  const plano = markdownATexto(v.texto);
  const parrafos = plano.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const imagen = v.imagen_url ? urlPublica(v.imagen_url) : "";
  const video = v.video_url ? urlPublica(v.video_url) : "";
  const media = imagen
    ? `<figure class="af-generated-media"><img src="${escapar(imagen)}" alt="" loading="lazy"></figure>\n`
    : video
      ? `<figure class="af-generated-media"><video src="${escapar(video)}" controls playsinline></video></figure>\n`
      : "";
  const palabras = plano.split(/\s+/).filter(Boolean).length;
  return {
    slug: v.opciones?.slug || `${slugify(v.titulo)}-${huella(v).slice(0, 6)}`,
    title: v.titulo,
    ...categoria(v),
    minutes: Math.max(1, Math.min(99, Math.ceil(palabras / 190))),
    excerpt: v.opciones?.extracto || cortarEnPalabra(parrafos.join(" "), 220),
    lede: v.opciones?.entradilla || cortarEnPalabra(parrafos[0] || plano, 300),
    body: media + markdownAHtml(v.texto),
    image_url: imagen,
    media_url: imagen || video,
    cta_note: "",
    cta_text: "",
    cta_href: "contacto.php",
    published: 1,
  };
}

async function avisarBuscadores(url) {
  if (!config.blog.indexNowKey || !url) return { estado: "sin_clave" };
  const sitio = new URL(config.web);
  const r = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host: sitio.host, key: config.blog.indexNowKey, keyLocation: `${sitio.origin}/${config.blog.indexNowKey}.txt`, urlList: [url] }),
    signal: AbortSignal.timeout(30000),
  }).catch((e) => ({ ok: false, status: e.message }));
  return { estado: r.ok ? "ok" : "error", codigo: r.status };
}

export const blog = {
  id: "blog",
  nombre: "Blog",
  manual: false,
  necesitaTitulo: true,
  async estado() {
    return config.blog.token
      ? { conectado: true, detalle: "API del blog configurada." }
      : { conectado: false, detalle: "Falta AETERNAL_BLOG_API_TOKEN." };
  },
  comprobar(v) {
    const errores = [];
    if (!v.titulo?.trim()) errores.push("El artículo necesita título.");
    if (!v.texto?.trim()) errores.push("El artículo está vacío.");
    return errores;
  },
  async enviar(v) {
    if (!config.blog.token) throw new Error("Falta AETERNAL_BLOG_API_TOKEN para publicar en el blog.");
    const cuerpo = cuerpoBlog(v);
    const r = await fetch(config.blog.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.blog.token}`, "X-Blog-Token": config.blog.token, "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(60000),
    });
    const crudo = await r.text();
    let res = {};
    try {
      res = crudo ? JSON.parse(crudo) : {};
    } catch {
      res = { message: crudo.slice(0, 300) };
    }
    if (!r.ok || res.ok === false) throw new Error(`Blog: ${res.error || res.message || `respondió ${r.status}`}`);
    const url = res.url || `${config.web.replace(/\/$/, "")}/blog.php?post=${res.slug || cuerpo.slug}`;
    const indexnow = await avisarBuscadores(url);
    return { url, resultado: { slug: res.slug || cuerpo.slug, indexnow } };
  },
};
