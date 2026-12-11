import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { crearApp } from "../server.mjs";
import { adaptar, resumen, flujoN8n, WEBHOOK } from "../republicar.mjs";
import { cuerpoCorreo } from "../newsletter.mjs";

const json = (o, status = 200) => new Response(JSON.stringify(o), { status });

async function arrancar(fetchImpl, entorno = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-republicar-"));
  const app = crearApp({ clave: "k", dataDir, entorno: { NODE_TEST_CONTEXT: "1", ...entorno }, fetchImpl });
  const srv = await new Promise((ok) => { const s = app.listen(0, () => ok(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  const r = await fetch(base + "/api/entrar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clave: "k" }) });
  const cookie = r.headers.get("set-cookie").split(";")[0];
  const api = async (metodo, ruta, cuerpo, { tipo = "application/json", cabeceras = { cookie } } = {}) => {
    const res = await fetch(base + ruta, { method: metodo, headers: { ...cabeceras, "content-type": tipo }, body: cuerpo === undefined ? undefined : tipo === "application/json" ? JSON.stringify(cuerpo) : cuerpo });
    return { status: res.status, cuerpo: await res.json().catch(() => ({})) };
  };
  return { api, base, app, cerrar: () => srv.close(), dataDir };
}

async function articuloListo(api) {
  const a = (await api("POST", "/api/articulos")).cuerpo;
  const portada = (await api("POST", "/api/imagenes", Buffer.from([255, 216, 255]), { tipo: "image/jpeg" })).cuerpo.url;
  await api("PUT", `/api/articulos/${a.id}`, {
    titulo: "Cómo automatizar facturas",
    cuerpo: "<p>Primer párrafo con la idea.</p><p>Segundo párrafo &amp; más.</p>",
    hashtags: ["facturas", "ia"],
    portada,
  });
  return { id: a.id, portada };
}

const esperar = async (fn) => {
  for (let i = 0; i < 100; i++) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
  throw new Error("no llega");
};

test("adaptar: cada red con su formato", () => {
  const a = { titulo: "Título", cuerpo: "<p>Uno.</p><p>Dos.</p>", hashtags: ["x"], portada: "/imagenes/a.jpg" };
  assert.equal(resumen(a.cuerpo, 100), "Uno.\n\nDos.");
  assert.deepEqual(adaptar(a, "blog"), { titulo: "Título", texto: a.cuerpo, imagen: "/imagenes/a.jpg", hashtags: ["x"] });
  const pin = adaptar(a, "pinterest", { enlace: "https://aeternal-flow.es/blog.php?post=t", tablero: "b1" });
  assert.equal(pin.enlace, "https://aeternal-flow.es/blog.php?post=t");
  assert.equal(pin.imagen, "/imagenes/a.jpg");
  const ig = adaptar(a, "instagram", { enlace: "https://www.aeternal-flow.es/x" });
  assert.equal(ig.formato, "foto");
  assert.equal(ig.texto, "Título\n\nUno.\n\nDos.\n\nArtículo completo en aeternal-flow.es");
  assert.match(adaptar(a, "youtube").saltar, /vídeo/);
  const conVideo = { ...a, video: "/videos/v.mp4" };
  assert.equal(adaptar(conVideo, "instagram").formato, "reel");
  assert.equal(adaptar(conVideo, "youtube").video, "/videos/v.mp4");
  assert.match(adaptar({ ...a, portada: "" }, "pinterest").saltar, /portada/);
});

test("flujo de n8n: webhook y una llamada a Flow por red", () => {
  const f = flujoN8n();
  assert.equal(f.nodes[0].parameters.path, WEBHOOK);
  assert.deepEqual(f.nodes.map((n) => n.name), ["Artículo publicado", "Blog", "Pinterest", "Instagram", "YouTube", "Newsletter"]);
  assert.equal(f.connections.Blog.main[0].length, 4);
  for (const n of f.nodes.slice(1)) assert.match(n.parameters.url, new RegExp(`/api/republicar/.+/${n.name.toLowerCase()}$`));
});

test("al publicar avisa a n8n y n8n publica red a red con el token", async () => {
  const avisos = [];
  const fuera = [];
  const fetchImpl = async (url, op = {}) => {
    const u = String(url);
    if (u.startsWith("http://n8n.interno")) { avisos.push({ u, cuerpo: JSON.parse(op.body) }); return json({ message: "Workflow was started" }); }
    if (u.includes("aeternal-flow.es/api/publicar.php")) { fuera.push({ red: "blog", cuerpo: JSON.parse(op.body) }); return json({ ok: true, slug: "como" }); }
    if (u.includes("/v5/boards")) return json({ items: [{ id: "b1", name: "Diseño" }] });
    if (u.endsWith("/v5/pins")) { fuera.push({ red: "pinterest", cuerpo: JSON.parse(op.body) }); return json({ id: "p9" }); }
    throw new Error("inesperado " + u);
  };
  const { api, app, cerrar } = await arrancar(fetchImpl, {
    N8N_INTERNO: "http://n8n.interno:5678", PUBLIC_URL: "https://flow.ejemplo", AETERNAL_BLOG_API_TOKEN: "b", PINTEREST_ACCESS_TOKEN: "tok",
  });
  try {
    const { id, portada } = await articuloListo(api);
    // Lo que hace el robot al confirmar la publicación en LinkedIn:
    const r = await api("POST", `/api/republicar/${id}`);
    assert.equal(r.cuerpo.via, "n8n");
    assert.equal(avisos.length, 1);
    const aviso = avisos[0];
    assert.equal(aviso.u, `http://n8n.interno:5678/webhook/${WEBHOOK}`);
    assert.equal(aviso.cuerpo.flow, "https://flow.ejemplo");
    assert.equal(aviso.cuerpo.articuloId, id);
    assert.ok(aviso.cuerpo.token.length > 20);

    // Sin token, n8n no puede publicar.
    assert.equal((await api("POST", `/api/republicar/${id}/blog`, {}, { cabeceras: {} })).status, 401);
    const comoN8n = { "x-flow-token": aviso.cuerpo.token };
    const blog = await api("POST", `/api/republicar/${id}/blog`, {}, { cabeceras: comoN8n });
    assert.equal(blog.cuerpo.estado, "publicado");
    assert.equal(blog.cuerpo.url, "https://aeternal-flow.es/blog.php?post=como");
    assert.equal(fuera[0].cuerpo.image_url, `https://flow.ejemplo${portada}`);

    const pin = await api("POST", `/api/republicar/${id}/pinterest`, { enlace: blog.cuerpo.url }, { cabeceras: comoN8n });
    assert.equal(pin.cuerpo.estado, "publicado");
    const cuerpoPin = fuera.find((f) => f.red === "pinterest").cuerpo;
    assert.equal(cuerpoPin.board_id, "b1");
    assert.equal(cuerpoPin.link, "https://aeternal-flow.es/blog.php?post=como");
    assert.equal(cuerpoPin.media_source.url, `https://flow.ejemplo${portada}`);

    const yt = await api("POST", `/api/republicar/${id}/youtube`, {}, { cabeceras: comoN8n });
    assert.equal(yt.cuerpo.estado, "saltado");

    // Otra vez la misma red: no duplica.
    const otra = await api("POST", `/api/republicar/${id}/blog`, {}, { cabeceras: comoN8n });
    assert.equal(otra.cuerpo.antes, true);
    assert.equal(fuera.filter((f) => f.red === "blog").length, 1);

    // Queda en Publicaciones y en el artículo.
    const piezas = (await api("GET", "/api/redes/blog/publicaciones")).cuerpo;
    assert.equal(piezas.length, 1);
    const art = (await api("GET", `/api/articulos/${id}`)).cuerpo;
    assert.equal(art.republicado.via, "n8n");
    assert.equal(art.republicado.redes.pinterest.estado, "publicado");
    assert.equal(art.republicado.redes.youtube.estado, "saltado");
    assert.ok(app);
  } finally {
    cerrar();
  }
});

test("si n8n no contesta, Flow lo publica él solo; las redes desmarcadas se saltan", async () => {
  const fuera = [];
  const fetchImpl = async (url, op = {}) => {
    const u = String(url);
    if (u.startsWith("http://n8n.interno")) throw new TypeError("fetch failed");
    if (u.includes("aeternal-flow.es/api/publicar.php")) { fuera.push("blog"); return json({ ok: true, url: "https://aeternal-flow.es/blog/como" }); }
    throw new Error("inesperado " + u);
  };
  const { api, cerrar } = await arrancar(fetchImpl, { N8N_INTERNO: "http://n8n.interno:5678", PUBLIC_URL: "https://flow.ejemplo", AETERNAL_BLOG_API_TOKEN: "b" });
  try {
    const { id } = await articuloListo(api);
    await api("PUT", `/api/articulos/${id}`, { republicarEn: ["blog", "youtube"] });
    const r = await api("POST", `/api/republicar/${id}`);
    assert.equal(r.cuerpo.via, "flow");
    const art = await esperar(async () => {
      const a = (await api("GET", `/api/articulos/${id}`)).cuerpo;
      return Object.keys(a.republicado?.redes || {}).length === 5 ? a : null;
    });
    assert.equal(art.republicado.redes.blog.url, "https://aeternal-flow.es/blog/como");
    assert.equal(art.republicado.redes.pinterest.estado, "saltado");
    assert.match(art.republicado.redes.pinterest.motivo, /desmarcada/);
    assert.equal(art.republicado.redes.youtube.estado, "saltado");
    assert.deepEqual(fuera, ["blog"]);
  } finally {
    cerrar();
  }
});

test("modo preparar: deja las piezas listas sin publicar", async () => {
  let token = "";
  const fetchImpl = async (url, op = {}) => {
    if (String(url).startsWith("http://n8n.interno")) { token = JSON.parse(op.body).token; return json({}); }
    throw new Error("no debería publicar " + url);
  };
  const { api, cerrar } = await arrancar(fetchImpl, { N8N_INTERNO: "http://n8n.interno:5678", PUBLIC_URL: "https://flow.ejemplo", AETERNAL_BLOG_API_TOKEN: "b" });
  try {
    const { id } = await articuloListo(api);
    assert.equal((await api("PUT", "/api/republicar/ajustes", { modo: "preparar" })).cuerpo.modo, "preparar");
    assert.equal((await api("POST", `/api/republicar/${id}`)).cuerpo.via, "n8n");
    const blog = await api("POST", `/api/republicar/${id}/blog`, {}, { cabeceras: { "x-flow-token": token } });
    assert.equal(blog.cuerpo.estado, "preparado");
    const pieza = (await api("GET", `/api/redes/blog/publicaciones/${blog.cuerpo.piezaId}`)).cuerpo;
    assert.equal(pieza.titulo, "Cómo automatizar facturas");
    assert.equal(pieza.publicado, undefined);
  } finally {
    cerrar();
  }
});

test("crea el flujo en n8n con la clave de su API (y no pisa uno que ya exista)", async () => {
  const flujos = [];
  const llamadas = [];
  const fetchImpl = async (url, op = {}) => {
    const u = String(url);
    llamadas.push(`${op.method || "GET"} ${u}`);
    assert.equal(op.headers["X-N8N-API-KEY"], "clave-de-n8n-de-prueba-123");
    if (u === "http://n8n.interno:5678/api/v1/workflows?limit=250") return json({ data: flujos });
    if (u === "http://n8n.interno:5678/api/v1/workflows" && op.method === "POST") {
      const f = { id: "w1", active: false, ...JSON.parse(op.body) };
      flujos.push(f);
      return json(f);
    }
    if (u.endsWith("/workflows/w1/activate")) { flujos[0].active = true; return json({ id: "w1", active: true }); }
    throw new Error("inesperado " + u);
  };
  const { api, app, cerrar } = await arrancar(fetchImpl, { N8N_INTERNO: "http://n8n.interno:5678", N8N_API_KEY: "clave-de-n8n-de-prueba-123" });
  try {
    assert.deepEqual((await api("GET", "/api/republicar/flujo")).cuerpo, { existe: false });
    await app.locals.republicar.asegurarFlujo();
    assert.equal(flujos[0].name, "Republicar artículo");
    assert.equal(flujos[0].nodes.length, 6);
    assert.deepEqual((await api("GET", "/api/republicar/flujo")).cuerpo, { existe: true, activo: true, id: "w1" });
    const antes = llamadas.length;
    await app.locals.republicar.asegurarFlujo();
    assert.ok(!llamadas.slice(antes).some((l) => l.startsWith("POST") || l.startsWith("PUT")));
  } finally {
    cerrar();
  }
});

test("newsletter: el artículo entero maquetado, a la lista de Brevo, una sola vez", async () => {
  const brevo = [];
  let token = "";
  const fetchImpl = async (url, op = {}) => {
    const u = String(url);
    if (u.startsWith("http://n8n.interno")) { token = JSON.parse(op.body).token; return json({}); }
    if (u.startsWith("https://api.brevo.com/v3/")) {
      brevo.push({ u, metodo: op.method, cuerpo: op.body ? JSON.parse(op.body) : null });
      assert.equal(op.headers["api-key"], "brevo-k");
      if (u.includes("/contacts/lists")) return json({ lists: [{ id: 7, name: "Newsletter Æternal Flow" }] });
      if (u.endsWith("/emailCampaigns")) return json({ id: 99 });
      if (u.endsWith("/emailCampaigns/99/sendNow")) return new Response(null, { status: 204 });
    }
    throw new Error("inesperado " + u);
  };
  const { api, cerrar } = await arrancar(fetchImpl, { N8N_INTERNO: "http://n8n.interno:5678", PUBLIC_URL: "https://flow.ejemplo", BREVO_API_KEY: "brevo-k" });
  try {
    const { id, portada } = await articuloListo(api);
    // Por defecto la newsletter suelta no va: hay que marcarla en el artículo.
    await api("POST", `/api/republicar/${id}`);
    const sin = await api("POST", `/api/republicar/${id}/newsletter`, {}, { cabeceras: { "x-flow-token": token } });
    assert.equal(sin.cuerpo.estado, "saltado");
    await api("PUT", `/api/articulos/${id}`, { republicarEn: ["blog", "newsletter"] });
    const n = await api("POST", `/api/republicar/${id}/newsletter`, { enlace: "https://aeternal-flow.es/blog/x" }, { cabeceras: { "x-flow-token": token } });
    assert.equal(n.cuerpo.estado, "publicado");
    const campana = brevo.find((b) => b.u.endsWith("/emailCampaigns")).cuerpo;
    assert.equal(campana.subject, "Cómo automatizar facturas");
    assert.deepEqual(campana.recipients.listIds, [7]);
    assert.ok(campana.htmlContent.includes(`https://flow.ejemplo${portada}`));
    assert.ok(campana.htmlContent.includes("Segundo párrafo &amp; más."));
    assert.ok(campana.htmlContent.includes('href="https://aeternal-flow.es/blog/x"'));
    assert.ok(brevo.some((b) => b.u.endsWith("/sendNow")));
    const otra = await api("POST", `/api/republicar/${id}/newsletter`, {}, { cabeceras: { "x-flow-token": token } });
    assert.equal(otra.cuerpo.antes, true);
    assert.equal(brevo.filter((b) => b.u.endsWith("/emailCampaigns")).length, 1);
  } finally {
    cerrar();
  }
});

test("newsletter: estilos en línea e imágenes con dirección completa", () => {
  const h = cuerpoCorreo('<h2 class="x">Sub</h2><p>Hola <a href="https://a.b">enlace</a></p><img src="/imagenes/f.jpg">', "https://flow.ejemplo");
  assert.match(h, /<h2 style="font:700 21px/);
  assert.ok(!h.includes('class="x"'));
  assert.match(h, /<img src="https:\/\/flow\.ejemplo\/imagenes\/f\.jpg" width="548" style=/);
  assert.match(h, /<a href="https:\/\/a\.b" target="_blank" style="color:#3f5bd9">/);
});
