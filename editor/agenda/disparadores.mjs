// Cuándo hará el flujo su efecto (programadaPara), a partir del día de la acción de destino.
import { normalizarFecha, sumarMinutos, esHora, HORA_POR_DEFECTO } from "./fechas.mjs";
import { ErrorAgenda } from "./almacen.mjs";

export function calcularProgramadaPara(fecha, hora, d) {
  if (!d || d.tipo === "manual") throw new Error("disparador manual no tiene programadaPara");
  if (d.tipo === "dia-destino") return normalizarFecha(fecha, d.hora ?? HORA_POR_DEFECTO);
  if (d.tipo === "relativo") return sumarMinutos(normalizarFecha(fecha, hora), d.offsetMinutos);
  throw new Error(`disparador desconocido: ${d.tipo}`);
}

/** null si el disparador es manual (solo se lanza con el botón). */
export function programadaParaDe(accion, instruccion) {
  if (instruccion.disparador.tipo === "manual") return null;
  return calcularProgramadaPara(accion.fecha, accion.hora, instruccion.disparador);
}

/** Tras mover una acción: su ejecución armada pasa al día nuevo. */
export function recalcularProgramadaPara(db, accionId) {
  const d = db.datos;
  const accion = d.acciones.find((a) => a.id === accionId);
  if (!accion) return;
  for (const ej of d.ejecuciones) {
    if (ej.accionId !== accionId || ej.estado !== "programada") continue;
    ej.programadaPara = programadaParaDe(accion, ej.instruccion);
    accion.programadaPara = ej.programadaPara;
  }
}

export function validarInstruccion(i, flujos) {
  if (i == null) return null;
  if (typeof i !== "object") throw new ErrorAgenda("La instrucción no es válida.", 400);
  if (!i.flujoId || !flujos.some((f) => f.id === i.flujoId)) throw new ErrorAgenda("Elige un flujo que exista.", 400);
  const payload = i.payload ?? {};
  if (typeof payload !== "object" || Array.isArray(payload)) throw new ErrorAgenda("Los datos del flujo tienen que ser un objeto JSON.", 400);
  return { flujoId: i.flujoId, payload, disparador: validarDisparador(i.disparador) };
}

export function validarDisparador(d) {
  if (!d || d.tipo === "dia-destino") {
    const hora = d?.hora || null;
    if (hora && !esHora(hora)) throw new ErrorAgenda("La hora del disparador no es válida.", 400);
    return hora ? { tipo: "dia-destino", hora } : { tipo: "dia-destino" };
  }
  if (d.tipo === "manual") return { tipo: "manual" };
  if (d.tipo === "relativo") {
    const n = Number(d.offsetMinutos);
    if (!Number.isInteger(n) || Math.abs(n) > 60 * 24 * 366) throw new ErrorAgenda("El desfase del disparador no es válido.", 400);
    return { tipo: "relativo", offsetMinutos: n };
  }
  throw new ErrorAgenda("Tipo de disparador desconocido.", 400);
}
