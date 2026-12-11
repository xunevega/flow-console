import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { crearApp } from "../server.mjs";
import { rango, hoyEn } from "../estadisticas/rutas.mjs";
import { tramos } from "../estadisticas/redes.mjs";
import { piezasBlog, instante } from "../estadisticas/web.mjs";

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const hoy = hoyEn();
const haceDias = (n) => new Date(Date.now() - n * 864e5).toISOString();

async function arrancar(fetchImpl, entorno = {}, preparar = () => {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-est-"));
  preparar(dataDir);
  const app = crearApp({ clave: "k", dataDir, entorno, fetchImpl });
  const srv = await new Promise((ok) => { const s = app.listen(0, () => ok(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  const r = await fetch(base + "/api/entrar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clave: "k" }) });
  const cookie = r.headers.get("set-cookie").split(";")[0];
  const api = async (metodo, ruta, cuerpo) => {
    const res = await fetch(base + ruta, { method: metodo, headers: { cookie, "content-type": "application/json" }, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
    return { status: res.status, cuerpo: await res.json().catch(() => ({})) };
  };
  return { api, base, dataDir, cerrar: () => srv.close() };
}

test("periodos: últimos días, este mes y mes anterior, cada uno con su periodo anterior", () => {
  assert.deepEqual(rango("7", "2026-12-10"), { periodo: "7", etiqueta: "Últimos 7 días", desde: "2026-12-04", hasta: "2026-12-10", anterior: { desde: "2026-11-27", hasta: "2026-12-03" } });
  const mes = rango("mes", "2026-12-10");
  assert.equal(mes.desde, "2026-12-01");
  assert.deepEqual(mes.anterior, { desde: "2026-11-01", hasta: "2026-11-10" });
  const ant = rango("mes-anterior", "2026-03-31");
  assert.deepEqual([ant.desde, ant.hasta, ant.anterior.desde, ant.anterior.hasta], ["2026-02-01", "2026-02-28", "2026-01-01", "2026-01-28"]);
  assert.equal(rango("raro", "2026-12-10").periodo, "28");
  // Instagram no deja pedir más de 30 días de golpe.
  assert.equal(tramos("2026-09-12", "2026-12-10").length, 3);
  assert.equal(tramos("2026-12-04", "2026-12-10").length, 1);
  // Medianoche en Madrid (invierno, UTC+1).
  assert.equal(new Date(instante("2026-12-10")).toISOString(), "2026-12-09T23:00:00.000Z");
});

test("blog: las visitas de cada entrada se buscan por su dirección exacta", () => {
  const entradas = [
    { id: "a", titulo: "Uno", publicado: { url: "https://aeternal-flow.es/blog/uno", fecha: "2026-12-01" } },
    { id: "b", titulo: "Dos", publicado: { url: "https://aeternal-flow.es/blog.php?post=dos", fecha: "2026-12-02" } },
  ];
  const r = piezasBlog(entradas, [{ nombre: "/blog/uno", valor: 7 }, { nombre: "/blog.php", valor: 50 }]);
  assert.equal(r[0].cifras[0].valor, 7);
  assert.equal(r[1].cifras[0].valor, null); // no se le atribuyen las 50 visitas de todo /blog.php
});

test("sin ninguna red conectada: la pantalla sale igual, con lo de Flow y avisos de lo que falta", async () => {
  const fetchImpl = async (url) => { throw new Error("no debería llamar a " + url); };
  const { api, base, cerrar } = await arrancar(fetchImpl);
  try {
    assert.equal((await fetch(base + "/api/estadisticas")).status, 401);
    const pagina = await fetch(base + "/estadisticas");
    assert.equal(pagina.status, 200);
    assert.match(await pagina.text(), /Estadísticas/);
    const { status, cuerpo: d } = await api("GET", "/api/estadisticas?periodo=7");
    assert.equal(status, 200);
    assert.equal(d.periodo.periodo, "7");
    for (const red of ["instagram", "pinterest", "youtube"]) assert.equal(d.redes[red].estado, "sin_conectar", red);
    assert.equal(d.web.estado, "sin_conectar");
    assert.equal(d.n8n.estado, "sin_conectar");
    assert.equal(d.redes.linkedin.estado, "sin_datos");
    assert.equal(d.flow.semanas.length, 12);
    assert.ok(d.avisos.some((a) => /Instagram no está conectado/.test(a.texto)));
  } finally {
    cerrar();
  }
});

test("con redes conectadas: cifras, comparación, lo mejor de cada red, objetivos, LinkedIn a mano y avisos", async () => {
  const llamadas = [];
  const fetchImpl = async (url, op = {}) => {
    const u = String(url);
    llamadas.push(u);
    // Pinterest
    if (u.startsWith("https://api.pinterest.com/v5/user_account/analytics")) {
      const reciente = new URL(u).searchParams.get("end_date") === hoy;
      return json({ all: { summary_metrics: { IMPRESSION: reciente ? 1200 : 1000, SAVE: 30, PIN_CLICK: 40, OUTBOUND_CLICK: 12, ENGAGEMENT: 80 } } });
    }
    if (u.startsWith("https://api.pinterest.com/v5/user_account")) return json({ username: "aeternalflow", follower_count: 250, monthly_views: 9000, pin_count: 77 });
    if (u.startsWith("https://api.pinterest.com/v5/pins/555/analytics")) return json({ all: { summary_metrics: { IMPRESSION: 300, SAVE: 9, PIN_CLICK: 8, OUTBOUND_CLICK: 4 } } });
    // YouTube
    if (u.startsWith("https://oauth2.googleapis.com/token")) return json({ access_token: "ya29", expires_in: 3600 });
    if (u.includes("/youtube/v3/channels")) return json({ items: [{ snippet: { title: "Æternal Flow" }, statistics: { subscriberCount: "120", viewCount: "5000", videoCount: "9" }, contentDetails: { relatedPlaylists: { uploads: "UU1" } } }] });
    if (u.startsWith("https://youtubeanalytics.googleapis.com")) return json({ error: { code: 403, message: "Insufficient Permission: Request had insufficient authentication scopes." } }, 403);
    if (u.includes("/youtube/v3/playlistItems")) return json({ items: [{ contentDetails: { videoId: "vid1", videoPublishedAt: haceDias(2) } }] });
    if (u.includes("/youtube/v3/videos")) return json({ items: [{ id: "vid1", snippet: { title: "Mi vídeo", publishedAt: haceDias(2) }, statistics: { viewCount: "321", likeCount: "12", commentCount: "3" } }] });
    // Umami
    if (u.endsWith("/api/auth/login")) return json({ token: "umami-token" });
    if (u.includes("/stats?")) return json({ pageviews: { value: 900 }, visitors: { value: 300 }, visits: { value: 400 }, bounces: { value: 200 }, totaltime: { value: 40000 } });
    if (u.includes("/metrics?") && u.includes("type=path")) return json([{ x: "/", y: 500 }, { x: "/blog/hola", y: 42 }]);
    if (u.includes("/metrics?")) return json([{ x: "linkedin.com", y: 25 }]);
    if (u.includes("/pageviews?")) return json({ pageviews: [{ x: `${hoy} 00:00:00`, y: 30 }], sessions: [{ x: `${hoy} 00:00:00`, y: 12 }] });
    // n8n
    if (u.startsWith("http://n8n.interno/api/v1/workflows")) return json({ data: [{ id: "1", name: "Publicar", active: true }, { id: "2", name: "Viejo", active: false }] });
    if (u.startsWith("http://n8n.interno/api/v1/executions")) return json({ data: [
      { id: "a", workflowId: "1", status: "success", startedAt: new Date().toISOString() },
      { id: "b", workflowId: "1", status: "error", startedAt: new Date().toISOString() },
    ] });
    throw new Error("inesperado " + u);
  };
  const entorno = {
    PINTEREST_ACCESS_TOKEN: "pina", GOOGLE_CLIENT_ID: "gid", GOOGLE_CLIENT_SECRET: "gsec", YOUTUBE_REFRESH_TOKEN: "yrt",
    UMAMI_URL: "https://umami.test", UMAMI_USERNAME: "u", UMAMI_PASSWORD: "p", UMAMI_WEBSITE_ID: "w1",
    N8N_API_KEY: "n8nkey", N8N_INTERNO: "http://n8n.interno",
  };
  const { api, dataDir, cerrar } = await arrancar(fetchImpl, entorno, (dir) => {
    fs.writeFileSync(path.join(dir, "publicaciones.json"), JSON.stringify([
      { id: "p1", red: "pinterest", titulo: "Pin bonito", texto: "", actualizado: haceDias(1), publicado: { url: "https://www.pinterest.com/pin/555/", fecha: haceDias(1) } },
      { id: "b1", red: "blog", titulo: "Hola", texto: "x", actualizado: haceDias(3), publicado: { url: "https://aeternal-flow.es/blog/hola", fecha: haceDias(3) } },
      { id: "b2", red: "blog", titulo: "Borrador viejo", texto: "algo", actualizado: haceDias(40) },
    ]));
    fs.writeFileSync(path.join(dir, "articulos.json"), JSON.stringify([
      { id: "l1", titulo: "Artículo", cuerpo: "<p>x</p>", actualizado: haceDias(30), publicado: { url: "https://www.linkedin.com/pulse/x", fecha: haceDias(30) } },
    ]));
    fs.writeFileSync(path.join(dir, "agenda.json"), JSON.stringify({ version: 1, acciones: [
      { id: "t1", titulo: "Grabar vídeo", fecha: "2020-01-01", hora: null, estado: "pendiente" },
      { id: "t2", titulo: "Escribir", fecha: hoy, hora: "10:00", estado: "resuelto", resueltoEl: `${hoy}T09:00` },
    ], vinculos: [], series: [], flujos: [], ejecuciones: [{ id: "e1", accionId: "t2", estado: "perdida", creada: `${hoy}T08:00` }], lienzo: {} }));
  });
  try {
    // Objetivos y LinkedIn a mano.
    const obj = await api("PUT", "/api/estadisticas/objetivos", { linkedin: "2", instagram: "", blog: "1", diasSinPublicar: "10" });
    assert.deepEqual([obj.cuerpo.linkedin, obj.cuerpo.instagram, obj.cuerpo.blog, obj.cuerpo.diasSinPublicar], [2, null, 1, 10]);
    const mes = hoy.slice(0, 7);
    assert.equal((await api("PUT", "/api/estadisticas/linkedin/2099-01", { seguidores: 5 })).status, 400);
    assert.equal((await api("PUT", `/api/estadisticas/linkedin/${mes}`, { seguidores: "1500", impresiones: "8000", reacciones: "", nota: "Buen mes" })).status, 200);

    const { cuerpo: d } = await api("GET", "/api/estadisticas?periodo=7");
    // Pinterest: cifras con comparación y su pin con estadísticas.
    assert.equal(d.redes.pinterest.estado, "ok");
    assert.equal(d.redes.pinterest.seguidores, 250);
    const imp = d.redes.pinterest.cifras.find((c) => c.k === "impresiones");
    assert.deepEqual([imp.valor, imp.anterior], [1200, 1000]);
    const pin = d.piezas.find((p) => p.red === "pinterest");
    assert.equal(pin.flowId, "p1");
    assert.equal(pin.cifras[0].valor, 300);
    // YouTube: sin permiso de Analytics sigue dando el canal y los vídeos, con un aviso para reconectar.
    assert.equal(d.redes.youtube.estado, "ok");
    assert.equal(d.redes.youtube.seguidores, 120);
    assert.match(d.redes.youtube.avisos.join(" "), /vuelve a conectar YouTube/);
    assert.equal(d.piezas.find((p) => p.red === "youtube").cifras[0].valor, 321);
    // Web: visitas, páginas, origen y visitas de la entrada del blog.
    assert.equal(d.web.cifras.find((c) => c.k === "visitas").valor, 400);
    assert.equal(d.web.cifras.find((c) => c.k === "rebote").valor, 50);
    assert.equal(d.web.serieEtiqueta, "Visitas");
    assert.equal(d.piezas.find((p) => p.red === "blog").cifras[0].valor, 42);
    // n8n por su API.
    assert.deepEqual([d.n8n.estado, d.n8n.flujosActivos, d.n8n.ejecuciones, d.n8n.mal], ["ok", 1, 2, 1]);
    // Flow: lo publicado y el ritmo.
    assert.equal(d.flow.porRed.pinterest.publicadas, 1);
    assert.equal(d.flow.porRed.blog.borradores, 1);
    assert.equal(d.flow.porRed.blog.parados, 1);
    assert.equal(d.flow.porRed.linkedin.diasSin, 30);
    assert.equal(d.flow.porRed.linkedin.objetivoPeriodo, 2);
    // Agenda.
    assert.equal(d.agenda.atrasadas, 1);
    assert.equal(d.agenda.flujos.porDecidir, 1);
    // LinkedIn a mano.
    assert.equal(d.redes.linkedin.estado, "a_mano");
    assert.equal(d.redes.linkedin.seguidores, 1500);
    assert.equal(d.redes.linkedin.cifras.find((c) => c.k === "impresiones").valor, 8000);
    assert.equal(d.redes.linkedin.cifras.find((c) => c.k === "reacciones").valor, null);
    // Avisos de control.
    const textos = d.avisos.map((a) => a.texto).join("\n");
    assert.match(textos, /LinkedIn: 0 de 2 publicaciones previstas/);
    assert.match(textos, /LinkedIn: 30 días sin publicar/);
    assert.match(textos, /1 acción de la Agenda se ha quedado atrás/);
    assert.match(textos, /1 flujo falló o no se lanzó/);
    assert.match(textos, /n8n: 1 ejecución falló/);
    assert.match(textos, /Instagram no está conectado/);
    assert.equal(d.avisos[0].nivel, "alto");
    // Foto de seguidores del día guardada.
    const propio = JSON.parse(fs.readFileSync(path.join(dataDir, "estadisticas.json"), "utf8"));
    assert.deepEqual(propio.historial[hoy], { pinterest: 250, youtube: 120 });

    // Caché: la segunda vez no vuelve a llamar a las redes; con refrescar sí.
    const antes = llamadas.length;
    await api("GET", "/api/estadisticas?periodo=7");
    assert.equal(llamadas.length, antes);
    await api("GET", "/api/estadisticas?periodo=7&refrescar=1");
    assert.ok(llamadas.length > antes);
  } finally {
    cerrar();
  }
});

test("Instagram: cifras de la cuenta por tramos y estadísticas de cada publicación", async () => {
  const fetchImpl = async (url) => {
    const u = new URL(String(url));
    if (u.pathname.endsWith("/me")) return json({ username: "aeternal", followers_count: 900, media_count: 40 });
    if (u.pathname.endsWith("/me/insights")) return json({ data: [{ name: u.searchParams.get("metric"), total_value: { value: 10 } }] });
    if (u.pathname.endsWith("/me/media")) return json({ data: [
      { id: "m1", caption: "Hola mundo\nmás", media_type: "IMAGE", permalink: "https://www.instagram.com/p/abc/", timestamp: haceDias(1), like_count: 50, comments_count: 4, media_url: "https://cdn/x.jpg" },
      { id: "m0", caption: "Viejo", permalink: "https://www.instagram.com/p/old/", timestamp: "2020-01-01T00:00:00+0000", like_count: 1 },
    ] });
    if (u.pathname.endsWith("/m1/insights")) {
      if (u.searchParams.get("metric").includes("views")) return json({ error: { message: "views no disponible" } }, 400);
      return json({ data: [{ name: "reach", values: [{ value: 700 }] }, { name: "saved", values: [{ value: 5 }] }] });
    }
    throw new Error("inesperado " + u);
  };
  const { api, cerrar } = await arrancar(fetchImpl, { INSTAGRAM_ACCESS_TOKEN: "IGAA" + "x".repeat(60) }, (dir) => {
    fs.writeFileSync(path.join(dir, "instagram-token.json"), JSON.stringify({ token: "IGAA" + "y".repeat(60), renovadoEn: new Date().toISOString(), caducaEn: haceDias(-5) }));
  });
  try {
    const { cuerpo: d } = await api("GET", "/api/estadisticas?periodo=90");
    const ig = d.redes.instagram;
    assert.equal(ig.estado, "ok");
    assert.equal(ig.cuenta, "@aeternal");
    assert.equal(ig.seguidores, 900);
    assert.equal(ig.cifras.find((c) => c.k === "vistas").valor, 30); // 3 tramos de 30 días × 10
    assert.match(ig.avisos.join(" "), /tramos de 30 días/);
    const piezas = d.piezas.filter((p) => p.red === "instagram");
    assert.equal(piezas.length, 1);
    assert.equal(piezas[0].titulo, "Hola mundo");
    assert.equal(piezas[0].cifras.find((c) => c.k === "alcance").valor, 700);
    assert.equal(piezas[0].cifras.find((c) => c.k === "me_gusta").valor, 50);
    assert.match(d.avisos.map((a) => a.texto).join("\n"), /permiso de Instagram caduca en \d+ días/);
  } finally {
    cerrar();
  }
});

test("n8n: la clave de su API se pega en Estadísticas, se comprueba y se guarda", async () => {
  const fetchImpl = async (url, op = {}) => {
    const u = String(url);
    const k = op.headers?.["X-N8N-API-KEY"];
    if (u.startsWith("http://n8n.interno/api/v1/")) {
      if (k !== "buena-clave-de-n8n-1234567890") return json({ message: "unauthorized" }, 401);
      if (u.includes("/workflows")) return json({ data: [{ id: "1", name: "Publicar", active: true }] });
      if (u.includes("/executions")) return json({ data: [{ id: "a", workflowId: "1", status: "success", startedAt: new Date().toISOString() }] });
    }
    throw new Error("inesperado " + u);
  };
  const { api, dataDir, cerrar } = await arrancar(fetchImpl, { N8N_INTERNO: "http://n8n.interno" });
  try {
    const antes = (await api("GET", "/api/estadisticas?periodo=7")).cuerpo;
    assert.equal(antes.n8n.estado, "sin_conectar");
    assert.equal(antes.n8n.pideClave, true);
    assert.equal((await api("PUT", "/api/estadisticas/n8n-clave", { clave: "corta" })).status, 400);
    const mala = await api("PUT", "/api/estadisticas/n8n-clave", { clave: "mala-clave-de-n8n-1234567890" });
    assert.match(mala.cuerpo.error, /no acepta esa clave/);
    assert.equal((await api("PUT", "/api/estadisticas/n8n-clave", { clave: " buena-clave-de-n8n-1234567890 " })).status, 200);
    const despues = (await api("GET", "/api/estadisticas?periodo=7")).cuerpo;
    assert.deepEqual([despues.n8n.estado, despues.n8n.ejecuciones, despues.n8n.bien], ["ok", 1, 1]);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dataDir, "n8n-api.json"), "utf8")).clave, "buena-clave-de-n8n-1234567890");
  } finally {
    cerrar();
  }
});

test("los errores de Pinterest y YouTube se explican y «Ir» lleva a volver a conectarlos", async () => {
  const { explicarFallo } = await import("../estadisticas/rutas.mjs");
  assert.match(explicarFallo("pinterest", "Pinterest: Authentication failed."), /caducado el permiso.*Pulsa «Ir»/);
  assert.match(explicarFallo("youtube", "YouTube: Request had insufficient authentication scopes."), /solo sirve para subir vídeos/);
  assert.match(explicarFallo("youtube", "YouTube: otra cosa"), /^YouTube da error al pedir sus datos: YouTube: otra cosa$/);
});
