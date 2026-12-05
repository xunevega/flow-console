// Utilidades HTTP compartidas.
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const fallo = (status, message) => new HttpError(status, message);

// Envuelve un manejador async: devuelve JSON y traduce errores a respuestas.
export const ruta = (fn) => async (req, res) => {
  try {
    const valor = await fn(req, res);
    if (!res.headersSent) res.json(valor ?? { ok: true });
  } catch (error) {
    const status = error.status && error.status >= 400 && error.status < 600 ? error.status : 500;
    if (status >= 500) console.error(`${req.method} ${req.path}:`, error);
    if (!res.headersSent) res.status(status).json({ error: error.message || "Error inesperado" });
  }
};

export const texto = (valor, max = 10000) => String(valor ?? "").trim().slice(0, max);

export function urlSegura(valor) {
  try {
    const u = new URL(String(valor || ""));
    return ["http:", "https:"].includes(u.protocol) ? u.toString() : "";
  } catch {
    return "";
  }
}

// Llamada a una API externa con mensaje de error legible.
export async function pedir(url, opciones = {}, nombre = "API") {
  const { timeout = 45000, ...resto } = opciones;
  const r = await fetch(url, { ...resto, signal: AbortSignal.timeout(timeout) });
  const crudo = await r.text();
  let cuerpo = {};
  try {
    cuerpo = crudo ? JSON.parse(crudo) : {};
  } catch {
    cuerpo = { message: crudo.slice(0, 300) };
  }
  if (!r.ok) {
    const mensaje = cuerpo?.error?.message || cuerpo?.error_description || cuerpo?.message
      || (typeof cuerpo?.error === "string" ? cuerpo.error : "") || `respondió ${r.status}`;
    throw Object.assign(new Error(`${nombre}: ${String(mensaje).slice(0, 300)}`), { status: 502, upstream: r.status, cuerpo });
  }
  return { cuerpo, respuesta: r };
}
