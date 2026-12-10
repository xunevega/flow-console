// Newsletter mensual («Notas de taller»): cada mes Flow junta todo lo publicado, lo maqueta como
// correo y lo deja como BORRADOR en Brevo. Roberto marca qué piezas van, retoca textos y la envía
// él desde Brevo. Flow nunca la envía.
// Datos en DATA_DIR/boletines.json. El día 1 de cada mes, a partir de las 9:00 (Madrid), se prepara
// la del mes anterior.
import crypto from "node:crypto";
import express from "express";
import { ficheroJson } from "../redes/comun.mjs";
import { crearNewsletter } from "../newsletter.mjs";
import { piezasDelMes, leerPortadaBlog } from "./piezas.mjs";
import { htmlBoletin, nombreMes } from "./correo.mjs";

const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const sinBarra = (u) => String(u || "").trim().replace(/\/+$/, "");

export function ahoraEnMadrid(ahora = new Date()) {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
      .formatToParts(ahora).map((p) => [p.type, p.value]),
  );
  return { dia: `${partes.year}-${partes.month}-${partes.day}`, hora: Number(partes.hour) };
}

export function mesAnterior(dia) {
  const [y, m] = dia.split("-").map(Number);
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
}

const listaNatural = (xs) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} y ${xs.at(-1)}`);

/** Textos por defecto: Roberto los cambia en la pantalla. */
export function textosPorDefecto(mes, piezas) {
  const elegidas = piezas.filter((p) => p.incluida);
  const largas = elegidas.filter((p) => ["linkedin", "blog", "youtube"].includes(p.red)).length;
  const cortas = elegidas.length - largas;
  const cuenta = listaNatural([
    largas ? `${largas} ${largas === 1 ? "artículo" : "artículos"}` : "",
    cortas ? `${cortas} ${cortas === 1 ? "publicación" : "publicaciones"} en redes` : "",
  ].filter(Boolean)) || "nada todavía";
  const cuando = mes === "todo" ? "hasta ahora" : `en ${nombreMes(mes).replace(/ de \d{4}$/, "")}`;
  const destacada = elegidas.find((p) => p.imagen && ["linkedin", "blog", "youtube"].includes(p.red)) || elegidas[0];
  return {
    asunto: destacada ? destacada.titulo : `Notas de taller · ${nombreMes(mes)}`,
    titular: `Lo que he publicado ${cuando}`,
    previa: `${cuenta[0].toUpperCase()}${cuenta.slice(1)} ${cuando}: ${elegidas.slice(0, 3).map((p) => p.titulo).join(" · ")}`.slice(0, 180),
    intro: `Hola:\n\nEsto es lo que he publicado ${cuando}: ${cuenta}. Aquí lo tienes junto, para leerlo con calma y de una en una.`,
    despedida: "Si algo de esto te hace pensar distinto, mejor: responde a este correo y cuéntamelo. Me llega directamente.\n\nRoberto",
  };
}

export function crearBoletin({ dataDir, redes, leerArticulos, entorno = {}, fetchImpl = fetch, ahora = () => new Date() }) {
  const almacen = ficheroJson(dataDir, "boletines.json");
  const newsletter = crearNewsletter({ entorno, fetchImpl });
  const web = sinBarra(entorno.BLOG_WEB) || "https://aeternal-flow.es";
  const publicoFijo = sinBarra(entorno.PUBLIC_URL) || (entorno.RAILWAY_PUBLIC_DOMAIN ? `https://${entorno.RAILWAY_PUBLIC_DOMAIN}` : "");
  let ultimoOrigen = "";
  const base = () => publicoFijo || ultimoOrigen;
  if (!entorno.NODE_TEST_CONTEXT) console.log(`[newsletter mensual] brevo: ${newsletter.configurado ? "sí" : "no"}`);

  let cola = Promise.resolve();
  const enSerie = (fn) => (cola = cola.then(fn, fn));
  const leerTodos = async () => (await almacen.leer()) || [];

  async function blogWeb() {
    try {
      const r = await fetchImpl(`${web}/blog.php`, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`respondió ${r.status}`);
      return { entradas: leerPortadaBlog(await r.text(), web), aviso: "" };
    } catch (e) {
      return { entradas: [], aviso: `No se ha podido leer el blog (${e.message}): faltan las entradas que no salieron de Flow.` };
    }
  }

  /** Crea la del mes o la pone al día sin perder lo que Roberto ya tocó. */
  const generar = (mes) =>
    enSerie(async () => {
      const [articulos, publicaciones, blog] = await Promise.all([leerArticulos(), redes.leer(), blogWeb()]);
      const nuevas = piezasDelMes({ mes, articulos, publicaciones, blogWeb: blog.entradas, base: base() });
      const todos = await leerTodos();
      let b = todos.find((x) => x.mes === mes);
      const ahoraIso = ahora().toISOString();
      if (!b) {
        const piezas = nuevas.map((p) => ({ ...p, incluida: !p.newsletterSuelta }));
        b = {
          id: crypto.randomUUID(), mes, numero: Math.max(0, ...todos.map((x) => Number(x.numero) || 0)) + 1,
          ...textosPorDefecto(mes, piezas), piezas, tocado: false, brevo: null, creado: ahoraIso,
        };
        todos.push(b);
      } else {
        const antes = new Map(b.piezas.map((p) => [p.clave, p]));
        const vistas = new Set();
        const piezas = [];
        // Se respeta el orden y lo editado; las piezas nuevas van al final.
        for (const vieja of b.piezas) {
          const fresca = nuevas.find((p) => p.clave === vieja.clave);
          if (!fresca) continue;
          vistas.add(vieja.clave);
          piezas.push({ ...fresca, incluida: vieja.incluida, titulo: vieja.titulo, resumen: vieja.resumen });
        }
        for (const p of nuevas) if (!vistas.has(p.clave) && !antes.has(p.clave)) piezas.push({ ...p, incluida: !p.newsletterSuelta });
        b.piezas = piezas;
        if (!b.tocado) Object.assign(b, textosPorDefecto(mes, piezas));
      }
      b.aviso = blog.aviso;
      b.actualizado = ahoraIso;
      await almacen.guardar(todos);
      return b;
    });

  const cambiar = (id, fn) =>
    enSerie(async () => {
      const todos = await leerTodos();
      const b = todos.find((x) => x.id === id);
      if (!b) return null;
      fn(b);
      b.actualizado = ahora().toISOString();
      await almacen.guardar(todos);
      return b;
    });

  async function aBrevo(id) {
    const b = (await leerTodos()).find((x) => x.id === id);
    if (!b) throw Object.assign(new Error("No existe esa newsletter."), { status: 404 });
    if (!b.piezas.some((p) => p.incluida)) throw new Error("No hay ninguna pieza marcada.");
    const r = await newsletter.borrador({
      nombre: `Notas de taller nº ${b.numero} · ${nombreMes(b.mes)}`,
      asunto: b.asunto, previa: b.previa, html: htmlBoletin(b), campanaId: b.brevo?.campanaId || null,
    });
    return cambiar(id, (x) => { x.brevo = { campanaId: r.campanaId, fecha: ahora().toISOString() }; });
  }

  const resumen = (b) => ({
    id: b.id, mes: b.mes, numero: b.numero, asunto: b.asunto, piezas: b.piezas.length, marcadas: b.piezas.filter((p) => p.incluida).length,
    brevo: b.brevo, automatica: Boolean(b.automatica), actualizado: b.actualizado,
  });

  const router = express.Router();
  const json = express.json({ limit: "200kb" });
  const error = (res, e) => res.status(e.status || 400).json({ error: e.message });
  router.use((req, res, next) => {
    if (!publicoFijo) ultimoOrigen = `${req.protocol}://${req.get("host")}`;
    next();
  });

  router.get("/", async (req, res) => {
    const todos = await leerTodos();
    res.json({
      brevo: newsletter.configurado,
      mesAnterior: mesAnterior(ahoraEnMadrid(ahora()).dia),
      boletines: todos.map(resumen).sort((a, b) => b.mes.localeCompare(a.mes)),
    });
  });

  router.post("/", json, async (req, res) => {
    const mes = String(req.body?.mes || "");
    if (!MES.test(mes) && mes !== "todo") return error(res, new Error("Elige un mes (AAAA-MM)."));
    try {
      res.status(201).json(await generar(mes));
    } catch (e) {
      error(res, e);
    }
  });

  router.get("/:id", async (req, res) => {
    const b = (await leerTodos()).find((x) => x.id === req.params.id);
    if (!b) return res.status(404).json({ error: "No existe esa newsletter." });
    res.json({ ...b, brevoConfigurado: newsletter.configurado });
  });

  router.put("/:id", json, async (req, res) => {
    const c = req.body || {};
    const b = await cambiar(req.params.id, (x) => {
      for (const [campo, max] of Object.entries({ asunto: 200, titular: 200, previa: 250, intro: 4000, despedida: 2000 })) {
        if (typeof c[campo] === "string") { x[campo] = c[campo].slice(0, max); x.tocado = true; }
      }
      if (Number.isInteger(c.numero) && c.numero > 0 && c.numero < 10000) x.numero = c.numero;
      if (Array.isArray(c.piezas)) {
        const porClave = new Map(x.piezas.map((p) => [p.clave, p]));
        const orden = [];
        for (const e of c.piezas) {
          const p = porClave.get(e?.clave);
          if (!p || orden.includes(p)) continue;
          if (typeof e.incluida === "boolean") p.incluida = e.incluida;
          if (typeof e.titulo === "string" && e.titulo.trim()) p.titulo = e.titulo.slice(0, 300);
          if (typeof e.resumen === "string") p.resumen = e.resumen.slice(0, 1200);
          orden.push(p);
        }
        x.piezas = [...orden, ...x.piezas.filter((p) => !orden.includes(p))];
        if (!x.tocado) Object.assign(x, textosPorDefecto(x.mes, x.piezas));
      }
    });
    if (!b) return res.status(404).json({ error: "No existe esa newsletter." });
    res.json(b);
  });

  router.delete("/:id", async (req, res) => {
    await enSerie(async () => almacen.guardar((await leerTodos()).filter((x) => x.id !== req.params.id)));
    res.json({ ok: true });
  });

  // Vista previa: el correo tal cual (las imágenes de Flow ya llevan la dirección completa).
  router.get("/:id/vista", async (req, res) => {
    const b = (await leerTodos()).find((x) => x.id === req.params.id);
    if (!b) return res.status(404).send("No existe esa newsletter.");
    res.set("Content-Security-Policy", "default-src 'none'; img-src * data:; style-src 'unsafe-inline'");
    res.type("html").send(htmlBoletin(b).replace("{{ unsubscribe }}", "#"));
  });

  router.post("/:id/brevo", async (req, res) => {
    try {
      res.json(await aBrevo(req.params.id));
    } catch (e) {
      error(res, e);
    }
  });

  /** Día 1 de cada mes, desde las 9:00 de Madrid: la del mes anterior, y su borrador en Brevo. */
  async function revisarMes() {
    const { dia, hora } = ahoraEnMadrid(ahora());
    if (!dia.endsWith("-01") || hora < 9) return null;
    const mes = mesAnterior(dia);
    if ((await leerTodos()).some((x) => x.mes === mes)) return null;
    const b = await generar(mes);
    await cambiar(b.id, (x) => { x.automatica = true; });
    if (newsletter.configurado && b.piezas.some((p) => p.incluida)) {
      await aBrevo(b.id).catch((e) => cambiar(b.id, (x) => { x.aviso = [x.aviso, `Brevo: ${e.message}`].filter(Boolean).join(" "); }));
    }
    return b;
  }

  return {
    router, generar, revisarMes,
    arrancarReloj() {
      const vuelta = () => revisarMes().catch((e) => console.error("[newsletter mensual]", e.message));
      setTimeout(vuelta, 90_000).unref?.();
      setInterval(vuelta, 3600 * 1000).unref?.();
    },
  };
}
