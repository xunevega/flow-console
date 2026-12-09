// Agenda: cálculos de pantalla sin DOM (se prueban con node --test).

export const COLOR_ESTADO = {
  pendiente: "#C5221F",
  resuelto: "#1E8E3E",
  fallida: "#F29900",
  cancelada: "#9AA0A6",
};
// Nunca rojo ni verde: esos dos son del estado.
export const COLOR_AREA = { azul: "#1A73E8", morado: "#7B1FA2", naranja: "#B45309", rosa: "#B80672" };
export const NOMBRE_ESTADO = { pendiente: "Pendiente", resuelto: "Resuelta", fallida: "Falló", cancelada: "Cancelada" };
const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const DIAS_LARGOS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

const ms = (fecha) => {
  const [y, m, d] = fecha.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const aFecha = (t) => new Date(t).toISOString().slice(0, 10);
export const sumarDias = (fecha, n) => aFecha(ms(fecha) + n * 86_400_000);
export const diaSemana = (fecha) => new Date(ms(fecha)).getUTCDay();
/** Lunes de la semana de esa fecha. */
export const lunesDe = (fecha) => sumarDias(fecha, -((diaSemana(fecha) + 6) % 7));

export const colorDe = (estado) => COLOR_ESTADO[estado] ?? COLOR_ESTADO.pendiente;

/** "⚙︎ mar 09:00" si el efecto está pendiente; "⚠" si falló; "✓" si ya ocurrió; null si queda trabajo. */
export function insigniaDe(a) {
  if (a.estado === "fallida") return "⚠";
  if (a.ejecutadoEl) return "✓";
  if (a.programadaPara) return `⚙︎ ${DIAS[diaSemana(a.programadaPara.slice(0, 10))]} ${a.programadaPara.slice(11, 16)}`;
  return null;
}

/**
 * Reparte las acciones en semanas de lunes a domingo.
 * @param campo "fecha" (lectura por planeado) o "resueltoEl" (lectura por resuelto)
 * @param rango { desde, hasta } opcional: pinta también las semanas vacías del rango
 */
export function agruparPorSemana(acciones, campo = "fecha", rango = null) {
  const dia = (a) => String(a[campo] ?? "").slice(0, 10);
  const conDia = acciones.filter((a) => dia(a));
  let desde = rango?.desde ?? conDia.map(dia).sort()[0];
  let hasta = rango?.hasta ?? conDia.map(dia).sort().at(-1);
  if (!desde) return [];
  const semanas = [];
  for (let inicio = lunesDe(desde); inicio <= hasta; inicio = sumarDias(inicio, 7)) {
    const dias = [];
    for (let i = 0; i < 7; i++) {
      const f = sumarDias(inicio, i);
      dias.push(conDia.filter((a) => dia(a) === f));
    }
    semanas.push({ inicio, dias });
  }
  return semanas;
}

/** Botones del panel según el estado. */
export function accionesDelPanel(estado) {
  return {
    pendiente: ["Resolver", "Cancelar"],
    resuelto: ["Ejecutar ahora", "Cancelar"],
    fallida: ["Reintentar", "Resolver", "Cancelar"],
    cancelada: ["Reabrir"],
  }[estado] ?? [];
}

/** Rastro "movida-desde": se resolvió antes del día que tocaba. */
export function rastroDe(a) {
  if (!a.resueltoEl || !a.planeado) return null;
  const r = a.resueltoEl.slice(0, 10);
  const p = a.planeado.slice(0, 10);
  return r < p ? { resueltaEl: r, tocaba: p } : null;
}

export function textoFecha(fecha, conDia = true) {
  const [y, m, d] = fecha.split("-").map(Number);
  return `${conDia ? DIAS_LARGOS[diaSemana(fecha)] + " " : ""}${d} de ${MESES[m - 1]}${conDia ? "" : " de " + y}`;
}
export const textoCorto = (fecha) => `${DIAS[diaSemana(fecha)]} ${Number(fecha.slice(8, 10))}`;
export const nombreMes = (fecha) => `${MESES[Number(fecha.slice(5, 7)) - 1]} ${fecha.slice(0, 4)}`;

/** "T-2h", "T-1d", "T+30min"… de un desfase en minutos. */
export function textoDesfase(min) {
  const s = min < 0 ? "-" : "+";
  const a = Math.abs(min);
  if (a % 1440 === 0) return `T${s}${a / 1440}d`;
  if (a % 60 === 0) return `T${s}${a / 60}h`;
  return `T${s}${a}min`;
}

export function textoDisparador(d) {
  if (!d || d.tipo === "dia-destino") return `el día, a las ${d?.hora || "09:00"}`;
  if (d.tipo === "manual") return "solo a mano";
  return textoDesfase(d.offsetMinutos);
}

// ---------- Rejilla de horas (día y semana) ----------
export const aMinutos = (hora) => (hora ? Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5)) : null);
export const aHora = (min) => {
  const m = Math.max(0, Math.min(24 * 60 - 1, Math.round(min)));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
export const redondear15 = (min) => Math.round(min / 15) * 15;
export const duracionDe = (a) => a.duracionMin || 60;

/** "09:00 – 10:30" */
export function textoHoras(a) {
  if (!a.hora) return "Todo el día";
  const ini = aMinutos(a.hora);
  return `${a.hora} – ${aHora(Math.min(ini + duracionDe(a), 24 * 60 - 1))}`;
}

/**
 * Reparte los bloques de un día en columnas cuando se solapan (como Google Calendar).
 * Devuelve [{ accion, inicio, fin, col, cols }] con minutos desde las 00:00.
 */
export function colocarEnDia(acciones) {
  const bloques = acciones
    .filter((a) => a.hora)
    .map((a) => {
      const inicio = aMinutos(a.hora);
      return { accion: a, inicio, fin: Math.min(24 * 60, inicio + Math.max(duracionDe(a), 20)), col: 0, cols: 1 };
    })
    .sort((x, y) => x.inicio - y.inicio || y.fin - x.fin);
  let grupo = [];
  let finGrupo = -1;
  const cerrar = () => {
    const n = Math.max(0, ...grupo.map((b) => b.col)) + 1;
    for (const b of grupo) b.cols = n;
    grupo = [];
  };
  for (const b of bloques) {
    if (b.inicio >= finGrupo && grupo.length) cerrar();
    const ocupadas = new Set(grupo.filter((o) => o.fin > b.inicio).map((o) => o.col));
    while (ocupadas.has(b.col)) b.col++;
    grupo.push(b);
    finGrupo = Math.max(finGrupo, b.fin);
  }
  if (grupo.length) cerrar();
  return bloques;
}

/** Días que se ven: 1 (día), 7 (semana, de lunes) o 42 (mes, 6 semanas). */
export function diasVisibles(escala, ancla) {
  if (escala === "dia") return [ancla];
  if (escala === "semana") return Array.from({ length: 7 }, (_, i) => sumarDias(lunesDe(ancla), i));
  const inicio = lunesDe(ancla.slice(0, 8) + "01");
  return Array.from({ length: 42 }, (_, i) => sumarDias(inicio, i));
}

/** Curva de una unión en el lienzo (de la salida de una caja a la entrada de otra), como en n8n. */
export function curva(x1, y1, x2, y2) {
  const dx = Math.max(60, Math.abs(x2 - x1) / 2);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}
