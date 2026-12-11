import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { crearApp } from "../server.mjs";

async function arrancar() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-editor-"));
  const app = crearApp({ clave: "secreta", dataDir });
  const srv = await new Promise((ok) => { const s = app.listen(0, () => ok(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  return { base, dataDir, cerrar: () => srv.close() };
}

test("sin clave no se entra y con clave sí", async () => {
  const { base, cerrar } = await arrancar();
  try {
    assert.equal((await fetch(base + "/api/articulos")).status, 401);
    const mal = await fetch(base + "/api/entrar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clave: "no" }) });
    assert.equal(mal.status, 401);
    const bien = await fetch(base + "/api/entrar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clave: "secreta" }) });
    assert.equal(bien.status, 200);
    const cookie = bien.headers.get("set-cookie").split(";")[0];
    assert.equal((await fetch(base + "/api/articulos", { headers: { cookie } })).status, 200);
    // Una cookie inventada no vale.
    assert.equal((await fetch(base + "/api/articulos", { headers: { cookie: "flow_sesion=123.abc" } })).status, 401);
  } finally { cerrar(); }
});

test("crear, guardar, leer y borrar un artículo; subir imagen", async () => {
  const { base, dataDir, cerrar } = await arrancar();
  try {
    const r = await fetch(base + "/api/entrar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clave: "secreta" }) });
    const cookie = r.headers.get("set-cookie").split(";")[0];
    const h = { cookie, "content-type": "application/json" };
    const nuevo = await (await fetch(base + "/api/articulos", { method: "POST", headers: h })).json();
    const img = await fetch(base + "/api/imagenes", { method: "POST", headers: { cookie, "content-type": "image/png" }, body: Buffer.from([137, 80, 78, 71]) });
    assert.equal(img.status, 201);
    const { url } = await img.json();
    assert.match(url, /^\/imagenes\/[0-9a-f]{32}\.png$/);
    assert.equal((await fetch(base + url)).status, 200);
    const put = await fetch(base + `/api/articulos/${nuevo.id}`, { method: "PUT", headers: h, body: JSON.stringify({ titulo: "Hola", cuerpo: "<p>x</p>", hashtags: ["a"], portada: url }) });
    assert.equal(put.status, 200);
    const leido = await (await fetch(base + `/api/articulos/${nuevo.id}`, { headers: h })).json();
    assert.equal(leido.titulo, "Hola");
    assert.equal(leido.portada, url);
    // Una portada que no sea nuestra se ignora.
    await fetch(base + `/api/articulos/${nuevo.id}`, { method: "PUT", headers: h, body: JSON.stringify({ portada: "javascript:alert(1)" }) });
    assert.equal((await (await fetch(base + `/api/articulos/${nuevo.id}`, { headers: h })).json()).portada, url);
    const lista = await (await fetch(base + "/api/articulos", { headers: h })).json();
    assert.equal(lista.length, 1);
    await fetch(base + `/api/articulos/${nuevo.id}`, { method: "DELETE", headers: h });
    assert.equal((await (await fetch(base + "/api/articulos", { headers: h })).json()).length, 0);
    assert.ok(fs.existsSync(path.join(dataDir, "articulos.json")));
    // Subir algo que no es imagen falla.
    const txt = await fetch(base + "/api/imagenes", { method: "POST", headers: { cookie, "content-type": "text/plain" }, body: "hola" });
    assert.equal(txt.status, 400);
  } finally { cerrar(); }
});
