// Flow: un servicio, una base de datos. Aquí solo se monta todo y se arranca.
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { config } from "./config.mjs";
import { guardarDoc, leerDoc, migrar, one, cerrarDb } from "./db.mjs";
import { ruta } from "./http.mjs";
import { login, logout, requiereSesion, sesionValida } from "./auth.mjs";
import { montarMedia } from "./media.mjs";
import { montarOauthGoogle, googleConectado } from "./google.mjs";
import { montarOauthLinkedin } from "./canales/linkedin.mjs";
import { montarOauthPinterest, tokenPinterest } from "./canales/pinterest.mjs";
import { montarPiezas } from "./modulos/piezas.mjs";
import { arrancarCola, pararCola } from "./modulos/cola.mjs";
import { montarVoz } from "./modulos/voz.mjs";
import { montarIa } from "./modulos/ia.mjs";
import { montarProyectos } from "./modulos/proyectos.mjs";
import { montarTareas, extenderSeries } from "./modulos/tareas.mjs";
import { montarIdeas } from "./modulos/ideas.mjs";
import { montarOportunidades, revisarOportunidades } from "./modulos/oportunidades.mjs";
import { montarHoy } from "./modulos/hoy.mjs";
import { montarResultados } from "./modulos/resultados.mjs";
import { montarNewsletterPublico, limpiarAltasCaducadas } from "./newsletter-publico.mjs";
import { iaDisponible } from "./openai.mjs";
import { partesMadrid } from "./tiempo.mjs";
import { migrarV1 } from "./migrar-v1.mjs";

export function crearApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });

  app.get(["/health", "/healthz"], async (_req, res) => {
    try {
      await one("SELECT 1");
      res.json({ ok: true });
    } catch (error) {
      res.status(503).json({ ok: false, error: error.message });
    }
  });

  // Rutas públicas: newsletter e imágenes (los artículos publicados enlazan a /media/...).
  montarNewsletterPublico(app);
  montarMedia(app, requiereSesion);

  // JSON para la API (la subida de archivos usa su propio límite en /api/media).
  app.use("/api", (req, res, next) => (req.path === "/media" ? next() : express.json({ limit: "2mb" })(req, res, next)));
  app.post("/api/login", ruta(login));
  app.post("/api/logout", ruta(logout));
  app.get("/api/sesion", (req, res) => res.json({ sesion: sesionValida(req) }));
  app.use("/api", requiereSesion);

  montarOauthGoogle(app, requiereSesion);
  montarOauthLinkedin(app, requiereSesion);
  montarOauthPinterest(app, requiereSesion);

  montarHoy(app);
  montarPiezas(app);
  montarIa(app);
  montarVoz(app);
  montarProyectos(app);
  montarTareas(app);
  montarIdeas(app);
  montarOportunidades(app);
  montarResultados(app);

  app.get("/api/servicios", ruta(async () => ({
    ia: iaDisponible(),
    google: {
      conectar: config.google.clientId ? "/oauth/google/start" : null,
      youtube: await googleConectado("youtube"),
      ga4: Boolean(config.google.ga4PropertyId) && (await googleConectado("ga4")),
      searchConsole: Boolean(config.google.searchConsoleSite) && (await googleConectado("searchConsole")),
    },
    bing: Boolean(config.bing.key),
    umami: Boolean(config.umami.url && config.umami.websiteId),
    trabajos: await leerDoc("trabajos:diarios", {}),
  })));

  app.use("/api", (_req, res) => res.status(404).json({ error: "Ruta no encontrada." }));

  // La aplicación (SPA compilada con Vite).
  const dist = path.resolve("dist");
  if (fs.existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: "1h" }));
    app.get(/^\/(?!api\/|media\/|oauth\/).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
  }
  return app;
}

// Trabajos diarios: se comprueba cada 15 minutos si ya se hicieron hoy (sobreviven a reinicios).
const TRABAJOS = [
  { nombre: "series", hora: "03:00", fn: extenderSeries },
  { nombre: "altas", hora: "03:10", fn: limpiarAltasCaducadas },
  { nombre: "pinterest", hora: "03:20", fn: async () => Boolean(await tokenPinterest().catch(() => null)) },
  { nombre: "oportunidades", hora: "07:00", fn: revisarOportunidades },
];

async function trabajosDiarios() {
  const { fecha, hora } = partesMadrid();
  const hechos = await leerDoc("trabajos:diarios", {});
  for (const t of TRABAJOS) {
    if (hora < t.hora || hechos[t.nombre]?.fecha === fecha) continue;
    try {
      const resultado = await t.fn();
      hechos[t.nombre] = { fecha, ok: true, resultado, fin: new Date().toISOString() };
    } catch (error) {
      console.error(`Trabajo ${t.nombre}:`, error.message);
      hechos[t.nombre] = { fecha, ok: false, error: error.message, fin: new Date().toISOString() };
    }
    await guardarDoc("trabajos:diarios", hechos);
  }
}

async function arrancar() {
  await migrar();
  // Con FLOW_MIGRAR_V1=true, la primera vez que arranca importa los datos de la consola anterior.
  if (process.env.FLOW_MIGRAR_V1 === "true") await migrarV1().catch((e) => console.error("Migración v1:", e.message));
  const app = crearApp();
  const servidor = app.listen(config.port, () => console.log(`Flow escuchando en el puerto ${config.port}`));
  if (!config.sinTemporizadores) {
    arrancarCola();
    const tick = () => trabajosDiarios().catch((e) => console.error("Trabajos:", e.message));
    setTimeout(tick, 30 * 1000).unref();
    setInterval(tick, 15 * 60 * 1000).unref();
  }
  const parar = () => {
    pararCola();
    servidor.close(() => cerrarDb().finally(() => process.exit(0)));
    setTimeout(() => process.exit(0), 10000).unref();
  };
  process.on("SIGTERM", parar);
  process.on("SIGINT", parar);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  arrancar().catch((error) => {
    console.error("No se pudo arrancar Flow:", error);
    process.exit(1);
  });
}
