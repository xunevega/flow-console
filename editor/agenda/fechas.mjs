// Fechas en "hora de pared": "YYYY-MM-DD" y "YYYY-MM-DDTHH:mm", sin zona ni segundos.
// Toda la aritmética va con Date.UTC para que el resultado no dependa de la zona del proceso
// (así "T-1d" sobre el día del cambio de hora cae a la misma hora de pared).

export const HORA_POR_DEFECTO = "09:00";
const RE_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;
const RE_HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;
const RE_ISO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

const dos = (n) => String(n).padStart(2, "0");

export function esFecha(s) {
  const m = RE_FECHA.exec(String(s ?? ""));
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
export const esHora = (s) => RE_HORA.test(String(s ?? ""));

function aMs(iso) {
  const m = RE_ISO.exec(iso);
  if (!m) throw new Error(`fecha y hora no válida: ${iso}`);
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
}
function deMs(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${dos(d.getUTCMonth() + 1)}-${dos(d.getUTCDate())}T${dos(d.getUTCHours())}:${dos(d.getUTCMinutes())}`;
}

export function sumarMinutos(iso, minutos) {
  return deMs(aMs(iso) + minutos * 60_000);
}
export function minutosEntre(desde, hasta) {
  return Math.round((aMs(hasta) - aMs(desde)) / 60_000);
}
export function sumarDias(fecha, dias) {
  return sumarMinutos(`${fecha}T00:00`, dias * 1440).slice(0, 10);
}
/** 0 = domingo … 6 = sábado */
export function diaSemana(fecha) {
  return new Date(aMs(`${fecha}T00:00`)).getUTCDay();
}

export function normalizarFecha(fecha, hora) {
  if (!esFecha(fecha)) throw new Error(`fecha no válida: ${fecha}`);
  const h = hora ?? HORA_POR_DEFECTO;
  if (!esHora(h)) throw new Error(`hora no válida: ${h}`);
  return `${fecha}T${h}`;
}

/** "2026-12-15T09:07:00+01:00" → "2026-12-15T09:07" (la hora de pared tal cual viene). */
export function recortarIso(s) {
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(String(s ?? ""));
  return m ? `${m[1]}T${m[2]}` : null;
}

/** La hora de pared de ahora en la zona de Roberto (el servidor corre en UTC). */
export function ahoraLocal(zona = process.env.AGENDA_ZONA || "Europe/Madrid", ahora = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(ahora).map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
