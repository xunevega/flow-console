// Newsletter con Brevo (la misma cuenta y lista que usaba Flow 2): el artículo entero, maquetado como
// correo (portada, título, texto con sus imágenes y un botón al blog). Crea una campaña para la lista y
// la manda; en modo «preparar» la deja como borrador en Brevo.
import { pedir } from "./redes/comun.mjs";

const BREVO = "https://api.brevo.com/v3";
const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const ESTILOS = {
  p: "margin:0 0 16px",
  h1: "font:700 26px/1.25 Helvetica,Arial,sans-serif;margin:0 0 18px;color:#23211d",
  h2: "font:700 21px/1.3 Helvetica,Arial,sans-serif;margin:28px 0 10px;color:#23211d",
  h3: "font:700 18px/1.3 Helvetica,Arial,sans-serif;margin:22px 0 8px;color:#23211d",
  blockquote: "margin:18px 0;padding:4px 0 4px 16px;border-left:3px solid #c9bfae;color:#5a544a;font-style:italic",
  ul: "margin:0 0 16px;padding-left:22px",
  ol: "margin:0 0 16px;padding-left:22px",
  li: "margin:0 0 6px",
  a: "color:#3f5bd9",
  img: "display:block;width:100%;max-width:548px;height:auto;border:0;border-radius:6px;margin:18px 0",
  hr: "border:0;border-top:1px solid #e3ded4;margin:24px 0",
};

/** El cuerpo del artículo con estilos en línea (los correos no leen hojas de estilo). */
export function cuerpoCorreo(html, base) {
  return String(html || "")
    .replace(/(src|href)="\/(imagenes|videos)\//g, `$1="${base}/$2/`)
    .replace(/<(p|h1|h2|h3|blockquote|ul|ol|li|a|img|hr)\b([^>]*)>/gi, (todo, tag, attrs) => {
      const t = tag.toLowerCase();
      const limpio = attrs.replace(/\s(style|class)="[^"]*"/gi, "");
      const extra = t === "img" ? ' width="548"' : t === "a" ? ' target="_blank"' : "";
      return `<${t}${limpio}${extra} style="${ESTILOS[t]}">`;
    });
}

export function htmlNewsletter(articulo, { base, enlace = "" }) {
  const portada = articulo.portada ? `<img src="${esc(base + articulo.portada)}" alt="" width="548" style="display:block;width:100%;max-width:548px;height:auto;border:0;border-radius:6px;margin:0 0 22px">` : "";
  const boton = enlace
    ? `<p style="margin:28px 0 4px;text-align:center"><a href="${esc(enlace)}" target="_blank" style="display:inline-block;background:#23211d;color:#fffdf9;text-decoration:none;font:600 15px/1 Helvetica,Arial,sans-serif;padding:14px 22px;border-radius:6px">Leerlo en la web</a></p>`
    : "";
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(articulo.titulo)}</title></head>
<body style="margin:0;background:#f4f2ee;padding:24px 12px;font-family:Georgia,'Times New Roman',serif;color:#23211d">
<div style="max-width:600px;margin:0 auto;background:#fffdf9;border:1px solid #e3ded4;border-radius:10px;padding:28px 26px;font-size:17px;line-height:1.6">
<p style="margin:0 0 18px;font:600 12px/1.4 Helvetica,Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#8a8275">Æternal Flow</p>
${portada}<h1 style="${ESTILOS.h1}">${esc(articulo.titulo)}</h1>
${cuerpoCorreo(articulo.cuerpo, base)}
${boton}
</div>
<p style="max-width:600px;margin:14px auto 0;font:12px/1.5 Helvetica,Arial,sans-serif;color:#8a8275;text-align:center">Recibes este correo porque te apuntaste en aeternal-flow.es. <a href="{{ unsubscribe }}" style="color:#8a8275">Darse de baja</a>.</p>
</body></html>`;
}

export function crearNewsletter({ entorno = {}, fetchImpl = fetch }) {
  const clave = String(entorno.BREVO_API_KEY || "").trim();
  const nombreLista = entorno.BREVO_LIST_NAME || "Newsletter Æternal Flow";
  const remitente = { name: entorno.NEWSLETTER_NOMBRE || "Roberto Díaz · Æternal Flow", email: entorno.NEWSLETTER_REMITENTE || "roberto@aeternal-flow.es" };
  let listaId = null;

  const brevo = async (metodo, ruta, cuerpo) =>
    (await pedir(`${BREVO}${ruta}`, {
      method: metodo,
      fetchImpl,
      timeout: 30000,
      headers: { "api-key": clave, "Content-Type": "application/json", Accept: "application/json" },
      ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
    }, "Brevo")).cuerpo;

  async function lista() {
    if (listaId) return listaId;
    const r = await brevo("GET", "/contacts/lists?limit=50&offset=0");
    const l = (r.lists || []).find((x) => x.name === nombreLista);
    if (!l) throw new Error(`Newsletter: no existe la lista «${nombreLista}» en Brevo.`);
    listaId = l.id;
    return listaId;
  }

  return {
    configurado: Boolean(clave),
    /** Crea la campaña; si enviar, la manda ya. */
    async publicar(articulo, { base, enlace, enviar = true }) {
      if (!clave) throw new Error("Newsletter: falta BREVO_API_KEY en el servidor.");
      const campana = await brevo("POST", "/emailCampaigns", {
        name: `Flow · ${articulo.titulo}`.slice(0, 200),
        subject: articulo.titulo,
        previewText: String(articulo.cuerpo || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 140),
        sender: remitente,
        recipients: { listIds: [await lista()] },
        htmlContent: htmlNewsletter(articulo, { base, enlace }),
      });
      if (enviar) await brevo("POST", `/emailCampaigns/${campana.id}/sendNow`);
      return { campanaId: campana.id, enviada: enviar };
    },
    /** Newsletter mensual: crea la campaña como borrador o, si ya existe, la actualiza. Nunca la envía. */
    async borrador({ nombre, asunto, previa = "", html, campanaId = null }) {
      if (!clave) throw new Error("Newsletter: falta BREVO_API_KEY en el servidor.");
      const datos = { name: String(nombre).slice(0, 200), subject: asunto, previewText: String(previa).slice(0, 200), sender: remitente, htmlContent: html };
      if (campanaId) {
        try {
          await brevo("PUT", `/emailCampaigns/${campanaId}`, datos);
          return { campanaId, nueva: false };
        } catch (e) {
          // Borrada en Brevo o ya enviada: se crea otra.
          if (![400, 404].includes(e.status)) throw e;
        }
      }
      const c = await brevo("POST", "/emailCampaigns", { ...datos, recipients: { listIds: [await lista()] } });
      return { campanaId: c.id, nueva: true };
    },
  };
}
