// Cliente mínimo de OpenAI: texto en JSON e imágenes.
import { config } from "./config.mjs";
import { pedir, fallo } from "./http.mjs";
import { guardarBytes } from "./media.mjs";

function clave() {
  if (!config.openai.key) throw fallo(503, "Falta OPENAI_API_KEY: la IA no está disponible.");
  return config.openai.key;
}

export const iaDisponible = () => Boolean(config.openai.key);

export async function chatJson(sistema, usuario, { temperatura = 0.7, maxTokens = 4000 } = {}) {
  const { cuerpo } = await pedir("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${clave()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: config.openai.textModel,
      temperature: temperatura,
      max_tokens: maxTokens,
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: sistema }, { role: "user", content: usuario }],
    }),
    timeout: 120000,
  }, "OpenAI");
  const contenido = cuerpo?.choices?.[0]?.message?.content || "{}";
  try {
    return JSON.parse(contenido);
  } catch {
    throw fallo(502, "OpenAI devolvió una respuesta que no es JSON.");
  }
}

export async function generarImagen(prompt, { tamano = "1024x1024" } = {}) {
  const { cuerpo } = await pedir("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: { Authorization: `Bearer ${clave()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: config.openai.imageModel, prompt: String(prompt).slice(0, 4000), size: tamano, n: 1 }),
    timeout: 180000,
  }, "OpenAI imágenes");
  const dato = cuerpo?.data?.[0];
  if (dato?.b64_json) return guardarBytes(Buffer.from(dato.b64_json, "base64"), "image/png");
  if (dato?.url) {
    const r = await fetch(dato.url, { signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw fallo(502, "No se pudo descargar la imagen generada.");
    return guardarBytes(Buffer.from(await r.arrayBuffer()), r.headers.get("content-type") || "image/png");
  }
  throw fallo(502, "OpenAI no devolvió ninguna imagen.");
}
