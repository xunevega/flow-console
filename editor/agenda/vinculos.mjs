// Uniones entre acciones: "depende-de" (mover A desplaza B), "movida-desde" (solo rastro)
// y "flujo" (A resuelve, B ejecuta; puede llevar la instrucción).
import { nuevoId, copia, ErrorAgenda } from "./almacen.mjs";
import { validarInstruccion } from "./disparadores.mjs";

export const TIPOS_VINCULO = ["depende-de", "movida-desde", "flujo"];

export function crearVinculo(db, { from, to, tipo, instruccion = null }) {
  return db.cambiar((d) => {
    if (!TIPOS_VINCULO.includes(tipo)) throw new ErrorAgenda("Tipo de unión desconocido.", 400);
    if (from === to) throw new ErrorAgenda("Una acción no se puede unir consigo misma.", 400);
    for (const id of [from, to]) {
      if (!d.acciones.some((a) => a.id === id)) throw new ErrorAgenda("No existe esa acción.", 404);
    }
    if (d.vinculos.some((v) => v.from === from && v.to === to && v.tipo === tipo)) {
      throw new ErrorAgenda("Esas dos acciones ya están unidas así.");
    }
    const v = {
      id: nuevoId("v"),
      from,
      to,
      tipo,
      instruccion: tipo === "flujo" ? validarInstruccion(instruccion, d.flujos) : null,
    };
    d.vinculos.push(v);
    return copia(v);
  });
}

export function listarVinculos(db, accionId = null) {
  const l = db.datos.vinculos;
  return copia(accionId ? l.filter((v) => v.from === accionId || v.to === accionId) : l);
}

export function borrarVinculo(db, id) {
  return db.cambiar((d) => {
    const antes = d.vinculos.length;
    d.vinculos = d.vinculos.filter((v) => v.id !== id);
    if (d.vinculos.length === antes) throw new ErrorAgenda("No existe esa unión.", 404);
    return { ok: true };
  });
}
