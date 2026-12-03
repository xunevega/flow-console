import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { montarDistribucion } from '../distribucion.mjs';

// Regression: all three real model outputs were objects, so the route discarded them.
const raw = {
  pinterest: { 'título': 'Datos fiables', 'descripción': 'Un proceso de importación con validación.' },
  blog: { 'título': 'Definir procesos', contenido: 'Primera idea.\n\nSegunda idea.' },
  linkedin_article: { 'título': 'IA y procesos', contenido: 'Una experiencia con DataImporter.' },
};
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'flow-distribution-'));
let response = raw;
const app = express(); app.use(express.json());
montarDistribucion(app, {
  dataDirectory: dir, requireAuth: (_req, _res, next) => next(),
  readPublicationPosts: async () => [], readPublicationTargets: async () => [{ id: 'pinterest', name: 'Pinterest' }, { id: 'blog', name: 'Blog' }],
  requestAeternalBlogArticles: async () => ({ articles: [] }), leerVisibilidad: async () => ({}),
  openaiChat: async () => ({ text: JSON.stringify(response) }),
  adaptar: async () => ({ blog: 'Un texto completo que ya funcionaba.' }),
});
const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
const input = { tipo: 'imagen', titulo: 'Procesos', contenido: 'Descripción real.', mediaUrl: 'https://example.test/imagen.jpg', canales: ['pinterest', 'blog', 'linkedin_article'] };
async function prepare(body) { const r = await fetch(base + '/api/distribucion/preparar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, data: await r.json() }; }
try {
  const r = await prepare(input); assert.equal(r.status, 200); assert.deepEqual(r.data.fallidos, []);
  assert.deepEqual(r.data.pieza.versiones.map(v => v.texto), ['Datos fiables\n\nUn proceso de importación con validación.', 'Definir procesos\n\nPrimera idea.\n\nSegunda idea.', 'IA y procesos\n\nUna experiencia con DataImporter.']);
  assert.ok(r.data.pieza.versiones.every(v => v.mediaUrl === input.mediaUrl));
  const stored = JSON.parse(await fs.readFile(path.join(dir, 'distribucion.json'), 'utf8'));
  assert.equal(stored.piezas.length, 1); assert.equal(stored.piezas[0].versiones.length, 3);
  const text = await prepare({ ...input, tipo: 'texto', canales: ['blog'] }); assert.equal(text.data.pieza.versiones[0].texto, 'Un texto completo que ya funcionaba.');
  response = { pinterest: { titulo: 'No hay cuerpo' }, blog: { contenido: ['No convertir arrays en texto'] } };
  const invalid = await prepare(input); assert.equal(invalid.status, 400); assert.match(invalid.data.error, /sin texto utilizable/);
  assert.equal(JSON.parse(await fs.readFile(path.join(dir, 'distribucion.json'), 'utf8')).piezas.length, 2);
  console.log('PASS: imagen adaptada a Pinterest, Blog y LinkedIn artículo, títulos y párrafos conservados, persistencia real, texto compatible y respuesta inválida sin guardar. Sin IA ni publicaciones externas.');
} finally { await new Promise(resolve => server.close(resolve)); await fs.rm(dir, { recursive: true, force: true }); }
