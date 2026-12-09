import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { crearApp } from "../server.mjs";

const json = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers });

async function arrancar(fetchImpl, entorno = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-redes-"));
  const app = crearApp({ clave: "k", dataDir, entorno, fetchImpl });
  const srv = await new Promise((ok) => { const s = app.listen(0, () => ok(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  const r = await fetch(base + "/api/entrar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clave: "k" }) });
  const cookie = r.headers.get("set-cookie").split(";")[0];
  const api = async (metodo, ruta, cuerpo, tipo = "application/json") => {
    const res = await fetch(base + ruta, { method: metodo, headers: { cookie, "content-type": tipo }, body: cuerpo === undefined ? undefined : tipo === "application/json" ? JSON.stringify(cuerpo) : cuerpo });
    return { status: res.status, cuerpo: await res.json().catch(() => ({})) };
  };
  const esperarPublicado = async (red, id) => {
    for (let i = 0; i < 50; i++) {
      const { cuerpo } = await api("GET", `/api/redes/${red}/publicaciones/${id}/publicar`);
      if (cuerpo.estado !== "publicando") return cuerpo;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error("no acaba");
  };
  return { api, esperarPublicado, cerrar: () => srv.close(), dataDir };
}

test("Instagram: pegar token y publicar una foto con hashtags", async () => {
  const llamadas = [];
  const fetchImpl = async (url, op = {}) => {
    const u = String(url);
    llamadas.push({ u, op });
    if (u.includes("/me?")) return json({ username: "aeternalflow", account_type: "BUSINESS" });
    if (u.endsWith("/me/media")) return json({ id: "c1" });
    if (u.includes("/c1?")) return json({ status_code: "FINISHED" });
    if (u.endsWith("/me/media_publish")) return json({ id: "m1" });
    if (u.includes("/m1?")) return json({ permalink: "https://www.instagram.com/p/abc/" });
    throw new Error("inesperado " + u);
  };
  const { api, esperarPublicado, cerrar } = await arrancar(fetchImpl);
  try {
    assert.equal((await api("POST", "/api/redes/instagram/token", { token: "corto" })).status, 400);
    const t = await api("POST", "/api/redes/instagram/token", { token: "IGAA" + "x".repeat(60) });
    assert.equal(t.cuerpo.conectado, true);
    const p = (await api("POST", "/api/redes/instagram/publicaciones")).cuerpo;
    // Sin foto no se publica.
    await api("POST", `/api/redes/instagram/publicaciones/${p.id}/publicar`, {});
    assert.match((await esperarPublicado("instagram", p.id)).error, /foto/);
    const img = (await api("POST", "/api/imagenes", Buffer.from([255, 216, 255]), "image/jpeg")).cuerpo.url;
    await api("PUT", `/api/redes/instagram/publicaciones/${p.id}`, { texto: "Hola", hashtags: ["diseño"], imagen: img });
    assert.equal((await api("POST", `/api/redes/instagram/publicaciones/${p.id}/publicar`, {})).status, 202);
    const fin = await esperarPublicado("instagram", p.id);
    assert.equal(fin.publicado.url, "https://www.instagram.com/p/abc/");
    const crear = llamadas.find((l) => l.u.endsWith("/me/media"));
    const params = new URLSearchParams(crear.op.body);
    assert.equal(params.get("caption"), "Hola\n\n#diseño");
    assert.match(params.get("image_url"), /^http:\/\/127\.0\.0\.1:\d+\/imagenes\/[0-9a-f]{32}\.jpg$/);
    // No se duplica sin pedirlo.
    assert.equal((await api("POST", `/api/redes/instagram/publicaciones/${p.id}/publicar`, {})).status, 409);
  } finally {
    cerrar();
  }
});

test("Pinterest: publicar un pin en el tablero elegido", async () => {
  let pin = null;
  const fetchImpl = async (url, op = {}) => {
    const u = String(url);
    if (u.includes("/v5/boards")) return json({ items: [{ id: "b1", name: "Diseño" }] });
    if (u.endsWith("/v5/pins")) { pin = JSON.parse(op.body); return json({ id: "p9" }); }
    throw new Error("inesperado " + u);
  };
  const { api, esperarPublicado, cerrar } = await arrancar(fetchImpl, { PINTEREST_ACCESS_TOKEN: "tok" });
  try {
    const est = (await api("GET", "/api/redes/estado")).cuerpo;
    assert.equal(est.pinterest.conectado, true);
    assert.deepEqual(est.pinterest.tableros, [{ id: "b1", nombre: "Diseño" }]);
    const p = (await api("POST", "/api/redes/pinterest/publicaciones")).cuerpo;
    const img = (await api("POST", "/api/imagenes", Buffer.from([255, 216, 255]), "image/jpeg")).cuerpo.url;
    await api("PUT", `/api/redes/pinterest/publicaciones/${p.id}`, { titulo: "Pin", texto: "Desc", imagen: img, enlace: "https://aeternal-flow.es", tablero: "b1" });
    await api("POST", `/api/redes/pinterest/publicaciones/${p.id}/publicar`, {});
    const fin = await esperarPublicado("pinterest", p.id);
    assert.equal(fin.publicado.url, "https://www.pinterest.com/pin/p9/");
    assert.equal(pin.board_id, "b1");
    assert.equal(pin.link, "https://aeternal-flow.es");
    assert.equal(pin.media_source.source_type, "image_url");
  } finally {
    cerrar();
  }
});

test("YouTube: subir un vídeo (subida reanudable) con miniatura", async () => {
  let metadata = null, subido = 0, miniatura = false;
  const fetchImpl = async (url, op = {}) => {
    const u = String(url);
    if (u.includes("oauth2.googleapis.com/token")) return json({ access_token: "at", expires_in: 3600 });
    if (u.includes("uploadType=resumable")) { metadata = JSON.parse(op.body); return json({}, 200, { location: "https://subida.example/u1" }); }
    if (u === "https://subida.example/u1") {
      for await (const trozo of op.body) subido += trozo.length;
      return json({ id: "v1", status: { privacyStatus: "public" } });
    }
    if (u.includes("thumbnails/set")) { miniatura = true; return json({}); }
    throw new Error("inesperado " + u);
  };
  const { api, esperarPublicado, cerrar } = await arrancar(fetchImpl, { GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "s", YOUTUBE_REFRESH_TOKEN: "r" });
  try {
    const video = await api("POST", "/api/redes/videos", Buffer.alloc(5000, 1), "video/mp4");
    assert.equal(video.status, 201);
    const img = (await api("POST", "/api/imagenes", Buffer.from([255, 216, 255]), "image/jpeg")).cuerpo.url;
    const p = (await api("POST", "/api/redes/youtube/publicaciones")).cuerpo;
    await api("PUT", `/api/redes/youtube/publicaciones/${p.id}`, { titulo: "Mi vídeo", texto: "Descripción", hashtags: ["arte"], video: video.cuerpo.url, miniatura: img, privacidad: "unlisted" });
    await api("POST", `/api/redes/youtube/publicaciones/${p.id}/publicar`, {});
    const fin = await esperarPublicado("youtube", p.id);
    assert.equal(fin.publicado.url, "https://www.youtube.com/watch?v=v1");
    assert.equal(subido, 5000);
    assert.equal(metadata.snippet.title, "Mi vídeo");
    assert.deepEqual(metadata.snippet.tags, ["arte"]);
    assert.equal(metadata.status.privacyStatus, "unlisted");
    assert.equal(miniatura, true);
  } finally {
    cerrar();
  }
});

test("Blog: publicar un artículo en aeternal-flow.es con imágenes en URL completa", async () => {
  const llamadas = [];
  const fetchImpl = async (url, op = {}) => {
    llamadas.push({ u: String(url), op });
    if (String(url).includes("publicar.php")) return json({ ok: true, slug: "hola-mundo-abc123", url: "https://aeternal-flow.es/blog.php?post=hola-mundo-abc123" });
    throw new Error("inesperado " + url);
  };
  const sin = await arrancar(fetchImpl);
  try {
    const e = await sin.api("GET", "/api/redes/estado");
    assert.equal(e.cuerpo.blog.conectado, false);
  } finally {
    sin.cerrar();
  }
  const { api, esperarPublicado, cerrar } = await arrancar(fetchImpl, { AETERNAL_BLOG_API_TOKEN: "tok" });
  try {
    const p = (await api("POST", "/api/redes/blog/publicaciones")).cuerpo;
    await api("POST", `/api/redes/blog/publicaciones/${p.id}/publicar`, {});
    assert.match((await esperarPublicado("blog", p.id)).error, /título/);
    const img = (await api("POST", "/api/imagenes", Buffer.from([255, 216, 255]), "image/jpeg")).cuerpo.url;
    const html = `<p>Primer párrafo del artículo.</p><img src="${img}" alt=""><h2>Más</h2><p>Segundo.</p>`;
    await api("PUT", `/api/redes/blog/publicaciones/${p.id}`, { titulo: "Hola mundo", texto: html, imagen: img, categoria: "IA aplicada" });
    const lista = (await api("GET", "/api/redes/blog/publicaciones")).cuerpo;
    assert.equal(lista[0].titulo, "Hola mundo");
    await api("POST", `/api/redes/blog/publicaciones/${p.id}/publicar`, {});
    const fin = await esperarPublicado("blog", p.id);
    assert.equal(fin.publicado.url, "https://aeternal-flow.es/blog.php?post=hola-mundo-abc123");
    const envio = llamadas.find((l) => l.u.includes("publicar.php"));
    assert.equal(envio.op.headers.Authorization, "Bearer tok");
    const c = JSON.parse(envio.op.body);
    assert.equal(c.title, "Hola mundo");
    assert.equal(c.category, "IA aplicada");
    assert.equal(c.cat_class, "cat-blue");
    assert.equal(c.lede, "Primer párrafo del artículo.");
    assert.match(c.slug, /^hola-mundo-[0-9a-f]{6}$/);
    assert.match(c.body, /src="http:\/\/127\.0\.0\.1:\d+\/imagenes\/[0-9a-f]{32}\.jpg"/);
    assert.match(c.image_url, /^http:\/\/127\.0\.0\.1:\d+\/imagenes\//);
    assert.equal(c.published, 1);
  } finally {
    cerrar();
  }
});
