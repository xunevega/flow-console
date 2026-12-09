// Uniones entre acciones: "depende-de" (mover A desplaza B), "movida-desde" (solo rastro)
// y "flujo" (A resuelve, B ejecuta; puede llevar la instrucción).
import { nuevoId, copia, ErrorAgenda } from "./almacen.mjs";
import { validarInstruccion, programadaParaDe } from "./disparadores.mjs";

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

/** Cambiar la instrucción de una unión "flujo" (el tipo y los extremos no cambian). */
export function editarVinculo(db, id, { instruccion }) {
  return db.cambiar((d) => {
    const v = d.vinculos.find((x) => x.id === id);
    if (!v) throw new ErrorAgenda("No existe esa unión.", 404);
    if (v.tipo !== "flujo") throw new ErrorAgenda("Solo las uniones de flujo llevan instrucción.", 400);
    v.instruccion = validarInstruccion(instruccion, d.flujos);
    // Si el destino ya tenía el flujo armado por esta unión, se rearma con la instrucción nueva.
    for (const e of d.ejecuciones) {
      if (e.vinculoId === id && e.estado === "programada") {
        const destino = d.acciones.find((a) => a.id === e.accionId);
        if (!v.instruccion) {
          e.estado = "cancelada";
          if (destino) destino.programadaPara = null;
          continue;
        }
        e.instruccion = copia(v.instruccion);
        e.flujoId = v.instruccion.flujoId;
        if (destino) {
          e.programadaPara = programadaParaDe(destino, v.instruccion);
          destino.programadaPara = e.programadaPara;
        }
      }
    }
    return copia(v);
  });
}
