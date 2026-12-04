import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {noticeDraftText} from '../notices-cache.mjs';
import {ensureNewsletterContent} from '../publication-content.mjs';
const repo = fileURLToPath(new URL('../', import.meta.url));
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'flow-publisher-fields-'));
const seen = [];
const originalBody = 'Contexto de la señal de n8n.\n\nBorrador\n\nRespuesta: Texto original de n8n.\n\nSe conserva como referencia.';
const stub = http.createServer(async (req, res) => {
  const chunks = []; for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  res.setHeader('content-type', 'application/json');
  if (req.url.startsWith('/api/v1/workflows')) return res.end(JSON.stringify({ data: [{ id: 'notice-flow', active: true, name: 'Foro de prueba', nodes: [] }] }));
  if (req.url.startsWith('/api/v1/executions')) return res.end(JSON.stringify({ data: [{ id: 'fixture-execution', workflowId: 'notice-flow', status: 'success', startedAt: '2026-12-03T10:00:00Z', data: { resultData: { runData: { 'Preparar correo': [{ data: { main: [[{ json: { email_subject: 'Aviso de prueba', telegram_message: originalBody } }]] } }] } } } }] }));
  if (req.url === '/token') return res.end(JSON.stringify({ access_token: 'fixture-access' }));
  if (req.url === '/video.mp4') { res.setHeader('content-type', 'video/mp4'); return res.end('fixture video bytes'); }
  if (req.url === '/pins') { seen.push({ channel: 'pinterest', body: JSON.parse(raw) }); return res.end(JSON.stringify({ id: 'fixture-pin-' + seen.length })); }
  if (req.url === '/youtube') {
    const metadata = JSON.parse(raw.split('\r\n\r\n')[1].split('\r\n--')[0]); seen.push({ channel: 'youtube', body: metadata }); return res.end(JSON.stringify({ id: 'fixture-video-' + seen.length }));
  }
  if (req.url === '/blog') { seen.push({ channel: 'blog', body: JSON.parse(raw) }); return res.end(JSON.stringify({ ok: true, url: 'https://example.test/fixture-blog' })); }
  res.statusCode = 404; res.end(JSON.stringify({ error: 'Ruta de prueba inesperada: ' + req.url }));
});
await new Promise(r => stub.listen(0, '127.0.0.1', r));
const stubBase = 'http://127.0.0.1:' + stub.address().port;
// Every external delivery is intercepted, and any unrecognized remote request is rejected.
const interceptor = path.join(dir, 'intercept.mjs');
await fs.writeFile(interceptor, `const original=globalThis.fetch;globalThis.fetch=(input,options)=>{const u=new URL(String(input));if(['127.0.0.1','localhost'].includes(u.hostname))return original(input,options);const routes={'api.pinterest.com':'/pins','oauth2.googleapis.com':'/token','www.googleapis.com':'/youtube'};if(!routes[u.hostname])throw new Error('Remote request blocked in test: '+u.hostname);return original(${JSON.stringify(stubBase)}+routes[u.hostname],options);};`);
const child = spawn('node', ['--import', interceptor, 'server.mjs'], { cwd: repo, env: { ...process.env, PORT: '14417', NODE_ENV: 'production', DATA_DIRECTORY: dir, CONSOLE_PASSWORD: 'fields-test', SESSION_SECRET: 'fields-test-secret', FLOW_ROLE: 'test', FLOW_EXECUTOR_ONLY: 'false', FLOW_BRAIN_MIGRATE_FROM_LOCAL: 'false', FLOW_SIN_TEMPORIZADORES: '1', OPENAI_API_KEY: '', N8N_URL: stubBase, N8N_API_KEY: 'fixture', DATABASE_URL: '', EDITORIAL_BRAIN_URL: '', EDITORIAL_BRAIN_API_TOKEN: '', BREVO_API_KEY: '', PUBLICATION_EXTERNAL_WORKER_URL: '', INSTAGRAM_EXTERNAL_WORKER_URL: '', PUBLICATION_MEDIA_FTP_HOST: '', PINTEREST_ACCESS_TOKEN: 'fixture', PINTEREST_BOARD_ID: 'fixture', YOUTUBE_CLIENT_ID: 'fixture', YOUTUBE_CLIENT_SECRET: 'fixture', YOUTUBE_REFRESH_TOKEN: 'fixture', AETERNAL_BLOG_API_URL: stubBase + '/blog', AETERNAL_BLOG_API_TOKEN: 'fixture' }, stdio: ['ignore', 'pipe', 'pipe'] });
let logs = ''; child.stdout.on('data', b => logs += b); child.stderr.on('data', b => logs += b);
const base = 'http://127.0.0.1:14417';
try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(base + '/health')).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); if (i === 59) throw Error(logs); }
  const login = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'fields-test' }) });
  const headers = { cookie: login.headers.getSetCookie().map(s => s.split(';')[0]).join('; '), 'content-type': 'application/json', origin:base };
  const call = async (url, method, body) => { const r = await fetch(base + url, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) }); return { http: r.status, ...await r.json() }; };
  const videoDraft = await call('/api/publications/post', 'POST', { action: 'draft', targetId: 'youtube', caption: '', videoUrl: stubBase + '/video.mp4', options: { title: 'Título independiente', draftScheduledAt: '2026-12-20T13:00:00Z' } }); assert.equal(videoDraft.http, 200); assert.equal(videoDraft.post.options.title, 'Título independiente'); assert.equal(videoDraft.post.options.draftScheduledAt, '2026-12-20T13:00:00.000Z'); assert.equal(videoDraft.post.scheduledAt, null);
  const savedAgain = await call('/api/publications/post', 'POST', { action: 'draft', postId: videoDraft.post.id, targetId: 'youtube', caption: 'Descripción', videoUrl: stubBase + '/video.mp4', options: { title: 'Título corregido' } }); assert.equal(savedAgain.post.id, videoDraft.post.id);
  const invalid = await call('/api/publications/post', 'POST', { action: 'draft', targetId: 'youtube' }); assert.equal(invalid.http, 400);
  const metadata = { title: 'Título del blog', slug: 'articulo-propio', excerpt: 'Extracto propio', lede: 'Entrada propia', category: 'Trabajo', cat_class: 'cat-blue', minutes: 7, published: 1 };
  const blogDraft = await call('/api/publications/post', 'POST', { action: 'draft', targetId: 'blog', caption: 'Cuerpo del artículo.', captionHtml: '<p>Cuerpo del artículo.</p>', imageUrl: 'https://example.test/imagen.jpg', options: { blogArticleDraft: metadata } }); assert.equal(blogDraft.http, 200); assert.deepEqual(blogDraft.post.options.blogArticleDraft, metadata);
  const history = await call('/api/publications/posts', 'GET'); assert.deepEqual(history.posts.find(p => p.id === blogDraft.post.id).options.blogArticleDraft, metadata);
  const blogContent=ensureNewsletterContent('Cuerpo del artículo.','<p>Cuerpo del artículo.</p>');
  const blogPayload={targetId:'blog',caption:blogContent.text,captionHtml:blogContent.html,imageUrl:'https://example.test/imagen.jpg',options:{blogArticleDraft:metadata}};
  const blogPreview=await call('/api/publications/preflight','POST',blogPayload);assert.equal(blogPreview.http,200);assert.equal(blogPreview.preview.title,metadata.title);assert.equal(blogPreview.preview.excerpt,metadata.excerpt);assert.equal(blogPreview.preview.lede,metadata.lede);assert(blogPreview.preview.bodyHtml.includes(blogContent.html));assert.equal(blogDraft.post.options.blogArticleDraft.slug,metadata.slug);
  const blogRejected=await call('/api/publications/post','POST',{...blogPayload,action:'publish',postId:blogDraft.post.id});assert.equal(blogRejected.http,403);assert.equal(blogRejected.code,'OUTBOUND_APPROVAL_REQUIRED');assert.equal(seen.length,0,'A preview and saved metadata never authorize a blog delivery');
  const caption = ensureNewsletterContent('Primera línea de la descripción\n\nPárrafo siguiente.').text;
  for (const [channel, explicit] of [['pinterest', 'Título del pin'], ['youtube', 'Título del vídeo']]) {
    const payload={targetId:channel,caption,imageUrl:'https://example.test/imagen.jpg',videoUrl:stubBase+'/video.mp4',options:{title:explicit}};
    const response=await call('/api/publications/preflight','POST',payload);assert.equal(response.http,200,response.error);assert.equal(response.preview.title,explicit);assert.equal(response.preview.description,caption);assert.equal(response.preview.text,caption);
    const rejected=await call('/api/publications/post','POST',{...payload,action:'publish'});assert.equal(rejected.http,403);assert.equal(rejected.code,'OUTBOUND_APPROVAL_REQUIRED');assert.equal(seen.length,0,'A title and complete CTA cannot substitute review and an owner permission');
  }
  const fallbackCaption=ensureNewsletterContent('Título clásico\n\nOtra descripción').text;
  const fallback = await call('/api/publications/preflight', 'POST', {targetId:'pinterest',caption:fallbackCaption,imageUrl:'https://example.test/otra.jpg'});assert.equal(fallback.http,200);assert.equal(fallback.preview.title,'Título clásico');assert.equal(fallback.preview.description,fallbackCaption);assert.equal(seen.length,0);
  const edited = 'Corrección guardada.\n\nOtro párrafo.';
  const incoming=await call('/api/notices','GET');assert.equal(incoming.http,200);const selected=incoming.notices.find(item=>item.executionId==='fixture-execution');assert(selected);assert(selected.id.includes(':s:'));
  const noticePath='/api/notices/'+encodeURIComponent(selected.id);
  const originalDraft=selected.publicationDraft??noticeDraftText(selected.body);
  assert.equal(originalDraft,'Texto original de n8n.\n\nSe conserva como referencia.');
  const notice = await call(noticePath, 'PATCH', { publicationDraft: edited, originalDraft, status: 'managed' }); assert.equal(notice.http, 200); assert.equal(notice.publicationDraft, edited);
  const notices = await call('/api/notices', 'GET'); assert.equal(notices.notices[0].publicationDraft, edited); assert.equal(notices.notices[0].body, originalBody); assert.equal(notices.notices[0].status, 'managed');
  assert.equal((await call(noticePath, 'PATCH', { publicationDraft: { bad: 'object' },originalDraft:edited })).http, 400);
  assert.equal((await call(noticePath, 'PATCH', { publicationDraft: 'x'.repeat(50001),originalDraft:edited })).http, 400);
  assert.equal((await call(noticePath, 'PATCH', { publicationDraft: 'No debe pisar',originalDraft })).http,409);
  assert.equal((await call(noticePath, 'PATCH', { publicationDraft: '',originalDraft:edited })).publicationDraft, '');
  assert.equal(seen.length,0,'No simulated blog, Pinterest or YouTube delivery was invoked');
  console.log('PASS: borradores/vídeo y slug/metadata conservados; previews efectivos de blog/Pinterest/YouTube con descripción íntegra; publish sin permiso rechaza aun con CTA válida; avisos conservan original. Cero entregas, modelos o actores reales.');
} finally { child.kill('SIGTERM'); await new Promise(r => child.once('exit', r)); await new Promise(r => stub.close(r)); await fs.rm(dir, { recursive: true, force: true }); }
