// Series: una regla de repetición (RRULE mínima) que genera acciones, con tramos de params.
// Reglas: FREQ=DAILY[;INTERVAL=n][;COUNT=n] y FREQ=WEEKLY[;INTERVAL=n][;BYDAY=MO,TU,...][;COUNT=n].
// Sin COUNT hace falta una fecha de fin.
import { esFecha, esHora, sumarDias, diaSemana } from "./fechas.mjs";
import { nuevoId, copia, ErrorAgenda } from "./almacen.mjs";
import { insertarAccion } from "./acciones.mjs";
import { validarInstruccion } from "./disparadores.mjs";

const DIAS = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
const MAXIMO = 366;

export function expandir(regla, inicio, fin = null) {
  const partes = Object.fromEntries(
    String(regla || "").toUpperCase().split(";").filter(Boolean).map((p) => p.split("=")),
  );
  const freq = partes.FREQ;
  const conocidas = ["FREQ", "COUNT", "BYDAY", "INTERVAL"];
  if (!["DAILY", "WEEKLY"].includes(freq) || Object.keys(partes).some((k) => !conocidas.includes(k))) {
    throw new ErrorAgenda("regla no soportada", 400);
  }
  if (freq === "DAILY" && partes.BYDAY) throw new ErrorAgenda("regla no soportada", 400);
  const count = partes.COUNT ? Number(partes.COUNT) : null;
  if (count != null && !(Number.isInteger(count) && count > 0)) throw new ErrorAgenda("regla no soportada", 400);
  if (count == null && !fin) throw new ErrorAgenda("La serie necesita un número de veces (COUNT) o una fecha de fin.", 400);
  const intervalo = partes.INTERVAL ? Number(partes.INTERVAL) : 1;
  if (!(Number.isInteger(intervalo) && intervalo > 0)) throw new ErrorAgenda("regla no soportada", 400);
  let dias = null;
  if (freq === "WEEKLY") {
    const lista = partes.BYDAY ? partes.BYDAY.split(",") : null;
    if (lista && lista.some((x) => !(x in DIAS))) throw new ErrorAgenda("regla no soportada", 400);
    dias = new Set(lista ? lista.map((x) => DIAS[x]) : [diaSemana(inicio)]);
  }

  const fechas = [];
  const tope = Math.min(count ?? MAXIMO, MAXIMO);
  // Día a día desde el inicio, con aritmética UTC: el 31 va al 1, nunca se salta ni repite días.
  for (let i = 0; fechas.length < tope && i < MAXIMO * 7 * intervalo; i++) {
    const f = sumarDias(inicio, i);
    if (fin && f > fin) break;
    if (freq === "DAILY") {
      if (i % intervalo === 0) fechas.push(f);
    } else {
      const semana = Math.floor((i + ((diaSemana(inicio) + 6) % 7)) / 7); // semanas de lunes a domingo
      if (semana % intervalo === 0 && dias.has(diaSemana(f))) fechas.push(f);
    }
  }
  return fechas;
}

function validarTramos(tramos) {
  if (tramos == null) return [];
  if (!Array.isArray(tramos)) throw new ErrorAgenda("Los tramos tienen que ser una lista.", 400);
  return tramos.map((t) => {
    const desde = Number(t?.desde);
    const hasta = Number(t?.hasta);
    if (!Number.isInteger(desde) || !Number.isInteger(hasta) || desde < 1 || hasta < desde) {
      throw new ErrorAgenda("Cada tramo necesita «desde» y «hasta» (desde 1).", 400);
    }
    const params = t.params ?? {};
    if (typeof params !== "object" || Array.isArray(params)) throw new ErrorAgenda("Los params de un tramo tienen que ser un objeto.", 400);
    return { desde, hasta, params };
  });
}

export function crearSerie(db, input, ahora = null) {
  const titulo = String(input?.titulo ?? "").trim();
  if (!titulo) throw new ErrorAgenda("La serie necesita un título.", 400);
  if (!esFecha(input.inicio)) throw new ErrorAgenda("La fecha de inicio no es válida.", 400);
  if (input.fin && !esFecha(input.fin)) throw new ErrorAgenda("La fecha de fin no es válida.", 400);
  if (input.hora && !esHora(input.hora)) throw new ErrorAgenda("La hora no es válida.", 400);
  const tramos = validarTramos(input.tramos);
  const fechas = expandir(input.regla, input.inicio, input.fin || null);
  return db.cambiar((d) => {
    const instruccion = validarInstruccion(input.instruccion ?? null, d.flujos);
    const serie = {
      id: nuevoId("s"),
      titulo,
      regla: String(input.regla).toUpperCase(),
      inicio: input.inicio,
      fin: input.fin || null,
      hora: input.hora || null,
      tramos,
      instruccion,
      area: input.area || null,
    };
    d.series.push(serie);
    const acciones = fechas.map((fecha, i) => {
      const n = i + 1;
      const tramo = tramos.find((t) => n >= t.desde && n <= t.hasta);
      return insertarAccion(d, {
        titulo,
        fecha,
        hora: serie.hora,
        params: copia(tramo?.params ?? {}),
        notas: input.notas,
        area: serie.area,
        serieId: serie.id,
        instruccion,
      }, ahora);
    });
    return { serie: copia(serie), acciones: copia(acciones) };
  });
}
