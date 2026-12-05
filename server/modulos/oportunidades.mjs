// Oportunidades: avisos útiles que Flow detecta solo. Dos fuentes, nada más:
// - Búsquedas por las que la web ya sale cerca de la primera página (Search Console).
// - Enlaces rotos en la web (se revisa el sitemap).
import crypto from "node:crypto";
import { config } from "../config.mjs";
import { guardarDoc, leerDoc, many, one, q, tx } from "../db.mjs";
import { fallo, ruta } from "../http.mjs";
import { hoyMadrid, sumarDias } from "../tiempo.mjs";
import { consultaSearchConsole, searchConsoleListo } from "./resultados.mjs";
import { crearPieza } from "./piezas.mjs";

const corto = (v) => crypto.createHash("sha1").update(String(v)).digest("hex").slice(0, 12);

async function guardar({ id, tipo, titulo, detalle, datos }) {
  await q(
    `INSERT INTO oportunidades (id, tipo, titulo, detalle, datos) VALUES ($1,$2,$3,$4,$5::jsonb)
     ON CONFLICT (id) DO UPDATE SET titulo = excluded.titulo, detalle = excluded.detalle, datos = excluded.datos,
       estado = CASE WHEN oportunidades.estado = 'resuelta' THEN 'nueva' ELSE oportunidades.estado END, actualizada = now()`,
    [id, tipo, titulo, detalle, JSON.stringify(datos)],
  );
}

export async function revisarSeo() {
  if (!(await searchConsoleListo())) return { omitido: "Search Console no está conectado." };
  const hasta = sumarDias(hoyMadrid(), -3);
  const desde = sumarDias(hasta, -27);
  const r = await consultaSearchConsole({ startDate: desde, endDate: hasta, dimensions: ["query", "page"], rowLimit: 500 });
  const candidatas = (r.rows || [])
    .filter((x) => x.impressions >= 40 && x.position >= 5 && x.position <= 20)
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, 15);
  for (const x of candidatas) {
    const [consulta, pagina] = x.keys;
    await guardar({
      id: `seo:${corto(consulta)}`,
      tipo: "seo",
      titulo: `«${consulta}»: posición ${Math.round(x.position * 10) / 10}`,
      detalle: `${Math.round(x.impressions)} veces vista y ${Math.round(x.clicks)} clics en 4 semanas. Con un artículo o una mejora de ${pagina.replace(/^https?:\/\/[^/]+/, "") || "/"} puede subir a primera página.`,
      datos: { consulta, pagina, impresiones: x.impressions, clics: x.clicks, posicion: x.position, desde, hasta },
    });
  }
  return { encontradas: candidatas.length };
}

async function comprobar(url) {
  const intento = async (method) => fetch(url, { method, redirect: "follow", signal: AbortSignal.timeout(15000), headers: { "User-Agent": "FlowLinkCheck/1.0" } });
  try {
    let r = await intento("HEAD");
    if ([403, 405, 501].includes(r.status)) r = await intento("GET");
    return r.status;
  } catch {
    return 0;
  }
}

export async function revisarEnlaces({ maxPaginas = 80, maxEnlaces = 300 } = {}) {
  const web = config.web.replace(/\/$/, "");
  const r = await fetch(`${web}/sitemap.xml`, { signal: AbortSignal.timeout(20000) }).catch(() => null);
  if (!r?.ok) return { omitido: "No se pudo leer el sitemap." };
  const paginas = [...(await r.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim()).slice(0, maxPaginas);
  const apariciones = new Map();
  for (const pagina of paginas) {
    const html = await fetch(pagina, { signal: AbortSignal.timeout(20000) }).then((x) => (x.ok ? x.text() : "")).catch(() => "");
    for (const m of html.matchAll(/<a\s[^>]*href="([^"#]+)"/gi)) {
      let url;
      try { url = new URL(m[1].replace(/&amp;/g, "&"), pagina).toString(); } catch { continue; }
      if (!/^https?:/.test(url) || /^mailto:|^tel:/.test(url)) continue;
      if (!apariciones.has(url)) apariciones.set(url, new Set());
      apariciones.get(url).add(pagina);
    }
  }
  const enlaces = [...apariciones.keys()].slice(0, maxEnlaces);
  const rotos = [];
  for (let i = 0; i < enlaces.length; i += 8) {
    const lote = enlaces.slice(i, i + 8);
    const estados = await Promise.all(lote.map(comprobar));
    lote.forEach((url, j) => {
      const s = estados[j];
      // 0 = sin respuesta; 429 y 999 (LinkedIn) son bloqueos de robots, no enlaces rotos.
      if ((s >= 400 && ![429, 999].includes(s)) || s === 0) rotos.push({ url, estado: s, paginas: [...apariciones.get(url)].slice(0, 5) });
    });
  }
  const ids = [];
  for (const roto of rotos) {
    const id = `enlace:${corto(roto.url)}`;
    ids.push(id);
    await guardar({
      id,
      tipo: "enlace_roto",
      titulo: `Enlace roto: ${roto.url.replace(/^https?:\/\//, "").slice(0, 80)}`,
      detalle: `${roto.estado ? `Responde ${roto.estado}` : "No responde"}. Aparece en: ${roto.paginas.map((p) => p.replace(web, "") || "/").join(", ")}`,
      datos: roto,
    });
  }
  // Los que ya no fallan se dan por resueltos.
  await q("UPDATE oportunidades SET estado = 'resuelta', actualizada = now() WHERE tipo = 'enlace_roto' AND estado = 'nueva' AND NOT (id = ANY($1))", [ids]);
  return { paginas: paginas.length, enlaces: enlaces.length, rotos: rotos.length };
}

export async function revisarOportunidades() {
  const resultado = {};
  for (const [k, fn] of [["seo", revisarSeo], ["enlaces", revisarEnlaces]]) {
    try { resultado[k] = await fn(); } catch (e) { resultado[k] = { error: e.message }; }
  }
  await guardarDoc("oportunidades:ultima", { fecha: new Date().toISOString(), resultado });
  return resultado;
}

export function montarOportunidades(app) {
  app.get("/api/oportunidades", ruta(async (req) => ({
    oportunidades: await many(
      "SELECT * FROM oportunidades WHERE estado = ANY($1) ORDER BY detectada DESC LIMIT 200",
      [String(req.query.estado || "nueva").split(",")],
    ),
    ultima: await leerDoc("oportunidades:ultima"),
  })));

  app.patch("/api/oportunidades/:id", ruta(async (req) => {
    const estado = String(req.body?.estado || "");
    if (!["nueva", "descartada", "hecha"].includes(estado)) throw fallo(400, "Estado no válido.");
    const o = await one("UPDATE oportunidades SET estado = $2, actualizada = now() WHERE id = $1 RETURNING *", [req.params.id, estado]);
    if (!o) throw fallo(404, "Oportunidad no encontrada.");
    return o;
  }));

  app.post("/api/oportunidades/:id/pieza", ruta(async (req) => {
    const o = await one("SELECT * FROM oportunidades WHERE id = $1", [req.params.id]);
    if (!o) throw fallo(404, "Oportunidad no encontrada.");
    if (o.tipo !== "seo") throw fallo(400, "Solo las oportunidades de búsqueda se convierten en pieza.");
    const p = await tx(async (c) => {
      const pieza = await crearPieza({
        titulo: o.datos.consulta,
        idea: `Escribir para la búsqueda «${o.datos.consulta}». Ahora salimos en la posición ${Math.round(o.datos.posicion)} con ${o.datos.pagina}. Responde exactamente a lo que busca quien escribe eso.`,
        canales: ["blog"],
        origen: "oportunidad",
        origen_id: o.id,
      }, c);
      await c.query("UPDATE oportunidades SET estado = 'hecha', pieza_id = $2, actualizada = now() WHERE id = $1", [o.id, pieza.id]);
      return pieza;
    });
    return { pieza_id: p.id };
  }));

  app.post("/api/oportunidades/revisar", ruta(async () => revisarOportunidades()));
}
