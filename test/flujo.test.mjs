// Pruebas de extremo a extremo contra un Postgres real (TEST_DATABASE_URL) con las APIs externas simuladas.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const URL_DB = process.env.TEST_DATABASE_URL;
const saltar = !URL_DB && "Define TEST_DATABASE_URL para las pruebas con base de datos.";

Object.assign(process.env, {
  DATABASE_URL: URL_DB || "",
  CONSOLE_PASSWORD: "prueba",
  SESSION_SECRET: "secreto-de-prueba",
  FLOW_SIN_TEMPORIZADORES: "true",
  DATA_DIRECTORY: fs.mkdtempSync(path.join(os.tmpdir(), "flow-")),
  AETERNAL_BLOG_API_URL: "https://blog.ejemplo/api/publicar.php",
  AETERNAL_BLOG_API_TOKEN: "t",
  BREVO_API_KEY: "b",
  FLOW_PUBLIC_URL: "https://flow.ejemplo",
});

// Simulación de las APIs externas: todo lo que no va a localhost pasa por aquí.
const llamadas = [];
const fetchReal = globalThis.fetch;
const respuestas = [];
globalThis.fetch = async (url, opciones = {}) => {
  const u = String(url);
  if (u.startsWith("http://127.0.0.1")) return fetchReal(url, opciones);
  llamadas.push({ url: u, metodo: opciones.method || "GET", cuerpo: opciones.body });
  const r = respuestas.find((x) => x.coincide(u, opciones));
  const [status, cuerpo] = r ? r.dar(u, opciones) : [404, { message: "no simulado" }];
  return new Response(JSON.stringify(cuerpo), { status, headers: { "content-type": "application/json" } });
};
const simular = (patron, dar) => respuestas.unshift({ coincide: (u) => patron.test(u), dar });

let base;
let servidor;
let cookie = "";
let db;

async function api(metodo, ruta, cuerpo) {
  const r = await fetchReal(`${base}${ruta}`, {
    method: metodo,
    headers: { "content-type": "application/json", cookie },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    redirect: "manual",
  });
  const sc = r.headers.get("set-cookie");
  if (sc) cookie = sc.split(";")[0];
  const texto = await r.text();
  let json = null;
  try { json = JSON.parse(texto); } catch { json = texto; }
  return { status: r.status, json, r };
}

before(async () => {
  if (saltar) return;
  db = await import("../server/db.mjs");
  await db.q("DROP SCHEMA IF EXISTS flow CASCADE; DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await db.migrar();
  const { crearApp } = await import("../server/index.mjs");
  await new Promise((ok) => { servidor = crearApp().listen(0, "127.0.0.1", ok); });
  base = `http://127.0.0.1:${servidor.address().port}`;
});

after(async () => {
  if (saltar) return;
  servidor?.close();
  await db.cerrarDb();
});

test("la API exige sesión y la contraseña correcta", { skip: saltar }, async () => {
  assert.equal((await api("GET", "/api/hoy")).status, 401);
  assert.equal((await api("POST", "/api/login", { password: "mal" })).status, 401);
  assert.equal((await api("POST", "/api/login", { password: "prueba" })).status, 200);
  assert.equal((await api("GET", "/api/hoy")).status, 200);
});

test("pieza → blog: aprobar publica una sola vez y editar después de aprobar vuelve a borrador", { skip: saltar }, async () => {
  let publicados = 0;
  simular(/blog\.ejemplo/, (_u, o) => {
    publicados += 1;
    const cuerpo = JSON.parse(o.body);
    assert.equal(cuerpo.title, "Mi artículo");
    assert.match(cuerpo.body, /<h2>Uno<\/h2>/);
    return [200, { ok: true, url: `https://aeternal-flow.es/blog.php?post=${cuerpo.slug}` }];
  });
  const { json: pieza } = await api("POST", "/api/piezas", { titulo: "Mi artículo", texto: "Entrada.\n\n## Uno\n\nTexto.", canales: ["blog", "instagram"] });
  assert.equal(pieza.versiones.length, 2);
  const vBlog = pieza.versiones.find((v) => v.canal === "blog");
  assert.equal(vBlog.texto, pieza.texto);

  // Aprobar en el futuro: queda programada; editar la devuelve a borrador.
  const futuro = new Date(Date.now() + 3600e3).toISOString();
  assert.equal((await api("POST", `/api/versiones/${vBlog.id}/aprobar`, { cuando: futuro })).json.estado, "programada");
  const editada = await api("PATCH", `/api/versiones/${vBlog.id}`, { texto: `${vBlog.texto}\n\nMás.` });
  assert.equal(editada.json.estado, "borrador");
  assert.equal(editada.json.aprobada_huella, null);

  // Aprobar ahora: se envía.
  await api("POST", `/api/versiones/${vBlog.id}/aprobar`);
  const { procesarCola } = await import("../server/modulos/cola.mjs");
  await procesarCola();
  const { json: final } = await api("GET", `/api/piezas/${pieza.id}`);
  const enviada = final.versiones.find((v) => v.canal === "blog");
  assert.equal(enviada.estado, "enviada");
  assert.match(enviada.url_publica, /blog\.php\?post=mi-articulo-/);
  await procesarCola();
  assert.equal(publicados, 1);
  assert.equal((await api("PATCH", `/api/versiones/${vBlog.id}`, { texto: "x" })).status, 409);
});

test("canal manual: pide imagen, pasa a «a mano» y se marca publicada", { skip: saltar }, async () => {
  const { json: pieza } = await api("POST", "/api/piezas", { titulo: "Foto", canales: ["instagram"] });
  const v = pieza.versiones[0];
  await api("PATCH", `/api/versiones/${v.id}`, { texto: "Pie de foto #flow" });
  const sinImagen = await api("POST", `/api/versiones/${v.id}/aprobar`);
  assert.equal(sinImagen.status, 422);
  assert.match(sinImagen.json.error, /imagen/);
  await api("PATCH", `/api/versiones/${v.id}`, { imagen_url: "/media/f/foto.jpg" });
  await api("POST", `/api/versiones/${v.id}/aprobar`);
  const { procesarCola } = await import("../server/modulos/cola.mjs");
  await procesarCola();
  const { json: hoy } = await api("GET", "/api/hoy");
  assert.ok(hoy.aMano.some((x) => x.id === v.id));
  const pub = await api("POST", `/api/versiones/${v.id}/publicada`, { url: "https://www.instagram.com/p/abc/" });
  assert.equal(pub.json.estado, "enviada");
});

test("la cola no envía si el contenido cambió por debajo de la aprobación", { skip: saltar }, async () => {
  const { json: pieza } = await api("POST", "/api/piezas", { titulo: "Cambio", texto: "Hola", canales: ["blog"] });
  const v = pieza.versiones[0];
  await api("POST", `/api/versiones/${v.id}/aprobar`, { cuando: new Date(Date.now() + 3600e3).toISOString() });
  await db.q("UPDATE versiones SET texto = 'otro', programada_para = now() - interval '1 minute' WHERE id = $1", [v.id]);
  const antes = llamadas.length;
  const { procesarCola } = await import("../server/modulos/cola.mjs");
  await procesarCola();
  const fila = await db.one("SELECT estado, error FROM versiones WHERE id = $1", [v.id]);
  assert.equal(fila.estado, "borrador");
  assert.match(fila.error, /cambió/);
  assert.equal(llamadas.length, antes);
});

test("un envío colgado queda como incierto y no se reintenta solo", { skip: saltar }, async () => {
  const { json: pieza } = await api("POST", "/api/piezas", { titulo: "Colgado", texto: "Hola", canales: ["blog"] });
  const v = pieza.versiones[0];
  await db.q("UPDATE versiones SET estado = 'enviando', actualizada = now() - interval '1 hour' WHERE id = $1", [v.id]);
  const { procesarCola } = await import("../server/modulos/cola.mjs");
  await procesarCola();
  const fila = await db.one("SELECT estado, error FROM versiones WHERE id = $1", [v.id]);
  assert.equal(fila.estado, "fallida");
  assert.match(fila.error, /no se sabe si llegó/);
  assert.equal((await api("POST", `/api/versiones/${v.id}/aprobar`)).status, 409);
});

test("tareas repetidas: crea la serie y borra «esta y siguientes»", { skip: saltar }, async () => {
  const { json: t } = await api("POST", "/api/tareas", { titulo: "Revisar métricas", fecha: "2027-01-04", hora: "09:00", repeticion: { cada: "semana", hasta: "2027-02-01" } });
  const { json: lista } = await api("GET", "/api/tareas?desde=2027-01-01&hasta=2027-02-28");
  const serie = lista.tareas.filter((x) => x.serie_id === t.serie_id);
  assert.deepEqual(serie.map((x) => x.fecha), ["2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25", "2027-02-01"]);
  const tercera = serie[2];
  assert.equal((await api("DELETE", `/api/tareas/${tercera.id}?alcance=siguientes`)).json.borradas, 3);
  const { json: despues } = await api("GET", "/api/tareas?desde=2027-01-01&hasta=2027-02-28");
  assert.equal(despues.tareas.filter((x) => x.serie_id === t.serie_id).length, 2);
});

test("Libreta: una idea se convierte en pieza una sola vez", { skip: saltar }, async () => {
  const { json: idea } = await api("POST", "/api/ideas", { titulo: "Idea", cuerpo: "Contar cómo automatizo facturas", etiquetas: "facturas, #IA" });
  assert.deepEqual(idea.etiquetas, ["facturas", "ia"]);
  const a = await api("POST", `/api/ideas/${idea.id}/pieza`, { canales: ["linkedin"] });
  const b = await api("POST", `/api/ideas/${idea.id}/pieza`);
  assert.equal(a.json.pieza_id, b.json.pieza_id);
  assert.equal(b.json.existente, true);
  const { json: pieza } = await api("GET", `/api/piezas/${a.json.pieza_id}`);
  assert.equal(pieza.origen, "idea");
  assert.equal(pieza.versiones[0].canal, "linkedin");
});

test("newsletter pública: doble confirmación real con Brevo", { skip: saltar }, async () => {
  let correo = null;
  let contacto = null;
  simular(/api\.brevo\.com\/v3\/smtp\/email/, (_u, o) => { correo = JSON.parse(o.body); return [201, { messageId: "1" }]; });
  simular(/api\.brevo\.com\/v3\/contacts\/lists\?/, () => [200, { lists: [{ id: 7, name: "Newsletter Æternal Flow" }] }]);
  simular(/api\.brevo\.com\/v3\/contacts$/, (_u, o) => { contacto = JSON.parse(o.body); return [201, { id: 1 }]; });

  const alta = await fetchReal(`${base}/newsletter/alta`, { method: "POST", body: new URLSearchParams({ email: "Lector@Ejemplo.com", web: "" }), redirect: "manual" });
  assert.equal(alta.status, 303);
  assert.match(alta.headers.get("location"), /suscripcion=pendiente/);
  assert.equal(correo.to[0].email, "lector@ejemplo.com");
  const enlace = correo.htmlContent.match(/href="([^"]+confirmar[^"]+)"/)[1];
  assert.ok(enlace.startsWith("https://flow.ejemplo/newsletter/confirmar?t="));

  const ruta = new URL(enlace.replace(/&amp;/g, "&"));
  const conf = await fetchReal(`${base}${ruta.pathname}${ruta.search}`, { redirect: "manual" });
  assert.match(conf.headers.get("location"), /suscripcion=ok/);
  assert.deepEqual(contacto.listIds, [7]);
  const otra = await fetchReal(`${base}${ruta.pathname}${ruta.search}`, { redirect: "manual" });
  assert.match(otra.headers.get("location"), /suscripcion=caducado/);

  const robot = await fetchReal(`${base}/newsletter/alta`, { method: "POST", body: new URLSearchParams({ email: "bot@ejemplo.com", web: "spam" }), redirect: "manual" });
  assert.match(robot.headers.get("location"), /pendiente/);
  assert.equal((await db.one("SELECT count(*)::int AS n FROM newsletter_altas WHERE email = 'bot@ejemplo.com'")).n, 0);
});

test("las correcciones al aprobar se guardan para aprender la voz", { skip: saltar }, async () => {
  const { json: pieza } = await api("POST", "/api/piezas", { titulo: "Voz", texto: "Base", canales: ["linkedin_articulo"] });
  const v = pieza.versiones[0];
  await api("PATCH", `/api/versiones/${v.id}`, { texto_generado: "Texto de la IA lleno de frases hechas.", texto: "Texto mío, directo." });
  await api("POST", `/api/versiones/${v.id}/aprobar`, { cuando: new Date(Date.now() + 3600e3).toISOString() });
  await new Promise((ok) => setTimeout(ok, 200));
  const c = await db.one("SELECT * FROM correcciones WHERE version_id = $1", [v.id]);
  assert.equal(c.despues, "Texto mío, directo.");
});

test("rutas heredadas de imágenes siguen sirviendo archivos", { skip: saltar }, async () => {
  const carpeta = path.join(process.env.DATA_DIRECTORY, "instagram-media");
  fs.mkdirSync(carpeta, { recursive: true });
  fs.writeFileSync(path.join(carpeta, "vieja.jpg"), "jpg");
  assert.equal((await fetchReal(`${base}/media/publications/vieja.jpg`)).status, 200);
  assert.equal((await fetchReal(`${base}/media/publications/..%2Fsecreto`)).status, 404);
});
