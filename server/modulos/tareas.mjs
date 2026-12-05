// Calendario de tareas. Una tarea repetida es una serie de filas con el mismo serie_id, generadas
// por adelantado (hasta 6 meses o la fecha de fin), para que el calendario sea una simple consulta.
import { many, one, q, tx } from "../db.mjs";
import { fallo, ruta, texto } from "../http.mjs";
import { esFecha, esHora, hoyMadrid, sumarDias, sumarMeses } from "../tiempo.mjs";

const HORIZONTE_MESES = 6;
const MAX_REPETICIONES = 200;

function normalizarRepeticion(r) {
  if (!r || typeof r !== "object" || !["dia", "semana", "mes"].includes(r.cada)) return null;
  const intervalo = Math.min(Math.max(Number(r.intervalo) || 1, 1), 12);
  return { cada: r.cada, intervalo, hasta: esFecha(r.hasta) ? r.hasta : null };
}

export function fechasSerie(inicio, repeticion) {
  const limite = repeticion.hasta || sumarMeses(inicio, HORIZONTE_MESES);
  const fechas = [];
  for (let i = 0; fechas.length < MAX_REPETICIONES; i += 1) {
    const f = repeticion.cada === "mes" ? sumarMeses(inicio, i * repeticion.intervalo)
      : sumarDias(inicio, i * repeticion.intervalo * (repeticion.cada === "semana" ? 7 : 1));
    if (f > limite) break;
    fechas.push(f);
  }
  return fechas;
}

function campos(b, previo = {}) {
  const c = {
    titulo: b.titulo !== undefined ? texto(b.titulo, 300) : previo.titulo,
    notas: b.notas !== undefined ? texto(b.notas, 10000) : previo.notas || "",
    fecha: b.fecha !== undefined ? b.fecha : previo.fecha,
    hora: b.hora !== undefined ? (esHora(b.hora) ? b.hora : "") : previo.hora || "",
    duracion: b.duracion !== undefined ? Math.min(Math.max(Number(b.duracion) || 60, 5), 24 * 60) : previo.duracion || 60,
    pieza_id: b.pieza_id !== undefined ? b.pieza_id || null : previo.pieza_id || null,
  };
  if (!c.titulo) throw fallo(400, "La tarea necesita un título.");
  if (!esFecha(c.fecha)) throw fallo(400, "Fecha no válida (usa AAAA-MM-DD).");
  return c;
}

export async function crearTarea(b) {
  const c = campos(b);
  const repeticion = normalizarRepeticion(b.repeticion);
  if (!repeticion) {
    return one(
      "INSERT INTO tareas (titulo, notas, fecha, hora, duracion, pieza_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *",
      [c.titulo, c.notas, c.fecha, c.hora, c.duracion, c.pieza_id],
    );
  }
  return tx(async (cliente) => {
    const { rows: [{ id: serie }] } = await cliente.query("SELECT gen_random_uuid() AS id");
    let primera = null;
    for (const fecha of fechasSerie(c.fecha, repeticion)) {
      const { rows: [t] } = await cliente.query(
        "INSERT INTO tareas (titulo, notas, fecha, hora, duracion, pieza_id, serie_id, repeticion) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb) RETURNING *",
        [c.titulo, c.notas, fecha, c.hora, c.duracion, c.pieza_id, serie, JSON.stringify(repeticion)],
      );
      primera ||= t;
    }
    return primera;
  });
}

// Alarga las series sin fecha de fin para que siempre cubran el horizonte. Se ejecuta a diario.
export async function extenderSeries() {
  const series = await many(
    `SELECT DISTINCT ON (serie_id) serie_id, titulo, notas, hora, duracion, repeticion, fecha AS ultima
     FROM tareas WHERE serie_id IS NOT NULL AND (repeticion->>'hasta') IS NULL ORDER BY serie_id, fecha DESC`,
  );
  const limite = sumarMeses(hoyMadrid(), HORIZONTE_MESES);
  let creadas = 0;
  for (const s of series) {
    const rep = normalizarRepeticion(s.repeticion);
    if (!rep || s.ultima >= limite) continue;
    const nuevas = fechasSerie(s.ultima, { ...rep, hasta: limite }).slice(1);
    for (const fecha of nuevas) {
      await q(
        "INSERT INTO tareas (titulo, notas, fecha, hora, duracion, serie_id, repeticion) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)",
        [s.titulo, s.notas, fecha, s.hora, s.duracion, s.serie_id, JSON.stringify(rep)],
      );
      creadas += 1;
    }
  }
  return creadas;
}

export function montarTareas(app) {
  app.get("/api/tareas", ruta(async (req) => {
    const desde = esFecha(req.query.desde) ? req.query.desde : sumarDias(hoyMadrid(), -7);
    const hasta = esFecha(req.query.hasta) ? req.query.hasta : sumarDias(desde, 42);
    const tareas = await many(
      `SELECT t.*, p.titulo AS pieza_titulo FROM tareas t LEFT JOIN piezas p ON p.id = t.pieza_id
       WHERE t.fecha BETWEEN $1 AND $2 ORDER BY t.fecha, NULLIF(t.hora, '') NULLS LAST, t.creada`,
      [desde, hasta],
    );
    const programadas = await many(
      `SELECT v.id, v.canal, v.estado, v.programada_para, v.enviada_en, p.id AS pieza_id, p.titulo
       FROM versiones v JOIN piezas p ON p.id = v.pieza_id
       WHERE v.estado IN ('programada','enviada','manual_pendiente','fallida')
         AND (COALESCE(v.programada_para, v.enviada_en) AT TIME ZONE 'Europe/Madrid')::date BETWEEN $1 AND $2
       ORDER BY COALESCE(v.programada_para, v.enviada_en)`,
      [desde, hasta],
    );
    return { desde, hasta, tareas, publicaciones: programadas };
  }));

  app.post("/api/tareas", ruta(async (req) => crearTarea(req.body || {})));

  app.patch("/api/tareas/:id", ruta(async (req) => {
    const previa = await one("SELECT * FROM tareas WHERE id = $1", [req.params.id]);
    if (!previa) throw fallo(404, "Tarea no encontrada.");
    const b = req.body || {};
    if (Object.keys(b).length === 1 && b.hecha !== undefined) {
      return one("UPDATE tareas SET hecha = $2, actualizada = now() WHERE id = $1 RETURNING *", [previa.id, Boolean(b.hecha)]);
    }
    const c = campos(b, previa);
    const hecha = b.hecha !== undefined ? Boolean(b.hecha) : previa.hecha;
    if (b.alcance === "siguientes" && previa.serie_id) {
      // Cambia esta y las siguientes de la serie (la fecha solo se cambia en esta).
      await q(
        `UPDATE tareas SET titulo=$3, notas=$4, hora=$5, duracion=$6, actualizada=now()
         WHERE serie_id = $1 AND fecha >= $2`,
        [previa.serie_id, previa.fecha, c.titulo, c.notas, c.hora, c.duracion],
      );
    }
    return one(
      "UPDATE tareas SET titulo=$2, notas=$3, fecha=$4, hora=$5, duracion=$6, pieza_id=$7, hecha=$8, actualizada=now() WHERE id=$1 RETURNING *",
      [previa.id, c.titulo, c.notas, c.fecha, c.hora, c.duracion, c.pieza_id, hecha],
    );
  }));

  app.delete("/api/tareas/:id", ruta(async (req) => {
    const t = await one("SELECT * FROM tareas WHERE id = $1", [req.params.id]);
    if (!t) return { ok: true };
    if (req.query.alcance === "siguientes" && t.serie_id) {
      const { rowCount } = await q("DELETE FROM tareas WHERE serie_id = $1 AND fecha >= $2", [t.serie_id, t.fecha]);
      await q("UPDATE tareas SET repeticion = jsonb_set(repeticion, '{hasta}', to_jsonb($2::text)) WHERE serie_id = $1", [t.serie_id, sumarDias(t.fecha, -1)]);
      return { ok: true, borradas: rowCount };
    }
    await q("DELETE FROM tareas WHERE id = $1", [t.id]);
    return { ok: true, borradas: 1 };
  }));
}
