import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { crearApp } from "../server.mjs";
import { littleText } from "../linkedin.mjs";

test("littleText escapa lo reservado y convierte hashtags", () => {
  assert.equal(littleText("Hola (mundo) #diseño"), "Hola \\(mundo\\) {hashtag|\\#|diseño}");
});

test("conectar y publicar un post con portada (LinkedIn simulado)", async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-li-"));
  const llamadas = [];
  const fetchImpl = async (url, opciones = {}) => {
    llamadas.push({ url: String(url), opciones });
    const json = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers });
    if (String(url).includes("oauth/v2/accessToken")) return json({ access_token: "tok", expires_in: 5184000 });
    if (String(url).includes("/v2/userinfo")) return json({ sub: "abc", name: "Roberto" });
    if (String(url).includes("initializeUpload")) return json({ value: { uploadUrl: "https://subida.example/x", image: "urn:li:image:1" } });
    if (String(url).startsWith("https://subida.example")) return new Response("", { status: 201 });
    if (String(url).endsWith("/rest/posts")) return new Response("", { status: 201, headers: { "x-restli-id": "urn:li:share:9" } });
    throw new Error("inesperado " + url);
  };
  const app = crearApp({ clave: "k", dataDir, linkedin: { clientId: "id", clientSecret: "sec", fetchImpl } });
  const srv = await new Promise((ok) => { const s = app.listen(0, () => ok(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const r = await fetch(base + "/api/entrar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clave: "k" }) });
    const cookie = r.headers.get("set-cookie").split(";")[0];
    const h = { cookie, "content-type": "application/json" };
    const e0 = await (await fetch(base + "/api/linkedin", { headers: h })).json();
    assert.equal(e0.configurada, true);
    assert.equal(e0.conectado, false);
    // Conectar: el inicio redirige a LinkedIn con un state firmado.
    const ini = await fetch(base + "/oauth/linkedin/start", { headers: h, redirect: "manual" });
    const state = new URL(ini.headers.get("location")).searchParams.get("state");
    // Un state falso no vale.
    const malo = await fetch(base + "/oauth/linkedin/callback?code=c&state=1.x", { redirect: "manual" });
    assert.match(malo.headers.get("location"), /linkedin_error/);
    const vuelta = await fetch(base + `/oauth/linkedin/callback?code=c&state=${encodeURIComponent(state)}`, { redirect: "manual" });
    assert.equal(vuelta.headers.get("location"), "/?linkedin=conectado");
    const est = await (await fetch(base + "/api/linkedin", { headers: h })).json();
    assert.equal(est.conectado, true);
    assert.equal(est.nombre, "Roberto");
    // Artículo con portada.
    const a = await (await fetch(base + "/api/articulos", { method: "POST", headers: h })).json();
    const { url } = await (await fetch(base + "/api/imagenes", { method: "POST", headers: { cookie, "content-type": "image/jpeg" }, body: Buffer.from([255, 216, 255]) })).json();
    await fetch(base + `/api/articulos/${a.id}`, { method: "PUT", headers: h, body: JSON.stringify({ portada: url }) });
    const pub = await fetch(base + `/api/articulos/${a.id}/publicar`, { method: "POST", headers: h, body: JSON.stringify({ texto: "Hola #diseño" }) });
    assert.equal(pub.status, 200);
    const cuerpo = await pub.json();
    assert.equal(cuerpo.publicado.url, "https://www.linkedin.com/feed/update/urn:li:share:9/");
    const post = JSON.parse(llamadas.find((l) => l.url.endsWith("/rest/posts")).opciones.body);
    assert.equal(post.author, "urn:li:person:abc");
    assert.equal(post.content.media.id, "urn:li:image:1");
    assert.equal(post.commentary, "Hola {hashtag|\\#|diseño}");
    // Segunda vez sin confirmar: no se duplica.
    const otra = await fetch(base + `/api/articulos/${a.id}/publicar`, { method: "POST", headers: h, body: JSON.stringify({ texto: "Hola" }) });
    assert.equal(otra.status, 409);
    // Demasiado largo.
    const b = await (await fetch(base + "/api/articulos", { method: "POST", headers: h })).json();
    const largo = await fetch(base + `/api/articulos/${b.id}/publicar`, { method: "POST", headers: h, body: JSON.stringify({ texto: "x".repeat(3001) }) });
    assert.equal(largo.status, 502);
  } finally {
    srv.close();
  }
});
