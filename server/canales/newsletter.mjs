// Newsletter con Brevo: una versión más de la pieza. Al enviarse, crea una campaña para la
// lista y la manda. Las altas públicas (formulario de la web) están en ../newsletter-publico.mjs.
import { config } from "../config.mjs";
import { guardarDoc, leerDoc } from "../db.mjs";
import { pedir } from "../http.mjs";
import { urlPublica } from "../media.mjs";
import { escapar, markdownAHtml, marcarEnlaces } from "./comun.mjs";

const BREVO = "https://api.brevo.com/v3";

export async function brevo(metodo, ruta, cuerpo) {
  if (!config.brevo.key) throw new Error("Falta BREVO_API_KEY.");
  const { cuerpo: res } = await pedir(`${BREVO}${ruta}`, {
    method: metodo,
    headers: { "api-key": config.brevo.key, "Content-Type": "application/json", Accept: "application/json" },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    timeout: 30000,
  }, "Brevo");
  return res;
}

// Busca la lista por nombre y la crea si no existe. Se guarda su id.
export async function listaId({ crear = false } = {}) {
  const guardada = await leerDoc("newsletter:lista");
  if (guardada?.id) return guardada.id;
  const listas = await brevo("GET", "/contacts/lists?limit=50&offset=0");
  let lista = (listas.lists || []).find((l) => l.name === config.brevo.listName);
  if (!lista && crear) {
    const carpetas = await brevo("GET", "/contacts/folders?limit=10&offset=0");
    const carpeta = carpetas.folders?.[0]?.id || (await brevo("POST", "/contacts/folders", { name: "Æternal Flow" })).id;
    lista = await brevo("POST", "/contacts/lists", { name: config.brevo.listName, folderId: carpeta });
  }
  if (!lista) throw new Error(`No existe la lista «${config.brevo.listName}» en Brevo.`);
  await guardarDoc("newsletter:lista", { id: lista.id });
  return lista.id;
}

export function htmlCorreo(v, { pie = "" } = {}) {
  const cuerpo = markdownAHtml(marcarEnlaces(v.texto, "newsletter", v.id || "prueba"));
  const imagen = v.imagen_url ? `<img src="${escapar(urlPublica(v.imagen_url))}" alt="" width="548" style="display:block;width:100%;max-width:548px;height:auto;border:0;border-radius:6px;margin:0 0 18px">` : "";
  return `<!doctype html><html lang="es"><body style="margin:0;background:#f4f2ee;padding:24px 12px;font-family:Georgia,'Times New Roman',serif;color:#23211d">
<div style="max-width:600px;margin:0 auto;background:#fffdf9;border:1px solid #e3ded4;border-radius:10px;padding:28px 26px;font-size:17px;line-height:1.6">
<p style="margin:0 0 18px;font:600 12px/1.4 Helvetica,Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#8a8275">Æternal Flow</p>
${imagen}${cuerpo.replace(/<h2>/g, '<h2 style="font:700 20px/1.3 Helvetica,Arial,sans-serif;margin:26px 0 8px">').replace(/<a (?![^>]*style=)/g, '<a style="color:#3f5bd9" ')}
</div>
<p style="max-width:600px;margin:14px auto 0;font:12px/1.5 Helvetica,Arial,sans-serif;color:#8a8275;text-align:center">${pie || 'Recibes este correo porque te apuntaste en aeternal-flow.es. <a href="{{ unsubscribe }}" style="color:#8a8275">Darse de baja</a>.'}</p>
</body></html>`;
}

export async function enviarPrueba(v) {
  const html = htmlCorreo(v).replace("{{ unsubscribe }}", "#");
  await brevo("POST", "/smtp/email", { sender: config.brevo.sender, to: [{ email: config.brevo.sender.email }], subject: `[Prueba] ${v.titulo}`, htmlContent: html });
  return { ok: true, a: config.brevo.sender.email };
}

export const newsletter = {
  id: "newsletter",
  nombre: "Newsletter",
  manual: false,
  necesitaTitulo: true,
  async estado() {
    if (!config.brevo.key) return { conectado: false, detalle: "Falta BREVO_API_KEY." };
    try {
      const id = await listaId();
      const lista = await brevo("GET", `/contacts/lists/${id}`);
      return { conectado: true, detalle: `Lista «${lista.name}»: ${lista.uniqueSubscribers ?? lista.totalSubscribers ?? 0} suscriptores.` };
    } catch (error) {
      return { conectado: false, detalle: error.message };
    }
  },
  comprobar(v) {
    const errores = [];
    if (!v.titulo?.trim()) errores.push("El correo necesita asunto (el título de la versión).");
    if (!v.texto?.trim()) errores.push("El correo está vacío.");
    return errores;
  },
  async enviar(v) {
    const id = await listaId();
    const campana = await brevo("POST", "/emailCampaigns", {
      name: `Flow · ${v.titulo}`.slice(0, 200),
      subject: v.titulo,
      previewText: v.opciones?.preencabezado || "",
      sender: config.brevo.sender,
      recipients: { listIds: [id] },
      htmlContent: htmlCorreo(v),
    });
    await brevo("POST", `/emailCampaigns/${campana.id}/sendNow`);
    return { url: "", resultado: { campanaId: campana.id, listaId: id } };
  },
};
