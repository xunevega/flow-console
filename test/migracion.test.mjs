// La migración desde la consola anterior: importa, no publica nada y no duplica al repetirse.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const URL_DB = process.env.TEST_DATABASE_URL;
const saltar = !URL_DB && "Define TEST_DATABASE_URL.";
const datos = fs.mkdtempSync(path.join(os.tmpdir(), "flow-v1-"));
Object.assign(process.env, { DATABASE_URL: URL_DB || "", DATA_DIRECTORY: datos });

const escribir = (n, v) => fs.writeFileSync(path.join(datos, n), JSON.stringify(v));
escribir("instagram-posts.json", { posts: [
  { id: "p1", targetId: "blog", title: "Artículo viejo", caption: "Texto del artículo", status: "published", publishedAt: "2026-11-02T10:00:00Z", publicUrl: "https://aeternal-flow.es/blog.php?post=viejo", imageUrl: "/media/publications/a.jpg" },
  { id: "p2", targetId: "linkedin", caption: "Post pendiente", status: "pending", scheduledAt: "2026-12-01T10:00:00Z" },
  { id: "p3", targetId: "mastodon", caption: "Otro" },
] });
escribir("calendar-tasks.json", { tasks: [
  { id: "t1", title: "Grabar vídeo", dueDate: "2026-12-10", time: "10:00", durationMinutes: 45 },
  { id: "t2", title: "Publicación", dueDate: "2026-12-10", recordKind: "publication" },
] });
escribir("calendar-notes.json", { notes: [{ id: "n1", title: "Idea suelta", body: "Algo", notebook: "Blog", tags: ["IA"], pinned: true, createdAt: "2026-10-01T00:00:00Z" }] });
escribir("estadisticas-manual.json", { entradas: [
  { canal: "LinkedIn", tipo: "publicacion", fecha: "2026-11-03", metricas: { impresiones: 100, me_gusta: 5, comentarios: 1 } },
  { canal: "LinkedIn", tipo: "publicacion", fecha: "2026-11-20", metricas: { impresiones: 50, clics: 2 } },
] });
escribir("linkedin-oauth.json", { accessToken: "tok", expiresAt: Date.now() + 1e9, personUrn: "urn:li:person:x", name: "Roberto" });
escribir("estadisticas-tokens.json", { pinterest: { access_token: "pin", refresh_token: "pr" }, youtube: { refresh_token: "yt" } });

test("migra la consola anterior sin publicar nada y sin duplicar", { skip: saltar }, async () => {
  const db = await import("../server/db.mjs");
  await db.q("DROP SCHEMA IF EXISTS flow CASCADE; DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await db.q("CREATE TABLE flow_brain_documents (name text PRIMARY KEY, value jsonb, version int)");
  await db.q("INSERT INTO flow_brain_documents VALUES ('mi-voz.json', $1, 1), ('visibilidad.json', $2, 1)", [
    JSON.stringify({ reglas: "- Sin emojis\n- Frases cortas", ejemplos: [{ texto: "Un texto mío", donde: "LinkedIn" }], lecciones: [{ texto: "Evita «sinergia»", activa: true }], correcciones: [] }),
    JSON.stringify({ fichas: [{ id: "facturae", nombre: "Facturae", url: "https://f.example/", hechos: "Genera XML." }] }),
  ]);
  const { migrarV1 } = await import("../server/migrar-v1.mjs");
  const c = await migrarV1();
  assert.equal(c.piezas, 2);
  assert.equal(c.tareas, 1);
  assert.equal(c.ideas, 1);
  assert.equal(c.proyectos, 1);
  assert.equal(c.ejemplos, 1);
  assert.deepEqual(c.tokens.sort(), ["linkedin", "pinterest", "youtube"]);
  assert.equal(c.saltadas.length, 1);

  const versiones = await db.many("SELECT canal, estado, url_publica, imagen_url FROM versiones ORDER BY canal");
  assert.deepEqual(versiones.map((v) => [v.canal, v.estado]), [["blog", "enviada"], ["linkedin", "borrador"]]);
  assert.equal(versiones[0].imagen_url, "/media/publications/a.jpg");
  assert.equal((await db.one("SELECT count(*)::int AS n FROM versiones WHERE estado IN ('programada','aprobada')")).n, 0);
  assert.deepEqual(await db.leerDoc("voz:reglas"), ["Sin emojis", "Frases cortas"]);
  const m = await db.one("SELECT * FROM metricas_manual WHERE canal = 'linkedin' AND mes = '2026-11'");
  assert.equal(m.publicaciones, 2);
  assert.equal(m.impresiones, 150);
  assert.equal(m.interacciones, 6);
  const idea = await db.one("SELECT * FROM ideas");
  assert.equal(idea.cuaderno, "Blog");
  assert.deepEqual(idea.etiquetas, ["ia"]);

  const otra = await migrarV1({ forzar: true });
  assert.equal(otra.piezas + otra.tareas + otra.ideas + otra.proyectos + otra.ejemplos + otra.lecciones, 0);
  await db.cerrarDb();
});
