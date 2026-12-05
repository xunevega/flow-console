// Llamadas a la API. Un 401 devuelve a la pantalla de entrada.
export class ErrorApi extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

let alCaducar = () => {};
export const siCaducaLaSesion = (fn) => { alCaducar = fn; };

export async function api(ruta, { metodo = "GET", cuerpo } = {}) {
  const r = await fetch(ruta, {
    method: metodo,
    headers: cuerpo !== undefined ? { "Content-Type": "application/json" } : {},
    body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
    credentials: "same-origin",
  });
  const datos = await r.json().catch(() => ({}));
  if (r.status === 401 && ruta !== "/api/login") alCaducar();
  if (!r.ok) throw new ErrorApi(r.status, datos.error || `Error ${r.status}`);
  return datos;
}

export const get = (ruta) => api(ruta);
export const post = (ruta, cuerpo = {}) => api(ruta, { metodo: "POST", cuerpo });
export const patch = (ruta, cuerpo = {}) => api(ruta, { metodo: "PATCH", cuerpo });
export const put = (ruta, cuerpo = {}) => api(ruta, { metodo: "PUT", cuerpo });
export const borrar = (ruta) => api(ruta, { metodo: "DELETE" });

export function leerArchivo(archivo) {
  return new Promise((ok, mal) => {
    const lector = new FileReader();
    lector.onload = () => ok(lector.result);
    lector.onerror = () => mal(new Error("No se pudo leer el archivo."));
    lector.readAsDataURL(archivo);
  });
}

export async function subirArchivo(archivo) {
  if (archivo.size > 200 * 1024 * 1024) throw new Error("El archivo pasa de 200 MB.");
  return post("/api/media", { dataUrl: await leerArchivo(archivo) });
}
