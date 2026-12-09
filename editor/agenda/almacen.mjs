// Almacén de la agenda: un JSON en DATA_DIR (como los artículos), sin base de datos.
// Todo vive en memoria y cada cambio se escribe entero de forma atómica (tmp + rename).
// `cambiar(fn)` es la "transacción": si fn lanza, se deshace lo que hubiera tocado.
import fs from "node:fs";
import crypto from "node:crypto";

const VACIO = () => ({ version: 1, acciones: [], vinculos: [], series: [], flujos: [], ejecuciones: [], lienzo: {} });

export function crearAlmacen(ruta = null) {
  let datos = VACIO();
  if (ruta && fs.existsSync(ruta)) {
    datos = { ...VACIO(), ...JSON.parse(fs.readFileSync(ruta, "utf8")) };
  }
  function guardar() {
    if (!ruta) return;
    const tmp = ruta + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(datos, null, 1));
    fs.renameSync(tmp, ruta);
  }
  return {
    get datos() { return datos; },
    ruta,
    cambiar(fn) {
      const copia = structuredClone(datos);
      try {
        const r = fn(datos);
        guardar();
        return r;
      } catch (e) {
        datos = copia;
        throw e;
      }
    },
  };
}

export const nuevoId = (prefijo) => `${prefijo}_${crypto.randomBytes(6).toString("hex")}`;
export const copia = (x) => (x == null ? x : structuredClone(x));

/** Error de reglas de la agenda: la API lo devuelve como 409 (o 404 si no existe). */
export class ErrorAgenda extends Error {
  constructor(mensaje, status = 409) {
    super(mensaje);
    this.status = status;
  }
}
