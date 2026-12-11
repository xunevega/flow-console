// Estadísticas: una pantalla con todo lo que pasa en Flow y en cada red, para un periodo.
// - Lo de Flow (qué se publica, borradores, Agenda) sale de sus propios ficheros y siempre está.
// - Lo de cada red sale de su API con las mismas claves que usa para publicar; si una falla, las demás siguen.
// - LinkedIn no da estadísticas por API a perfiles personales: sus cifras se apuntan a mano cada mes.
// - Objetivos (publicaciones por semana) y avisos de control. Seguidores guardados día a día para ver la evolución.
// Datos propios en DATA_DIR/estadisticas.json.
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { ficheroJson } from "../redes/comun.mjs";
import * as apis from "./redes.mjs";
import { sumarDias } from "./redes.mjs";
import { crearWeb } from "./web.mjs";
import { crearN8nEstadisticas } from "./n8n.mjs";

export const REDES = ["linkedin", "instagram", "pinterest", "youtube", "blog"];
const NOMBRE = { linkedin: "LinkedIn", instagram: "Instagram", pinterest: "Pinterest", youtube: "YouTube", blog: "Blog" };
export const PERIODOS = { 7: "Últimos 7 días", 28: "Últimos 28 días", 90: "Últimos 90 días", mes: "Este mes", "mes-anterior": "Mes anterior" };
const CAMPOS_LINKEDIN = ["seguidores", "impresiones", "reacciones", "comentarios", "compartidos", "visitas_perfil"];
const VIGENCIA_MS = 15 * 60 * 1000;

export function hoyEn(zona = "Europe/Madrid", ahora = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit" }).format(ahora);
}
const diasEntre = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);
const finDeMes = (mes) => sumarDias(`${sumarMes(mes, 1)}-01`, -1);
function sumarMes(mes, k) {
  const [y, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + k, 1));
  return d.toISOString().slice(0, 7);
}
const lunesDe = (fecha) => sumarDias(fecha, -((new Date(`${fecha}T12:00:00Z`).getUTCDay() + 6) % 7));

/** Periodo pedido y el anterior de la misma duración, para comparar. */
export function rango(periodo, hoy) {
  if (periodo === "mes" || periodo === "mes-anterior") {
    const mes = periodo === "mes" ? hoy.slice(0, 7) : sumarMes(hoy.slice(0, 7), -1);
    const desde = `${mes}-01`;
    const hasta = periodo === "mes" ? hoy : finDeMes(mes);
    const mesAnt = sumarMes(mes, -1);
    const dias = diasEntre(desde, hasta);
    const finAnt = sumarDias(`${mesAnt}-01`, dias);
    return { periodo, etiqueta: PERIODOS[periodo], desde, hasta, anterior: { desde: `${mesAnt}-01`, hasta: finAnt > finDeMes(mesAnt) ? finDeMes(mesAnt) : finAnt } };
  }
  const dias = [7, 28, 90].includes(Number(periodo)) ? Number(periodo) : 28;
  const desde = sumarDias(hoy, -(dias - 1));
  return { periodo: String(dias), etiqueta: PERIODOS[dias], desde, hasta: hoy, anterior: { desde: sumarDias(desde, -dias), hasta: sumarDias(desde, -1) } };
}

const dentro = (iso, r) => {
  const d = String(iso || "").slice(0, 10);
  return Boolean(d) && d >= r.desde && d <= r.hasta;
};
const textoPlano = (html) => String(html || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

export function crearEstadisticas({ dataDir, redes, leerArticulos, agenda, entorno = {}, fetchImpl = fetch, hoy = () => hoyEn(entorno.AGENDA_ZONA || "Europe/Madrid") }) {
  const almacen = ficheroJson(dataDir, "estadisticas.json");
  const web = crearWeb({ entorno, fetchImpl });
  const n8n = crearN8nEstadisticas({ dataDir, entorno, fetchImpl });
  // En el registro de arranque, qué fuentes de estadísticas tienen claves (solo sí/no, nunca los valores).
  const si = (x) => (x ? "sí" : "no");
  if (!entorno.NODE_TEST_CONTEXT) n8n.cargada.then(() => console.log(`[estadísticas] claves → umami: ${si(web.configurado.umami)}, google analytics: ${si(web.configurado.ga4)}, search console: ${si(web.configurado.searchConsole)}, n8n api: ${si(n8n.configurado)}`));
  const leerPropio = async () => ({ objetivos: {}, manual: {}, historial: {}, ...((await almacen.leer()) || {}) });
  let cola = Promise.resolve();
  const enSerie = (fn) => (cola = cola.then(fn, fn));

  // ---------- Lo que hay en Flow ----------
  async function piezasFlow() {
    const articulos = (await leerArticulos()).map((a) => ({
      red: "linkedin", id: a.id, titulo: a.titulo, actualizado: a.actualizado, publicado: a.publicado || null, imagen: a.portada || "",
      vacio: !a.titulo?.trim() && !textoPlano(a.cuerpo) && !a.portada,
    }));
    const otras = (await redes.leer()).map((p) => ({
      red: p.red, id: p.id, titulo: p.titulo || textoPlano(p.texto).slice(0, 80), actualizado: p.actualizado, publicado: p.publicado || null,
      imagen: p.imagen || p.miniatura || "", vacio: !p.titulo?.trim() && !textoPlano(p.texto) && !p.imagen && !p.miniatura && !p.video,
    }));
    return [...articulos, ...otras];
  }

  function resumenFlow(piezas, r, objetivos, h) {
    const dias = diasEntre(r.desde, r.hasta) + 1;
    const porRed = {};
    for (const red of REDES) {
      const mias = piezas.filter((p) => p.red === red);
      const publicadas = mias.filter((p) => p.publicado?.fecha).sort((a, b) => b.publicado.fecha.localeCompare(a.publicado.fecha));
      const borradores = mias.filter((p) => !p.publicado && !p.vacio);
      const ultima = publicadas[0]?.publicado.fecha || null;
      const objetivo = Number(objetivos[red]) > 0 ? Number(objetivos[red]) : null;
      porRed[red] = {
        publicadas: publicadas.filter((p) => dentro(p.publicado.fecha, r)).length,
        publicadasAnterior: publicadas.filter((p) => dentro(p.publicado.fecha, r.anterior)).length,
        totalPublicadas: publicadas.length,
        borradores: borradores.length,
        parados: borradores.filter((p) => diasEntre(String(p.actualizado).slice(0, 10), h) > 14).length,
        ultima,
        diasSin: ultima ? diasEntre(ultima.slice(0, 10), h) : null,
        objetivoSemana: objetivo,
        objetivoPeriodo: objetivo ? Math.round((objetivo * dias) / 7 * 10) / 10 : null,
        lista: publicadas.filter((p) => dentro(p.publicado.fecha, r)).map((p) => ({ id: p.id, titulo: p.titulo || "(sin título)", fecha: p.publicado.fecha, url: p.publicado.url || "" })),
      };
    }
    // Ritmo: publicaciones por semana (de lunes a domingo) de las últimas 12 semanas.
    const lunes = lunesDe(h);
    const semanas = Array.from({ length: 12 }, (_, i) => sumarDias(lunes, -7 * (11 - i))).map((l) => ({
      semana: l,
      ...Object.fromEntries(REDES.map((red) => [red, piezas.filter((p) => p.red === red && p.publicado?.fecha && lunesDe(p.publicado.fecha.slice(0, 10)) === l).length])),
    }));
    return { porRed, semanas };
  }

  function resumenAgenda(r, h) {
    if (!agenda?.db) return null;
    const d = agenda.db.datos;
    const vivas = d.acciones.filter((a) => a.estado !== "cancelada");
    const planeadas = vivas.filter((a) => dentro(a.fecha, r));
    const atrasadas = vivas.filter((a) => a.estado === "pendiente" && a.fecha < h).sort((a, b) => a.fecha.localeCompare(b.fecha));
    const proximas = vivas.filter((a) => a.estado === "pendiente" && a.fecha >= h && a.fecha <= sumarDias(h, 7)).sort((a, b) => (a.fecha + (a.hora || "")).localeCompare(b.fecha + (b.hora || "")));
    const cuando = (e) => e.terminada || e.iniciada || e.programadaPara || e.creada;
    const ejecs = d.ejecuciones.filter((e) => dentro(cuando(e), r));
    const POR_DECIDIR = ["error", "timeout", "parcial", "perdida"];
    const breve = (a) => ({ id: a.id, titulo: a.titulo, fecha: a.fecha, hora: a.hora || null });
    return {
      planeadas: planeadas.length,
      hechas: planeadas.filter((a) => a.estado === "resuelto").length,
      resueltasEnPeriodo: vivas.filter((a) => a.resueltoEl && dentro(a.resueltoEl, r)).length,
      pendientes: vivas.filter((a) => a.estado === "pendiente").length,
      fallidas: vivas.filter((a) => a.estado === "fallida").length,
      atrasadas: atrasadas.length,
      listaAtrasadas: atrasadas.slice(0, 5).map(breve),
      proximas: proximas.length,
      listaProximas: proximas.slice(0, 5).map(breve),
      flujos: {
        lanzados: ejecs.filter((e) => e.estado !== "programada" && e.estado !== "cancelada").length,
        bien: ejecs.filter((e) => e.estado === "ok").length,
        mal: ejecs.filter((e) => ["error", "timeout", "parcial"].includes(e.estado)).length,
        perdidos: ejecs.filter((e) => e.estado === "perdida").length,
        armados: d.ejecuciones.filter((e) => e.estado === "programada").length,
        porDecidir: d.ejecuciones.filter((e) => POR_DECIDIR.includes(e.estado)).length,
      },
    };
  }

  // ---------- Lo de fuera (APIs), con caché ----------
  const cache = new Map();
  const sinConectar = (e) => e.sinConectar || /no está conectado|falta|faltan/i.test(e.message);
  async function fuente(fn) {
    try {
      return await fn();
    } catch (e) {
      return { estado: sinConectar(e) ? "sin_conectar" : "error", detalle: String(e.message || e).slice(0, 400), ...(e.pideClave ? { pideClave: true } : {}) };
    }
  }
  const unir = (actual, anterior) => {
    if (actual.estado !== "ok" || !Array.isArray(actual.cifras)) return actual;
    const prev = new Map((anterior?.estado === "ok" ? anterior.cifras || [] : []).map((c) => [c.k, c.valor]));
    return { ...actual, cifras: actual.cifras.map((c) => ({ ...c, anterior: prev.get(c.k) ?? null })) };
  };

  async function externas(r, piezas, refrescar) {
    const clave = `${r.desde}:${r.hasta}`;
    const c = cache.get(clave);
    if (!refrescar && c && Date.now() - c.t < VIGENCIA_MS) return c.v;
    const publicadas = (red) => piezas.filter((p) => p.red === red && p.publicado);
    const entradasBlog = publicadas("blog").filter((p) => p.publicado.url && dentro(p.publicado.fecha, r));
    const h = hoy();
    const red = (nombre, fn) => async (rr, detalle) => fn({ red: redes.redes[nombre], desde: rr.desde, hasta: rr.hasta, detalle, piezasFlow: publicadas(nombre), hoy: h, fetchImpl });
    const fuentes = {
      instagram: red("instagram", (o) => apis.instagram(o).catch((e) => {
        if (redes.robotInstagram?.configurado && /no está conectado/.test(e.message)) {
          throw Object.assign(new Error("Instagram publica con el robot del Mac (por n8n). Sin token de la API de Instagram no hay estadísticas."), { sinConectar: true });
        }
        throw e;
      })),
      pinterest: red("pinterest", apis.pinterest),
      youtube: red("youtube", apis.youtube),
      web: (rr, detalle) => web.visitas({ desde: rr.desde, hasta: rr.hasta, detalle, entradas: detalle ? entradasBlog : [] }),
      google: (rr, detalle) => web.busquedas({ desde: rr.desde, hasta: rr.hasta, detalle }),
    };
    const pares = await Promise.all(Object.entries(fuentes).map(async ([k, fn]) => {
      const [act, ant] = await Promise.all([fuente(() => fn(r, true)), fuente(() => fn(r.anterior, false))]);
      return [k, unir(act, ant)];
    }));
    const v = Object.fromEntries(pares);
    v.n8n = await fuente(() => n8n.resumen(r));
    v.consultado = new Date().toISOString();
    cache.set(clave, { t: Date.now(), v });
    await guardarSeguidores(v);
    return v;
  }

  // Una foto al día de los seguidores de cada red (las API solo dan el número de hoy).
  async function guardarSeguidores(v) {
    const foto = {};
    for (const red of ["instagram", "pinterest", "youtube"]) if (v[red]?.estado === "ok" && v[red].seguidores != null) foto[red] = v[red].seguidores;
    if (!Object.keys(foto).length) return;
    await enSerie(async () => {
      const d = await leerPropio();
      const h = hoy();
      d.historial[h] = { ...(d.historial[h] || {}), ...foto };
      const dias = Object.keys(d.historial).sort();
      for (const viejo of dias.slice(0, Math.max(0, dias.length - 800))) delete d.historial[viejo];
      await almacen.guardar(d);
    });
  }

  function seguidores(red, propio, ext, r) {
    const serie = Object.entries(propio.historial).filter(([, v]) => v[red] != null).map(([fecha, v]) => ({ fecha, valor: v[red] })).sort((a, b) => a.fecha.localeCompare(b.fecha));
    const actual = ext?.estado === "ok" ? ext.seguidores : serie.at(-1)?.valor ?? null;
    const base = [...serie].reverse().find((p) => p.fecha < r.desde) || serie.find((p) => p.fecha >= r.desde && p.fecha <= r.hasta);
    return { actual, cambio: actual != null && base && base.fecha !== hoy() ? actual - base.valor : null, desde: base?.fecha || null, serie: serie.slice(-180) };
  }

  function linkedin(propio, r) {
    const meses = propio.manual.linkedin || {};
    const mes = r.hasta.slice(0, 7);
    const ultimo = Object.keys(meses).sort().at(-1) || null;
    const serie = Object.entries(meses).filter(([, v]) => v.seguidores != null).map(([m, v]) => ({ fecha: `${m}-01`, valor: v.seguidores })).sort((a, b) => a.fecha.localeCompare(b.fecha));
    const dato = meses[mes] || (ultimo ? meses[ultimo] : null);
    const mesDato = meses[mes] ? mes : ultimo;
    const prev = mesDato ? meses[sumarMes(mesDato, -1)] : null;
    return {
      estado: dato ? "a_mano" : "sin_datos",
      mes: mesDato,
      seguidores: dato?.seguidores ?? null,
      cifras: CAMPOS_LINKEDIN.filter((k) => k !== "seguidores").map((k) => ({ k, etiqueta: { impresiones: "Impresiones", reacciones: "Reacciones", comentarios: "Comentarios", compartidos: "Compartidos", visitas_perfil: "Visitas al perfil" }[k], valor: dato?.[k] ?? null, anterior: prev?.[k] ?? null })),
      serie,
      meses,
    };
  }

  // «Ir» lleva directo a donde se arregla: Pinterest y YouTube a su «Conectar», Instagram a su casilla del token.
  const arreglo = (red) => (red === "instagram" ? "/#instagram" : `/oauth/${red}/start`);

  function avisos({ flow, ag, ext, segs, li, propio, h }) {
    const out = [];
    const poner = (nivel, texto, enlace = null) => out.push({ nivel, texto, enlace });
    for (const red of ["instagram", "pinterest", "youtube"]) {
      const f = ext[red];
      if (f?.estado === "error") poner("alto", explicarFallo(red, f.detalle), arreglo(red));
      else if (f?.estado === "sin_conectar" && red === "instagram" && redes.robotInstagram?.configurado) continue; // publica por el robot del Mac: sin estadísticas por API, a propósito
      else if (f?.estado === "sin_conectar") poner("medio", `${NOMBRE[red]} no está conectado: no hay estadísticas ni se puede publicar. Pulsa «Ir» para conectarlo.`, arreglo(red));
    }
    try {
      const ig = JSON.parse(fs.readFileSync(path.join(dataDir, "instagram-token.json"), "utf8"));
      const quedan = ig.caducaEn ? diasEntre(h, ig.caducaEn.slice(0, 10)) : null;
      if (quedan != null && quedan <= 10) poner("alto", `El permiso de Instagram caduca ${quedan <= 0 ? "ya" : `en ${quedan} días`}: abre la pestaña de Instagram para renovarlo.`, "/#todas");
    } catch {}
    if (ag?.atrasadas) poner("alto", `${ag.atrasadas} ${ag.atrasadas === 1 ? "acción de la Agenda se ha quedado atrás" : "acciones de la Agenda se han quedado atrás"} sin resolver.`, "/agenda");
    if (ag?.flujos.porDecidir) poner("alto", `${ag.flujos.porDecidir} ${ag.flujos.porDecidir === 1 ? "flujo falló o no se lanzó" : "flujos fallaron o no se lanzaron"}: decide en el Registro de la Agenda.`, "/agenda");
    if (ext.n8n?.estado === "ok" && ext.n8n.mal) poner("alto", `n8n: ${ext.n8n.mal} ${ext.n8n.mal === 1 ? "ejecución falló" : "ejecuciones fallaron"} en el periodo.`, "/n8n");
    const limite = Number(propio.objetivos.diasSinPublicar) > 0 ? Number(propio.objetivos.diasSinPublicar) : 14;
    for (const red of REDES) {
      const x = flow.porRed[red];
      if (x.objetivoPeriodo && x.publicadas < Math.floor(x.objetivoPeriodo)) poner("medio", `${NOMBRE[red]}: ${x.publicadas} de ${x.objetivoPeriodo} publicaciones previstas en este periodo.`, "/#todas");
      if (x.diasSin != null && x.diasSin > limite && (x.objetivoSemana || x.totalPublicadas)) poner("medio", `${NOMBRE[red]}: ${x.diasSin} días sin publicar.`, "/#todas");
      if (x.parados) poner("info", `${NOMBRE[red]}: ${x.parados} ${x.parados === 1 ? "borrador lleva" : "borradores llevan"} más de dos semanas sin tocarse.`, "/#todas");
    }
    for (const red of ["linkedin", "instagram", "pinterest", "youtube"]) {
      const s = segs[red];
      if (s?.cambio < 0) poner("medio", `${NOMBRE[red]}: ${Math.abs(s.cambio)} seguidores menos que al empezar el periodo.`);
    }
    const mesPasado = sumarMes(h.slice(0, 7), -1);
    if (Number(h.slice(8)) >= 3 && !li.meses[mesPasado]) poner("info", `Faltan las cifras de LinkedIn de ${nombreMes(mesPasado)}: apúntalas abajo, en «LinkedIn a mano».`, "#linkedin-a-mano");
    const orden = { alto: 0, medio: 1, info: 2 };
    return out.sort((a, b) => orden[a.nivel] - orden[b.nivel]);
  }

  async function datos(periodo, refrescar = false) {
    const h = hoy();
    const r = rango(periodo, h);
    const piezas = await piezasFlow();
    const ext = await externas(r, piezas, refrescar);
    const propio = await leerPropio(); // ya con la foto de seguidores de hoy
    const flow = resumenFlow(piezas, r, propio.objetivos, h);
    const ag = resumenAgenda(r, h);
    const li = linkedin(propio, r);
    const segs = Object.fromEntries(["instagram", "pinterest", "youtube"].map((red) => [red, seguidores(red, propio, ext[red], r)]));
    const serieLi = li.serie;
    segs.linkedin = { actual: li.seguidores, cambio: serieLi.length > 1 ? serieLi.at(-1).valor - serieLi.at(-2).valor : null, desde: serieLi.at(-2)?.fecha || null, serie: serieLi };
    // Lo mejor de cada red en el periodo.
    const piezasExt = ["instagram", "pinterest", "youtube"].flatMap((red) => (ext[red]?.estado === "ok" ? ext[red].piezas || [] : []))
      .concat(ext.web?.estado === "ok" ? ext.web.piezas || [] : []);
    return {
      periodo: r,
      hoy: h,
      consultado: ext.consultado,
      avisos: avisos({ flow, ag, ext, segs, li, propio, h }),
      flow,
      agenda: ag,
      redes: {
        linkedin: li,
        instagram: ext.instagram,
        pinterest: ext.pinterest,
        youtube: ext.youtube,
      },
      seguidores: segs,
      web: ext.web,
      google: ext.google,
      n8n: ext.n8n,
      piezas: piezasExt,
      objetivos: propio.objetivos,
    };
  }

  // ---------- API ----------
  const router = express.Router();
  router.get("/", async (req, res, next) => {
    try {
      res.json(await datos(String(req.query.periodo || "28"), req.query.refrescar === "1"));
    } catch (e) {
      next(e);
    }
  });

  const numero = (v, max = 1e12) => (v === "" || v === null || v === undefined || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Math.min(max, Math.round(Number(v))));
  router.put("/linkedin/:mes", express.json({ limit: "20kb" }), (req, res, next) =>
    enSerie(async () => {
      const mes = req.params.mes;
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes) || mes > hoy().slice(0, 7)) return res.status(400).json({ error: "Mes no válido." });
      const b = req.body || {};
      const d = await leerPropio();
      d.manual.linkedin ||= {};
      const fila = Object.fromEntries(CAMPOS_LINKEDIN.map((k) => [k, numero(b[k])]));
      fila.nota = typeof b.nota === "string" ? b.nota.slice(0, 500) : "";
      if (CAMPOS_LINKEDIN.every((k) => fila[k] == null) && !fila.nota) delete d.manual.linkedin[mes];
      else d.manual.linkedin[mes] = { ...fila, actualizado: new Date().toISOString() };
      await almacen.guardar(d);
      res.json({ ok: true });
    }).catch(next),
  );

  router.put("/n8n-clave", express.json({ limit: "10kb" }), async (req, res) => {
    try {
      await n8n.guardarClave(req.body?.clave);
      cache.clear();
      res.json({ ok: true });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  router.put("/objetivos", express.json({ limit: "10kb" }), (req, res, next) =>
    enSerie(async () => {
      const b = req.body || {};
      const d = await leerPropio();
      const o = {};
      for (const red of REDES) {
        const v = b[red] === "" || b[red] == null ? null : Number(b[red]);
        o[red] = Number.isFinite(v) && v > 0 ? Math.min(50, Math.round(v * 10) / 10) : null;
      }
      o.diasSinPublicar = numero(b.diasSinPublicar, 365) || 14;
      d.objetivos = o;
      await almacen.guardar(d);
      res.json(o);
    }).catch(next),
  );

  return {
    router,
    datos,
    /** Una foto de los seguidores cada 12 horas aunque nadie abra la pantalla. */
    arrancarFotos() {
      const foto = () => datos("7").catch((e) => console.error("[estadísticas]", e.message));
      setTimeout(foto, 60_000).unref?.();
      setInterval(foto, 12 * 3600 * 1000).unref?.();
    },
  };
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const nombreMes = (mes) => `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`;

/** Traduce el error de la red a qué ha pasado y qué hacer. */
export function explicarFallo(red, detalle = "") {
  const d = String(detalle);
  if (red === "pinterest" && /authentication failed|unauthori[sz]ed|invalid.*token|token.*(expired|caducad)/i.test(d)) {
    return "Pinterest ha caducado el permiso que usaba Flow (sus permisos duran 30 días). Pulsa «Ir» para volver a conectarlo; después Flow lo renueva solo.";
  }
  if (red === "youtube" && /insufficient authentication scopes|insufficientPermissions|scope/i.test(d)) {
    return "El permiso de YouTube que venía del Flow anterior solo sirve para subir vídeos, no para leer el canal ni sus estadísticas. Pulsa «Ir» para volver a conectarlo.";
  }
  if (red === "youtube" && /invalid_grant|expired or revoked/i.test(d)) {
    return "El permiso de YouTube ha caducado o se ha quitado. Pulsa «Ir» para volver a conectarlo.";
  }
  return `${NOMBRE[red] || red} da error al pedir sus datos: ${d}`;
}
