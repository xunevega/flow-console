// Calendar dates are chosen in Madrid, independently of the server's TZ.
export const ZONA_ESTADISTICAS = "Europe/Madrid";
const DAY = 86400000;
const iso = date => date.toISOString().slice(0, 10);
const madridDate = new Intl.DateTimeFormat("sv-SE", { timeZone: ZONA_ESTADISTICAS, year: "numeric", month: "2-digit", day: "2-digit" });

export function hoyMadrid(now = new Date()) { return madridDate.format(now); }
export function mesAnterior(year, month) { return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 }; }

export function rangoMes(year, month, now = new Date()) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) throw new Error("Mes inválido");
  const inicio = new Date(Date.UTC(year, month - 1, 1));
  const finMes = iso(new Date(Date.UTC(year, month, 0)));
  const desde = iso(inicio), hoy = hoyMadrid(now);
  const hasta = desde > hoy ? null : finMes < hoy ? finMes : hoy;
  return { desde, hasta, finMes, inicio, fin: hasta ? new Date(`${hasta}T00:00:00Z`) : null };
}

const dias = (desde, hasta) => hasta ? Math.round((Date.parse(hasta) - Date.parse(desde)) / DAY) + 1 : 0;
const publico = rango => ({ desde: rango.desde, hasta: rango.hasta, dias: dias(rango.desde, rango.hasta) });

export function periodosComparables(year, month, now = new Date()) {
  const actual = rangoMes(year, month, now), ant = mesAnterior(year, month);
  const anterior = rangoMes(ant.year, ant.month, now);
  const n = dias(actual.desde, actual.hasta), max = Number(anterior.finMes.slice(8));
  anterior.hasta = n ? `${anterior.desde.slice(0, 8)}${String(Math.min(n, max)).padStart(2, "0")}` : null;
  anterior.fin = anterior.hasta ? new Date(`${anterior.hasta}T00:00:00Z`) : null;
  const comparable = n > 0 && n <= max;
  const comparacion = {
    zonaHoraria: ZONA_ESTADISTICAS, criterio: "mismos_dias",
    actual: publico(actual), anterior: publico(anterior),
    mesEnCurso: actual.hasta === hoyMadrid(now),
    comparable,
    motivo: !n ? "El periodo aún no ha comenzado." : n > max ? "El mes anterior no tiene el mismo número de días; los totales no son comparables." : "",
  };
  return { actual, anterior, comparacion };
}

// Providers can return 200 while omitting recent days. A previous total is only
// exposed when the same end day is actually available on both sides.
export function comparacionFuente(plan, { baseDisponible = false, fechaFinalDatos = null, fechaFinalAnterior = null, motivo = "", zonaHorariaDatos = null } = {}) {
  const c = { ...plan.comparacion, fechaFinalDatos, fechaFinalAnterior, zonaHorariaDatos };
  if (!c.comparable) return c;
  const razon = motivo || (!baseDisponible ? "No hay una base equivalente disponible." : "")
    || (c.mesEnCurso ? "El día actual está en curso; aún no hay un cierre equivalente." : "")
    || (fechaFinalDatos !== c.actual.hasta || fechaFinalAnterior !== c.anterior.hasta ? "La fuente no confirma datos hasta el mismo día en ambos periodos." : "");
  return { ...c, comparable: !razon, motivo: razon };
}

// Convert local midnight to an instant, including Madrid's 23/25-hour DST days.
const madridParts = new Intl.DateTimeFormat("en-GB", { timeZone: ZONA_ESTADISTICAS, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
export function inicioDiaMadrid(fecha) {
  const target = Date.parse(`${fecha}T00:00:00Z`);
  let instant = target;
  for (let i = 0; i < 3; i += 1) {
    const p = Object.fromEntries(madridParts.formatToParts(new Date(instant)).filter(p => p.type !== "literal").map(p => [p.type, Number(p.value)]));
    instant += target - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  }
  return instant;
}
export function limitesMadrid(rango) {
  if (!rango.hasta) return null;
  const siguiente = iso(new Date(Date.parse(`${rango.hasta}T00:00:00Z`) + DAY));
  return { desde: inicioDiaMadrid(rango.desde), hasta: inicioDiaMadrid(siguiente) - 1 };
}
