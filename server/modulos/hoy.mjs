// Hoy: lo único que hay que mirar al abrir Flow. Qué falla, qué toca publicar a mano, qué sale
// hoy, qué tareas hay y qué oportunidades nuevas han aparecido.
import { many } from "../db.mjs";
import { ruta } from "../http.mjs";
import { estadoCanales } from "../canales/index.mjs";
import { hoyMadrid, instanteMadrid, sumarDias } from "../tiempo.mjs";

let conexionesCache = { valor: null, hasta: 0 };
export async function conexiones({ refrescar = false } = {}) {
  if (!refrescar && conexionesCache.valor && conexionesCache.hasta > Date.now()) return conexionesCache.valor;
  const valor = await estadoCanales();
  conexionesCache = { valor, hasta: Date.now() + 10 * 60 * 1000 };
  return valor;
}

const COLUMNAS = "v.id, v.canal, v.estado, v.titulo, v.programada_para, v.enviada_en, v.error, v.url_publica, v.imagen_url, v.video_url, p.id AS pieza_id, p.titulo AS pieza_titulo";

export async function resumenHoy() {
  const hoy = hoyMadrid();
  const inicio = instanteMadrid(hoy, "00:00");
  const fin = instanteMadrid(sumarDias(hoy, 1), "00:00");
  const [fallidas, aMano, salenHoy, publicadasHoy, borradores, tareas, atrasadas, oportunidades, canales] = await Promise.all([
    many(`SELECT ${COLUMNAS} FROM versiones v JOIN piezas p ON p.id = v.pieza_id WHERE v.estado = 'fallida' ORDER BY v.actualizada DESC LIMIT 20`),
    many(`SELECT ${COLUMNAS}, v.texto FROM versiones v JOIN piezas p ON p.id = v.pieza_id WHERE v.estado = 'manual_pendiente' ORDER BY v.programada_para LIMIT 20`),
    many(`SELECT ${COLUMNAS} FROM versiones v JOIN piezas p ON p.id = v.pieza_id WHERE v.estado = 'programada' AND v.programada_para < $1 ORDER BY v.programada_para`, [fin]),
    many(`SELECT ${COLUMNAS} FROM versiones v JOIN piezas p ON p.id = v.pieza_id WHERE v.estado = 'enviada' AND v.enviada_en >= $1 ORDER BY v.enviada_en`, [inicio]),
    many(
      `SELECT p.id, p.titulo, p.actualizada, count(v.id)::int AS versiones FROM piezas p JOIN versiones v ON v.pieza_id = p.id AND v.estado = 'borrador'
       WHERE NOT p.archivada AND p.actualizada > now() - interval '30 days' GROUP BY p.id ORDER BY p.actualizada DESC LIMIT 8`,
    ),
    many("SELECT * FROM tareas WHERE fecha = $1 ORDER BY hecha, NULLIF(hora, '') NULLS LAST, creada", [hoy]),
    many("SELECT * FROM tareas WHERE fecha < $1 AND fecha >= $2 AND NOT hecha ORDER BY fecha DESC LIMIT 15", [hoy, sumarDias(hoy, -14)]),
    many("SELECT * FROM oportunidades WHERE estado = 'nueva' ORDER BY detectada DESC LIMIT 5"),
    conexiones().catch(() => []),
  ]);
  return {
    fecha: hoy,
    fallidas,
    aMano,
    salenHoy,
    publicadasHoy,
    borradores,
    tareas,
    atrasadas,
    oportunidades,
    desconectados: canales.filter((c) => !c.manual && !c.conectado),
  };
}

export function montarHoy(app) {
  app.get("/api/hoy", ruta(async () => resumenHoy()));
  app.get("/api/conexiones", ruta(async (req) => ({ canales: await conexiones({ refrescar: req.query.refrescar === "1" }) })));
}
