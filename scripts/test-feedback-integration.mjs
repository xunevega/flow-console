// HTTP integration with the real local server and file persistence. The provider
// boundary is intercepted; no model, publisher, email or other external request
// is allowed. This is deliberately not a PostgreSQL/production test.
import assert from 'node:assert/strict';
import express from 'express';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mountBrainBridge } from '../brain/bridge.mjs';
import { remote } from '../brain/runtime.mjs';
import { montarNewsletter, enviarNumero } from '../newsletter.mjs';
import { createOutboundApproval } from '../outbound-approval.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'flow-feedback-http-'));
const controlFile = path.join(directory, 'provider-control.json');
const requestsFile = path.join(directory, 'provider-requests.jsonl');
const blockedFile = path.join(directory, 'blocked-requests.jsonl');
const deliveriesFile = path.join(directory, 'delivery-requests.jsonl');
const preloadFile = path.join(directory, 'intercept-provider.mjs');
const lesson = 'Abre con un ejemplo concreto y evita el tono promocional.';
const retryLesson = 'Cierra con una idea concreta sin añadir una pregunta automática.';
const original = 'Descubre una solución revolucionaria que transformará para siempre todos tus procesos. '.repeat(3);
const edited = 'Al importar una tabla, los nombres de las columnas no siempre coinciden. Primero comprobé las cabeceras y después revisé tres filas para detectar errores. Este ejemplo permite explicar el proceso con hechos.';
let child;
let executorChild;
let logs = '';
const listeners = [];
const previousEnvironment = Object.fromEntries(['FLOW_ROLE', 'FLOW_EXECUTOR_ONLY', 'FLOW_BRAIN_URL', 'FLOW_BRAIN_TOKEN'].map(key => [key, process.env[key]]));

async function setControl(mode, overrides = {}) {
  await fs.writeFile(controlFile, JSON.stringify({ mode, lesson, ...overrides }));
}
async function modelRequests() {
  return (await fs.readFile(requestsFile, 'utf8').catch(error => {
    if (error.code === 'ENOENT') return '';
    throw error;
  })).split('\n').filter(Boolean).map(line => JSON.parse(line));
}
async function freePort() {
  const listener = net.createServer();
  await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  return port;
}

try {
  await setControl('success');
  await fs.writeFile(preloadFile, `
import fs from 'node:fs/promises';
const originalFetch = globalThis.fetch;
const read = fs.readFile.bind(fs), write = fs.writeFile.bind(fs), rename = fs.rename.bind(fs);
const controlFile = ${JSON.stringify(controlFile)};
const requestsFile = ${JSON.stringify(requestsFile)};
const blockedFile = ${JSON.stringify(blockedFile)};
const deliveriesFile = ${JSON.stringify(deliveriesFile)};
const directory = ${JSON.stringify(directory)};
let failVoiceRename = false;
fs.rename = async (from, to) => {
  if (failVoiceRename && String(to).endsWith('/mi-voz.json')) {
    failVoiceRename = false;
    throw Object.assign(new Error('Injected voice persistence failure'), {code:'EIO'});
  }
  return rename(from, to);
};
globalThis.fetch = async (input, options = {}) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (url.hostname === 'api.brevo.com') { await fs.appendFile(deliveriesFile,JSON.stringify({url:url.href})+'\\n'); return Response.json({id:123}); }
  if (url.hostname === 'feedback-blog.fixture') return Response.json({ok:true,url:'https://feedback-blog.fixture/article',slug:'fixture'});
  if (url.hostname === 'api.openai.com' && url.pathname === '/v1/chat/completions') {
    const request = JSON.parse(String(options.body || '{}'));
    const control = JSON.parse(await read(controlFile, 'utf8'));
    await fs.appendFile(requestsFile, JSON.stringify({request,mode:control.mode})+'\\n');
    if (control.expectPersistedNewsletter) {
      const saved = JSON.parse(await read(directory+'/newsletter.json','utf8')).numeros.find(number=>number.id===control.expectPersistedNewsletter);
      if (saved?.estado !== control.expectedNewsletterState || saved?.cuerpo !== control.expectedNewsletterText) throw new Error('Newsletter edit must persist before correction analysis');
    }
    if (control.mode === 'error') return Response.json({error:{message:'Injected model failure'}},{status:503});
    if (control.failPersistence) failVoiceRename = true;
    const text = control.mode === 'malformed' ? '{not valid JSON' : JSON.stringify({
      lecciones: control.mode === 'zero' ? [] : [control.lesson],
      variantes: ['Una nueva propuesta con un ejemplo concreto.'],
    });
    return Response.json({id:'model-fixture-'+Date.now(),model:'fixture',choices:[{message:{content:text}}]});
  }
  if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') return originalFetch(input,options);
  await fs.appendFile(blockedFile,JSON.stringify({url:url.href})+'\\n');
  throw new Error('External requests disabled by feedback integration test');
};
`);
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['--import', preloadFile, 'server.mjs'], {
    cwd: repo,
    env: {
      ...process.env, PORT: String(port), NODE_ENV: 'production',
      DATA_DIRECTORY: directory, CONSOLE_PASSWORD: 'feedback-test',
      SESSION_SECRET: 'feedback-test-secret', FLOW_ROLE: 'test',
      FLOW_EXECUTOR_ONLY: 'false', FLOW_BRAIN_MIGRATE_FROM_LOCAL: 'false',
      FLOW_SIN_TEMPORIZADORES: '1', OPENAI_API_KEY: 'test-provider-intercepted',
      DATABASE_URL: '', EDITORIAL_BRAIN_URL: '', EDITORIAL_BRAIN_API_TOKEN: '',
      FLOW_BRAIN_URL: '', FLOW_BRAIN_TOKEN: '', N8N_URL: '', N8N_API_KEY: '',
      FLOW_CONSOLE_PUBLIC_URL: base, NEWSLETTER_REMITENTE: 'fixture-owner@example.test',
      BREVO_API_KEY: 'test-brevo-intercepted', AETERNAL_BLOG_API_URL: 'https://feedback-blog.fixture/publish',
      AETERNAL_BLOG_API_TOKEN: 'test-blog-intercepted', INDEXNOW_KEY: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', chunk => { logs += chunk; });
  child.stderr.on('data', chunk => { logs += chunk; });
  for (let attempt = 0; ; attempt++) {
    try { if ((await fetch(base + '/health')).ok) break; } catch { /* wait for startup */ }
    if (attempt === 99 || child.exitCode !== null) throw new Error('Server did not start: ' + logs.slice(-1500));
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const login = await fetch(base + '/api/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: 'feedback-test' }),
  });
  assert.equal(login.status, 200);
  const headers = {
    cookie: login.headers.getSetCookie().map(value => value.split(';')[0]).join('; '),
    'content-type': 'application/json',
    origin:base,
  };
  async function call(route, method = 'GET', body, extraHeaders = {}) {
    const response = await fetch(base + route, {
      method, headers:{...headers,...extraHeaders}, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const value = await response.json();
    return { status: response.status, value, receipt: value.receipt || value.feedback || value };
  }
  const correction = (id, before = original, after = edited) => ({
    id, original: before, edited: after,
    context: { formato: 'LinkedIn', targetId: 'linkedin', origen: 'editor-publicacion', material: 'Menos promoción y ejemplos concretos.' },
  });
  const send = body => call('/api/generator/feedback', 'POST', body);
  const voice = async () => (await call('/api/mivoz')).value;

  const first = await send(correction('http-success'));
  assert.equal(first.status, 200, JSON.stringify(first.value));
  assert.equal(first.receipt.status, 'learned', JSON.stringify(first.value));
  assert.equal(first.receipt.stored, true);
  assert.equal(first.receipt.lessonCount, 1);
  assert.equal(first.receipt.lessons[0].texto, lesson);
  const saved = await voice();
  assert.equal(saved.lecciones.filter(item => item.texto === lesson).length, 1);
  assert.equal(saved.lecciones[0].id, first.receipt.lessons[0].id);
  assert.ok(saved.correcciones.some(item => item.id === first.receipt.correctionId || item.correctionId === first.receipt.correctionId));
  const onDisk = JSON.parse(await fs.readFile(path.join(directory, 'mi-voz.json'), 'utf8'));
  assert.equal(onDisk.lecciones[0].id, first.receipt.lessons[0].id);

  const countBeforeReplay = (await modelRequests()).length;
  const replay = await send(correction('http-success'));
  assert.equal(replay.status, 200);
  assert.equal(replay.receipt.correctionId, first.receipt.correctionId);
  assert.equal((await modelRequests()).length, countBeforeReplay, 'Accepted retry must not call the model again');
  assert.equal((await voice()).lecciones.filter(item => item.texto === lesson).length, 1);

  const generated = await call('/api/generator', 'POST', {
    material: 'Explica cómo revisar las cabeceras de una tabla antes de importarla.',
    formato: 'LinkedIn', targetId: 'linkedin', variantes: 1,
  });
  assert.equal(generated.status, 200, JSON.stringify(generated.value));
  assert.equal(generated.value.variantes.length, 1);
  const generationRequest = (await modelRequests()).at(-1).request;
  assert.ok(JSON.stringify(generationRequest.messages).includes(lesson), 'Subsequent generation provider payload must include the saved lesson');
  assert.ok(JSON.stringify(generationRequest.messages).includes(first.receipt.lessons[0].id), 'Subsequent generation must retain the lesson identity/evidence');

  const beforeInvalid = (await modelRequests()).length;
  const invalid = await send(correction('http-no-original', '', edited));
  assert.ok(invalid.status >= 400, JSON.stringify(invalid.value));
  assert.equal(invalid.receipt.stored, false);
  assert.equal((await modelRequests()).length, beforeInvalid, 'A missing baseline must not invoke the model');

  const beforeUnchanged = (await modelRequests()).length;
  const unchanged = await send(correction('http-unchanged', edited, edited));
  assert.equal(unchanged.status, 200, JSON.stringify(unchanged.value));
  assert.equal(unchanged.receipt.status, 'unchanged');
  assert.equal((await modelRequests()).length, beforeUnchanged);

  await setControl('zero');
  const zero = await send(correction('http-zero', original + ' Caso dos.', edited + ' Se cambió una cifra.'));
  assert.equal(zero.status, 200, JSON.stringify(zero.value));
  assert.equal(zero.receipt.status, 'no_lessons');
  assert.equal(zero.receipt.stored, true);
  assert.equal(zero.receipt.lessonCount, 0);

  await setControl('success');
  const duplicateLesson = await send(correction('http-duplicate-lesson', original + ' Caso tres.', edited + ' Se cambió otra cifra.'));
  assert.equal(duplicateLesson.status, 200);
  assert.equal(duplicateLesson.receipt.lessonCount, 0);
  assert.equal((await voice()).lecciones.filter(item => item.texto === lesson).length, 1);

  for (const mode of ['error', 'malformed']) {
    const id = 'http-' + mode;
    const body = correction(id, original + id, edited + id);
    await setControl(mode);
    const failed = await send(body);
    assert.ok(failed.status >= 400, JSON.stringify(failed.value));
    assert.equal(failed.receipt.status, 'failed', JSON.stringify(failed.value));
    assert.equal(failed.receipt.stored, true);
    assert.equal(failed.receipt.retryable, true);
    assert.equal(failed.receipt.lessonCount, 0);
    const correctionId = failed.receipt.correctionId;
    await setControl('success', { lesson: retryLesson + ' ' + mode });
    const retried = await send(body);
    assert.equal(retried.status, 200, JSON.stringify(retried.value));
    assert.equal(retried.receipt.correctionId, correctionId);
    assert.equal(retried.receipt.status, 'learned');
    assert.equal((await voice()).lecciones.filter(item => item.texto === retryLesson + ' ' + mode).length, 1);
  }

  // The provider succeeded, but committing the voice document fails once. The
  // next explicit retry must still persist its lesson instead of claiming done.
  const persistenceBody = correction('http-write-failure', original + ' Al guardar.', edited + ' Al guardar.');
  await setControl('success', { lesson: retryLesson + ' persistencia', failPersistence: true });
  const persistenceFailed = await send(persistenceBody);
  assert.ok(persistenceFailed.status >= 400, JSON.stringify(persistenceFailed.value));
  assert.equal(persistenceFailed.receipt.status, 'failed');
  assert.equal(persistenceFailed.receipt.lessonCount, 0, 'An uncommitted lesson must not be reported as saved');
  await setControl('success', { lesson: retryLesson + ' persistencia' });
  const persistenceRetry = await send(persistenceBody);
  assert.equal(persistenceRetry.status, 200, JSON.stringify(persistenceRetry.value));
  assert.equal((await voice()).lecciones.filter(item => item.texto === retryLesson + ' persistencia').length, 1);

  const draftLesson = 'Mantén las pruebas observadas al explicar un proceso.';
  await setControl('success', { lesson: draftLesson });
  const draftBody = { action: 'draft', targetId: 'linkedin', caption: edited + '\n\nVersión del borrador.', originalCaption: original + '\n\nOriginal del borrador.', feedbackNote: 'Conservar los hechos observados.' };
  const draftSaved = await call('/api/publications/post', 'POST', draftBody);
  assert.equal(draftSaved.status, 200, JSON.stringify(draftSaved.value));
  assert.equal(draftSaved.value.post.originalCaption, draftBody.originalCaption);
  assert.equal(draftSaved.value.post.feedbackNote, draftBody.feedbackNote);
  assert.equal(draftSaved.value.feedback.status, 'learned');
  assert.equal((await voice()).lecciones.filter(item => item.texto === draftLesson).length, 1);
  const resumedDraft = await call(`/api/publications/posts/${draftSaved.value.post.id}/resume`, 'POST');
  assert.equal(resumedDraft.status, 200);
  assert.equal(resumedDraft.value.post.originalCaption, draftBody.originalCaption);
  assert.equal(resumedDraft.value.post.caption, draftBody.caption);
  assert.equal(resumedDraft.value.post.feedbackNote, draftBody.feedbackNote);
  const beforeDraftReplay = (await modelRequests()).length;
  const draftReplay = await call('/api/publications/post', 'POST', { ...draftBody, postId: resumedDraft.value.post.id });
  assert.equal(draftReplay.status, 200);
  assert.equal(draftReplay.value.feedback.correctionId, draftSaved.value.feedback.correctionId);
  assert.equal((await modelRequests()).length, beforeDraftReplay, 'Re-saving a draft must deduplicate its automatic correction');

  await setControl('error');
  const failedDraftBody = { ...draftBody, caption: edited + '\n\nOtro borrador con análisis fallido.', originalCaption: original + '\n\nOtro original.', feedbackNote: 'Comprobar el reintento.' };
  const failedDraft = await call('/api/publications/post', 'POST', failedDraftBody);
  assert.equal(failedDraft.status, 200, 'A saved draft must remain saved when its analysis fails');
  assert.equal(failedDraft.value.ok, true);
  assert.equal(failedDraft.value.feedback.status, 'failed');
  assert.equal(failedDraft.value.feedback.stored, true);
  const failedDraftResume = await call(`/api/publications/posts/${failedDraft.value.post.id}/resume`, 'POST');
  assert.equal(failedDraftResume.value.post.originalCaption, failedDraftBody.originalCaption);
  assert.equal(failedDraftResume.value.post.caption, failedDraftBody.caption);
  await setControl('success', { lesson: 'Conserva las limitaciones cuando describas un resultado.' });
  const draftRetry = await call('/api/publications/post', 'POST', { ...failedDraftBody, postId: failedDraft.value.post.id });
  assert.equal(draftRetry.status, 200);
  assert.equal(draftRetry.value.feedback.status, 'learned');
  assert.equal(draftRetry.value.feedback.correctionId, failedDraft.value.feedback.correctionId);

  // Newsletter corrections are checked on draft save. A dynamic mailing list
  // remains blocked, even in this isolated test. Article completion uses a real
  // local approval policy and an intercepted transport, never a real publisher.
  // The retired direct blog route cannot bypass the common publication editor.
  const legacyArticleRequests=(await modelRequests()).length;
  const legacyArticle=await call('/api/outbound/check','POST',{operation:'blog.visibility.publish',resourceId:'retired-direct-route',payload:{}});
  assert.equal(legacyArticle.status,409);assert.match(legacyArticle.value.error,/Publicación/);
  assert.equal((await modelRequests()).length,legacyArticleRequests);
  for (const kind of ['newsletter']) {
    for (const scenario of ['learned', 'failed', 'unchanged', 'missing']) {
      const id = `${kind}-${scenario}`;
      const before = scenario === 'missing' ? '' : original + id;
      const after = scenario === 'unchanged' ? before : edited + id;
      await setControl(scenario === 'failed' ? 'error' : 'success', { lesson: `Lección verificable de ${id}.`, ...(kind === 'newsletter' ? { expectPersistedNewsletter: id,expectedNewsletterState:'borrador',expectedNewsletterText:after } : {}) });
      const beforeCount = (await modelRequests()).length;
      if (kind === 'newsletter') {
        const fixture = { id, asunto: id, cuerpo: before, original: before, estado: 'borrador', actualizado: '2026-01-01' };
        await fs.writeFile(path.join(directory, 'newsletter.json'), JSON.stringify({ numeros: [fixture] }));
      } else {
        const fixture = { id, titulo: id, cuerpo: after, original: before, estado: 'borrador', versiones: { linkedin: 'Versión previamente preparada.' } };
        await fs.writeFile(path.join(directory, 'visibilidad.json'), JSON.stringify({ fichas: [], borradores: [fixture] }));
      }
      const route = kind === 'newsletter' ? `/api/newsletter/numeros/${id}` : `/api/visibilidad/borradores/${id}/publicar`;
      let approvalHeaders={};
      if(kind==='article'){
        const descriptor={operation:'blog.visibility.publish',resourceId:id,payload:{}};
        assert.equal((await call(route,'POST',{})).status,403,'An article cannot publish without the local owner approval');
        const check=await call('/api/outbound/check','POST',descriptor);assert.equal(check.status,200,JSON.stringify(check.value));
        const session=await call('/api/outbound/session');assert.equal(session.status,200);
        const grant=await call('/api/outbound/authorize','POST',{...descriptor,expectedScopeHash:check.value.scopeHash},{'x-flow-csrf':session.value.csrfToken});assert.equal(grant.status,200,JSON.stringify(grant.value));
        approvalHeaders={'x-flow-approval':grant.value.approvalToken};
      }
      const completion = await call(route, kind==='newsletter'?'PATCH':'POST', kind==='newsletter'?{cuerpo:after}:{}, approvalHeaders);
      assert.equal(completion.status, 200, JSON.stringify(completion.value));
      assert.equal(completion.value.estado, kind === 'newsletter' ? 'borrador' : 'publicado');
      const receipt=kind==='newsletter'?completion.value.feedbackCorreccion:completion.value.feedback;
      if (scenario === 'unchanged' || scenario === 'missing') {
        assert.equal(receipt, undefined);
        assert.equal((await modelRequests()).length, beforeCount, 'No correction may be inferred without a changed original');
      } else {
        assert.equal(receipt.status, scenario, JSON.stringify(receipt));
        assert.equal(receipt.stored, true);
        assert.equal(receipt.lessonCount, scenario === 'learned' ? 1 : 0);
        assert.ok(receipt.message);
        const persisted = JSON.parse(await fs.readFile(path.join(directory, kind === 'newsletter' ? 'newsletter.json' : 'visibilidad.json'), 'utf8'));
        const item = (persisted.numeros || persisted.borradores)[0];
        const savedReceipt=kind==='newsletter'?item.feedbackCorreccion:item.feedback;
        assert.equal(savedReceipt.correctionId, receipt.correctionId);
        const evidence = (await voice()).correcciones.find(record => record.id === savedReceipt.correctionId);
        assert.equal(evidence.before, before);
        assert.equal(evidence.after, after);
        assert.equal(evidence.where, kind === 'newsletter' ? `newsletter: ${id}` : `artículo: ${id}`);
      }
      if (kind === 'newsletter') {
        const deliveriesBeforeRetry = await fs.readFile(deliveriesFile, 'utf8').catch(error=>{if(error.code==='ENOENT')return '';throw error;});
        const requestsBeforeBlockedSend=(await modelRequests()).length;
        for(const action of ['enviar','prueba'])assert.equal((await call(route+'/'+action,'POST',{})).status,403,'No list send or test email may bypass its owner guard');
        assert.equal(await fs.readFile(deliveriesFile, 'utf8').catch(error=>{if(error.code==='ENOENT')return '';throw error;}), deliveriesBeforeRetry);
        assert.equal((await modelRequests()).length,requestsBeforeBlockedSend,'A blocked send must not trigger correction analysis');
      }
    }
  }
  // A result-event queue failure after delivery must not report the delivery
  // itself as failed or invite the caller to send it again.
  const resultDirectory = path.join(directory, 'newsletter-result'); await fs.mkdir(resultDirectory);
  const resultFixture = { id: 'result-event-failure', asunto: 'Prueba', cuerpo: edited, original: edited, estado: 'borrador', actualizado: '2026-01-01', campanaActualizada: '2026-01-01', campanaId: 123 };
  await fs.writeFile(path.join(resultDirectory, 'newsletter.json'), JSON.stringify({ numeros: [resultFixture] }));
  const savedFetch = globalThis.fetch;
  const savedEnvironment = Object.fromEntries(['BREVO_API_KEY', 'NEWSLETTER_REMITENTE', 'FLOW_ROLE', 'FLOW_EXECUTOR_ONLY'].map(key => [key, process.env[key]]));
  process.env.BREVO_API_KEY = 'test-result-intercepted'; process.env.NEWSLETTER_REMITENTE='fixture-owner@example.test'; process.env.FLOW_ROLE = 'test'; process.env.FLOW_EXECUTOR_ONLY = 'false';
  let resultDeliveries=0;
  globalThis.fetch = async (input,options) => {
    assert.equal(new URL(String(input)).hostname, 'api.brevo.com');
    assert.equal(new URL(String(input)).pathname,'/v3/smtp/email');assert.equal(options.method,'POST');resultDeliveries++;
    return Response.json({ id: 123 });
  };
  try {
    const policy=createOutboundApproval({directory:resultDirectory,secret:'isolated-result-policy',humanSession:req=>req.fixtureOwner===true,sessionToken:()=> 'isolated-owner-session',expectedOrigin:()=> 'https://result.fixture.invalid'});
    montarNewsletter(express(), { dataDirectory: resultDirectory, outbound:policy, requireAuth: (_req, _res, next) => next(), feedback: async () => { throw new Error('Injected result queue failure'); } });
    await assert.rejects(enviarNumero(resultFixture.id),error=>error.status===403);assert.equal(resultDeliveries,0);
    const request={fixtureOwner:true,headers:{origin:'https://result.fixture.invalid'},body:{}};
    request.headers['x-flow-csrf']=policy.session(request).csrfToken;
    const descriptor={operation:'newsletter.test',resourceId:resultFixture.id,payload:{}};
    const checked=await policy.check(request,descriptor),grant=await policy.authorize(request,{...descriptor,expectedScopeHash:checked.scopeHash});request.headers['x-flow-approval']=grant.approvalToken;
    const result = await enviarNumero(resultFixture.id,{prueba:true},request);
    assert.equal(result.estado, 'borrador');assert(result.prueba);assert.equal(resultDeliveries,1);
    assert.equal(result.feedbackResultado.status, 'failed');
    assert.match(result.feedbackResultado.message, /se envió/);
    const persistedResult = JSON.parse(await fs.readFile(path.join(resultDirectory, 'newsletter.json'), 'utf8')).numeros[0];
    assert.equal(persistedResult.estado, 'borrador');assert.equal(persistedResult.prueba,result.prueba);assert.equal(persistedResult.envioEnCurso,undefined);
    assert.equal(persistedResult.feedbackResultado.error, 'Injected result queue failure');
    const repeated=await enviarNumero(resultFixture.id,{prueba:true},request);assert.equal(repeated.prueba,result.prueba);assert.equal(resultDeliveries,1,'A feedback failure cannot cause the same test email approval to send twice');
  } finally {
    globalThis.fetch = savedFetch;
    for (const [key, value] of Object.entries(savedEnvironment)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }

  // A controlled downstream HTTP endpoint checks the real executor bridge's
  // transport contract. It does not stand in for PostgreSQL or voice learning.
  const downstream = express();
  downstream.use(express.json());
  let downstreamMode = 'success';
  let forwarded;
  const unavailableReceipt = { ok: false, stored: true, correctionId: 'bridge-failed', status: 'failed', lessonCount: 0, lessons: [], retryable: true, error: 'Injected model failure' };
  downstream.post('/api/generator/feedback', (req, res) => {
    forwarded = { body: req.body, authorization: req.headers.authorization };
    const body = downstreamMode === 'success' ? first.receipt : downstreamMode === 'invalid' ? { ...unavailableReceipt, lessonCount: 1 } : unavailableReceipt;
    res.status(downstreamMode === 'success' ? 200 : 502).json(body);
  });
  const downstreamServer = downstream.listen(0, '127.0.0.1'); listeners.push(downstreamServer);
  await new Promise(resolve => downstreamServer.once('listening', resolve));
  process.env.FLOW_ROLE = 'test'; process.env.FLOW_EXECUTOR_ONLY = 'true';
  process.env.FLOW_BRAIN_URL = `http://127.0.0.1:${downstreamServer.address().port}`;
  process.env.FLOW_BRAIN_TOKEN = 'feedback-bridge-test';
  const gateway = express(); gateway.use(express.json());
  mountBrainBridge(gateway, {
    dataDirectory: directory,
    requireAuth: (req, res, next) => req.headers.cookie === 'integration-session=yes' ? next() : res.status(401).json({ error: 'No autorizado' }),
  });
  const gatewayServer = gateway.listen(0, '127.0.0.1'); listeners.push(gatewayServer);
  await new Promise(resolve => gatewayServer.once('listening', resolve));
  const gatewayUrl = `http://127.0.0.1:${gatewayServer.address().port}/api/generator/feedback`;
  const bridgeCall = () => fetch(gatewayUrl, { method: 'POST', headers: { cookie: 'integration-session=yes', 'content-type': 'application/json' }, body: JSON.stringify(correction('bridge-pass')) });
  const bridgeSuccess = await bridgeCall();
  assert.equal(bridgeSuccess.status, 200);
  assert.equal((await bridgeSuccess.json()).correctionId, first.receipt.correctionId);
  assert.equal(forwarded.body.original, original);
  assert.equal(forwarded.body.edited, edited);
  assert.equal(forwarded.authorization, 'Bearer feedback-bridge-test');
  downstreamMode = 'failed';
  const bridgeFailure = await bridgeCall();
  assert.equal(bridgeFailure.status, 502);
  const forwardedFailure = await bridgeFailure.json();
  assert.equal(forwardedFailure.status, 'failed', 'Executor must preserve the failed analysis receipt');
  assert.equal(forwardedFailure.stored, true);
  assert.equal(forwardedFailure.correctionId, unavailableReceipt.correctionId);
  assert.equal(forwardedFailure.retryable, true);
  await assert.rejects(remote('/api/generator/feedback', { method: 'POST', body: correction('transport-pass') }), error => {
    assert.equal(error.status, 502);
    assert.equal(error.receipt.correctionId, unavailableReceipt.correctionId);
    assert.equal(error.response, error.receipt);
    return true;
  });
  downstreamMode = 'invalid';
  await assert.rejects(remote('/api/generator/feedback', { method: 'POST', body: correction('transport-invalid') }), error => {
    assert.equal(error.status, 502);
    assert.equal(error.receipt, undefined, 'An inconsistent payload must not be presented as a correction receipt');
    return true;
  });

  // The actual executor process saves a draft and enqueues its correction. No
  // scheduled or publish action is requested, and the queue is inspected before
  // the existing thirty-second drainer runs.
  const executorDirectory = path.join(directory, 'executor');
  await fs.mkdir(executorDirectory);
  const executorPort = await freePort();
  executorChild = spawn(process.execPath, ['--import', preloadFile, 'server.mjs'], {
    cwd: repo,
    env: { ...process.env, PORT: String(executorPort), NODE_ENV: 'production',
      DATA_DIRECTORY: executorDirectory, CONSOLE_PASSWORD: 'feedback-test', SESSION_SECRET: 'feedback-test-secret',
      FLOW_ROLE: 'test', FLOW_EXECUTOR_ONLY: 'true', FLOW_BRAIN_MIGRATE_FROM_LOCAL: 'false', FLOW_SIN_TEMPORIZADORES: '1',
      OPENAI_API_KEY: '', DATABASE_URL: '', EDITORIAL_BRAIN_URL: '', EDITORIAL_BRAIN_API_TOKEN: '', N8N_URL: '', N8N_API_KEY: '', BREVO_API_KEY: '',
    }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  executorChild.stdout.on('data', chunk => { logs += chunk; }); executorChild.stderr.on('data', chunk => { logs += chunk; });
  const executorBase = `http://127.0.0.1:${executorPort}`;
  for (let attempt = 0; ; attempt++) {
    try { if ((await fetch(executorBase + '/health')).ok) break; } catch { /* wait for startup */ }
    if (attempt === 99 || executorChild.exitCode !== null) throw new Error('Executor did not start: ' + logs.slice(-1500));
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const executorLogin = await fetch(executorBase + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'feedback-test' }) });
  assert.equal(executorLogin.status, 200);
  const executorHeaders = { cookie: executorLogin.headers.getSetCookie().map(value => value.split(';')[0]).join('; '), 'content-type': 'application/json' };
  const queuedResponse = await fetch(executorBase + '/api/publications/post', { method: 'POST', headers: executorHeaders, body: JSON.stringify(draftBody) });
  assert.equal(queuedResponse.status, 200);
  const queuedDraft = await queuedResponse.json();
  assert.equal(queuedDraft.feedback.status, 'queued');
  assert.equal(queuedDraft.feedback.stored, true);
  const queueDirectory = path.join(executorDirectory, 'brain-outbox');
  const queueEvents = await Promise.all((await fs.readdir(queueDirectory)).filter(name => name.endsWith('.json')).map(async name => JSON.parse(await fs.readFile(path.join(queueDirectory, name), 'utf8'))));
  const queuedCorrection = queueEvents.filter(event => event.kind === 'correction');
  assert.equal(queuedCorrection.length, 1);
  assert.equal(queuedCorrection[0].before, draftBody.originalCaption);
  assert.equal(queuedCorrection[0].after, draftBody.caption);
  assert.equal(queuedCorrection[0].context.material, draftBody.feedbackNote);

  const blocked = await fs.readFile(blockedFile, 'utf8').catch(() => '');
  assert.equal(blocked, '', 'The test attempted an unexpected external request');
  console.log('PASS: real local HTTP /generator/feedback → receipt → Mi voz/file → next generation payload; unchanged, zero, duplicate/replay, malformed/model/write failure and retry; newsletter draft corrections preserve evidence while mass sends stay blocked; retired direct article route cannot bypass review; locally approved mocked test-email receipts survive feedback failure without resend; executor durably queues correction; bridge preserves receipts. All providers and deliveries mocked; no production, browser, live model or external actions.');
} finally {
  for (const listener of listeners) await new Promise(resolve => listener.close(resolve));
  for (const [key, value] of Object.entries(previousEnvironment)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
  if (child && child.exitCode === null) {
    child.kill('SIGTERM');
    await new Promise(resolve => child.once('exit', resolve));
  }
  if (executorChild && executorChild.exitCode === null) {
    executorChild.kill('SIGTERM');
    await new Promise(resolve => executorChild.once('exit', resolve));
  }
  await fs.rm(directory, { recursive: true, force: true });
}
