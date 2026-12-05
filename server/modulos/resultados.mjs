// Resultados: qué ha pasado este mes en la web y en cada canal, y qué piezas han traído visitas.
// Cada fuente se consulta por separado; si una falla o no está conectada, las demás se muestran.
import { config } from "../config.mjs";
import { guardarDoc, leerDoc, many, one, q } from "../db.mjs";
import { fallo, pedir, ruta, texto } from "../http.mjs";
import { googleConectado, tokenGoogle } from "../google.mjs";
import { tokenPinterest } from "../canales/pinterest.mjs";
import { brevo } from "../canales/newsletter.mjs";
import { hoyMadrid, limitesMes, instanteMadrid, sumarDias } from "../tiempo.mjs";

const n = (v) => Math.round(Number(v) || 0);
const mesValido = (m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(m || ""));
const mesActual = () => hoyMadrid().slice(0, 7);
function mesAnterior(mes) {
  const [y, m] = mes.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

async function ga4(mes) {
  if (!config.google.ga4PropertyId || !(await googleConectado("ga4"))) return { estado: "sin_conectar", detalle: "Conecta Google en Ajustes y define GA4_PROPERTY_ID." };
  const token = await tokenGoogle("ga4");
  const informe = (body) => pedir(`https://analyticsdata.googleapis.com/v1beta/properties/${config.google.ga4PropertyId}:runReport`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
  }, "GA4").then((r) => r.cuerpo);
  const { desde, hasta } = limitesMes(mes);
  const ant = limitesMes(mesAnterior(mes));
  const rango = [{ startDate: desde, endDate: hasta }];
  const metricas = [{ name: "sessions" }, { name: "activeUsers" }, { name: "screenPageViews" }];
  const [tot, totAnt, origenes, paginas, marcas, diario] = await Promise.all([
    informe({ dateRanges: rango, metrics: metricas }),
    informe({ dateRanges: [{ startDate: ant.desde, endDate: ant.finMes }], metrics: metricas }).catch(() => null),
    informe({ dateRanges: rango, dimensions: [{ name: "sessionDefaultChannelGroup" }], metrics: [{ name: "sessions" }], limit: 20 }),
    informe({ dateRanges: rango, dimensions: [{ name: "pagePath" }, { name: "pageTitle" }], metrics: [{ name: "screenPageViews" }], orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }], limit: 20 }),
    informe({ dateRanges: rango, dimensions: [{ name: "sessionCampaignName" }, { name: "sessionManualAdContent" }, { name: "sessionSource" }], metrics: [{ name: "sessions" }], limit: 500 }).catch(() => ({ rows: [] })),
    informe({ dateRanges: rango, dimensions: [{ name: "date" }], metrics: [{ name: "sessions" }], orderBys: [{ dimension: { dimensionName: "date" } }], limit: 40 }),
  ]);
  const fila = (r) => {
    const v = r?.rows?.[0]?.metricValues;
    return v ? { visitas: n(v[0]?.value), personas: n(v[1]?.value), vistas: n(v[2]?.value) } : null;
  };
  const porVersion = {};
  for (const row of marcas.rows || []) {
    const [campana, contenido] = (row.dimensionValues || []).map((x) => x.value);
    if (String(campana).toLowerCase() !== "flow" || !/^[0-9a-f]{8}$/i.test(contenido || "")) continue;
    porVersion[contenido.toLowerCase()] = (porVersion[contenido.toLowerCase()] || 0) + n(row.metricValues?.[0]?.value);
  }
  return {
    estado: "ok",
    ...fila(tot),
    anterior: fila(totAnt),
    origenes: (origenes.rows || []).map((r) => ({ origen: r.dimensionValues[0].value, visitas: n(r.metricValues[0].value) })),
    paginas: (paginas.rows || []).map((r) => ({ ruta: r.dimensionValues[0].value, titulo: r.dimensionValues[1].value, vistas: n(r.metricValues[0].value) })),
    diario: (diario.rows || []).map((r) => {
      const f = r.dimensionValues[0].value;
      return { fecha: `${f.slice(0, 4)}-${f.slice(4, 6)}-${f.slice(6, 8)}`, visitas: n(r.metricValues[0].value) };
    }),
    porVersion,
  };
}

export async function consultaSearchConsole(body) {
  const token = await tokenGoogle("searchConsole");
  const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(config.google.searchConsoleSite)}/searchAnalytics/query`;
  return (await pedir(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) }, "Search Console")).cuerpo;
}

export const searchConsoleListo = async () => Boolean(config.google.searchConsoleSite && (await googleConectado("searchConsole")));

async function searchConsole(mes) {
  if (!(await searchConsoleListo())) return { estado: "sin_conectar", detalle: "Conecta Google en Ajustes y define SEARCH_CONSOLE_SITE_URL." };
  const { desde, hasta } = limitesMes(mes);
  const ant = limitesMes(mesAnterior(mes));
  const [tot, totAnt, consultas, paginas] = await Promise.all([
    consultaSearchConsole({ startDate: desde, endDate: hasta }),
    consultaSearchConsole({ startDate: ant.desde, endDate: ant.finMes }).catch(() => null),
    consultaSearchConsole({ startDate: desde, endDate: hasta, dimensions: ["query"], rowLimit: 20 }),
    consultaSearchConsole({ startDate: desde, endDate: hasta, dimensions: ["page"], rowLimit: 20 }),
  ]);
  const resumen = (r) => {
    const x = r?.rows?.[0];
    return x ? { clics: n(x.clicks), impresiones: n(x.impressions), ctr: Number(x.ctr) || 0, posicion: Math.round((Number(x.position) || 0) * 10) / 10 } : null;
  };
  return {
    estado: "ok",
    ...resumen(tot),
    anterior: resumen(totAnt),
    consultas: (consultas.rows || []).map((r) => ({ texto: r.keys[0], clics: n(r.clicks), impresiones: n(r.impressions), posicion: Math.round(r.position * 10) / 10 })),
    paginas: (paginas.rows || []).map((r) => ({ url: r.keys[0], clics: n(r.clicks), impresiones: n(r.impressions) })),
    nota: "Search Console tarda 2 o 3 días en dar datos definitivos.",
  };
}

async function bing(mes) {
  if (!config.bing.key) return { estado: "sin_conectar", detalle: "Falta BING_WEBMASTER_API_KEY." };
  const qs = `siteUrl=${encodeURIComponent(config.bing.site)}&apikey=${encodeURIComponent(config.bing.key)}`;
  const { cuerpo } = await pedir(`https://ssl.bing.com/webmaster/api.svc/json/GetRankAndTrafficStats?${qs}`, {}, "Bing");
  const { desde, hasta } = limitesMes(mes);
  const fecha = (v) => {
    const m = String(v || "").match(/\d{10,}/);
    return m ? new Date(Number(m[0])).toISOString().slice(0, 10) : "";
  };
  const filas = (cuerpo.d || []).filter((x) => { const f = fecha(x.Date); return f >= desde && f <= hasta; });
  return { estado: "ok", clics: filas.reduce((a, x) => a + n(x.Clicks), 0), impresiones: filas.reduce((a, x) => a + n(x.Impressions), 0) };
}

let umamiSesion = { token: "", hasta: 0 };
async function umami(mes) {
  const c = config.umami;
  if (!c.url || !c.user || !c.password || !c.websiteId) return { estado: "sin_conectar", detalle: "Faltan las variables de Umami." };
  if (!umamiSesion.token || umamiSesion.hasta < Date.now()) {
    const { cuerpo } = await pedir(`${c.url}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: c.user, password: c.password }) }, "Umami");
    umamiSesion = { token: cuerpo.token, hasta: Date.now() + 6 * 3600 * 1000 };
  }
  const { desde, finMes } = limitesMes(mes);
  const params = { startAt: instanteMadrid(desde, "00:00").getTime(), endAt: Math.min(Date.now(), instanteMadrid(sumarDias(finMes, 1), "00:00").getTime()) };
  const get = (r, extra = {}) => pedir(`${c.url}/api/websites/${c.websiteId}${r}?${new URLSearchParams({ ...params, ...extra })}`, { headers: { Authorization: `Bearer ${umamiSesion.token}` } }, "Umami").then((x) => x.cuerpo);
  const [stats, referentes] = await Promise.all([get("/stats"), get("/metrics", { type: "referrer", limit: 20 }).catch(() => [])]);
  const val = (v) => n(v && typeof v === "object" ? v.value : v);
  return {
    estado: "ok",
    visitas: val(stats.visits) || val(stats.sessions),
    personas: val(stats.visitors),
    vistas: val(stats.pageviews),
    referentes: (Array.isArray(referentes) ? referentes : referentes?.data || []).map((x) => ({ origen: x.x || "Directo", visitas: n(x.y) })),
  };
}

async function pinterestRes(mes) {
  let token;
  try { token = await tokenPinterest(); } catch { token = null; }
  if (!token) return { estado: "sin_conectar", detalle: "Conecta Pinterest en Ajustes." };
  const { desde, hasta } = limitesMes(mes);
  const limite = sumarDias(hoyMadrid(), -89);
  if (hasta < limite) return { estado: "sin_datos", detalle: "Pinterest solo da datos de los últimos 90 días." };
  const inicio = desde < limite ? limite : desde;
  const h = { headers: { Authorization: `Bearer ${token}` } };
  const { cuerpo } = await pedir(`https://api.pinterest.com/v5/user_account/analytics?start_date=${inicio}&end_date=${hasta}&metric_types=IMPRESSION,SAVE,PIN_CLICK,OUTBOUND_CLICK`, h, "Pinterest");
  const s = cuerpo.all?.summary_metrics || {};
  return { estado: "ok", impresiones: n(s.IMPRESSION), guardados: n(s.SAVE), clics: n(s.PIN_CLICK), clicsWeb: n(s.OUTBOUND_CLICK), parcial: inicio !== desde };
}

async function youtubeRes(mes) {
  if (!(await googleConectado("youtube"))) return { estado: "sin_conectar", detalle: "Conecta Google en Ajustes." };
  const token = await tokenGoogle("youtube");
  const h = { headers: { Authorization: `Bearer ${token}` } };
  const { cuerpo: canal } = await pedir("https://www.googleapis.com/youtube/v3/channels?part=statistics,snippet&mine=true", h, "YouTube");
  const c = canal.items?.[0];
  if (!c) return { estado: "error", detalle: "La cuenta conectada no tiene canal de YouTube." };
  const { desde, hasta } = limitesMes(mes);
  let mesDatos = null;
  try {
    const { cuerpo } = await pedir(`https://youtubeanalytics.googleapis.com/v2/reports?${new URLSearchParams({ ids: "channel==MINE", startDate: desde, endDate: hasta, metrics: "views,estimatedMinutesWatched,subscribersGained" })}`, h, "YouTube Analytics");
    const x = cuerpo.rows?.[0] || [];
    mesDatos = { visualizaciones: n(x[0]), minutos: n(x[1]), suscriptoresNuevos: n(x[2]) };
  } catch (e) {
    mesDatos = { detalle: e.message };
  }
  return { estado: "ok", canal: c.snippet?.title || "", suscriptores: n(c.statistics?.subscriberCount), visualizacionesTotales: n(c.statistics?.viewCount), mes: mesDatos };
}

async function newsletterRes(mes) {
  if (!config.brevo.key) return { estado: "sin_conectar", detalle: "Falta BREVO_API_KEY." };
  const { desde, finMes } = limitesMes(mes);
  const r = await brevo("GET", `/emailCampaigns?status=sent&statistics=globalStats&limit=50&sort=desc&startDate=${instanteMadrid(desde, "00:00").toISOString()}&endDate=${instanteMadrid(sumarDias(finMes, 1), "00:00").toISOString()}`);
  const campanas = (r.campaigns || []).map((c) => {
    const g = c.statistics?.globalStats || {};
    return { nombre: c.name, asunto: c.subject, enviada: c.sentDate, destinatarios: n(g.sent), entregados: n(g.delivered), aperturas: n(g.uniqueViews), clics: n(g.uniqueClicks), bajas: n(g.unsubscriptions) };
  });
  const altas = await one(
    "SELECT count(*) FILTER (WHERE confirmada_en IS NOT NULL)::int AS confirmadas, count(*)::int AS solicitadas FROM newsletter_altas WHERE creada >= $1 AND creada < $2",
    [instanteMadrid(desde, "00:00"), instanteMadrid(sumarDias(finMes, 1), "00:00")],
  );
  return { estado: "ok", campanas, altas };
}

const FUENTES = { ga4, searchConsole, bing, umami, pinterest: pinterestRes, youtube: youtubeRes, newsletter: newsletterRes };

async function envolver(nombre, fn, mes) {
  try {
    return await fn(mes);
  } catch (error) {
    return { estado: "error", detalle: String(error.message || error).slice(0, 300) };
  }
}

export async function resultadosMes(mes, { refrescar = false } = {}) {
  const clave = `cache:resultados:${mes}`;
  const cache = await leerDoc(clave);
  const vigencia = mes === mesActual() ? 3600 * 1000 : 24 * 3600 * 1000;
  if (!refrescar && cache && Date.now() - Date.parse(cache.generado) < vigencia) return cache;
  const entradas = await Promise.all(Object.entries(FUENTES).map(async ([k, fn]) => [k, await envolver(k, fn, mes)]));
  const fuentes = Object.fromEntries(entradas);
  const { desde, finMes } = limitesMes(mes);
  const publicadas = await many(
    `SELECT v.id, v.canal, v.enviada_en, v.url_publica, p.id AS pieza_id, p.titulo FROM versiones v JOIN piezas p ON p.id = v.pieza_id
     WHERE v.estado = 'enviada' AND v.enviada_en >= $1 AND v.enviada_en < $2 ORDER BY v.enviada_en`,
    [instanteMadrid(desde, "00:00"), instanteMadrid(sumarDias(finMes, 1), "00:00")],
  );
  const porVersion = fuentes.ga4?.porVersion || {};
  const piezas = new Map();
  for (const v of publicadas) {
    const p = piezas.get(v.pieza_id) || { pieza_id: v.pieza_id, titulo: v.titulo, canales: [], visitas: 0 };
    const visitas = porVersion[v.id.slice(0, 8)] || 0;
    p.canales.push({ canal: v.canal, enviada_en: v.enviada_en, url: v.url_publica, visitas });
    p.visitas += visitas;
    piezas.set(v.pieza_id, p);
  }
  const manual = await many("SELECT * FROM metricas_manual WHERE mes = $1 ORDER BY canal", [mes]);
  const resultado = { mes, generado: new Date().toISOString(), fuentes, piezas: [...piezas.values()].sort((a, b) => b.visitas - a.visitas), manual };
  await guardarDoc(clave, resultado);
  return resultado;
}

export function montarResultados(app) {
  app.get("/api/resultados", ruta(async (req) => {
    const mes = mesValido(req.query.mes) ? req.query.mes : mesActual();
    if (mes > mesActual()) throw fallo(400, "Ese mes todavía no ha empezado.");
    return resultadosMes(mes, { refrescar: req.query.refrescar === "1" });
  }));

  app.put("/api/resultados/manual", ruta(async (req) => {
    const b = req.body || {};
    const canalM = texto(b.canal, 40);
    if (!canalM || !mesValido(b.mes)) throw fallo(400, "Indica canal y mes.");
    const num = (v) => (v === "" || v === null || v === undefined ? null : n(v));
    const fila = await one(
      `INSERT INTO metricas_manual (canal, mes, publicaciones, impresiones, interacciones, clics, seguidores, nota) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (canal, mes) DO UPDATE SET publicaciones=excluded.publicaciones, impresiones=excluded.impresiones, interacciones=excluded.interacciones,
         clics=excluded.clics, seguidores=excluded.seguidores, nota=excluded.nota, actualizado=now() RETURNING *`,
      [canalM, b.mes, num(b.publicaciones), num(b.impresiones), num(b.interacciones), num(b.clics), num(b.seguidores), texto(b.nota, 1000)],
    );
    await q("DELETE FROM documentos WHERE nombre = $1", [`cache:resultados:${b.mes}`]);
    return fila;
  }));
}
