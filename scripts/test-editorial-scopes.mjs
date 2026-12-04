import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {montarVisibilidad,generarPlanSemanal,proponerEspecial,escribirBorrador} from '../visibilidad.mjs';
import {montarNewsletter,escribirNumero} from '../newsletter.mjs';

const directory=await fs.mkdtemp(path.join(os.tmpdir(),'flow-editorial-scopes-'));
const originalFetch=globalThis.fetch,previous={role:process.env.FLOW_ROLE,executor:process.env.FLOW_EXECUTOR_ONLY,timers:process.env.FLOW_SIN_TEMPORIZADORES};
process.env.FLOW_ROLE='legacy-local';process.env.FLOW_EXECUTOR_ONLY='false';process.env.FLOW_SIN_TEMPORIZADORES='1';
const calls=[];let mode='mixed',server;
const draft={titulo:'Una prueba acotada',descripcion:'Material de prueba controlado.',cuerpo:'Primera idea con un hecho aportado.\n\nSegundo párrafo.'};
const post=()=>({texto:'Texto público revisable.',dia:'Lunes',visual:'Material pendiente.'});
const chat=async body=>{
 calls.push(body);
 if(mode==='mixed'){
  assert.equal(body.editorialScope,'publication');assert.equal(body.editorialTarget,'varios destinos');assert(body.messages[0].content.includes('newsletter.contenido debe conservar una lectura útil completa'));
  return {text:JSON.stringify({tema:'Tema controlado',publicaciones:[post(),post(),post()],newsletter:{asunto:'Desarrollo',contenido:'Explicación completa con pasos y contexto.'}})};
 }
 if(mode==='newsletter-only'){
  assert.equal(body.editorialScope,'newsletter');assert.equal(body.editorialTarget,'newsletter');
  return {text:JSON.stringify({tema:'Tema controlado',publicaciones:[],newsletter:{asunto:'Desarrollo',contenido:'Lectura completa sin otra invitación a suscribirse.'}})};
 }
 if(mode==='mixed-fallback'){
  if(body.editorialScope==='publication')return {text:JSON.stringify({tema:'Tema controlado',publicaciones:[post(),post(),post()],newsletter:{asunto:'Desarrollo',contenido:''}})};
  assert.equal(body.editorialScope,'newsletter');assert.equal(body.editorialTarget,'newsletter');
  return {text:JSON.stringify({asunto:'Desarrollo completado',contenido:'Desarrollo completo del correo, sin reducirlo a un avance.'})};
 }
 if(mode==='special'){
  assert.equal(body.editorialScope,'publication');assert.equal(body.editorialTarget,'varios destinos');
  return {text:JSON.stringify({titulo:'Especial pendiente de preparar',indice:['Contenido por preparar'],promocion:[{texto:'Publicación condicionada a preparar el especial.'}]})};
 }
 if(mode==='blog'){assert.equal(body.editorialScope,'publication');assert.equal(body.editorialTarget,'blog');return {text:JSON.stringify(draft)};}
 if(mode==='adapt'){
  assert.equal(body.editorialScope,'publication');assert.equal(body.editorialTarget,'varios destinos');
  return {text:JSON.stringify({linkedin:'Un texto para revisar.',pinterest:'Un pin para revisar.'})};
 }
 if(mode==='recommend'){
  assert.equal(body.editorialScope,undefined,'An editorial destination analysis is not a public draft');
  return {text:JSON.stringify({recomendaciones:[{canal:'linkedin',prioridad:'opcional',motivo:'Revisar el encaje.'}]})};
 }
 if(mode==='number'){
  assert.equal(body.editorialScope,'newsletter');assert.equal(body.editorialTarget,'newsletter');
  return {text:JSON.stringify({asunto:'Una carta controlada',preencabezado:'Desarrollo revisable',cuerpo:'Una lectura desarrollada.\n\nCon detalles y límites.',bloques:[{tipo:'texto',texto:'Una lectura desarrollada.\n\nCon detalles y límites.'}]})};
 }
 throw Error('Unexpected mocked model scope');
};
try{
 const app=express();app.use(express.json());const deps={dataDirectory:directory,requireAuth:(_req,_res,next)=>next(),openaiTextModel:'fixture',openaiChat:chat,requestAeternalBlogArticles:async()=>({articles:[]}),readPublicationPosts:async()=>[],readPublicationTargets:async()=>[],searchConsoleOAuthConfig:()=>({})};
 montarVisibilidad(app,deps);montarNewsletter(app,deps);
 server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});const base=`http://127.0.0.1:${server.address().port}`;
 globalThis.fetch=(url,options)=>{if(!String(url).startsWith(base+'/api/visibilidad/'))throw Error('External/model HTTP and all output routes blocked in editorial scope tests');return originalFetch(url,options);};
 assert.equal((await generarPlanSemanal()).publicaciones.length,3);
 mode='newsletter-only';assert.equal((await generarPlanSemanal({soloNewsletter:true})).publicaciones.length,0);
 mode='mixed-fallback';const beforeFallback=calls.length;assert.equal((await generarPlanSemanal()).newsletter.asunto,'Desarrollo completado');assert.equal(calls.length-beforeFallback,2);
 mode='special';assert.equal((await proponerEspecial()).promocion.length,1);
 mode='blog';const created=await escribirBorrador({titulo:draft.titulo});assert.equal(created.cuerpo,draft.cuerpo);
 mode='adapt';const adapted=await fetch(base+`/api/visibilidad/borradores/${created.id}/versiones`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({canales:['linkedin','pinterest']})});assert.equal(adapted.status,200);assert.equal((await adapted.json()).versiones.linkedin,'Un texto para revisar.');
 mode='recommend';const recommended=await fetch(base+`/api/visibilidad/borradores/${created.id}/recomendaciones`,{method:'POST',headers:{'content-type':'application/json'},body:'{}'});assert.equal(recommended.status,200);assert.equal((await recommended.json()).recomendaciones[0].canal,'linkedin');
 mode='number';const number=await escribirNumero({notas:'Notas controladas.',persistir:false});assert.equal(number.estado,'borrador');assert(number.cuerpo.includes('Con detalles y límites.'));assert.equal(calls.length,9);
 await assert.rejects(fs.access(path.join(directory,'newsletter.json')),'The preparation-only newsletter case must not send or persist a number');
 console.log('PASS: public drafts/adaptations have publication scope, newsletter and mixed-plan fallback retain full-development scope, destination analysis remains unscoped, original JSON contracts survive. Local handlers/files and a model stub only; no external request, output authorization, publication or email.');
}finally{
 globalThis.fetch=originalFetch;if(server)await new Promise(resolve=>server.close(resolve));await fs.rm(directory,{recursive:true,force:true});
 for(const [key,value] of [['FLOW_ROLE',previous.role],['FLOW_EXECUTOR_ONLY',previous.executor],['FLOW_SIN_TEMPORIZADORES',previous.timers]])if(value===undefined)delete process.env[key];else process.env[key]=value;
}
