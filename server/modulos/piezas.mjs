// Piezas y sus versiones por canal. Una pieza es una idea con un texto maestro; cada versión es
// lo que sale por un canal. Aprobar fija la huella del contenido: si se edita, vuelve a borrador.
import { many, one, q, tx } from "../db.mjs";
import { fallo, ruta, texto, urlSegura } from "../http.mjs";
import { canal, CANALES } from "../canales/index.mjs";
import { huella } from "../canales/comun.mjs";
import { enviarPrueba } from "../canales/newsletter.mjs";
import { procesarCola } from "./cola.mjs";
import { registrarCorreccion } from "./voz.mjs";

const EDITABLES = ["borrador", "aprobada", "programada", "fallida", "manual_pendiente"];
const BLOQUEADAS = ["enviando", "enviada"];

const rutaMedia = (v) => {
  const t = texto(v, 2000);
  if (!t) return "";
  if (/^\/media\/[A-Za-z0-9/_.-]+$/.test(t)) return t;
  return urlSegura(t);
};

export async function cargarPieza(id) {
  const pieza = await one("SELECT * FROM piezas WHERE id = $1", [id]);
  if (!pieza) throw fallo(404, "Pieza no encontrada.");
  pieza.versiones = await many("SELECT * FROM versiones WHERE pieza_id = $1 ORDER BY creada", [id]);
  return pieza;
}

export async function crearPieza({ titulo = "", idea = "", texto: cuerpo = "", proyecto_id = null, imagen_url = "", canales = [], origen = "manual", origen_id = null }, cliente = null) {
  const ejecutar = async (c) => {
    const { rows: [p] } = await c.query(
      `INSERT INTO piezas (titulo, idea, texto, proyecto_id, imagen_url, origen, origen_id) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [texto(titulo, 300), texto(idea, 20000), String(cuerpo || "").slice(0, 200000), proyecto_id || null, rutaMedia(imagen_url), origen, origen_id],
    );
    for (const id of [...new Set(canales)].filter((x) => CANALES[x])) {
      await c.query(
        "INSERT INTO versiones (pieza_id, canal, titulo, texto, imagen_url) VALUES ($1,$2,$3,$4,$5)",
        [p.id, id, p.titulo, id === "blog" || id === "linkedin_articulo" || id === "newsletter" ? p.texto : "", p.imagen_url],
      );
    }
    return p;
  };
  return cliente ? ejecutar(cliente) : tx(ejecutar);
}

async function cargarVersion(id) {
  const v = await one("SELECT * FROM versiones WHERE id = $1", [id]);
  if (!v) throw fallo(404, "Versión no encontrada.");
  return v;
}

export async function actualizarVersion(id, cambios) {
  const v = await cargarVersion(id);
  if (BLOQUEADAS.includes(v.estado)) throw fallo(409, v.estado === "enviada" ? "Ya se publicó: no se puede cambiar." : "Se está enviando ahora mismo.");
  const nueva = {
    ...v,
    titulo: cambios.titulo !== undefined ? texto(cambios.titulo, 300) : v.titulo,
    texto: cambios.texto !== undefined ? String(cambios.texto || "").slice(0, 200000) : v.texto,
    imagen_url: cambios.imagen_url !== undefined ? rutaMedia(cambios.imagen_url) : v.imagen_url,
    video_url: cambios.video_url !== undefined ? rutaMedia(cambios.video_url) : v.video_url,
    opciones: cambios.opciones !== undefined && typeof cambios.opciones === "object" ? cambios.opciones : v.opciones,
  };
  if (cambios.texto_generado !== undefined) nueva.texto_generado = String(cambios.texto_generado || "").slice(0, 200000);
  const cambioContenido = huella(nueva) !== huella(v);
  const volverABorrador = cambioContenido && ["aprobada", "programada", "manual_pendiente", "fallida"].includes(v.estado);
  return one(
    `UPDATE versiones SET titulo=$2, texto=$3, imagen_url=$4, video_url=$5, opciones=$6::jsonb, texto_generado=$7,
       estado = CASE WHEN $8 THEN 'borrador' ELSE estado END,
       aprobada_en = CASE WHEN $8 THEN NULL ELSE aprobada_en END,
       aprobada_huella = CASE WHEN $8 THEN NULL ELSE aprobada_huella END,
       programada_para = CASE WHEN $8 THEN NULL ELSE programada_para END,
       error = CASE WHEN $8 THEN NULL ELSE error END,
       actualizada = now()
     WHERE id = $1 RETURNING *`,
    [id, nueva.titulo, nueva.texto, nueva.imagen_url, nueva.video_url, JSON.stringify(nueva.opciones || {}), nueva.texto_generado, volverABorrador],
  );
}

export async function aprobarVersion(id, { cuando = null } = {}) {
  const v = await cargarVersion(id);
  if (!["borrador", "aprobada", "programada", "fallida"].includes(v.estado)) throw fallo(409, `No se puede aprobar una versión en estado «${v.estado}».`);
  if (v.estado === "fallida" && /no se sabe si llegó/.test(v.error || "")) {
    throw fallo(409, "El último envío quedó incierto. Comprueba el canal y márcala como publicada, o pulsa Reintentar si no salió.");
  }
  const errores = canal(v.canal).comprobar(v);
  if (errores.length) throw fallo(422, errores.join(" "));
  const instante = cuando ? new Date(cuando) : new Date();
  if (Number.isNaN(instante.getTime())) throw fallo(400, "Fecha de programación no válida.");
  const aprobada = await one(
    `UPDATE versiones SET estado = 'programada', aprobada_en = now(), aprobada_huella = $2, programada_para = $3, error = NULL, actualizada = now()
     WHERE id = $1 RETURNING *`,
    [id, huella(v), instante],
  );
  if (v.texto_generado && v.texto_generado.trim() !== v.texto.trim()) {
    registrarCorreccion({ versionId: v.id, canal: v.canal, antes: v.texto_generado, despues: v.texto }).catch((e) => console.error("Corrección:", e.message));
  }
  if (instante.getTime() <= Date.now() + 1000) procesarCola().catch((e) => console.error("Cola:", e.message));
  return aprobada;
}

export function montarPiezas(app) {
  app.get("/api/canales", ruta(async () => (await import("../canales/index.mjs")).infoCanales()));

  app.get("/api/piezas", ruta(async (req) => {
    const archivadas = req.query.archivadas === "1";
    const piezas = await many(
      `SELECT p.*, COALESCE(json_agg(json_build_object('id', v.id, 'canal', v.canal, 'estado', v.estado, 'programada_para', v.programada_para, 'enviada_en', v.enviada_en, 'url_publica', v.url_publica) ORDER BY v.creada) FILTER (WHERE v.id IS NOT NULL), '[]') AS versiones
       FROM piezas p LEFT JOIN versiones v ON v.pieza_id = p.id
       WHERE p.archivada = $1 GROUP BY p.id ORDER BY p.actualizada DESC LIMIT 300`,
      [archivadas],
    );
    return { piezas };
  }));

  app.post("/api/piezas", ruta(async (req) => cargarPieza((await crearPieza(req.body || {})).id)));

  app.get("/api/piezas/:id", ruta(async (req) => cargarPieza(req.params.id)));

  app.patch("/api/piezas/:id", ruta(async (req) => {
    const p = await one("SELECT * FROM piezas WHERE id = $1", [req.params.id]);
    if (!p) throw fallo(404, "Pieza no encontrada.");
    const b = req.body || {};
    await q(
      `UPDATE piezas SET titulo=$2, idea=$3, texto=$4, proyecto_id=$5, imagen_url=$6, archivada=$7, actualizada=now() WHERE id=$1`,
      [
        p.id,
        b.titulo !== undefined ? texto(b.titulo, 300) : p.titulo,
        b.idea !== undefined ? texto(b.idea, 20000) : p.idea,
        b.texto !== undefined ? String(b.texto || "").slice(0, 200000) : p.texto,
        b.proyecto_id !== undefined ? b.proyecto_id || null : p.proyecto_id,
        b.imagen_url !== undefined ? rutaMedia(b.imagen_url) : p.imagen_url,
        b.archivada !== undefined ? Boolean(b.archivada) : p.archivada,
      ],
    );
    return cargarPieza(p.id);
  }));

  app.delete("/api/piezas/:id", ruta(async (req) => {
    const enviadas = await one("SELECT count(*)::int AS n FROM versiones WHERE pieza_id = $1 AND estado IN ('enviada','enviando')", [req.params.id]);
    if (enviadas?.n) {
      await q("UPDATE piezas SET archivada = true, actualizada = now() WHERE id = $1", [req.params.id]);
      return { ok: true, archivada: true };
    }
    await q("DELETE FROM piezas WHERE id = $1", [req.params.id]);
    return { ok: true, borrada: true };
  }));

  app.post("/api/piezas/:id/versiones", ruta(async (req) => {
    const p = await one("SELECT * FROM piezas WHERE id = $1", [req.params.id]);
    if (!p) throw fallo(404, "Pieza no encontrada.");
    const c = canal(req.body?.canal);
    const completo = ["blog", "linkedin_articulo", "newsletter"].includes(c.id);
    await q("INSERT INTO versiones (pieza_id, canal, titulo, texto, imagen_url) VALUES ($1,$2,$3,$4,$5)", [p.id, c.id, p.titulo, completo ? p.texto : "", p.imagen_url]);
    await q("UPDATE piezas SET actualizada = now() WHERE id = $1", [p.id]);
    return cargarPieza(p.id);
  }));

  app.post("/api/piezas/:id/aprobar", ruta(async (req) => {
    const p = await cargarPieza(req.params.id);
    const resultados = [];
    for (const v of p.versiones.filter((x) => x.estado === "borrador")) {
      try {
        resultados.push({ id: v.id, canal: v.canal, ok: true, version: await aprobarVersion(v.id, { cuando: req.body?.cuando }) });
      } catch (error) {
        resultados.push({ id: v.id, canal: v.canal, ok: false, error: error.message });
      }
    }
    return { resultados, pieza: await cargarPieza(p.id) };
  }));

  app.patch("/api/versiones/:id", ruta(async (req) => {
    const v = await actualizarVersion(req.params.id, req.body || {});
    await q("UPDATE piezas SET actualizada = now() WHERE id = $1", [v.pieza_id]);
    return v;
  }));

  app.delete("/api/versiones/:id", ruta(async (req) => {
    const v = await cargarVersion(req.params.id);
    if (BLOQUEADAS.includes(v.estado)) throw fallo(409, "No se puede borrar una versión publicada o en envío.");
    await q("DELETE FROM versiones WHERE id = $1", [v.id]);
    return { ok: true };
  }));

  app.post("/api/versiones/:id/aprobar", ruta(async (req) => aprobarVersion(req.params.id, { cuando: req.body?.cuando || null })));

  app.post("/api/versiones/:id/desaprobar", ruta(async (req) => {
    const v = await one(
      `UPDATE versiones SET estado='borrador', aprobada_en=NULL, aprobada_huella=NULL, programada_para=NULL, actualizada=now()
       WHERE id=$1 AND estado IN ('aprobada','programada','manual_pendiente') RETURNING *`,
      [req.params.id],
    );
    if (!v) throw fallo(409, "Esta versión no está pendiente de envío.");
    return v;
  }));

  app.post("/api/versiones/:id/reintentar", ruta(async (req) => {
    const v = await cargarVersion(req.params.id);
    if (v.estado !== "fallida") throw fallo(409, "Solo se reintentan envíos fallidos.");
    if (huella(v) !== v.aprobada_huella) throw fallo(409, "El contenido cambió: apruébalo de nuevo.");
    const lista = await one("UPDATE versiones SET estado='programada', programada_para=now(), error=NULL, actualizada=now() WHERE id=$1 RETURNING *", [v.id]);
    procesarCola().catch((e) => console.error("Cola:", e.message));
    return lista;
  }));

  app.post("/api/versiones/:id/publicada", ruta(async (req) => {
    const v = await cargarVersion(req.params.id);
    if (!["manual_pendiente", "fallida", "programada", "borrador"].includes(v.estado)) throw fallo(409, `La versión está en estado «${v.estado}».`);
    return one(
      "UPDATE versiones SET estado='enviada', enviada_en=now(), url_publica=$2, error=NULL, actualizada=now() WHERE id=$1 RETURNING *",
      [v.id, urlSegura(req.body?.url) || v.url_publica],
    );
  }));

  app.post("/api/versiones/:id/prueba", ruta(async (req) => {
    const v = await cargarVersion(req.params.id);
    if (v.canal !== "newsletter") throw fallo(400, "Solo la newsletter tiene envío de prueba.");
    return enviarPrueba(v);
  }));

  app.get("/api/envios", ruta(async (req) => {
    const estados = String(req.query.estado || "").split(",").filter(Boolean);
    const filas = await many(
      `SELECT v.*, p.titulo AS pieza_titulo FROM versiones v JOIN piezas p ON p.id = v.pieza_id
       WHERE ($1::text[] IS NULL OR v.estado = ANY($1)) AND v.estado <> 'borrador'
       ORDER BY COALESCE(v.programada_para, v.enviada_en, v.actualizada) DESC LIMIT 300`,
      [estados.length ? estados : null],
    );
    return { envios: filas };
  }));
}

export { EDITABLES };
