// Utilidades comunes a las redes: llamadas HTTP con errores legibles y ficheros JSON en DATA_DIR.
import fs from "node:fs/promises";
import path from "node:path";

export async function pedir(url, opciones = {}, red = "La red") {
  const { timeout = 60000, fetchImpl = fetch, ...resto } = opciones;
  let r;
  try {
    r = await fetchImpl(url, { ...resto, signal: AbortSignal.timeout(timeout) });
  } catch (e) {
    throw new Error(`${red}: no se ha podido contactar (${e.name === "TimeoutError" ? "tardó demasiado" : e.message}). Prueba otra vez en un rato.`);
  }
  const texto = await r.text();
  let cuerpo = {};
  try {
    cuerpo = texto ? JSON.parse(texto) : {};
  } catch {
    cuerpo = { message: texto.slice(0, 300) };
  }
  if (!r.ok || cuerpo.error) {
    const e = cuerpo.error;
    const msg = (typeof e === "object" ? e.message : e) || cuerpo.message || cuerpo.error_description || `respondió ${r.status}`;
    const error = new Error(`${red}: ${msg}`);
    error.status = r.status;
    throw error;
  }
  return { cuerpo, respuesta: r };
}

export function ficheroJson(dataDir, nombre) {
  const ruta = path.join(dataDir, nombre);
  return {
    async leer() {
      try {
        return JSON.parse(await fs.readFile(ruta, "utf8"));
      } catch {
        return null;
      }
    },
    async guardar(datos) {
      await fs.writeFile(ruta + ".tmp", JSON.stringify(datos), { mode: 0o600 });
      await fs.rename(ruta + ".tmp", ruta);
      return datos;
    },
    async borrar() {
      await fs.rm(ruta, { force: true });
    },
  };
}

export const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
