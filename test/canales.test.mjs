// Pruebas de los adaptadores de LinkedIn, Pinterest y YouTube con sus APIs simuladas.
// Comprueban qué se envía a cada API, qué se guarda como resultado y los errores legibles.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const URL_DB = process.env.TEST_DATABASE_URL;
const saltar = !URL_DB && "Define TEST_DATABASE_URL para las pruebas con base de datos.";
const DATOS = fs.mkdtempSync(path.join(os.tmpdir(), "flow-canales-"));

Object.assign(process.env, {
  DATABASE_URL: URL_DB || "",
  FLOW_SIN_TEMPORIZADORES: "true",
  DATA_DIRECTORY: DATOS,
  FLOW_PUBLIC_URL: "https://flow.ejemplo",
  LINKEDIN_CLIENT_ID: "li-id",
  LINKEDIN_CLIENT_SECRET: "li-secreto",
  LINKEDIN_API_VERSION: "",
  PINTEREST_APP_ID: "",
  PINTEREST_ACCESS_TOKEN: "pin-token",
  PINTEREST_BOARD_ID: "tablero-1",
  PINTEREST_LINK_URL: "https://aeternal-flow.es/",
  GOOGLE_CLIENT_ID: "g-id",
  GOOGLE_CLIENT_SECRET: "g-secreto",
  YOUTUBE_REFRESH_TOKEN: "g-refresh",
  YOUTUBE_PRIVACY_STATUS: "unlisted",
});

// Archivos de prueba en el volumen simulado.
fs.mkdirSync(path.join(DATOS, "media"), { recursive: true });
fs.writeFileSync(path.join(DATOS, "media", "foto.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
fs.writeFileSync(path.join(DATOS, "media", "foto.webp"), Buffer.from("webp"));
fs.writeFileSync(path.join(DATOS, "media", "clip.mp4"), Buffer.from("video-de-prueba"));

const llamadas = [];
let respuestas = [];
globalThis.fetch = async (url, opciones = {}) => {
  const u = String(url);
  llamadas.push({ url: u, metodo: opciones.method || "GET", cabeceras: opciones.headers || {}, cuerpo: opciones.body });
  const r = respuestas.find((x) => x.patron.test(u));
  const [status, cuerpo, cabeceras = {}] = r ? r.dar(u, opciones) : [404, { message: "no simulado" }];
  const texto = typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo);
  return new Response(status === 204 ? null : texto, { status, headers: { "content-type": "application/json", ...cabeceras } });
};
const simular = (patron, dar) => respuestas.unshift({ patron, dar });
const cuerpoJson = (llamada) => JSON.parse(llamada.cuerpo);

let db;
let linkedin;
let pinterest;
let youtube;
const version = (extra = {}) => ({ id: "0123456789abcdef", canal: "x", titulo: "", texto: "", opciones: {}, ...extra });

before(async () => {
  if (saltar) return;
  db = await import("../server/db.mjs");
  await db.q("DROP SCHEMA IF EXISTS flow CASCADE; DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await db.migrar();
  ({ linkedin } = await import("../server/canales/linkedin.mjs"));
  ({ pinterest } = await import("../server/canales/pinterest.mjs"));
  ({ youtube } = await import("../server/canales/youtube.mjs"));
});

after(async () => {
  if (saltar) return;
  await db.cerrarDb();
});

beforeEach(() => {
  llamadas.length = 0;
  respuestas = [];
});

const tokenLinkedin = (extra = {}) =>
  db.guardarDoc("token:linkedin", {
    accessToken: "li-acceso",
    expiresAt: Date.now() + 30 * 864e5,
    refreshToken: "li-refresh",
    refreshExpiresAt: Date.now() + 300 * 864e5,
    personUrn: "urn:li:person:abc",
    name: "Roberto",
    ...extra,
  });

// ---------- LinkedIn ----------

test("LinkedIn: publica un post público con hashtags, enlace con UTM y devuelve la URL", { skip: saltar }, async () => {
  await tokenLinkedin();
  simular(/api\.linkedin\.com\/rest\/posts/, () => [201, "", { "x-restli-id": "urn:li:share:777" }]);
  const v = version({ canal: "linkedin", texto: "Hola **mundo** #Datos (prueba) https://aeternal-flow.es/blog.php" });
  const r = await linkedin.enviar(v);

  assert.equal(r.url, "https://www.linkedin.com/feed/update/urn:li:share:777/");
  assert.equal(r.resultado.urn, "urn:li:share:777");
  const post = llamadas.find((l) => l.url.endsWith("/rest/posts"));
  assert.equal(post.metodo, "POST");
  assert.equal(post.cabeceras.Authorization, "Bearer li-acceso");
  assert.match(post.cabeceras["LinkedIn-Version"], /^\d{6}$/);
  const cuerpo = cuerpoJson(post);
  assert.equal(cuerpo.author, "urn:li:person:abc");
  assert.equal(cuerpo.visibility, "PUBLIC");
  assert.equal(cuerpo.lifecycleState, "PUBLISHED");
  assert.match(cuerpo.commentary, /\{hashtag\|\\#\|Datos\}/);
  assert.match(cuerpo.commentary, /\\\(prueba\\\)/);
  // LinkedIn exige escapar «_» también dentro de los enlaces; lo muestra sin la barra.
  assert.match(cuerpo.commentary, /utm\\_source=linkedin/);
  assert.match(cuerpo.commentary, /utm\\_content=01234567/);
  assert.doesNotMatch(cuerpo.commentary, /\*\*/);
});

test("LinkedIn: sube la imagen antes del post y la adjunta", { skip: saltar }, async () => {
  await tokenLinkedin();
  simular(/images\?action=initializeUpload/, () => [200, { value: { uploadUrl: "https://subida.linkedin.ejemplo/1", image: "urn:li:image:9" } }]);
  simular(/subida\.linkedin\.ejemplo/, () => [201, {}]);
  simular(/api\.linkedin\.com\/rest\/posts/, () => [201, "", { "x-restli-id": "urn:li:share:8" }]);
  await linkedin.enviar(version({ canal: "linkedin", texto: "Con foto", imagen_url: "/media/f/foto.png" }));

  const orden = llamadas.map((l) => l.url);
  assert.ok(orden.findIndex((u) => /initializeUpload/.test(u)) < orden.findIndex((u) => /subida/.test(u)));
  assert.ok(orden.findIndex((u) => /subida/.test(u)) < orden.findIndex((u) => /rest\/posts/.test(u)));
  const subida = llamadas.find((l) => /subida/.test(l.url));
  assert.equal(subida.metodo, "PUT");
  assert.equal(subida.cabeceras["Content-Type"], "image/png");
  assert.deepEqual(cuerpoJson(llamadas.find((l) => /rest\/posts/.test(l.url))).content, { media: { id: "urn:li:image:9" } });
});

test("LinkedIn: rechaza imágenes que no admite sin llamar al post", { skip: saltar }, async () => {
  await tokenLinkedin();
  await assert.rejects(linkedin.enviar(version({ canal: "linkedin", texto: "x", imagen_url: "/media/f/foto.webp" })), /JPG, PNG o GIF/);
  assert.equal(llamadas.filter((l) => /rest\/posts/.test(l.url)).length, 0);
});

test("LinkedIn: si la versión de la API ya no existe prueba la anterior", { skip: saltar }, async () => {
  await tokenLinkedin();
  let intentos = 0;
  simular(/api\.linkedin\.com\/rest\/posts/, () => {
    intentos += 1;
    return intentos === 1 ? [426, { code: "NONEXISTENT_VERSION", message: "version not active" }] : [201, "", { "x-restli-id": "urn:li:share:2" }];
  });
  const r = await linkedin.enviar(version({ canal: "linkedin", texto: "x" }));
  assert.equal(r.resultado.urn, "urn:li:share:2");
  const versiones = llamadas.filter((l) => /rest\/posts/.test(l.url)).map((l) => l.cabeceras["LinkedIn-Version"]);
  assert.equal(versiones.length, 2);
  assert.notEqual(versiones[0], versiones[1]);
});

test("LinkedIn: un error de permisos no se reintenta y llega con mensaje claro", { skip: saltar }, async () => {
  await tokenLinkedin();
  simular(/api\.linkedin\.com\/rest\/posts/, () => [403, { message: "Not enough permissions" }]);
  await assert.rejects(linkedin.enviar(version({ canal: "linkedin", texto: "x" })), /LinkedIn: Not enough permissions/);
  assert.equal(llamadas.filter((l) => /rest\/posts/.test(l.url)).length, 1);
});

test("LinkedIn: renueva el token caducado antes de publicar", { skip: saltar }, async () => {
  await tokenLinkedin({ accessToken: "viejo", expiresAt: Date.now() - 1000 });
  simular(/oauth\/v2\/accessToken/, () => [200, { access_token: "nuevo", expires_in: 5184000, refresh_token: "li-refresh-2", refresh_token_expires_in: 31536000 }]);
  simular(/api\.linkedin\.com\/rest\/posts/, () => [201, "", { "x-restli-id": "urn:li:share:3" }]);
  await linkedin.enviar(version({ canal: "linkedin", texto: "x" }));

  const renovar = llamadas.find((l) => /accessToken/.test(l.url));
  assert.match(String(renovar.cuerpo), /grant_type=refresh_token/);
  assert.equal(llamadas.find((l) => /rest\/posts/.test(l.url)).cabeceras.Authorization, "Bearer nuevo");
  const guardado = await db.leerDoc("token:linkedin");
  assert.equal(guardado.accessToken, "nuevo");
  assert.equal(guardado.refreshToken, "li-refresh-2");
  assert.equal(guardado.personUrn, "urn:li:person:abc");
});

test("LinkedIn: sin conexión o con todo caducado pide reconectar y no publica", { skip: saltar }, async () => {
  await db.guardarDoc("token:linkedin", {});
  await assert.rejects(linkedin.enviar(version({ canal: "linkedin", texto: "x" })), /no está conectado/);
  await tokenLinkedin({ expiresAt: Date.now() - 1000, refreshExpiresAt: Date.now() - 1000 });
  await assert.rejects(linkedin.enviar(version({ canal: "linkedin", texto: "x" })), /caducado/);
  assert.equal(llamadas.length, 0);
  assert.equal((await linkedin.estado()).conectado, false);
});

test("LinkedIn: comprobar avisa de posts vacíos o demasiado largos", { skip: saltar }, () => {
  assert.deepEqual(linkedin.comprobar(version({ texto: "Bien" })), []);
  assert.match(linkedin.comprobar(version({ texto: "" }))[0], /vacío/);
  assert.match(linkedin.comprobar(version({ texto: "a".repeat(3001) }))[0], /3001 caracteres/);
});

// ---------- Pinterest ----------

test("Pinterest: crea el pin en el tablero con imagen pública y enlace con UTM", { skip: saltar }, async () => {
  simular(/api\.pinterest\.com\/v5\/pins/, () => [201, { id: "555" }]);
  const r = await pinterest.enviar(version({ canal: "pinterest", titulo: "Mi pin", texto: "Descripción *corta*", imagen_url: "/media/f/foto.png" }));

  assert.equal(r.url, "https://www.pinterest.com/pin/555/");
  assert.equal(r.resultado.pinId, "555");
  const pin = llamadas.find((l) => /v5\/pins/.test(l.url));
  assert.equal(pin.cabeceras.Authorization, "Bearer pin-token");
  const cuerpo = cuerpoJson(pin);
  assert.equal(cuerpo.board_id, "tablero-1");
  assert.equal(cuerpo.title, "Mi pin");
  assert.equal(cuerpo.description, "Descripción corta");
  assert.deepEqual(cuerpo.media_source, { source_type: "image_url", url: "https://flow.ejemplo/media/f/foto.png" });
  assert.match(cuerpo.link, /^https:\/\/aeternal-flow\.es\/\?/);
  assert.match(cuerpo.link, /utm_source=pinterest/);
  assert.match(cuerpo.link, /utm_content=01234567/);
});

test("Pinterest: sin título usa la primera línea y respeta un enlace propio", { skip: saltar }, async () => {
  simular(/api\.pinterest\.com\/v5\/pins/, () => [201, { id: "556" }]);
  await pinterest.enviar(version({ canal: "pinterest", texto: "Primera línea\nResto", imagen_url: "/media/f/foto.png", opciones: { enlace: "https://aeternal-flow.es/blog.php?post=x" } }));
  const cuerpo = cuerpoJson(llamadas.find((l) => /v5\/pins/.test(l.url)));
  assert.equal(cuerpo.title, "Primera línea");
  assert.match(cuerpo.link, /blog\.php\?post=x&utm_source=pinterest/);
});

test("Pinterest: los errores de la API llegan legibles y sin id no se da por publicado", { skip: saltar }, async () => {
  simular(/api\.pinterest\.com\/v5\/pins/, () => [401, { code: 2, message: "Authentication failed." }]);
  await assert.rejects(pinterest.enviar(version({ canal: "pinterest", texto: "x", imagen_url: "/media/f/foto.png" })), /Pinterest.*Authentication failed/);
  respuestas = [];
  simular(/api\.pinterest\.com\/v5\/pins/, () => [201, {}]);
  await assert.rejects(pinterest.enviar(version({ canal: "pinterest", texto: "x", imagen_url: "/media/f/foto.png" })), /no devolvió el pin/);
});

test("Pinterest: comprobar exige imagen y respeta los límites", { skip: saltar }, () => {
  assert.deepEqual(pinterest.comprobar(version({ texto: "x", imagen_url: "/media/f/foto.png" })), []);
  assert.match(pinterest.comprobar(version({ texto: "x" }))[0], /imagen/);
  assert.equal(pinterest.comprobar(version({ titulo: "t".repeat(101), texto: "d".repeat(501), imagen_url: "/media/f/foto.png" })).length, 2);
});

// ---------- YouTube ----------

test("YouTube: renueva el acceso, sube el vídeo en multipart con la privacidad configurada", { skip: saltar }, async () => {
  simular(/oauth2\.googleapis\.com\/token/, () => [200, { access_token: "g-acceso", expires_in: 3600 }]);
  simular(/upload\/youtube\/v3\/videos/, () => [200, { id: "vid123", status: { privacyStatus: "unlisted" } }]);
  const r = await youtube.enviar(version({ canal: "youtube", titulo: "Mi vídeo", texto: "Mira https://aeternal-flow.es/", video_url: "/media/f/clip.mp4" }));

  assert.equal(r.url, "https://www.youtube.com/watch?v=vid123");
  assert.equal(r.resultado.privacidad, "unlisted");
  const subida = llamadas.find((l) => /upload\/youtube/.test(l.url));
  assert.equal(subida.cabeceras.Authorization, "Bearer g-acceso");
  assert.match(subida.cabeceras["Content-Type"], /^multipart\/related; boundary=flow-/);
  const cuerpo = Buffer.from(subida.cuerpo).toString("utf8");
  const metadata = JSON.parse(cuerpo.match(/\r\n\r\n(\{.*?\})\r\n--/s)[1]);
  assert.equal(metadata.snippet.title, "Mi vídeo");
  assert.match(metadata.snippet.description, /utm_source=youtube/);
  assert.equal(metadata.status.privacyStatus, "unlisted");
  assert.equal(metadata.status.selfDeclaredMadeForKids, false);
  assert.match(cuerpo, /Content-Type: video\/mp4\r\n\r\nvideo-de-prueba\r\n--flow-/);
});

test("YouTube: no sube archivos que no son vídeo y explica los errores de la API", { skip: saltar }, async () => {
  simular(/oauth2\.googleapis\.com\/token/, () => [200, { access_token: "g-acceso", expires_in: 3600 }]);
  await assert.rejects(youtube.enviar(version({ canal: "youtube", titulo: "x", video_url: "/media/f/foto.png" })), /no parece un vídeo/);
  assert.equal(llamadas.filter((l) => /upload\/youtube/.test(l.url)).length, 0);
  simular(/upload\/youtube\/v3\/videos/, () => [403, { error: { message: "The user has exceeded the number of videos they may upload." } }]);
  await assert.rejects(youtube.enviar(version({ canal: "youtube", titulo: "x", video_url: "/media/f/clip.mp4" })), /YouTube: The user has exceeded/);
});

test("YouTube: comprobar exige vídeo y título", { skip: saltar }, () => {
  assert.deepEqual(youtube.comprobar(version({ titulo: "Bien", video_url: "/media/f/clip.mp4" })), []);
  assert.equal(youtube.comprobar(version({})).length, 2);
});
