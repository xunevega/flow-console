import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import {createNewsletterWeeklyService, weeklyCanonicalUrl, weeklyPublication} from '../brain/newsletter-weekly.mjs';
import {recordsForSource} from '../brain/sources.mjs';
import {mountBrainBridge} from '../brain/bridge.mjs';
import {closeBrainDatabase} from '../brain/runtime.mjs';

const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'flow-weekly-test-'));
const savedEnv = Object.fromEntries(['FLOW_ROLE','FLOW_EXECUTOR_ONLY','FLOW_BRAIN_TOKEN','DATABASE_URL','FLOW_SIN_TEMPORIZADORES'].map(key => [key, process.env[key]]));
delete process.env.FLOW_ROLE; process.env.FLOW_EXECUTOR_ONLY = 'false'; process.env.FLOW_SIN_TEMPORIZADORES = 'true';
const nativeFetch = globalThis.fetch;
globalThis.fetch = (url, options) => {
  if (!String(url).startsWith('http://127.0.0.1:')) throw Error('External network, models and sends are prohibited in this test');
  return nativeFetch(url, options);
};
let now = Date.parse('2026-12-06T23:30:00Z'); // Monday in Madrid; Sunday in UTC.
const post = (id, extra = {}) => ({id, targetId:'linkedin', status:'published_on_linkedin', caption:'Una experiencia comprobada.', publicUrl:'https://linkedin.example.test/posts/' + id, publishedAt:'2026-12-03T10:00:00Z', updatedAt:'2026-12-03T10:00:00Z', ...extra});
const noSideEffects = () => { throw Error('No model or delivery should be invoked'); };
const base = {dataDirectory:directory, clock:() => now, readPublicationPosts:async () => [], readNewsletterNumbers:async () => [], leerVisibilidad:async () => ({}), openaiChat:noSideEffects, send:noSideEffects};
let server, eventServer;
try {
  assert.notEqual(weeklyCanonicalUrl('https://youtube.com/watch?v=one'), weeklyCanonicalUrl('https://youtube.com/watch?v=two'));
  assert.equal(weeklyCanonicalUrl('https://example.test/a?utm_source=x#part'), 'https://example.test/a');
  assert.equal(weeklyPublication(post('private', {targetId:'youtube', status:'uploaded_to_youtube', result:{privacyStatus:'private'}})).reason, 'private');
  assert.equal(weeklyPublication(post('unknown-video', {targetId:'youtube', status:'uploaded_to_youtube'})).reason, 'visibility_unknown');
  for(const [targetId,status] of [['linkedin','published_on_linkedin'],['instagram','published_by_external_worker'],['pinterest','created_on_pinterest'],['blog','published_to_aeternal_blog']])assert.equal(weeklyPublication(post('complete-'+targetId,{targetId,status,options:{tiktokMode:'draft',linkedinMode:'post',blogArticleDraft:null}})).eligible,true);
  assert.equal(weeklyPublication(post('tiktok-draft',{targetId:'tiktok',status:'published_on_tiktok',options:{tiktokMode:'draft'}})).reason,'not_public');
  for (const status of ['draft','scheduled','pending_confirmation','publishing','received_by_delivery_service','error','cancelled']) assert.equal(weeklyPublication(post(status, {status})).eligible, false);
  assert.equal(weeklyPublication(post('no-date', {publishedAt:null})).source.publishedAt, null);
  assert.equal(weeklyPublication(post('recovered', {lastError:'Historical worker failure'})).eligible, true);
  const recoveredService = createNewsletterWeeklyService({...base, dataDirectory:path.join(directory,'recovered')});await recoveredService.ingestPublication(post('recover',{status:'error',lastError:'Earlier failure'}));const recovered = await recoveredService.ingestPublication(post('recover',{lastError:'Earlier failure'}));assert.equal(recovered.edition.sources.length,1);assert(recovered.edition.sources[0].warnings.some(w=>w.includes('error anterior')));

  const fullText = 'Texto completo, sin truncado oculto. '.repeat(2500);
  const snapshots = [post('old', {caption:fullText, publishedAt:'2003-01-02T10:00:00Z', updatedAt:'2003-01-02T10:00:00Z'}), post('pin', {targetId:'pinterest', status:'created_on_pinterest'}), post('photo', {targetId:'instagram', status:'published_by_external_worker', imageUrl:'https://media.example.test/one.png'}), post('video', {targetId:'youtube', status:'uploaded_to_youtube', videoUrl:'https://media.example.test/one.mp4', result:{privacyStatus:'public'}}), post('forum', {targetId:'community:local', status:'published_by_user_confirmation', confirmedBy:'user', manual:true}), post('failed', {status:'error'}), post('scheduled', {status:'scheduled'}), post('private', {targetId:'youtube', status:'uploaded_to_youtube', result:{privacyStatus:'private'}})];
  const service = createNewsletterWeeklyService({...base, readPublicationPosts:async () => snapshots, leerVisibilidad:async () => ({borradores:[{id:'classic', estado:'publicado', titulo:'Artículo clásico', cuerpo:'Desarrollo real', url:'https://blog.example.test/classic', publicado:'2026-12-02T10:00:00Z'}]})});
  let state = await service.sync(); const editionId = state.edition.id;
  assert.equal(state.edition.sources.length, 6); assert.equal(state.edition.weekStart, '2026-12-07'); assert.equal(state.edition.periodStart, '2003-01-02T10:00:00.000Z');
  assert.equal(state.edition.sources.find(s => s.postIds.includes('old')).text, fullText.trim());
  assert(state.edition.sources.some(s => s.channel === 'blog')); assert.equal(state.coverage.counts.excluded, 3);
  const reload = createNewsletterWeeklyService(base); assert.equal((await reload.load()).edition.id, editionId);
  const firstHash = state.edition.sources.find(s => s.postIds.includes('photo')).contentHash;
  const replay = await service.ingestPublication({kind:'publication', post:snapshots[2], at:'2026-12-03T11:00:00Z'}); assert.equal(replay.edition.sources.length, 6); assert.equal(replay.receipt.duplicate, true);
  const alias = await service.ingestPublication(post('photo-alias', {...snapshots[2], id:'photo-alias'})); assert.equal(alias.edition.sources.length, 6); assert(alias.edition.sources.find(s => s.postIds.includes('photo')).postIds.includes('photo-alias'));
  state = await service.ingestPublication(post('photo', {...snapshots[2], caption:'Una corrección real del caption.', updatedAt:'2026-12-04T10:00:00Z'})); assert.notEqual(state.edition.sources.find(s => s.postIds.includes('photo')).contentHash, firstHash);
  // An older queued event cannot roll the saved source text back after a fresh snapshot.
  state = await service.ingestPublication({kind:'publication', post:snapshots[2], at:'2026-12-03T11:00:00Z'}); assert.equal(state.edition.sources.find(s => s.postIds.includes('photo')).text, 'Una corrección real del caption.');
  const pieceA = post('piece-a', {sourcePieceId:'shared-piece', sourceVersionId:'v1', caption:'Versión real de LinkedIn.'});
  const pieceB = post('piece-b', {sourcePieceId:'shared-piece', sourceVersionId:'v2', targetId:'community:forum', status:'published_by_user_confirmation', caption:'Respuesta real para el foro.'});
  await service.ingestPublication(pieceA); state = await service.ingestPublication(pieceB); const grouped = state.edition.sources.find(s => s.sourcePieceId === 'shared-piece');
  assert.equal(grouped.deliveries.length, 2); assert.equal(grouped.deliveries[0].text, pieceA.caption); assert.equal(grouped.deliveries[1].text, pieceB.caption); assert.equal(grouped.channels.length, 2);
  now += 8 * 86400000; state = await service.ingestPublication(post('next-week', {publishedAt:new Date(now).toISOString()})); assert.equal(state.edition.id, editionId, 'Changing weeks does not create another automatic draft');

  const beforeTest = state.edition.sources.length;
  state = await service.sent({id:'test-number', status:'enviado', test:true, sentAt:new Date(now).toISOString(), editionId, sourceIds:state.edition.sources.map(s => s.id)}); assert.equal(state.edition.sources.length, beforeTest);
  const included = state.edition.sources[0].id, pending = state.edition.sources.find(s => s.id !== included).id;
  state = await service.sent({number:{id:'real-number', status:'enviado', sentAt:new Date(now).toISOString(), autoWeekly:{editionId, insertedSourceIds:[included]}}});
  assert.notEqual(state.edition.id, editionId); assert.equal(state.edition.sources.length, beforeTest - 1); assert(state.edition.sources.some(s => s.id === pending)); assert(!state.edition.sources.some(s => s.id === included));
  const carriedId = state.edition.id;
  state = await service.sent({id:'real-number', status:'enviado', sentAt:new Date(now).toISOString(), editionId, sourceIds:[included]}); assert.equal(state.edition.id, carriedId); assert.equal(state.receipt.duplicate, true);
  state = await service.ingestPublication(snapshots[0]); assert.equal(state.receipt.reason, 'already_in_sent_newsletter');
  const file = JSON.parse(await fs.readFile(path.join(directory, 'newsletter-weekly.json'), 'utf8'));
  const indexed=JSON.stringify(recordsForSource('newsletter-weekly.json',{...file,emails:['not-for-cerebro@example.test'],token:'never-index'}));assert(indexed.includes('próximo correo'));assert(!indexed.includes('not-for-cerebro@example.test'));assert(!indexed.includes('never-index'));
  assert.equal(file.editions.find(e => e.id === editionId).sources.length, 1); assert(file.editions.find(e => e.id === editionId).deferredSourceIds.includes(pending));


  const sparseService=createNewsletterWeeklyService({...base,dataDirectory:path.join(directory,'sparse')});const rich=post('sparse',{publicUrl:'',finalUrl:'https://public.example.test/sparse',title:'Título confirmado del artículo',audience:'public',confirmedBy:'user',sourcePieceId:'original-piece',sourceVersionId:'original-version',sourceUrl:'https://source.example.test/origin',contextUrl:'https://forum.example.test/thread'});const richState=await sparseService.ingestPublication(rich);const richSource=richState.edition.sources[0];const sparseState=await sparseService.ingestPublication({kind:'publication',at:'2026-12-05T12:00:00Z',post:{id:'sparse',channel:'linkedin',status:'published_on_linkedin',text:rich.caption,publishedAt:rich.publishedAt,url:null}});const preserved=sparseState.edition.sources[0];assert.equal(preserved.deliveries[0].publicUrl,rich.finalUrl);assert.equal(preserved.canonicalUrl,rich.finalUrl);assert.equal(preserved.title,rich.title);assert.equal(preserved.visibility,'public');assert.equal(preserved.sourceUrl,rich.sourceUrl);assert.equal(preserved.contextUrl,rich.contextUrl);assert.equal(preserved.sourceVersion,richSource.sourceVersion);assert.equal(preserved.contentHash,richSource.contentHash);
  // With a real previous send, only later confirmed publications seed a new accumulator.
  const since = createNewsletterWeeklyService({...base, dataDirectory:path.join(directory,'since'), readNewsletterNumbers:async () => [{id:'sent-before', estado:'enviado', enviado:'2026-12-02T12:00:00Z', pendientes:{'hidden@example.test':{token:'never-export'}}}], readPublicationPosts:async () => [post('before',{publishedAt:'2026-12-01'}),post('after')]});
  const sinceState = await since.sync(); assert.equal(sinceState.edition.sources.length, 1); assert.equal(sinceState.edition.periodStart, '2026-12-02T12:00:00.000Z'); assert(!JSON.stringify(sinceState).includes('hidden@example.test')); assert(!JSON.stringify(sinceState).includes('never-export'));

  const articleHtml='<p>Primer párrafo con <strong>una idea</strong>.</p><p>Segundo párrafo: <a href="https://references.example.test/source?a=1&amp;b=2">fuente original</a>.</p>';
  const unknownBlog = createNewsletterWeeklyService({...base,dataDirectory:path.join(directory,'unknown-blog'),requestAeternalBlogArticles:async()=>({articles:[{id:'one',published:1,title:'Artículo publicado',body:articleHtml,url:'https://blog.example.test/one',created_at:'2001-01-01'}]})});const unknownState=await unknownBlog.sync();assert.equal(unknownState.edition.sources.length,1);const article=unknownState.edition.sources[0];assert.equal(article.publishedAt,null);assert.equal(unknownState.edition.periodStart,null);assert.equal(article.originalHtml,articleHtml);assert.equal(article.format,'html');assert(article.text.includes('Primer párrafo con una idea.\n\nSegundo párrafo:'));assert(!article.text.includes('<p>'));assert.equal(article.links[0].url,'https://references.example.test/source?a=1&b=2');assert(unknownState.coverage.notes.some(n=>n.includes('sin fecha')));
  const ambiguous = await since.ingestPublication(post('undated-after-send',{publishedAt:null}));assert.equal(ambiguous.edition.sources.length,1);assert.equal(ambiguous.receipt.reason,'ambiguous_since_last_send');assert.equal(ambiguous.coverage.excluded.find(x=>x.postId==='undated-after-send').publishedAt,null);

  let bodyMissing=false;const partialBlogService=createNewsletterWeeklyService({...base,dataDirectory:path.join(directory,'partial-blog'),requestAeternalBlogArticles:async()=>({articles:[{id:'partial-blog',published:1,title:'Texto disponible',published_at:'2026-12-03T08:00:00Z',url:'https://blog.example.test/partial',...(bodyMissing?{excerpt:'Solo entradilla.'}:{body:'<p>Artículo completo conservado.</p>'})}],newsletterCoverage:{partial:bodyMissing,notes:bodyMissing?['partial: no se pudo recuperar el detalle']:[]}})});const fullBlog=await partialBlogService.sync();bodyMissing=true;const partialBlog=await partialBlogService.sync();assert.equal(partialBlog.coverage.partial,true);assert(partialBlog.coverage.notes.some(note=>note.includes('partial: no se pudo recuperar el detalle')));assert.equal(partialBlog.coverage.sources.find(s=>s.name==='blog').status,'ok');assert.equal(partialBlog.coverage.sources.find(s=>s.name==='blog').partial,true);assert.equal(partialBlog.edition.sources[0].id,fullBlog.edition.sources[0].id);assert.equal(partialBlog.edition.sources[0].text,'Artículo completo conservado.');assert.equal(partialBlog.edition.sources[0].contentHash,fullBlog.edition.sources[0].contentHash);
  // A failed reader is not a fabricated empty feed, and known material survives.
  const failing = createNewsletterWeeklyService({...base, readPublicationPosts:async () => { throw Error('snapshot offline'); }}); const failed = await failing.sync(); assert(failed.edition.sources.length); assert.equal(failed.coverage.partial, true); assert.equal(failed.coverage.sources.find(s => s.name === 'publications').count, null);
  const unprimed = createNewsletterWeeklyService({...base, dataDirectory:path.join(directory,'unprimed'), readNewsletterNumbers:async () => { throw Error('history unavailable'); }, readPublicationPosts:async () => [post('unsafe-backfill')]}); const notBackfilled = await unprimed.sync(); assert.equal(notBackfilled.edition, null); assert(notBackfilled.coverage.notes.some(n => n.includes('backfill')));

  // Mutation retries re-read the current document and preserve another writer's metadata.
  let memory = {}, conflict = true, failWrite = false;
  const isolated = createNewsletterWeeklyService({...base, read:async () => structuredClone(memory), write:async value => { if (conflict) { conflict = false; memory = {...memory, concurrentMarker:'preserved'}; throw Object.assign(Error('CAS conflict'),{status:409}); } if (failWrite) throw Error('storage offline'); memory = structuredClone(value); }});
  await Promise.all([isolated.ingestPublication(post('parallel-a')),isolated.ingestPublication(post('parallel-b'))]); assert.equal(memory.concurrentMarker,'preserved'); assert.equal((await isolated.load()).edition.sources.length,2);
  failWrite = true; await assert.rejects(isolated.ingestPublication(post('failed-write')),/storage offline/); assert.equal((await isolated.load()).edition.sources.length,2); failWrite = false; await isolated.ingestPublication(post('failed-write')); assert.equal((await isolated.load()).edition.sources.length,3);

  // Real authenticated HTTP routes in legacy mode use the same local durable document.
  const auth = (req,res,next) => req.headers.cookie === 'qa=yes' ? next() : res.sendStatus(401);
  const app = express(); app.use(express.json()); mountBrainBridge(app,{dataDirectory:directory,requireAuth:auth,newsletterWeekly:service});
  server = await new Promise(resolve => { const s = app.listen(0,'127.0.0.1',() => resolve(s)); }); const baseUrl = 'http://127.0.0.1:' + server.address().port;
  assert.equal((await fetch(baseUrl+'/api/brain/newsletter/weekly')).status,401); assert.equal((await fetch(baseUrl+'/api/brain/newsletter/weekly',{headers:{cookie:'qa=yes'}})).status,200);
  assert.equal((await fetch(baseUrl+'/api/brain/newsletter/weekly/sync',{method:'POST',headers:{cookie:'qa=yes'}})).status,200);

  // The actual PostgreSQL adapter path and brain event HTTP hook are exercised with controlled SQL.
  const OriginalPool = pg.Pool, documents = new Map(), savedEvents = new Set(), statements = [];
  pg.Pool = class {async query(sql,params=[]) { statements.push(sql);
    if (sql.startsWith('CREATE TABLE')) return {rows:[]};
    if (sql.startsWith('SELECT value,version')) { const row = documents.get(params[0]); return {rows:row ? [structuredClone(row)] : []}; }
    if (sql.startsWith('INSERT INTO flow_brain_documents')) { if (documents.has(params[0]) && sql.includes('DO NOTHING')) return {rows:[]}; const version=(documents.get(params[0])?.version||0)+1; documents.set(params[0],{value:JSON.parse(params[1]),version}); return {rows:[{version}]}; }
    if (sql.startsWith('UPDATE flow_brain_documents')) { const row=documents.get(params[0]); if (!row || row.version!==params[2]) return {rows:[]}; row.value=JSON.parse(params[1]); row.version++; return {rows:[{version:row.version}]}; }
    if (sql.startsWith('INSERT INTO flow_brain_events')) { savedEvents.add(params[0]); return {rows:[]}; }
    throw Error('Unexpected SQL: '+sql);
  } async end() {}};
  process.env.FLOW_ROLE='brain'; process.env.FLOW_BRAIN_TOKEN='weekly-test-token'; process.env.DATABASE_URL='postgresql://controlled-adapter/weekly';
  try {
    const pgService = createNewsletterWeeklyService({...base, readEvents:async () => []});
    const eventApp = express(); eventApp.use(express.json()); mountBrainBridge(eventApp,{dataDirectory:directory,requireAuth:auth,newsletterWeekly:pgService});
    eventServer = await new Promise(resolve => {const s=eventApp.listen(0,'127.0.0.1',()=>resolve(s));}); const eventUrl='http://127.0.0.1:'+eventServer.address().port;
    const event={id:'published:pg:1',kind:'publication',post:post('pg')}; const headers={authorization:'Bearer weekly-test-token','content-type':'application/json'};
    assert.equal((await fetch(eventUrl+'/api/brain/events',{method:'POST',headers,body:JSON.stringify(event)})).status,200); assert(savedEvents.has(event.id));
    let response = await fetch(eventUrl+'/api/brain/newsletter/weekly',{headers}); const pgState=await response.json(); assert.equal(pgState.edition.sources.length,1);
    assert(statements.some(sql=>sql.includes('flow_brain_documents')&&sql.includes('DO NOTHING')),'Initial document creation uses onlyMissing');
    response=await fetch(eventUrl+'/api/brain/events',{method:'POST',headers,body:JSON.stringify(event)}); assert.equal(response.status,200); assert.equal((await pgService.load()).edition.sources.length,1);
    const sentEvent={id:'sent:pg:1',kind:'newsletter_result',number:{id:'number-pg',status:'enviado',test:false,sentAt:new Date(now).toISOString(),editionId:pgState.edition.id,sourceIds:[pgState.edition.sources[0].id]}};
    assert.equal((await fetch(eventUrl+'/api/brain/events',{method:'POST',headers,body:JSON.stringify(sentEvent)})).status,200); assert.equal((await pgService.load()).edition,null);
    assert.equal((await fetch(eventUrl+'/api/brain/newsletter/weekly')).status,401);
  } finally {await closeBrainDatabase(); pg.Pool=OriginalPool;}
  console.log('PASS: confirmed multichannel history without date cutoff, exact dedup and attribution, full text/hash, Madrid week, manual/public/private states, one active edition, included-only send/carry, durable serial/CAS retries, safe coverage/privacy, authenticated HTTP and PostgreSQL adapter/event hooks. No live model, email, publication or external request.');
} finally {
  if (eventServer) await new Promise(resolve => eventServer.close(resolve)); if (server) await new Promise(resolve => server.close(resolve));
  globalThis.fetch=nativeFetch; for (const [key,value] of Object.entries(savedEnv)) if (value===undefined) delete process.env[key]; else process.env[key]=value;
  await fs.rm(directory,{recursive:true,force:true});
}
