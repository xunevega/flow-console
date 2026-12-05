// Cola de envíos. La tabla `versiones` es la cola: una versión aprobada y programada se envía
// cuando llega su hora. Nunca se envía dos veces: se reclama con un UPDATE condicional y, si el
// proceso se corta a medias, queda como fallida con resultado incierto en vez de reintentarse sola.
import { many, one, q } from "../db.mjs";
import { canal } from "../canales/index.mjs";
import { huella } from "../canales/comun.mjs";

const INCIERTO_MIN = 20;
let enCurso = null;
let temporizador = null;

async function reclamar(id) {
  return one(
    `UPDATE versiones SET estado = 'enviando', intentos = intentos + 1, actualizada = now()
     WHERE id = $1 AND estado = 'programada' RETURNING *`,
    [id],
  );
}

async function terminar(v, cambios, registro) {
  await q(
    `UPDATE versiones SET estado = $2, enviada_en = $3, url_publica = $4, resultado = $5::jsonb, error = $6, actualizada = now() WHERE id = $1`,
    [v.id, cambios.estado, cambios.enviada_en || null, cambios.url_publica || "", JSON.stringify(cambios.resultado ?? null), cambios.error || null],
  );
  if (registro) {
    await q("UPDATE envios SET fin = now(), ok = $2, resultado = $3::jsonb, error = $4 WHERE id = $1", [registro, cambios.estado === "enviada", JSON.stringify(cambios.resultado ?? null), cambios.error || null]);
  }
}

export async function enviarVersion(id) {
  const v = await reclamar(id);
  if (!v) return null;
  if (!v.aprobada_huella || huella(v) !== v.aprobada_huella) {
    await terminar(v, { estado: "borrador", error: "El contenido cambió después de aprobarlo. Revísalo y apruébalo de nuevo." });
    return { ...v, estado: "borrador" };
  }
  const c = canal(v.canal);
  if (c.manual) {
    await terminar(v, { estado: "manual_pendiente" });
    return { ...v, estado: "manual_pendiente" };
  }
  const { id: registro } = await one("INSERT INTO envios (version_id) VALUES ($1) RETURNING id", [v.id]);
  try {
    const { url = "", resultado = null } = await c.enviar(v);
    await terminar(v, { estado: "enviada", enviada_en: new Date(), url_publica: url, resultado }, registro);
    return { ...v, estado: "enviada", url_publica: url };
  } catch (error) {
    console.error(`Envío fallido (${v.canal} ${v.id}):`, error.message);
    await terminar(v, { estado: "fallida", error: error.message }, registro);
    return { ...v, estado: "fallida", error: error.message };
  }
}

export async function procesarCola() {
  if (enCurso) return enCurso;
  enCurso = (async () => {
    await q(
      `UPDATE versiones SET estado = 'fallida', actualizada = now(),
       error = 'El envío se interrumpió y no se sabe si llegó. Compruébalo en el canal antes de reintentar.'
       WHERE estado = 'enviando' AND actualizada < now() - interval '${INCIERTO_MIN} minutes'`,
    );
    const pendientes = await many(
      "SELECT id FROM versiones WHERE estado = 'programada' AND programada_para <= now() ORDER BY programada_para LIMIT 20",
    );
    const resultados = [];
    for (const { id } of pendientes) resultados.push(await enviarVersion(id));
    return resultados.filter(Boolean);
  })();
  try {
    return await enCurso;
  } finally {
    enCurso = null;
  }
}

export function arrancarCola() {
  if (temporizador) return;
  const tick = () => procesarCola().catch((e) => console.error("Cola:", e.message));
  setTimeout(tick, 5000).unref?.();
  temporizador = setInterval(tick, 60 * 1000);
  temporizador.unref?.();
}

export function pararCola() {
  if (temporizador) clearInterval(temporizador);
  temporizador = null;
}
