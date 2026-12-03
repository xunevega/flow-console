import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const repo = fileURLToPath(new URL('../', import.meta.url));
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'flow-calendar-cancel-'));
const post = (id, patch = {}) => ({ id, action: 'schedule', status: 'scheduled', caption: 'Mismo contenido', scheduledAt: '2099-12-05T10:00:00Z', imageUrl: 'https://example.test/imagen.jpg', ...patch });
const task = (id, patch = {}) => ({ id, title: 'Mismo contenido', dueDate: '2099-12-05', time: '11:00', project: 'Tarea', status: 'pending', ...patch });
const tasks = [
  task('direct-task', { publicationPostId: 'direct' }),
  task('publication-scheduled-legacy'), task('reverse-task'),
  task('published-task', { publicationPostId: 'published' }),
  task('unlinked-similar'), task('series-safe', { publicationPostId: 'series-safe', recurrence: { groupId: 'series-safe' } }),
  task('series-working', { publicationPostId: 'working', recurrence: { groupId: 'series-safe' } }),
];
const published = post('published', { status: 'published_by_external_worker', publishedAt: '2026-12-01T10:00:00Z' });
const posts = [post('direct', { captionHtml: '<p>Se conserva</p>' }), post('legacy'), post('reverse', { calendarTaskId: 'reverse-task' }), published, post('same-text-unlinked'), post('series-safe'), post('working', { status: 'publishing' })];
const tasksFile = path.join(dir, 'calendar-tasks.json'), postsFile = path.join(dir, 'instagram-posts.json');
await fs.writeFile(tasksFile, JSON.stringify({ tasks })); await fs.writeFile(postsFile, JSON.stringify({ posts }));
const child = spawn('node', ['server.mjs'], { cwd: repo, env: { ...process.env, PORT: '14416', NODE_ENV: 'production', DATA_DIRECTORY: dir, CONSOLE_PASSWORD: 'cancel-test', SESSION_SECRET: 'cancel-test-secret', FLOW_ROLE: 'test', FLOW_EXECUTOR_ONLY: 'false', FLOW_BRAIN_MIGRATE_FROM_LOCAL: 'false', FLOW_SIN_TEMPORIZADORES: '1', OPENAI_API_KEY: '', N8N_URL: '', N8N_API_KEY: '', DATABASE_URL: '', EDITORIAL_BRAIN_URL: '', BREVO_API_KEY: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
let logs = ''; child.stdout.on('data', b => logs += b); child.stderr.on('data', b => logs += b);
const base = 'http://127.0.0.1:14416';
const read = async () => ({ tasks: JSON.parse(await fs.readFile(tasksFile, 'utf8')).tasks, posts: JSON.parse(await fs.readFile(postsFile, 'utf8')).posts });
try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(base + '/health')).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); if (i === 59) throw Error(logs); }
  assert.equal((await fetch(base + '/api/calendar/tasks/direct-task', { method: 'DELETE' })).status, 401);
  const login = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'cancel-test' }) });
  const headers = { cookie: login.headers.getSetCookie().map(s => s.split(';')[0]).join('; '), 'content-type': 'application/json' };
  const remove = async url => { const r = await fetch(base + url, { method: 'DELETE', headers }); return { status: r.status, ...await r.json() }; };
  for (const [id, linkedPost] of [['direct-task', 'direct'], ['publication-scheduled-legacy', 'legacy'], ['reverse-task', 'reverse']]) {
    const r = await remove('/api/calendar/tasks/' + id); assert.equal(r.status, 200); assert.deepEqual(r.cancelledPublicationIds, [linkedPost]);
    const state = await read(), current = state.posts.find(p => p.id === linkedPost);
    assert.equal(current.action, 'draft'); assert.equal(current.status, 'draft'); assert.equal(current.scheduledAt, null); assert.equal(current.caption, 'Mismo contenido'); assert.equal(current.imageUrl, 'https://example.test/imagen.jpg'); assert.ok(!state.tasks.some(t => t.id === id));
    assert.equal(state.posts.find(p => p.id === 'same-text-unlinked').status, 'scheduled');
  }
  assert.equal((await read()).posts.find(p => p.id === 'direct').captionHtml, '<p>Se conserva</p>');
  assert.deepEqual((await remove('/api/calendar/tasks/published-task')).cancelledPublicationIds, []);
  assert.deepEqual((await read()).posts.find(p => p.id === 'published'), published);
  const before = await read();
  assert.equal((await remove('/api/calendar/tasks/series-working')).status, 409); assert.deepEqual(await read(), before);
  assert.equal((await remove('/api/calendar/tasks/series-safe/series')).status, 409); assert.deepEqual(await read(), before);
  assert.equal((await remove('/api/calendar/tasks')).status, 409); assert.deepEqual(await read(), before);
  const state = await read(); state.posts.find(p => p.id === 'working').status = 'robot_queued'; await fs.writeFile(postsFile, JSON.stringify({ posts: state.posts }));
  assert.equal((await remove('/api/calendar/tasks/series-safe/series')).status, 409);
  state.posts.find(p => p.id === 'working').status = 'scheduled'; await fs.writeFile(postsFile, JSON.stringify({ posts: state.posts }));
  const series = await remove('/api/calendar/tasks/series-safe/series'); assert.equal(series.status, 200); assert.equal(series.deleted, 2); assert.deepEqual(series.cancelledPublicationIds.sort(), ['series-safe', 'working']);
  assert.equal((await remove('/api/calendar/tasks/no-existe')).status, 404);
  const bulkState = await read(); bulkState.tasks.push(task('bulk-task', { publicationPostId: 'bulk-pending' })); bulkState.posts.push(post('bulk-pending')); await fs.writeFile(tasksFile, JSON.stringify({ tasks: bulkState.tasks })); await fs.writeFile(postsFile, JSON.stringify({ posts: bulkState.posts }));
  const all = await remove('/api/calendar/tasks'); assert.equal(all.status, 200); assert.deepEqual(all.tasks, []); assert.deepEqual(all.cancelledPublicationIds, ['bulk-pending']); assert.equal((await read()).posts.find(p => p.id === 'bulk-pending').status, 'draft');
  assert.equal((await read()).posts.find(p => p.id === 'same-text-unlinked').status, 'scheduled');
  console.log('PASS: borrar tarea, serie y todas cancela solo enlaces por ID; conserva texto, medios y publicados; rechaza envío activo sin mutaciones parciales. Sin publicaciones externas.');
} finally { child.kill('SIGTERM'); await new Promise(r => child.once('exit', r)); await fs.rm(dir, { recursive: true, force: true }); }
