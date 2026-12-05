// Importa los datos de la consola anterior (Flow Console v1) a las tablas nuevas.
// Lee los JSON del volumen (/data) y los documentos editoriales de flow_brain_documents.
// Todo va en una transacción: o entra todo o no entra nada. Solo se ejecuta una vez
// (queda registrado en el documento migracion:v1); con --forzar se repite saltando lo ya importado.
// Lo importado nunca se publica solo: lo pendiente entra como borrador sin aprobar.
import fs from "node:fs/promises";
import path from "node:path";
import { config } from "./config.mjs";
import { cerrarDb, leerDoc, migrar, one, q, tx } from "./db.mjs";
import { slugify } from "./canales/comun.mjs";

const CANAL_V1 = { blog: "blog", linkedin: "linkedin", instagram: "instagram", pinterest: "pinterest", youtube: "youtube", tiktok: "tiktok", newsletter: "newsletter", "linkedin-article": "linkedin_articulo", linkedin_article: "linkedin_articulo" };
const esFecha = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ""));
const ts = (v) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v) : null);

async function leerArchivo(nombre) {
  try {
    return JSON.parse(await fs.readFile(path.join(config.dataDirectory, nombre), "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") console.warn(`No se pudo leer ${nombre}: ${error.message}`);
    return null;
  }
}

async function leerDocV1(nombre) {
  const existe = await one("SELECT to_regclass('public.flow_brain_documents') AS t");
  if (existe?.t) {
    const fila = await one("SELECT value FROM public.flow_brain_documents WHERE name = $1", [nombre]).catch(() => null);
    if (fila?.value) return typeof fila.value === "string" ? JSON.parse(fila.value) : fila.value;
  }
  return leerArchivo(nombre);
}

async function leer(nombre) {
  return (await leerArchivo(nombre)) ?? (await leerDocV1(nombre));
}

const medioDe = (p, tipo) => {
  const directo = tipo === "video" ? p.videoUrl : p.imageUrl;
  if (directo) return String(directo);
  const lista = Array.isArray(p.media) ? p.media : [];
  const m = lista.find((x) => (tipo === "video" ? /video/.test(x.type || x.mimeType || "") || /\.(mp4|mov|webm)$/i.test(x.url || "") : !/video/.test(x.type || x.mimeType || "") && !/\.(mp4|mov|webm)$/i.test(x.url || "")));
  return m?.url ? String(m.url) : "";
};

export async function migrarV1({ forzar = false } = {}) {
  await migrar();
  const hecha = await leerDoc("migracion:v1");
  if (hecha && !forzar) {
    console.log(`La migración ya se hizo el ${hecha.fecha}. Usa --forzar para repetirla (no duplica).`);
    return hecha;
  }
  const [posts, tareas, notas, voz, visibilidad, manual, linkedinTok, tokens] = await Promise.all([
    leer("instagram-posts.json"), leer("calendar-tasks.json"), leer("calendar-notes.json"), leerDocV1("mi-voz.json"),
    leerDocV1("visibilidad.json"), leer("estadisticas-manual.json"), leerArchivo("linkedin-oauth.json"), leerArchivo("estadisticas-tokens.json"),
  ]);
  const cuenta = { proyectos: 0, reglas: 0, ejemplos: 0, lecciones: 0, piezas: 0, versiones: 0, tareas: 0, ideas: 0, metricas: 0, tokens: [], saltadas: [] };

  await tx(async (c) => {
    const guardarDoc = (nombre, valor) => c.query(
      "INSERT INTO documentos (nombre, valor) VALUES ($1, $2::jsonb) ON CONFLICT (nombre) DO UPDATE SET valor = excluded.valor, actualizado = now()",
      [nombre, JSON.stringify(valor)],
    );
    const existe = async (sql, params) => (await c.query(sql, params)).rowCount > 0;

    // Fichas de proyecto.
    for (const [i, f] of (Array.isArray(visibilidad?.fichas) ? visibilidad.fichas : []).entries()) {
      const id = slugify(f.id || f.nombre || "").slice(0, 40);
      if (!id || await existe("SELECT 1 FROM proyectos WHERE id = $1", [id])) continue;
      await c.query("INSERT INTO proyectos (id, nombre, url, demo, para, hechos, orden) VALUES ($1,$2,$3,$4,$5,$6,$7)", [
        id, String(f.nombre || id), String(f.url || ""), String(f.demo || ""), String(f.para || ""), Array.isArray(f.hechos) ? f.hechos.join("\n") : String(f.hechos || ""), i,
      ]);
      cuenta.proyectos += 1;
    }

    // Mi voz.
    if (voz) {
      const reglasPrevias = (await c.query("SELECT valor FROM documentos WHERE nombre = 'voz:reglas'")).rows[0]?.valor || [];
      const nuevas = String(voz.reglas || "").split(/\n+/).map((r) => r.replace(/^\s*[-*•\d.)]+\s*/, "").trim()).filter(Boolean);
      const reglas = [...new Set([...reglasPrevias, ...nuevas])].slice(0, 60);
      await guardarDoc("voz:reglas", reglas);
      cuenta.reglas = reglas.length - reglasPrevias.length;
      for (const e of voz.ejemplos || []) {
        const texto = String(e?.texto || e || "").trim();
        if (!texto || await existe("SELECT 1 FROM voz_ejemplos WHERE texto = $1", [texto])) continue;
        await c.query("INSERT INTO voz_ejemplos (texto, donde, url) VALUES ($1,$2,$3)", [texto, String(e.donde || "").slice(0, 80), String(e.url || "")]);
        cuenta.ejemplos += 1;
      }
      for (const l of voz.lecciones || []) {
        const texto = String(l?.texto || "").trim().slice(0, 200);
        if (!texto || await existe("SELECT 1 FROM voz_lecciones WHERE texto = $1", [texto])) continue;
        await c.query("INSERT INTO voz_lecciones (texto, origen, activa, creada) VALUES ($1,'consola anterior',$2,COALESCE($3, now()))", [texto, l.activa !== false, ts(l.creada || l.createdAt)]);
        cuenta.lecciones += 1;
      }
    }

    // Publicaciones → piezas con su versión. Publicadas como historial; el resto en borrador.
    for (const p of (posts?.posts || [])) {
      const canalId = CANAL_V1[p.targetId || p.target?.id];
      if (!canalId) { cuenta.saltadas.push(`publicación ${p.id}: canal ${p.targetId || p.target?.id || "?"}`); continue; }
      if (await existe("SELECT 1 FROM piezas WHERE origen = 'v1' AND origen_id = $1", [String(p.id)])) continue;
      const publicada = ["published", "done"].includes(p.status) || Boolean(p.publishedAt);
      const texto = String(p.caption || p.body || "");
      const titulo = String(p.title || "").trim() || texto.split("\n")[0].slice(0, 120);
      const creada = ts(p.createdAt) || ts(p.publishedAt) || new Date();
      const { rows: [pieza] } = await c.query(
        "INSERT INTO piezas (titulo, texto, imagen_url, origen, origen_id, creada, actualizada, archivada) VALUES ($1,$2,$3,'v1',$4,$5,$5,$6) RETURNING id",
        [titulo, ["blog", "linkedin_articulo", "newsletter"].includes(canalId) ? texto : "", medioDe(p, "imagen"), String(p.id), creada, publicada],
      );
      await c.query(
        `INSERT INTO versiones (pieza_id, canal, titulo, texto, imagen_url, video_url, estado, enviada_en, url_publica, error, creada, actualizada)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)`,
        [pieza.id, canalId, titulo, texto, medioDe(p, "imagen"), medioDe(p, "video"), publicada ? "enviada" : "borrador",
          publicada ? ts(p.publishedAt) || creada : null, String(p.publicUrl || ""), publicada ? null : (p.lastError ? `Consola anterior: ${String(p.lastError).slice(0, 300)}` : null), creada],
      );
      cuenta.piezas += 1;
      cuenta.versiones += 1;
    }

    // Tareas del calendario (los registros de publicación no son tareas: ya están como piezas).
    const listaTareas = Array.isArray(tareas) ? tareas : tareas?.tasks || [];
    for (const t of listaTareas) {
      if (t.recordKind === "publication" || t.sourcePublicationId || t.publicationPostId) continue;
      const titulo = String(t.title || "").trim();
      if (!titulo || !esFecha(t.dueDate)) continue;
      const hora = /^\d{2}:\d{2}$/.test(t.time || "") ? t.time : "";
      if (await existe("SELECT 1 FROM tareas WHERE titulo = $1 AND fecha = $2 AND hora = $3", [titulo, t.dueDate, hora])) continue;
      await c.query("INSERT INTO tareas (titulo, notas, fecha, hora, duracion, hecha, creada) VALUES ($1,$2,$3,$4,$5,$6,COALESCE($7, now()))", [
        titulo.slice(0, 300), String(t.notes || "").slice(0, 10000), t.dueDate, hora, Number(t.durationMinutes) || 60,
        Boolean(t.done || t.status === "done" || t.completion), ts(t.createdAt),
      ]);
      cuenta.tareas += 1;
    }

    // Notas → Libreta.
    for (const n of (notas?.notes || [])) {
      const titulo = String(n.title || "").trim().slice(0, 300);
      const cuerpo = String(n.body || "");
      if (!titulo && !cuerpo.trim()) continue;
      const creada = ts(n.createdAt) || new Date();
      if (await existe("SELECT 1 FROM ideas WHERE titulo = $1 AND creada = $2", [titulo, creada])) continue;
      const imagenes = (Array.isArray(n.images) ? n.images : []).map((x) => (typeof x === "string" ? x : x?.url)).filter(Boolean);
      await c.query(
        "INSERT INTO ideas (titulo, cuerpo, cuaderno, etiquetas, fijada, imagenes, borrada_en, creada, actualizada) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::timestamptz,$8::timestamptz,COALESCE($9::timestamptz,$8::timestamptz))",
        [titulo, cuerpo, String(n.notebook || "General"), (n.tags || []).map((x) => String(x).toLowerCase()), Boolean(n.pinned), JSON.stringify(imagenes), ts(n.deletedAt), creada, ts(n.updatedAt)],
      );
      cuenta.ideas += 1;
    }

    // Métricas a mano: se suman por canal y mes.
    const meses = new Map();
    for (const e of (manual?.entradas || [])) {
      if (!esFecha(e.fecha)) continue;
      const canal = /linkedin/i.test(e.canal) ? "linkedin" : /instagram/i.test(e.canal) ? "instagram" : /tiktok/i.test(e.canal) ? "tiktok" : null;
      if (!canal) continue;
      const k = `${canal}|${e.fecha.slice(0, 7)}`;
      const m = meses.get(k) || { publicaciones: 0, impresiones: 0, interacciones: 0, clics: 0, seguidores: null, mensual: false };
      const x = e.metricas || {};
      if (e.tipo === "mes") Object.assign(m, { mensual: true, publicaciones: m.publicaciones, impresiones: x.impresiones ?? x.alcance ?? 0, interacciones: x.interacciones ?? ((x.me_gusta || 0) + (x.comentarios || 0) + (x.compartidos || 0)), clics: x.clics ?? 0, seguidores: x.seguidores ?? m.seguidores });
      else if (!m.mensual) {
        m.publicaciones += 1;
        m.impresiones += x.impresiones ?? x.alcance ?? x.visualizaciones ?? 0;
        m.interacciones += x.interacciones ?? ((x.me_gusta || 0) + (x.comentarios || 0) + (x.compartidos || 0) + (x.guardados || 0));
        m.clics += x.clics ?? 0;
      } else m.publicaciones += 1;
      meses.set(k, m);
    }
    for (const [k, m] of meses) {
      const [canal, mes] = k.split("|");
      const r = await c.query(
        "INSERT INTO metricas_manual (canal, mes, publicaciones, impresiones, interacciones, clics, seguidores, nota) VALUES ($1,$2,$3,$4,$5,$6,$7,'Importado de la consola anterior') ON CONFLICT (canal, mes) DO NOTHING",
        [canal, mes, m.publicaciones, m.impresiones, m.interacciones, m.clics, m.seguidores],
      );
      cuenta.metricas += r.rowCount;
    }

    // Tokens: se copian solo si Flow nuevo no tiene ya uno.
    const sinDoc = async (nombre) => !(await existe("SELECT 1 FROM documentos WHERE nombre = $1", [nombre]));
    if (linkedinTok?.accessToken && await sinDoc("token:linkedin")) { await guardarDoc("token:linkedin", linkedinTok); cuenta.tokens.push("linkedin"); }
    if (tokens?.pinterest?.access_token && await sinDoc("token:pinterest")) { await guardarDoc("token:pinterest", tokens.pinterest); cuenta.tokens.push("pinterest"); }
    if (tokens?.youtube?.refresh_token && await sinDoc("token:google-legado")) { await guardarDoc("token:google-legado", { youtube: tokens.youtube.refresh_token }); cuenta.tokens.push("youtube"); }

    await guardarDoc("migracion:v1", { fecha: new Date().toISOString(), cuenta });
  });
  console.log("Migración terminada:", JSON.stringify(cuenta, null, 2));
  return cuenta;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  migrarV1({ forzar: process.argv.includes("--forzar") })
    .catch((error) => { console.error("La migración falló y no se ha cambiado nada:", error); process.exitCode = 1; })
    .finally(() => cerrarDb());
}
