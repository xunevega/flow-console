import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { crearApp } from "../server.mjs";
import { piezasDelMes, leerPortadaBlog, diaMadrid } from "../boletin/piezas.mjs";
import { htmlBoletin, conUtm } from "../boletin/correo.mjs";
import { mesAnterior, ahoraEnMadrid } from "../boletin/rutas.mjs";

const BLOG_HTML = `
<section class="wrap post-grid">
  <article class="post-card">
    <a class="post-card-image" href="blog.php?post=excel-a-facturae"><div class="image-placeholder">Æ</div></a>
    <div class="post-meta"><span class="cat cat-amber">Facturación</span><time datetime="2026-11-20">20 de noviembre</time><span>·</span><span>4 min</span></div>
    <h2><a href="blog.php?post=excel-a-facturae">Cómo pasar tus facturas &amp; más</a></h2>
    <p class="excerpt">Tienes las facturas en un Excel.</p>
  </article>
  <article class="post-card">
    <a class="post-card-image" href="blog.php?post=decimo"><img src="assets/img/decimo.webp" alt=""></a>
    <div class="post-meta"><span class="cat cat-amber">Ensayo</span><time datetime="2026-11-28">28 de noviembre</time><span>·</span><span>20 min</span></div>
    <h2><a href="blog.php?post=decimo">La regla del décimo hombre</a></h2>
    <p class="excerpt">Qué hay de real en la regla.</p>
  </article>
  <article class="post-card">
    <h2><a href="blog.php?post=viejo">Uno de junio</a></h2>
    <div class="post-meta"><time datetime="2026-06-17">17 de junio</time></div>
  </article>
</section>`;

test("blog: lee las tarjetas de blog.php con su dirección completa", () => {
  const e = leerPortadaBlog(BLOG_HTML, "https://aeternal-flow.es");
  assert.equal(e.length, 3);
  assert.deepEqual(e[0], {
    titulo: "Cómo pasar tus facturas & más", url: "https://aeternal-flow.es/blog.php?post=excel-a-facturae", fecha: "2026-11-20",
    categoria: "Facturación", min: 4, resumen: "Tienes las facturas en un Excel.", imagen: "",
  });
  assert.equal(e[1].imagen, "https://aeternal-flow.es/assets/img/decimo.webp");
});

test("piezas del mes: junta el artículo de LinkedIn con su copia en el blog y añade lo demás", () => {
  const articulos = [
    { id: "a1", titulo: "La regla del décimo hombre", cuerpo: "<p>Texto largo del ensayo.</p>", portada: "/imagenes/p.jpg",
      publicado: { url: "https://www.linkedin.com/pulse/x", fecha: "2026-11-28T10:00:00Z" } },
    { id: "a2", titulo: "Borrador", cuerpo: "", publicado: null },
    { id: "a3", titulo: "De octubre", cuerpo: "x", publicado: { url: "u", fecha: "2026-10-31T23:30:00Z" } }, // 1 nov en Madrid
    { id: "a4", titulo: "Ya enviado", cuerpo: "y", publicado: { url: "v", fecha: "2026-11-02T09:00:00Z" }, newsletter: { campanaId: 9 } },
  ];
  const publicaciones = [
    { id: "p1", red: "pinterest", titulo: "Alinear la IA", texto: "Pin sobre procesos", imagen: "/imagenes/pin.jpg", publicado: { url: "https://pinterest.com/pin/1", fecha: "2026-11-03T10:00:00Z" } },
    { id: "p2", red: "instagram", titulo: "", texto: "Foto del taller con texto", imagen: "/imagenes/ig.jpg", publicado: { url: "https://instagram.com/p/1", fecha: "2026-11-15T10:00:00Z" } },
    { id: "p3", red: "youtube", titulo: "Sin publicar", texto: "", publicado: null },
  ];
  const piezas = piezasDelMes({ mes: "2026-11", articulos, publicaciones, blogWeb: leerPortadaBlog(BLOG_HTML), base: "https://flow.test" });
  assert.deepEqual(piezas.map((p) => p.titulo), ["La regla del décimo hombre", "Cómo pasar tus facturas & más", "Ya enviado", "De octubre", "Foto del taller con texto", "Alinear la IA"]);
  const decimo = piezas[0];
  assert.deepEqual(decimo.redes, ["linkedin", "blog"]);
  assert.equal(decimo.url, "https://aeternal-flow.es/blog.php?post=decimo", "el enlace va al blog, que se puede leer sin cuenta");
  assert.equal(decimo.imagen, "https://flow.test/imagenes/p.jpg");
  assert.equal(piezas.find((p) => p.titulo === "Ya enviado").newsletterSuelta, true);
  assert.equal(piezas.find((p) => p.red === "instagram").imagen, "https://flow.test/imagenes/ig.jpg");
  assert.equal(diaMadrid("2026-10-31T23:30:00Z"), "2026-11-01");
  assert.equal(piezasDelMes({ mes: "todo", articulos, publicaciones, blogWeb: leerPortadaBlog(BLOG_HTML) }).length, 7);
});

test("correo: destacada, secciones, marcas de campaña solo en la web propia y baja de Brevo", () => {
  const b = {
    numero: 3, mes: "2026-11", asunto: "Asunto", previa: "Previa <b>", titular: "Lo de noviembre", intro: "Hola:\n\nUno & dos", despedida: "Roberto",
    piezas: [
      { red: "linkedin", titulo: "Ensayo", resumen: "R1", imagen: "https://x/i.jpg", url: "https://aeternal-flow.es/blog.php?post=a", redes: ["linkedin", "blog"], categoria: "Artículo", min: 9, incluida: true },
      { red: "pinterest", titulo: "Pin", resumen: "R2", imagen: "", url: "https://pinterest.com/pin/1", redes: ["pinterest"], categoria: "Pinterest", fecha: "2026-11-03", incluida: true },
      { red: "blog", titulo: "Fuera", resumen: "R3", imagen: "", url: "https://aeternal-flow.es/blog.php?post=b", redes: ["blog"], categoria: "Blog", incluida: false },
    ],
  };
  const html = htmlBoletin(b);
  assert.match(html, /Notas de taller · nº 3 · noviembre de 2026/);
  assert.match(html, /utm_campaign=notas-de-taller-03/);
  assert.match(html, /href="https:\/\/pinterest.com\/pin\/1"/);
  assert.match(html, /Previa &lt;b&gt;/);
  assert.match(html, /Uno &amp; dos/);
  assert.match(html, /LinkedIn y blog/);
  assert.match(html, /En redes/);
  assert.doesNotMatch(html, /Fuera/);
  assert.match(html, /\{\{ unsubscribe \}\}/);
  assert.equal(conUtm("https://www.linkedin.com/in/x", "c"), "https://www.linkedin.com/in/x");
});

test("fechas: mes anterior y hora de Madrid", () => {
  assert.equal(mesAnterior("2027-01-01"), "2026-12");
  assert.equal(mesAnterior("2026-03-01"), "2026-02");
  assert.deepEqual(ahoraEnMadrid(new Date("2026-12-31T23:30:00Z")), { dia: "2027-01-01", hora: 0 });
});

async function arrancar(fetchImpl, entorno = {}, preparar = () => {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-nl-"));
  preparar(dataDir);
  const app = crearApp({ clave: "k", dataDir, entorno, fetchImpl });
  const srv = await new Promise((ok) => { const s = app.listen(0, () => ok(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  const r = await fetch(base + "/api/entrar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clave: "k" }) });
  const cookie = r.headers.get("set-cookie").split(";")[0];
  const api = async (metodo, ruta, cuerpo) => {
    const res = await fetch(base + ruta, { method: metodo, headers: { cookie, "content-type": "application/json" }, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
    const texto = await res.text();
    let c = texto;
    try { c = JSON.parse(texto); } catch {}
    return { status: res.status, cuerpo: c };
  };
  return { api, base, dataDir, cerrar: () => srv.close(), app };
}

function brevoFalso() {
  const llamadas = [];
  const fetchImpl = async (url, op = {}) => {
    const u = String(url);
    if (u.startsWith("https://aeternal-flow.es/blog.php")) return new Response(BLOG_HTML, { status: 200 });
    if (u.startsWith("https://api.brevo.com/")) {
      llamadas.push({ metodo: op.method, ruta: u.replace("https://api.brevo.com/v3", ""), cuerpo: op.body ? JSON.parse(op.body) : null });
      if (u.includes("/contacts/lists")) return Response.json({ lists: [{ id: 7, name: "Newsletter Æternal Flow" }] });
      if (op.method === "POST" && u.endsWith("/emailCampaigns")) return Response.json({ id: 55 }, { status: 201 });
      if (op.method === "PUT") return new Response("", { status: 204 });
    }
    return new Response("{}", { status: 404 });
  };
  return { fetchImpl, llamadas };
}

test("pantalla: preparar noviembre, desmarcar, reordenar y dejar borrador en Brevo sin enviarlo", async () => {
  const { fetchImpl, llamadas } = brevoFalso();
  const s = await arrancar(fetchImpl, { BREVO_API_KEY: "xkeysib-prueba", PUBLIC_URL: "https://flow.test" }, (dir) => {
    fs.writeFileSync(path.join(dir, "articulos.json"), JSON.stringify([
      { id: "a1", titulo: "La regla del décimo hombre", cuerpo: "<p>Ensayo.</p>", portada: "/imagenes/p.jpg", publicado: { url: "https://linkedin.com/pulse/x", fecha: "2026-11-28T10:00:00Z" } },
    ]));
  });
  try {
    const pagina = await fetch(s.base + "/newsletter");
    assert.equal(pagina.status, 200);
    const sin = await fetch(s.base + "/api/boletin");
    assert.equal(sin.status, 401, "sin clave no se ve nada");

    const lista0 = await s.api("GET", "/api/boletin");
    assert.equal(lista0.cuerpo.brevo, true);
    assert.equal((await s.api("POST", "/api/boletin", { mes: "noviembre" })).status, 400);

    const { cuerpo: b } = await s.api("POST", "/api/boletin", { mes: "2026-11" });
    assert.equal(b.numero, 1);
    assert.deepEqual(b.piezas.map((p) => p.titulo), ["La regla del décimo hombre", "Cómo pasar tus facturas & más"]);
    assert.equal(b.asunto, "La regla del décimo hombre");
    assert.match(b.intro, /1 artículo|2 artículos/);

    const editado = await s.api("PUT", `/api/boletin/${b.id}`, {
      asunto: "Cuando nueve expertos están de acuerdo",
      piezas: [{ clave: b.piezas[1].clave, incluida: true }, { clave: b.piezas[0].clave, incluida: false, resumen: "Otro resumen" }],
    });
    assert.equal(editado.cuerpo.piezas[0].clave, b.piezas[1].clave, "el orden manda");
    assert.equal(editado.cuerpo.piezas[1].incluida, false);
    assert.equal(editado.cuerpo.tocado, true);

    // Poner al día no pisa lo tocado.
    const { cuerpo: otra } = await s.api("POST", "/api/boletin", { mes: "2026-11" });
    assert.equal(otra.id, b.id);
    assert.equal(otra.asunto, "Cuando nueve expertos están de acuerdo");
    assert.equal(otra.piezas[1].resumen, "Otro resumen");
    assert.equal(otra.piezas[1].incluida, false);

    const vista = await s.api("GET", `/api/boletin/${b.id}/vista`);
    assert.match(vista.cuerpo, /Cómo pasar tus facturas &amp; más/);
    assert.doesNotMatch(vista.cuerpo, /Otro resumen/);

    const r1 = await s.api("POST", `/api/boletin/${b.id}/brevo`);
    assert.equal(r1.status, 200);
    assert.equal(r1.cuerpo.brevo.campanaId, 55);
    const creada = llamadas.find((l) => l.metodo === "POST" && l.ruta === "/emailCampaigns");
    assert.equal(creada.cuerpo.subject, "Cuando nueve expertos están de acuerdo");
    assert.deepEqual(creada.cuerpo.recipients, { listIds: [7] });
    assert.match(creada.cuerpo.htmlContent, /\{\{ unsubscribe \}\}/);
    assert.ok(!llamadas.some((l) => /sendNow|sendTest/.test(l.ruta)), "nunca se envía");

    // Segunda vez: actualiza el mismo borrador.
    await s.api("POST", `/api/boletin/${b.id}/brevo`);
    assert.ok(llamadas.some((l) => l.metodo === "PUT" && l.ruta === "/emailCampaigns/55"));

    // Sin piezas marcadas no va a Brevo.
    await s.api("PUT", `/api/boletin/${b.id}`, { piezas: otra.piezas.map((p) => ({ clave: p.clave, incluida: false })) });
    assert.equal((await s.api("POST", `/api/boletin/${b.id}/brevo`)).status, 400);
  } finally {
    s.cerrar();
  }
});

test("reloj: el día 1 a las 9 prepara la del mes anterior y la deja en Brevo, una sola vez", async () => {
  const { fetchImpl, llamadas } = brevoFalso();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-nl-"));
  const { crearBoletin } = await import("../boletin/rutas.mjs");
  let ahora = new Date("2026-12-01T07:30:00Z"); // 8:30 en Madrid: aún no
  const bol = crearBoletin({ dataDir, redes: { leer: async () => [] }, leerArticulos: async () => [], entorno: { BREVO_API_KEY: "x", NODE_TEST_CONTEXT: "1" }, fetchImpl, ahora: () => ahora });
  assert.equal(await bol.revisarMes(), null);
  ahora = new Date("2026-12-01T08:05:00Z"); // 9:05
  const b = await bol.revisarMes();
  assert.equal(b.mes, "2026-11");
  assert.equal(b.piezas.length, 2);
  assert.ok(llamadas.some((l) => l.metodo === "POST" && l.ruta === "/emailCampaigns"));
  assert.equal(await bol.revisarMes(), null, "no se repite");
  ahora = new Date("2026-12-02T08:05:00Z");
  assert.equal(await bol.revisarMes(), null);
});
