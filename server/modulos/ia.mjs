// Escritura con IA: de una idea sale el texto maestro, y del texto maestro una versión por canal
// siguiendo las reglas de cada canal y la voz de Roberto. La IA nunca publica: solo propone.
import { one, q } from "../db.mjs";
import { fallo, ruta, texto } from "../http.mjs";
import { chatJson, generarImagen } from "../openai.mjs";
import { instruccionVoz } from "./voz.mjs";
import { cargarProyecto, contextoProyecto } from "./proyectos.mjs";
import { cargarPieza } from "./piezas.mjs";

export const REGLAS_CANAL = {
  linkedin: "Post de LinkedIn de 700 a 1.200 caracteres. La primera línea es el gancho y se entiende sola. Párrafos cortos. Máximo 3 hashtags al final. Sin emojis decorativos. Sin enlaces en el cuerpo salvo que sean imprescindibles.",
  pinterest: "Pin de Pinterest. Campo titulo: máximo 100 caracteres, descriptivo y con la palabra clave. Campo texto: descripción de 200 a 400 caracteres, sin hashtags, que diga qué va a encontrar quien pulse. El enlace va aparte, no lo pongas en el texto.",
  instagram: "Pie de foto de Instagram de 600 a 1.000 caracteres. Primera línea con gancho. Cierra con una pregunta o invitación concreta. De 3 a 6 hashtags al final. En el campo imagen describe en una frase la imagen ideal para acompañarlo.",
  youtube: "Short de YouTube. Campo titulo: máximo 70 caracteres. Campo texto: guion de 35 a 45 segundos para decir a cámara, con indicaciones visuales entre corchetes [así]. Después del guion, una línea en blanco y una descripción de 2 frases para el vídeo.",
  tiktok: "Vídeo de TikTok. Campo texto: pie de 150 a 300 caracteres con 3 a 5 hashtags. En el campo guion: guion de 20 a 40 segundos con indicaciones visuales entre corchetes.",
  newsletter: "Newsletter por correo. Campo titulo: asunto de máximo 60 caracteres, que despierte curiosidad sin clickbait. Campo texto: el cuerpo en Markdown, cercano, de 250 a 600 palabras, que cuente lo esencial del texto maestro y termine con un enlace o llamada a la acción.",
  linkedin_articulo: "Artículo de LinkedIn: el texto maestro completo en Markdown, con título.",
  blog: "Artículo de blog: el texto maestro completo en Markdown, con título.",
};

const COPIA_DIRECTA = new Set(["blog", "linkedin_articulo"]);

async function contexto(proyectoId) {
  const [voz, proyecto] = await Promise.all([instruccionVoz(), cargarProyecto(proyectoId)]);
  return { voz, proyecto: contextoProyecto(proyecto) };
}

export async function escribirMaestro({ idea, titulo = "", proyecto_id = null, extension = "media" }) {
  if (!texto(idea)) throw fallo(400, "Escribe primero la idea.");
  const { voz, proyecto } = await contexto(proyecto_id);
  const largo = { corta: "350 a 500 palabras", media: "700 a 1.000 palabras", larga: "1.200 a 1.600 palabras" }[extension] || "700 a 1.000 palabras";
  const r = await chatJson(
    `${voz}\n\nEscribes el texto maestro de una pieza: un artículo de blog en Markdown de ${largo}, con subtítulos (##), que luego se adaptará a otros canales. Nada de introducciones genéricas. Devuelve JSON {"titulo": "...", "texto": "..."}; el texto no repite el título.`,
    `${proyecto ? `${proyecto}\n\n` : ""}${titulo ? `Título provisional: ${titulo}\n\n` : ""}Idea:\n${idea}`,
  );
  return { titulo: texto(r.titulo, 300) || titulo, texto: String(r.texto || "").trim() };
}

export async function escribirVersion(pieza, canalId, { voz, proyecto }) {
  if (COPIA_DIRECTA.has(canalId)) return { titulo: pieza.titulo, texto: pieza.texto };
  const reglas = REGLAS_CANAL[canalId];
  if (!reglas) throw fallo(400, `No hay reglas de escritura para ${canalId}.`);
  const r = await chatJson(
    `${voz}\n\nAdaptas un texto maestro a un canal. ${reglas}\nNo inventes datos, cifras ni clientes que no estén en el texto o en la ficha del proyecto. Devuelve JSON {"titulo": "...", "texto": "...", "imagen": "...", "guion": "..."} (deja vacíos los campos que no apliquen).`,
    `${proyecto ? `${proyecto}\n\n` : ""}Título: ${pieza.titulo}\n\nTexto maestro:\n${String(pieza.texto || pieza.idea).slice(0, 14000)}`,
  );
  const resultado = { titulo: texto(r.titulo, 300) || pieza.titulo, texto: String(r.texto || "").trim() };
  if (canalId === "tiktok" && r.guion) resultado.opciones = { guion: String(r.guion).trim() };
  if (r.imagen) resultado.sugerenciaImagen = texto(r.imagen, 500);
  return resultado;
}

async function aplicar(v, propuesta) {
  const opciones = { ...(v.opciones || {}), ...(propuesta.opciones || {}) };
  if (propuesta.sugerenciaImagen) opciones.sugerencia_imagen = propuesta.sugerenciaImagen;
  return one(
    `UPDATE versiones SET titulo=$2, texto=$3, texto_generado=$3, opciones=$4::jsonb, actualizada=now()
     WHERE id=$1 AND estado='borrador' RETURNING *`,
    [v.id, propuesta.titulo, propuesta.texto, JSON.stringify(opciones)],
  );
}

export function montarIa(app) {
  // Idea → texto maestro (no guarda nada: la pantalla decide).
  app.post("/api/ia/maestro", ruta(async (req) => escribirMaestro(req.body || {})));

  // Genera las versiones en borrador de una pieza (todas o las indicadas).
  app.post("/api/piezas/:id/generar", ruta(async (req) => {
    const pieza = await cargarPieza(req.params.id);
    if (!texto(pieza.texto) && !texto(pieza.idea)) throw fallo(400, "La pieza no tiene texto ni idea.");
    const pedidos = Array.isArray(req.body?.canales) && req.body.canales.length ? req.body.canales : null;
    const objetivo = pieza.versiones.filter((v) => v.estado === "borrador" && (!pedidos || pedidos.includes(v.canal)));
    if (!objetivo.length) throw fallo(409, "No hay versiones en borrador que generar.");
    const ctx = await contexto(pieza.proyecto_id);
    const resultados = await Promise.all(objetivo.map(async (v) => {
      try {
        await aplicar(v, await escribirVersion(pieza, v.canal, ctx));
        return { canal: v.canal, ok: true };
      } catch (error) {
        return { canal: v.canal, ok: false, error: error.message };
      }
    }));
    await q("UPDATE piezas SET actualizada = now() WHERE id = $1", [pieza.id]);
    return { resultados, pieza: await cargarPieza(pieza.id) };
  }));

  app.post("/api/versiones/:id/generar", ruta(async (req) => {
    const v = await one("SELECT * FROM versiones WHERE id = $1", [req.params.id]);
    if (!v) throw fallo(404, "Versión no encontrada.");
    if (v.estado !== "borrador") throw fallo(409, "Solo se reescriben versiones en borrador. Desaprueba primero.");
    const pieza = await one("SELECT * FROM piezas WHERE id = $1", [v.pieza_id]);
    const propuesta = await escribirVersion(pieza, v.canal, await contexto(pieza.proyecto_id));
    return aplicar(v, propuesta);
  }));

  // Imagen para una versión o pieza a partir de una descripción.
  app.post("/api/ia/imagen", ruta(async (req) => {
    const prompt = texto(req.body?.prompt, 3000);
    if (!prompt) throw fallo(400, "Describe la imagen.");
    const formato = { cuadrada: "1024x1024", vertical: "1024x1536", horizontal: "1536x1024" }[req.body?.formato] || "1024x1024";
    return generarImagen(`${prompt}\n\nEstilo: fotografía o ilustración limpia, sin texto incrustado.`, { tamano: formato });
  }));

  // Hashtags sugeridos para un texto.
  app.post("/api/ia/hashtags", ruta(async (req) => {
    const t = texto(req.body?.texto, 6000);
    if (!t) throw fallo(400, "Falta el texto.");
    const r = await chatJson(
      'Propones hashtags en español para redes. Devuelve JSON {"hashtags": ["#..."]} con 3 a 6 hashtags específicos, nada genérico como #marketing o #emprendimiento.',
      `Canal: ${texto(req.body?.canal, 40) || "instagram"}\n\n${t}`,
      { temperatura: 0.4, maxTokens: 200 },
    );
    return { hashtags: (r.hashtags || []).map((h) => `#${String(h).replace(/^#+/, "").replace(/\s+/g, "")}`).filter((h) => h.length > 1).slice(0, 6) };
  }));

  app.get("/api/ia/reglas", ruta(async () => ({ reglas: REGLAS_CANAL })));
}

