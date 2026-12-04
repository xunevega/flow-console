import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { montarDistribucion } from '../distribucion.mjs';
import storage from '../brain/storage.mjs';

// Regression: all three real model outputs were objects, so the route discarded them.
const raw = {
  pinterest: { 'título': 'Datos fiables', 'descripción': 'Un proceso de importación con validación.' },
  blog: { 'título': 'Definir procesos', contenido: 'Primera idea.\n\nSegunda idea.' },
  linkedin_article: { 'título': 'IA y procesos', contenido: 'Una experiencia con DataImporter.' },
};
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'flow-distribution-'));
let response = raw;
let modelCalls=0,deliveryFailure=false,calendarError=null;
const deliveryCalls=[],commonPosts=new Map();
const originalFetch=globalThis.fetch;
globalThis.fetch=(input,options)=>{
  if(new URL(String(input)).hostname!=='127.0.0.1')throw Error('External requests disabled in distribution test');
  return originalFetch(input,options);
};
await fs.writeFile(path.join(dir,'distribucion.json'),JSON.stringify({piezas:[],sitios:[],diagnostico:{fecha:'2026-01-01',acciones:[{titulo:'Diagnóstico anterior'}]},metadata:{keep:true}}));
const app = express(); app.use(express.json());
montarDistribucion(app, {
  dataDirectory: dir, requireAuth: (_req, _res, next) => next(),
  readPublicationPosts: async () => [], readPublicationTargets: async () => [{ id: 'pinterest', name: 'Pinterest' }, { id: 'blog', name: 'Blog' },{id:'foro-vecinal',name:'Foro vecinal',manual:true,url:'https://vecinos.example/nuevo',reglas:'Solo asuntos del barrio.'}],
  requestAeternalBlogArticles: async () => ({ articles: [] }), leerVisibilidad: async () => ({}),
  openaiChat: async body => {modelCalls++;assert.equal(body.editorialScope,'publication');const targets=JSON.parse(body.messages[1].content).destinos;assert.equal(body.editorialTarget,targets.length===1?targets[0].id:'varios destinos');return { text: JSON.stringify(response) };},
  adaptar: async () => ({ blog: 'Un texto completo que ya funcionaba.' }),
  registerManualDelivery:async body=>{
    deliveryCalls.push(body);if(deliveryFailure)throw Error('Flow no disponible');
    if(!commonPosts.has(body.id))commonPosts.set(body.id,{...body,publishedAt:body.confirmedAt});
    return {post:commonPosts.get(body.id),calendarError};
  },
});
const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
const input = { tipo: 'imagen', titulo: 'Procesos', contenido: 'Descripción real.', mediaUrl: 'https://example.test/imagen.jpg', canales: ['pinterest', 'blog', 'linkedin_article'] };
async function prepare(body) { const r = await fetch(base + '/api/distribucion/preparar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, data: await r.json() }; }
async function call(route,method='GET',body){const r=await fetch(base+'/api/distribucion'+route,{method,headers:{'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:r.status,data:await r.json()};}
try {
  const r = await prepare(input); assert.equal(r.status, 200); assert.deepEqual(r.data.fallidos, []);
  assert.deepEqual(r.data.pieza.versiones.map(v => v.texto), ['Datos fiables\n\nUn proceso de importación con validación.', 'Definir procesos\n\nPrimera idea.\n\nSegunda idea.', 'IA y procesos\n\nUna experiencia con DataImporter.']);
  assert.ok(r.data.pieza.versiones.every(v => v.mediaUrl === input.mediaUrl));
  assert.ok(r.data.pieza.versiones.every(v=>v.id===r.data.pieza.id+':'+v.targetId&&v.originalTexto===v.texto&&v.originalTextoSource==='generated'));
  const stored = JSON.parse(await fs.readFile(path.join(dir, 'distribucion.json'), 'utf8'));
  assert.equal(stored.piezas.length, 1); assert.equal(stored.piezas[0].versiones.length, 3);
  const text = await prepare({ ...input, tipo: 'texto', canales: ['blog'] }); assert.equal(text.data.pieza.versiones[0].texto, 'Un texto completo que ya funcionaba.');
  response = { pinterest: { titulo: 'No hay cuerpo' }, blog: { contenido: ['No convertir arrays en texto'] } };
  const invalid = await prepare(input); assert.equal(invalid.status, 400); assert.match(invalid.data.error, /sin texto utilizable/);
  assert.equal(JSON.parse(await fs.readFile(path.join(dir, 'distribucion.json'), 'utf8')).piezas.length, 2);
  const context=await call('');assert.ok(context.data.targets.some(t=>t.id==='foro-vecinal'&&t.manual===true));
  assert.equal(context.data.metadata.keep,true);assert.equal(context.data.diagnosticoHistorico,true);
  const priorModelCalls=modelCalls;
  const oldEngine=await call('/necesidades','POST',{tema:'El barrio'});assert.equal(oldEngine.status,409);assert.equal(oldEngine.data.radarPath,'/api/radar');assert.equal(modelCalls,priorModelCalls);
  assert.equal((await call('')).data.diagnostico.acciones[0].titulo,'Diagnóstico anterior');

  const siteBody={name:'Asociación del barrio',url:'https://vecinos.example/nuevo',reglas:'Aportar contexto local y no publicidad.',rssUrl:'https://vecinos.example/feed',rulesUrl:'https://vecinos.example/normas',communityUrl:'https://vecinos.example',discoveryUrl:'https://vecinos.example/hilo',participationType:'reply',capabilities:{read:true,manualPublish:true}};
  const site=await call('/sitios','POST',siteBody);assert.equal(site.status,200);assert.equal(site.data.sitio.manual,true);assert.equal(site.data.sitio.readingVerified,false);
  for(const key of ['rssUrl','rulesUrl','communityUrl','discoveryUrl','participationType'])assert.equal(site.data.sitio[key],key.endsWith('Url')?new URL(siteBody[key]).href:siteBody[key]);
  const lineage={opportunityId:'radar-neighborhood',sourcePiece:{id:'referencia',title:'Un texto aportado'},sourceVersion:'v-anterior',sourceUrl:'https://vecinos.example/noticia',contextUrl:'https://vecinos.example/hilo'};
  response={[site.data.sitio.id]:'Una respuesta adaptada con contexto local.\n\nSegundo párrafo.'};
  const manual=await prepare({...input,...lineage,tipo:'texto',canales:[site.data.sitio.id]});assert.equal(manual.status,200);
  const piece=manual.data.pieza,version=piece.versiones[0];
  assert.deepEqual(piece.sourcePiece,lineage.sourcePiece);assert.equal(piece.sourceVersion,lineage.sourceVersion);assert.equal(version.opportunityId,lineage.opportunityId);assert.equal(version.rulesUrl,siteBody.rulesUrl);
  const route=`/piezas/${piece.id}/${version.targetId}/entrega`,url='https://vecinos.example/hilo/respuesta';
  async function setFeedback(receipt,{pending=false,forText=version.texto}={}){const data=JSON.parse(await fs.readFile(path.join(dir,'distribucion.json'),'utf8'));const current=data.piezas.find(p=>p.id===piece.id).versiones[0];current.feedback=receipt;current.feedbackPending=pending;current.feedbackTexto=forText;await fs.writeFile(path.join(dir,'distribucion.json'),JSON.stringify(data));}
  await setFeedback({ok:false,status:'failed',correctionId:'failed-receipt'});
  deliveryFailure=true;const failed=await call(route,'POST',{url});assert.equal(failed.status,503);
  assert.equal(deliveryCalls.at(-1).correctionAlreadyRecorded,undefined);assert.equal(deliveryCalls.at(-1).correctionId,undefined);
  assert.equal((await call('')).data.piezas.find(p=>p.id===piece.id).versiones[0].publicada,undefined);
  await setFeedback({ok:true,status:'learned',correctionId:'learned-receipt'});
  deliveryFailure=false;calendarError='Calendar temporarily unavailable';const confirmed=await call(route,'POST',{url});assert.equal(confirmed.status,200);assert.equal(confirmed.data.version.publicationPostId,'distribution:'+piece.id+':'+version.targetId);assert.equal(confirmed.data.calendarError,calendarError);assert.equal(deliveryCalls.at(-1).correctionAlreadyRecorded,true);assert.equal(deliveryCalls.at(-1).correctionId,'learned-receipt');calendarError=null;
  await setFeedback({ok:true,status:'no_lessons',correctionId:'no-lessons-receipt'});
  const repeated=await call(route,'POST',{url});assert.equal(repeated.status,200);assert.equal(repeated.data.post.id,confirmed.data.post.id);assert.equal(commonPosts.size,1);
  assert.equal(deliveryCalls.at(-1).correctionAlreadyRecorded,true);assert.equal(deliveryCalls.at(-1).correctionId,'no-lessons-receipt');
  const callback=deliveryCalls.at(-1);assert.equal(callback.originalCaption,version.originalTexto);assert.equal(callback.sourcePieceId,piece.id);assert.equal(callback.sourceVersionId,version.id);assert.equal(callback.opportunityId,lineage.opportunityId);assert.equal(callback.contextUrl,lineage.contextUrl);assert.equal(callback.participationType,'reply');
  await setFeedback({ok:true,status:'learned',correctionId:'stale-receipt'},{forText:'Una versión anterior'});await call(route,'POST',{url});assert.equal(deliveryCalls.at(-1).correctionAlreadyRecorded,undefined);
  await setFeedback({ok:true,status:'learned',correctionId:'pending-receipt'},{pending:true});await call(route,'POST',{url});assert.equal(deliveryCalls.at(-1).correctionAlreadyRecorded,undefined);

  response={[site.data.sitio.id]:'Otra pieza para comprobar el reintento tras un fallo de persistencia.'};
  const next=await prepare({...input,tipo:'texto',canales:[site.data.sitio.id]});const nextPiece=next.data.pieza,nextVersion=nextPiece.versiones[0];
  const rename=storage.rename;let failWrite=true;
  storage.rename=async(from,to)=>{if(failWrite&&String(to).endsWith('/distribucion.json')){failWrite=false;throw Object.assign(Error('Persistencia temporalmente indisponible'),{code:'EIO'});}return rename(from,to);};
  try{
    const partial=await call(`/piezas/${nextPiece.id}/${nextVersion.targetId}/entrega`,'POST',{url});assert.equal(partial.status,503);assert.equal(partial.data.deliveryRegistered,true);assert.equal(commonPosts.size,2);
    const retried=await call(`/piezas/${nextPiece.id}/${nextVersion.targetId}/entrega`,'POST',{url});assert.equal(retried.status,200);assert.equal(commonPosts.size,2);assert.equal(retried.data.post.id,partial.data.postId);
  }finally{storage.rename=rename;}
  const readOnly=await call('/sitios','POST',{...siteBody,name:'Fuente de lectura',capabilities:{read:true,manualPublish:false}});
  assert.equal((await prepare({...input,tipo:'texto',canales:[readOnly.data.sitio.id]})).status,400);
  console.log('PASS: adaptation preserves title/body/media, provenance and original version; all registered forums remain available; custom RSS/rules/participation and read-only capability; manual delivery uses an idempotent common registration before confirmation and retries safely after storage failure; old recommendations remain historical without a second model. Local files, mocked model/delivery callback; no external actions.');
} finally { globalThis.fetch=originalFetch;await new Promise(resolve => server.close(resolve)); await fs.rm(dir, { recursive: true, force: true }); }
