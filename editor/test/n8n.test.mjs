import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { mkdtempSync } from "node:fs";
import { crearApp } from "../server.mjs";

// Un n8n de mentira: responde con lo que le llega y acepta conexiones en directo.
async function n8nFalso() {
  const vistas = [];
  const srv = http.createServer((req, res) => {
    let cuerpo = "";
    req.on("data", (c) => (cuerpo += c));
    req.on("end", () => {
      vistas.push({ url: req.url, host: req.headers.host, proto: req.headers["x-forwarded-proto"], cuerpo });
      res.writeHead(200, { "content-type": "application/json", "x-frame-options": "SAMEORIGIN", "set-cookie": "n8n-auth=abc; Path=/; HttpOnly" });
      res.end(JSON.stringify({ url: req.url, metodo: req.method, cuerpo }));
    });
  });
  srv.on("upgrade", (req, socket) => {
    vistas.push({ url: req.url, upgrade: true });
    socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n");
    socket.end();
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  return { srv, vistas, url: `http://127.0.0.1:${srv.address().port}` };
}

async function flow(entorno) {
  const dataDir = mkdtempSync(path.join(os.tmpdir(), "flow-n8n-"));
  const app = crearApp({ clave: "k", dataDir, entorno });
  const srv = await new Promise((ok) => { const s = app.listen(0, "127.0.0.1", () => ok(s)); });
  srv.on("upgrade", (req, socket, head) => { if (!app.locals.n8n.upgrade(req, socket, head)) socket.destroy(); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  const r = await fetch(base + "/api/entrar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clave: "k" }) });
  const cookie = r.headers.get("set-cookie").split(";")[0];
  return { srv, base, cookie, port: srv.address().port };
}

function upgrade(port, ruta, cookie) {
  return new Promise((ok, mal) => {
    const s = net.connect(port, "127.0.0.1", () => {
      s.write(`GET ${ruta} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n` +
        `Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n${cookie ? `Cookie: ${cookie}\r\n` : ""}\r\n`);
    });
    let datos = "";
    s.on("data", (c) => (datos += c));
    s.on("close", () => ok(datos.split("\r\n")[0]));
    s.on("error", mal);
  });
}

test("n8n dentro de Flow: pasa por /n8n-app/ solo con la clave", async () => {
  const falso = await n8nFalso();
  const f = await flow({ N8N_INTERNO: falso.url });
  try {
    // Sin entrar: no se llega a n8n.
    let r = await fetch(f.base + "/n8n-app/rest/settings");
    assert.equal(r.status, 401);
    r = await fetch(f.base + "/n8n-app/", { headers: { accept: "text/html" }, redirect: "manual" });
    assert.equal(r.status, 302);
    assert.equal(falso.vistas.length, 0);

    // Con la clave: llega a n8n sin el prefijo, con la dirección de Flow y su cookie.
    r = await fetch(f.base + "/n8n-app/rest/settings?x=1", { headers: { cookie: f.cookie } });
    assert.equal(r.status, 200);
    assert.deepEqual((await r.json()).url, "/rest/settings?x=1");
    assert.match(r.headers.get("set-cookie"), /n8n-auth=abc/);
    assert.equal(falso.vistas.at(-1).host, `127.0.0.1:${f.port}`);

    // Los cuerpos pasan tal cual (Flow no los lee antes).
    r = await fetch(f.base + "/n8n-app/rest/workflows", { method: "POST", headers: { cookie: f.cookie, "content-type": "application/json" }, body: '{"name":"Prueba"}' });
    assert.deepEqual(await r.json(), { url: "/rest/workflows", metodo: "POST", cuerpo: '{"name":"Prueba"}' });

    // La raíz de n8n.
    r = await fetch(f.base + "/n8n-app/", { headers: { cookie: f.cookie } });
    assert.equal((await r.json()).url, "/");

    // Conexión en directo: sin clave se corta; con clave llega a /rest/push.
    assert.match(await upgrade(f.port, "/n8n-app/rest/push?pushRef=a", null), /401/);
    assert.match(await upgrade(f.port, "/n8n-app/rest/push?pushRef=a", f.cookie), /101/);
    assert.equal(falso.vistas.at(-1).url, "/rest/push?pushRef=a");
    assert.equal(falso.vistas.at(-1).upgrade, true);

    // Ficheros que n8n 3.5.6 pide desde la raíz: también van a n8n, y solo con la clave.
    r = await fetch(f.base + "/assets/index-abc.js");
    assert.equal(r.status, 401);
    r = await fetch(f.base + "/assets/index-abc.js", { headers: { cookie: f.cookie } });
    assert.equal((await r.json()).url, "/assets/index-abc.js");
    r = await fetch(f.base + "/static/prefers-color-scheme.css", { headers: { cookie: f.cookie } });
    assert.equal((await r.json()).url, "/static/prefers-color-scheme.css");
    // base-path.js lo contesta Flow: n8n vive en /n8n-app/.
    const vistasAntes = falso.vistas.length;
    r = await fetch(f.base + "/static/base-path.js", { headers: { cookie: f.cookie } });
    assert.equal(await r.text(), "window.BASE_PATH = '/n8n-app/';\n");
    assert.match(r.headers.get("content-type"), /javascript/);
    assert.equal(falso.vistas.length, vistasAntes);
    // Lo demás de Flow sigue siendo de Flow.
    r = await fetch(f.base + "/estilos.css");
    assert.equal(r.status, 200);
    assert.equal(falso.vistas.length, vistasAntes);

    // La pantalla /n8n es la de Flow (con el menú), no n8n.
    r = await fetch(f.base + "/n8n");
    assert.match(await r.text(), /aria-current="page">n8n</);
  } finally {
    f.srv.close();
    falso.srv.close();
  }
});

test("n8n dentro de Flow: sin N8N_INTERNO avisa en vez de fallar", async () => {
  const f = await flow({});
  try {
    const r = await fetch(f.base + "/n8n-app/", { headers: { cookie: f.cookie } });
    assert.equal(r.status, 503);
    assert.match(await r.text(), /N8N_INTERNO/);
  } finally {
    f.srv.close();
  }
});

test("n8n dentro de Flow: si n8n no responde, error claro", async () => {
  const f = await flow({ N8N_INTERNO: "http://127.0.0.1:9" });
  try {
    const r = await fetch(f.base + "/n8n-app/rest/settings", { headers: { cookie: f.cookie } });
    assert.equal(r.status, 502);
    assert.match(await r.text(), /no responde/);
  } finally {
    f.srv.close();
  }
});
