// Fechas en hora de Madrid. Las fechas de calendario se guardan como YYYY-MM-DD.
const fmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Madrid",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function partesMadrid(date = new Date()) {
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}

export const hoyMadrid = (date = new Date()) => partesMadrid(date).fecha;

export const esFecha = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`));
export const esHora = (v) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(v || ""));

// Convierte fecha + hora de Madrid a un instante UTC (maneja el cambio de horario).
export function instanteMadrid(fecha, hora = "09:00") {
  const [y, m, d] = fecha.split("-").map(Number);
  const [hh, mm] = hora.split(":").map(Number);
  let guess = Date.UTC(y, m - 1, d, hh, mm);
  for (let i = 0; i < 3; i += 1) {
    const p = partesMadrid(new Date(guess));
    const [py, pm, pd] = p.fecha.split("-").map(Number);
    const [ph, pmin] = p.hora.split(":").map(Number);
    const diff = Date.UTC(y, m - 1, d, hh, mm) - Date.UTC(py, pm - 1, pd, ph, pmin);
    if (diff === 0) break;
    guess += diff;
  }
  return new Date(guess);
}

export function sumarDias(fecha, dias) {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function sumarMeses(fecha, meses) {
  const [y, m, d] = fecha.split("-").map(Number);
  const objetivo = new Date(Date.UTC(y, m - 1 + meses, 1, 12));
  const ultimo = new Date(Date.UTC(objetivo.getUTCFullYear(), objetivo.getUTCMonth() + 1, 0, 12)).getUTCDate();
  objetivo.setUTCDate(Math.min(d, ultimo));
  return objetivo.toISOString().slice(0, 10);
}

export const diaSemana = (fecha) => new Date(`${fecha}T12:00:00Z`).getUTCDay();

export function limitesMes(mes) {
  const [y, m] = mes.split("-").map(Number);
  const desde = `${mes}-01`;
  const hasta = new Date(Date.UTC(y, m, 0, 12)).toISOString().slice(0, 10);
  const hoy = hoyMadrid();
  return { desde, hasta: hasta > hoy ? hoy : hasta, finMes: hasta };
}
