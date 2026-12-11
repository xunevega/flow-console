import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { crearApp } from "../server.mjs";
import { huella, flujoN8nInstagram, WEBHOOK_INSTAGRAM } from "../redes/instagram-robot.mjs";

const TOKEN = "t".repeat(40);
const ENTORNO = {
  N8N_INTERNO: "http://n8n.prueba:5678",
  INSTAGRAM_ROBOT_URL: "https://robot.prueba",
  INSTAGRAM_ROBOT_TOKEN: "clave-del-robot",
  FLOW_BROWSER_JOB_TOKEN: TOKEN,
  INSTAGRAM_ACCOUNT_ID: "15888181048",
};

// Un robot de mentira que hace lo mismo que el del Mac: recoge, descarga y comprueba, confirma y avisa.
function robot(base, { cuenta = "15888181048", texto = null, publicar = true } = {}) {
  const pedir = async (id, op, cuerpo) => {
    const r = await fetch(`${base}/api/internal/publication-jobs/${id}/${op}`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(cuerpo) });
    return { status: r.status, cuerpo: await r.json() };
  };
  return async ({ jobId, jobHash }) => {
    const c = await pedir(jobId, "claim", { jobHash });
    assert.equal(c.status, 200, JSON.stringify(c.cuerpo));
    const a = c.cuerpo;
    assert.equal(huella(a.payload), a.payloadHash);
    assert.equal(a.payload.targetId, "instagram");
    const bytes = Buffer.from(await (await fetch(a.media[0].url)).arrayBuffer());
    assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"), a.media[0].sha256);
    const media = [{ url: a.media[0].url, sha256: a.media[0].sha256, bytes: bytes.length }];
    const k = await pedir(jobId, "commit", { jobHash, leaseToken: a.leaseToken, payloadHash: a.payloadHash, caption: texto ?? a.payload.caption, media, accountId: cuenta });
    if (k.status !== 200) {
      await pedir(jobId, "report", { jobHash, leaseToken: a.leaseToken, payloadHash: a.payloadHash, status: "failed", error: k.cuerpo.error });
      return k;
    }
    await pedir(jobId, "report", { jobHash, leaseToken: a.leaseToken, payloadHash: a.payloadHash, status: publicar ? "published" : "uncertain", ...(publicar ? { publicUrl: "https://www.instagram.com/p/AbC123/" } : {}) });
    return k;
  };
}

async function arrancar(opciones) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-ig-robot-"));
  let base;
  const avisos = [];
  const fetchImpl = async (url, op = {}) => {
    if (String(url).startsWith("http://n8n.prueba:5678/webhook/" + WEBHOOK_INSTAGRAM)) {
      const cuerpo = JSON.parse(op.body);
      avisos.push(cuerpo);
      setTimeout(() => robot(base, opciones)(cuerpo).catch(() => {}), 10);
      return new Response("{}", { status: 200 });
    }
    return fetch(url, op);
  };
  const app = crearApp({ clave: "k", dataDir, entorno: { NODE_TEST_CONTEXT: "1", ...ENTORNO }, fetchImpl });
  const srv = await new Promise((ok) => { const s = app.listen(0, () => ok(s)); });
  base = `http://127.0.0.1:${srv.address().port}`;
  const r = await fetch(base + "/api/entrar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clave: "k" }) });
  const cookie = r.headers.get("set-cookie").split(";")[0];
  const api = async (metodo, ruta, cuerpo, tipo = "application/json") => {
    const res = await fetch(base + ruta, { method: metodo, headers: { cookie, "content-type": tipo }, body: cuerpo === undefined ? undefined : tipo === "application/json" ? JSON.stringify(cuerpo) : cuerpo });
    return { status: res.status, cuerpo: await res.json().catch(() => ({})) };
  };
  return { api, base, avisos, cerrar: () => srv.close() };
}

async function piezaLista(api) {
  const p = (await api("POST", "/api/redes/instagram/publicaciones")).cuerpo;
  const imagen = (await api("POST", "/api/imagenes", Buffer.from([255, 216, 255, 1, 2, 3]), "image/jpeg")).cuerpo.url;
  await api("PUT", `/api/redes/instagram/publicaciones/${p.id}`, { texto: "Hola desde Flow", hashtags: ["flow"], imagen, formato: "foto" });
  return p.id;
}

async function esperarFin(api, id) {
  for (let i = 0; i < 100; i++) {
    const r = (await api("GET", `/api/redes/instagram/publicaciones/${id}/publicar`)).cuerpo;
    if (r.estado !== "publicando") return r;
    await new Promise((ok) => setTimeout(ok, 30));
  }
  throw new Error("no terminó");
}

test("Instagram por n8n y el robot del Mac: Flow pasa solo jobId y jobHash, el robot recoge, confirma y Flow guarda el enlace", async () => {
  const { api, avisos, cerrar } = await arrancar({});
  try {
    const id = await piezaLista(api);
    assert.equal((await api("POST", `/api/redes/instagram/publicaciones/${id}/publicar`, {})).status, 202);
    const r = await esperarFin(api, id);
    assert.equal(r.estado, "publicado", JSON.stringify(r));
    assert.equal(r.publicado.url, "https://www.instagram.com/p/AbC123/");
    assert.deepEqual(Object.keys(avisos[0]).sort(), ["flow", "jobHash", "jobId"]);
  } finally {
    cerrar();
  }
});

test("si el texto o la cuenta del robot no coinciden, no se confirma y la pieza queda con error", async () => {
  for (const opciones of [{ texto: "otro texto" }, { cuenta: "123" }]) {
    const { api, cerrar } = await arrancar(opciones);
    try {
      const id = await piezaLista(api);
      await api("POST", `/api/redes/instagram/publicaciones/${id}/publicar`, {});
      const r = await esperarFin(api, id);
      assert.equal(r.estado, "error");
      assert.match(r.error, /no ha podido publicar/);
    } finally {
      cerrar();
    }
  }
});

test("las rutas del robot piden su clave y el flujo de n8n lleva la dirección y la clave del robot", async () => {
  const { base, cerrar } = await arrancar({});
  try {
    const r = await fetch(`${base}/api/internal/publication-jobs/x/claim`, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer mala" }, body: "{}" });
    assert.equal(r.status, 401);
  } finally {
    cerrar();
  }
  const f = flujoN8nInstagram({ robotUrl: "https://robot.prueba/", robotToken: "abc" });
  const http = f.nodes.find((n) => n.type === "n8n-nodes-base.httpRequest");
  assert.equal(http.parameters.url, "https://robot.prueba/instagram/publish");
  assert.ok(http.parameters.headerParameters.parameters.some((h) => h.value === "Bearer abc"));
});
