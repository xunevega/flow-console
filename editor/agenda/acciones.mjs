// Acciones: alta, consulta con dos lecturas, resolver (con propagación por uniones "flujo"),
// mover (con cascada por "depende-de"), cancelar y reabrir.
import { esFecha, esHora, normalizarFecha, sumarMinutos, minutosEntre } from "./fechas.mjs";
import { nuevoId, copia, ErrorAgenda } from "./almacen.mjs";
import { programadaParaDe, recalcularProgramadaPara, validarInstruccion } from "./disparadores.mjs";

export const AREAS = ["azul", "morado", "naranja", "rosa"];
const ESTADOS = ["pendiente", "resuelto", "fallida", "cancelada"];

function objeto(x, nombre) {
  if (x == null) return {};
  if (typeof x !== "object" || Array.isArray(x)) throw new ErrorAgenda(`«${nombre}» tiene que ser un objeto.`, 400);
  return x;
}
function texto(x, max) {
  return typeof x === "string" ? x.slice(0, max) : "";
}
/** Duración del bloque en el calendario (minutos, de 15 en 15; 60 por defecto). */
function minutos(x) {
  const n = Number.parseInt(x ?? 60, 10);
  if (!Number.isFinite(n)) return 60;
  return Math.max(15, Math.min(24 * 60, Math.round(n / 15) * 15));
}
function buscar(d, id) {
  const a = d.acciones.find((x) => x.id === id);
  if (!a) throw new ErrorAgenda("No existe esa acción.", 404);
  return a;
}

export function crearAccion(db, input, ahora = null) {
  return db.cambiar((d) => copia(insertarAccion(d, input, ahora)));
}

/** Uso interno (series): inserta sin abrir otra transacción. */
export function insertarAccion(d, input, ahora = null) {
  const titulo = texto(input?.titulo, 300).trim();
  if (!titulo) throw new ErrorAgenda("La acción necesita un título.", 400);
  if (!esFecha(input.fecha)) throw new ErrorAgenda("La fecha no es válida (AAAA-MM-DD).", 400);
  const hora = input.hora || null;
  if (hora && !esHora(hora)) throw new ErrorAgenda("La hora no es válida (HH:mm).", 400);
  const area = input.area || null;
  if (area && !AREAS.includes(area)) throw new ErrorAgenda("Área desconocida.", 400);
  const duracionDias = Math.max(1, Math.min(366, Number.parseInt(input.duracionDias ?? 1, 10) || 1));
  const duracionMin = minutos(input.duracionMin);
  const accion = {
    id: nuevoId("t"),
    titulo,
    fecha: input.fecha,
    hora,
    duracionDias,
    duracionMin,
    estado: "pendiente",
    planeado: normalizarFecha(input.fecha, hora),
    resueltoEl: null,
    programadaPara: null,
    ejecutadoEl: null,
    notas: texto(input.notas, 20_000),
    contexto: objeto(input.contexto, "contexto"),
    params: objeto(input.params, "params"),
    area,
    serieId: input.serieId || null,
    instruccion: validarInstruccion(input.instruccion ?? null, d.flujos),
    ultimoError: null,
    creada: ahora,
  };
  d.acciones.push(accion);
  return accion;
}

export function obtenerAccion(db, id) {
  return copia(db.datos.acciones.find((a) => a.id === id) ?? null);
}

export function listarAcciones(db, { desde, hasta, lectura = "planeado" }) {
  if (!esFecha(desde) || !esFecha(hasta)) throw new ErrorAgenda("Rango de fechas no válido.", 400);
  const dentro = (f) => f >= desde && f <= hasta;
  const lista = db.datos.acciones.filter((a) =>
    lectura === "resuelto" ? a.resueltoEl != null && dentro(a.resueltoEl.slice(0, 10)) : dentro(a.fecha),
  );
  const clave = (a) => (lectura === "resuelto" ? a.resueltoEl : normalizarFecha(a.fecha, a.hora));
  return copia(lista.sort((x, y) => clave(x).localeCompare(clave(y))));
}

/** La última ejecución de la acción (la más reciente, sea cual sea su estado). */
export function ejecucionDe(db, accionId) {
  const lista = db.datos.ejecuciones.filter((e) => e.accionId === accionId);
  return copia(lista.at(-1) ?? null);
}

function armar(d, accion, instruccion, vinculo, ahora) {
  if (d.ejecuciones.some((e) => e.accionId === accion.id && e.estado === "programada")) return null;
  const programadaPara = programadaParaDe(accion, instruccion);
  const id = nuevoId("e");
  const marca = (programadaPara ?? ahora).replace(/-/g, "").replace(":", "").replace("T", "_");
  const ej = {
    id,
    runId: `r_${marca}_${id.slice(-6)}`,
    instruccionDe: vinculo ? "vinculo" : "accion",
    vinculoId: vinculo?.id ?? null,
    accionId: accion.id,
    accionIds: [accion.id],
    desdeId: vinculo?.from ?? null,
    flujoId: instruccion.flujoId,
    instruccion: copia(instruccion),
    programadaPara,
    estado: "programada",
    creada: ahora,
    iniciada: null,
    terminada: null,
    intentos: 0,
    respuesta: null,
    error: null,
  };
  d.ejecuciones.push(ej);
  accion.programadaPara = programadaPara;
  return ej;
}

/**
 * Resolver = "ya no me queda nada por hacer". Si hay instrucción (propia o de una unión "flujo"
 * entrante), deja el flujo armado para el día de la acción. Por cada unión "flujo" saliente,
 * resuelve también el destino con la instrucción de la unión (que manda sobre la propia).
 * Idempotente: resolver lo ya resuelto no crea otra ejecución.
 */
export function resolverAccion(db, id, ahora) {
  return db.cambiar((d) => {
    const raiz = buscar(d, id);
    if (raiz.estado === "cancelada") throw new ErrorAgenda("no se puede resolver una acción cancelada");
    if (raiz.estado === "resuelto") return { resueltas: [], ejecuciones: [] };
    if (raiz.estado === "fallida") {
      // "Lo he hecho yo": vuelve al color de hecho sin lanzar nada.
      raiz.estado = "resuelto";
      raiz.resueltoEl ??= ahora;
      raiz.programadaPara = null;
      raiz.ultimoError = null;
      return { resueltas: [copia(raiz)], ejecuciones: [] };
    }

    const resueltas = [];
    const ejecuciones = [];
    const vistas = new Set([raiz.id]);
    const entrante = raiz.instruccion
      ? null
      : d.vinculos.find((v) => v.to === raiz.id && v.tipo === "flujo" && v.instruccion);
    const cola = [{ accion: raiz, instruccion: raiz.instruccion ?? entrante?.instruccion ?? null, vinculo: entrante ?? null }];

    while (cola.length) {
      const { accion, instruccion, vinculo } = cola.shift();
      accion.estado = "resuelto";
      accion.resueltoEl = ahora;
      accion.ultimoError = null;
      resueltas.push(accion);
      if (instruccion) {
        const ej = armar(d, accion, instruccion, vinculo, ahora);
        if (ej) ejecuciones.push(ej);
      }
      for (const v of d.vinculos) {
        if (v.from !== accion.id || v.tipo !== "flujo" || vistas.has(v.to)) continue;
        vistas.add(v.to);
        const destino = d.acciones.find((a) => a.id === v.to);
        if (!destino || destino.estado !== "pendiente") continue;
        cola.push({ accion: destino, instruccion: v.instruccion ?? destino.instruccion, vinculo: v.instruccion ? v : null });
      }
    }
    return { resueltas: copia(resueltas), ejecuciones: copia(ejecuciones) };
  });
}

/**
 * Mover una acción: sus "depende-de" salientes se desplazan lo mismo (en anchura, sin bucles),
 * y cualquier ejecución armada se recalcula al día nuevo. `planeado` no se toca.
 */
export function moverAccion(db, id, fecha, hora, ahora) {
  if (!esFecha(fecha)) throw new ErrorAgenda("La fecha no es válida (AAAA-MM-DD).", 400);
  if (hora && !esHora(hora)) throw new ErrorAgenda("La hora no es válida (HH:mm).", 400);
  return db.cambiar((d) => {
    const raiz = buscar(d, id);
    const delta = minutosEntre(normalizarFecha(raiz.fecha, raiz.hora), normalizarFecha(fecha, hora || null));
    raiz.fecha = fecha;
    raiz.hora = hora || null;
    const movidas = [raiz];
    const vistas = new Set([raiz.id]);
    const cola = [raiz.id];
    while (cola.length) {
      const actual = cola.shift();
      for (const v of d.vinculos) {
        if (v.from !== actual || v.tipo !== "depende-de" || vistas.has(v.to)) continue;
        vistas.add(v.to);
        const b = d.acciones.find((a) => a.id === v.to);
        if (!b) continue;
        const n = sumarMinutos(normalizarFecha(b.fecha, b.hora), delta);
        b.fecha = n.slice(0, 10);
        if (b.hora != null) b.hora = n.slice(11);
        movidas.push(b);
        cola.push(b.id);
      }
    }
    for (const a of movidas) recalcularProgramadaPara(db, a.id);
    return { movidas: copia(movidas) };
  });
}

export function cancelarAccion(db, id, ahora) {
  return db.cambiar((d) => {
    const a = buscar(d, id);
    a.estado = "cancelada";
    a.programadaPara = null;
    for (const e of d.ejecuciones) {
      if (e.accionId === id && e.estado === "programada") {
        e.estado = "cancelada";
        e.terminada = ahora;
      }
    }
    return copia(a);
  });
}

export function reabrirAccion(db, id) {
  return db.cambiar((d) => {
    const a = buscar(d, id);
    if (a.estado !== "cancelada") throw new ErrorAgenda("Solo se reabre una acción cancelada.");
    a.estado = "pendiente";
    a.resueltoEl = null;
    a.programadaPara = null;
    a.ultimoError = null;
    return copia(a);
  });
}

/** Cambia los datos de la acción (no la fecha: para eso está moverAccion). */
export function editarAccion(db, id, cambios, ahora) {
  return db.cambiar((d) => {
    const a = buscar(d, id);
    const c = cambios || {};
    if (c.titulo !== undefined) {
      const t = texto(c.titulo, 300).trim();
      if (!t) throw new ErrorAgenda("La acción necesita un título.", 400);
      a.titulo = t;
    }
    if (c.notas !== undefined) a.notas = texto(c.notas, 20_000);
    if (c.area !== undefined) {
      if (c.area && !AREAS.includes(c.area)) throw new ErrorAgenda("Área desconocida.", 400);
      a.area = c.area || null;
    }
    if (c.contexto !== undefined) a.contexto = objeto(c.contexto, "contexto");
    if (c.params !== undefined) a.params = objeto(c.params, "params");
    if (c.duracionMin !== undefined) a.duracionMin = minutos(c.duracionMin);
    if (c.duracionDias !== undefined) a.duracionDias = Math.max(1, Math.min(366, Number.parseInt(c.duracionDias, 10) || 1));
    if (c.instruccion !== undefined) {
      a.instruccion = validarInstruccion(c.instruccion, d.flujos);
      // Si ya estaba resuelta, se vuelve a armar con la instrucción nueva.
      if (a.estado === "resuelto") {
        for (const e of d.ejecuciones) {
          if (e.accionId === id && e.estado === "programada" && e.instruccionDe === "accion") {
            e.estado = "cancelada";
            e.terminada = ahora;
            a.programadaPara = null;
          }
        }
        if (a.instruccion && !a.ejecutadoEl) armar(d, a, a.instruccion, null, ahora);
      }
    }
    return copia(a);
  });
}

export function borrarAccion(db, id, ahora) {
  return db.cambiar((d) => {
    buscar(d, id);
    d.acciones = d.acciones.filter((a) => a.id !== id);
    d.vinculos = d.vinculos.filter((v) => v.from !== id && v.to !== id);
    for (const e of d.ejecuciones) {
      if (e.accionId === id && e.estado === "programada") {
        e.estado = "cancelada";
        e.terminada = ahora;
      }
    }
    return { ok: true };
  });
}

export { ESTADOS };
