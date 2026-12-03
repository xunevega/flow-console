import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {montarDistribucion} from '../distribucion.mjs';
import {montarMiVoz} from '../mivoz.mjs';
import storage from '../brain/storage.mjs';

const directory=await fs.mkdtemp(path.join(os.tmpdir(),'flow-distribution-feedback-'));
const original='Descubre una herramienta revolucionaria que garantiza multiplicar la productividad y resolver cualquier problema sin explicar qué comprobaciones se han hecho. '.repeat(2).trim();
const edited='Al importar una tabla encontré dos columnas con el mismo nombre. Revisé las cabeceras y validé tres filas para comprobar que se conservaban los datos. El ejemplo muestra el proceso y los límites observados.';
let mode='learn',modelCalls=0,lesson='Explica un ejemplo observado y evita prometer resultados sin medir.';
let releaseModel,startModel;
const started=new Promise(resolve=>{startModel=resolve;});
const gate=new Promise(resolve=>{releaseModel=resolve;});
const originalFetch=globalThis.fetch;
globalThis.fetch=(input,options)=>{
  if(new URL(String(input)).hostname!=='127.0.0.1')throw Error('External requests disabled in distribution feedback test');
  return originalFetch(input,options);
};
const previousEnvironment=Object.fromEntries(['FLOW_ROLE','FLOW_EXECUTOR_ONLY'].map(key=>[key,process.env[key]]));
process.env.FLOW_ROLE='test';process.env.FLOW_EXECUTOR_ONLY='false';
const app=express();app.use(express.json());const requireAuth=(_req,_res,next)=>next();
montarMiVoz(app,{dataDirectory:directory,requireAuth,openaiTextModel:'fixture',openaiChat:async body=>{
  modelCalls++;
  const input=JSON.parse(body.messages.find(message=>message.role==='user').content);
  const stored=JSON.parse(await fs.readFile(path.join(directory,'distribucion.json'),'utf8'));
  assert.ok(stored.piezas.some(piece=>piece.versiones.some(version=>version.texto.includes(input.corregido_por_roberto.slice(0,40)))),'The edited version must persist before model analysis');
  if(mode==='error')throw Error('Injected model failure');
  if(mode==='malformed')return {text:'not JSON'};
  if(input.corregido_por_roberto.includes('CASO_A')){startModel();await gate;}
  return {text:JSON.stringify({lecciones:mode==='zero'?[]:[lesson]})};
}});
montarDistribucion(app,{dataDirectory:directory,requireAuth,readPublicationPosts:async()=>[],readPublicationTargets:async()=>[{id:'blog',name:'Blog'}],requestAeternalBlogArticles:async()=>({articles:[]}),leerVisibilidad:async()=>({}),adaptar:async()=>({blog:original})});
const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
async function call(route,method='GET',body){const response=await fetch(base+route,{method,headers:{'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:response.status,data:await response.json()};}
const state=async()=>JSON.parse(await fs.readFile(path.join(directory,'distribucion.json'),'utf8'));
try{
  const lineage={opportunityId:'radar-fixture',sourcePiece:{id:'referencia',title:'Material aportado'},sourceVersion:'v0',sourceUrl:'https://example.test/noticia',contextUrl:'https://example.test/hilo'};
  const prepared=await call('/api/distribucion/preparar','POST',{tipo:'texto',titulo:'Datos y procesos',contenido:original,canales:['blog'],...lineage});
  assert.equal(prepared.status,200);const piece=prepared.data.pieza,version=piece.versiones[0],route=`/api/distribucion/piezas/${piece.id}/blog`;
  const first=await call(route,'PATCH',{texto:edited,originalTexto:'No aceptar una base enviada por el cliente'});
  assert.equal(first.status,200);assert.equal(first.data.ok,true);assert.equal(first.data.feedback.status,'learned');assert.equal(first.data.feedback.lessonCount,1);assert.equal(first.data.feedbackPersisted,true);assert.equal(first.data.version.originalTexto,original);assert.equal(first.data.version.feedbackTexto,edited);
  const voice=(await call('/api/mivoz')).data,record=voice.correcciones.find(item=>item.id===first.data.feedback.correctionId);
  assert.equal(record.before,original);assert.equal(record.after,edited);assert.equal(record.context.originalTextoSource,'generated');assert.equal(record.context.opportunityId,lineage.opportunityId);assert.equal(record.context.sourcePieceId,piece.id);assert.equal(record.context.sourceVersionId,version.id);assert.deepEqual(record.context.sourcePiece,lineage.sourcePiece);
  const beforeRetry=modelCalls;
  const duplicate=await call(route,'PATCH',{texto:edited});assert.equal(duplicate.data.feedback.correctionId,first.data.feedback.correctionId);assert.equal(modelCalls,beforeRetry);assert.equal((await call('/api/mivoz')).data.lecciones.length,1);

  mode='error';const secondText=edited+'\n\nLa comparación incluye los errores que se revisaron.';
  const failed=await call(route,'PATCH',{texto:secondText});assert.equal(failed.status,200);assert.equal(failed.data.ok,true);assert.equal(failed.data.textSaved,true);assert.equal(failed.data.feedback.status,'failed');assert.equal(failed.data.feedback.stored,true);assert.equal((await state()).piezas[0].versiones[0].texto,secondText);
  mode='learn';lesson='Conserva las limitaciones cuando expliques una demostración.';
  const retried=await call(route,'PATCH',{texto:secondText});assert.equal(retried.data.feedback.status,'learned');assert.equal(retried.data.feedback.correctionId,failed.data.feedback.correctionId);assert.equal(retried.data.version.originalTexto,original);

  mode='zero';const zero=await call(route,'PATCH',{texto:edited+'\n\nSe ha corregido una cifra del ejemplo.'});assert.equal(zero.data.feedback.status,'no_lessons');assert.equal(zero.data.feedback.lessonCount,0);
  mode='malformed';const malformed=await call(route,'PATCH',{texto:edited+'\n\nSe ha revisado otra versión del documento.'});assert.equal(malformed.status,200);assert.equal(malformed.data.feedback.status,'failed');assert.equal(malformed.data.feedback.lessonCount,0);

  mode='learn';lesson='No sustituyas evidencia concreta por afirmaciones generales.';
  const rename=storage.rename;let writes=0;
  storage.rename=async(from,to)=>{if(String(to).endsWith('/distribucion.json')&&++writes===2)throw Object.assign(Error('Annotation storage failure'),{code:'EIO'});return rename(from,to);};
  const annotationText=edited+'\n\nLa evidencia se conserva aunque falle la anotación.';
  try{
    const annotationFailed=await call(route,'PATCH',{texto:annotationText});assert.equal(annotationFailed.status,200);assert.equal(annotationFailed.data.feedback.status,'learned');assert.equal(annotationFailed.data.feedbackPersisted,false);assert.equal((await state()).piezas[0].versiones[0].texto,annotationText);
    const count=modelCalls;
    const annotationRetry=await call(route,'PATCH',{texto:annotationText});assert.equal(annotationRetry.data.feedbackPersisted,true);assert.equal(modelCalls,count);assert.equal(annotationRetry.data.feedback.correctionId,annotationFailed.data.feedback.correctionId);
  }finally{storage.rename=rename;}

  lesson='Usa un ejemplo distinto para cada afirmación nueva.';
  const textA=edited+'\n\nCASO_A: esta revisión tarda en analizarse.',textB=edited+'\n\nCASO_B: esta revisión se guarda mientras tanto.';
  const pendingA=call(route,'PATCH',{texto:textA});await started;
  const finishedB=await call(route,'PATCH',{texto:textB});assert.equal(finishedB.data.feedbackMatchesCurrent,true);
  releaseModel();const finishedA=await pendingA;assert.equal(finishedA.data.feedbackMatchesCurrent,false);
  const finalVersion=(await state()).piezas[0].versiones[0];assert.equal(finalVersion.texto,textB);assert.equal(finalVersion.feedback.correctionId,finishedB.data.feedback.correctionId);assert.equal(finalVersion.originalTexto,original);

  const legacy={id:'legacy',titulo:'Versión anterior',versiones:[{targetId:'blog',texto:original}]};
  const current=await state();current.piezas.push(legacy);await fs.writeFile(path.join(directory,'distribucion.json'),JSON.stringify(current));
  mode='zero';const legacyEdit=await call('/api/distribucion/piezas/legacy/blog','PATCH',{texto:edited});assert.equal(legacyEdit.data.version.originalTexto,original);assert.equal(legacyEdit.data.version.originalTextoSource,'legacy_version');
  const legacyRecord=(await call('/api/mivoz')).data.correcciones.find(item=>item.id===legacyEdit.data.feedback.correctionId);assert.equal(legacyRecord.context.originalTextoSource,'legacy_version');
  console.log('PASS: distribution edits persist before analysis, keep generated/legacy baselines and Radar provenance, preserve truthful failed/empty receipts, deduplicate retries, recover annotation-write failure, and prevent a late analysis from overwriting a newer edit. Real HTTP/Mi voz/local files; model injected, no external actions or PostgreSQL.');
}finally{
  releaseModel();globalThis.fetch=originalFetch;
  for(const [key,value]of Object.entries(previousEnvironment)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
  await new Promise(resolve=>server.close(resolve));await fs.rm(directory,{recursive:true,force:true});
}
