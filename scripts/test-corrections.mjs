import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import express from 'express';
import {createCorrectionService,correctionIdentity,MAX_CORRECTIONS} from '../brain/corrections.mjs';
import {montarMiVoz,registrarCorreccion,aprenderDeCorreccion,instruccionVoz,leerVoz} from '../mivoz.mjs';
import {editorialFeedbackComparison} from '../brain/editorial-feedback.mjs';
import {NEWSLETTER_BODY_INVITATION,NEWSLETTER_FOOTER,LINKEDIN_NEWSLETTER_FOOTER,NEWSLETTER_SIGNUP_URL} from '../publication-content.mjs';
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'flow-corrections-'));
const savedRole=process.env.FLOW_ROLE,savedExecutor=process.env.FLOW_EXECUTOR_ONLY;process.env.FLOW_ROLE='legacy';process.env.FLOW_EXECUTOR_ONLY='false';
const file=path.join(dir,'service.json');
await fs.writeFile(file,JSON.stringify({reglas:'Regla existente',ejemplos:[],lecciones:[],correcciones:[]}));
const read=async()=>JSON.parse(await fs.readFile(file,'utf8'));
let writeQueue=Promise.resolve();
const update=fn=>{const op=writeQueue.then(async()=>{const v=await read();const next=await fn(v);await fs.writeFile(file,JSON.stringify(next));return next;});writeQueue=op.catch(()=>{});return op;};
let calls=0,mode='learn';
const service=createCorrectionService({read,update,extract:async input=>{calls++;const saved=await read();assert.equal(saved.correcciones[0].before,input.antes);assert.equal(saved.correcciones[0].after,input.despues);assert.equal(saved.correcciones[0].status,'processing','Evidence persists before inference');if(mode==='fail')throw Error('Model offline');if(mode==='empty')return [];if(mode==='malformed')return {lecciones:['Wrong envelope']};return ['No inventes beneficios medidos ni resultados que no constan.'];}});
const change={antes:'Una herramienta revolucionaria que multiplica la productividad y garantiza resultados sin mostrar una sola medida real.',despues:'Esta herramienta permite revisar un proceso concreto. Cuenta lo que se ha comprobado y evita atribuir mejoras no medidas.',donde:'Verificación · editor',context:{channel:'linkedin',project:'fixture'}};
try{
 const learned=await service(change);assert.equal(learned.status,'learned');assert.equal(learned.ok,true);assert.equal(learned.stored,true);assert.equal(learned.lessonCount,1);assert.equal(learned.lessons[0].correctionId,learned.correctionId);assert.equal(learned.lessons[0].before,change.antes);
 const duplicate=await service({...change,context:{project:'fixture',channel:'linkedin'},id:'different-client-id'});assert.equal(duplicate.correctionId,learned.correctionId);assert.equal(duplicate.duplicate,true);assert.equal(calls,1);
 const unchanged=await service({antes:'Mismo texto.',despues:'Mismo texto.',donde:'unchanged'});assert.equal(unchanged.status,'unchanged');assert.equal(unchanged.lessonCount,0);assert.equal(calls,1);
 const minor=await service({antes:'Una frase con errata.',despues:'Una frase sin errata.',donde:'minor'});assert.equal(minor.status,'no_lessons');assert.match(minor.reason,/menor/);assert.equal(calls,1);
 const missing=await service({antes:'',despues:'Sin original'});assert.equal(missing.ok,false);assert.equal(missing.stored,false);assert.equal(calls,1);
 mode='fail';const failedInput={...change,donde:'failure'};const failed=await service(failedInput);assert.equal(failed.ok,false);assert.equal(failed.stored,true);assert.equal(failed.status,'failed');assert.equal(failed.lessonCount,0);assert.equal((await read()).correcciones.find(c=>c.id===failed.correctionId).status,'failed');
 mode='learn';const retry=await service(failedInput);assert.equal(retry.correctionId,failed.correctionId);assert.equal(retry.status,'no_lessons','Existing identical lesson is not duplicated on retry');assert.equal((await read()).lecciones.length,1);assert.equal((await read()).correcciones.find(c=>c.id===failed.correctionId).attempts,2);
 mode='empty';const empty=await service({...change,donde:'content-only'});assert.equal(empty.status,'no_lessons');assert.match(empty.reason,/regla de estilo/);
 mode='malformed';const malformed=await service({...change,donde:'malformed'});assert.equal(malformed.status,'failed');assert.equal(malformed.ok,false);assert.equal(malformed.lessonCount,0);
 mode='learn';const concurrent=await Promise.all([service({...change,donde:'simultaneous'}),service({...change,donde:'simultaneous'})]);assert.equal(concurrent.filter(r=>r.duplicate).length,1);assert.equal((await read()).lecciones.length,1);
 const recoveredInput={...change,donde:'Edición histórica observada'};
 await update(v=>{v.correcciones.unshift({id:'recovered-fixture',fingerprint:correctionIdentity(recoveredInput),before:recoveredInput.antes,after:recoveredInput.despues,where:recoveredInput.donde,context:recoveredInput.context,status:'recovered',lessonIds:[],lessons:[],attempts:0,sourceEditedAt:'2026-12-03T14:16:00Z',importedAt:'2026-12-04T10:00:00Z',reason:'Edición observada, sin recibo histórico de análisis.'});return v;});
 const beforeRecovered=await read(),callsBeforeRecovered=calls,recovered=await service(recoveredInput);
 assert.equal(recovered.status,'recovered');assert.equal(recovered.ok,true);assert.equal(recovered.stored,true);assert.equal(recovered.retryable,false);assert.equal(recovered.duplicate,true);assert.equal(recovered.lessonCount,0);assert.match(recovered.message,/histórica recuperada/);assert.match(recovered.message,/No acredita análisis ni aprendizaje/);assert.doesNotMatch(recovered.message,/falló|reintentarlo/);assert.equal(calls,callsBeforeRecovered,'Recovered historical evidence never triggers new analysis on duplicate lookup');assert.deepEqual(await read(),beforeRecovered,'Recovered provenance and existing lessons remain unchanged');
 // The record collection is bounded; older evidence is never used to invent new records.
 await update(v=>{v.correcciones=Array.from({length:MAX_CORRECTIONS},(_,i)=>({id:'old-'+i,fingerprint:'old-'+i,status:'unchanged'}));return v;});
 await service({antes:'igual',despues:'igual',donde:'bounded'});assert.equal((await read()).correcciones.length,MAX_CORRECTIONS);
 // Automatic closing text is retained as evidence, but is not a human edit
 // from which the publication editor may infer a preference.
 let templateVoice={reglas:'',ejemplos:[],lecciones:[],correcciones:[]};const extracted=[];
 const templateService=createCorrectionService({read:async()=>structuredClone(templateVoice),update:async fn=>{templateVoice=await fn(structuredClone(templateVoice));return structuredClone(templateVoice);},extract:async value=>{extracted.push(value);return ['Explicar los hechos comprobados sin prometer resultados medidos.'];}});
 const context={origen:'editor-publicacion',targetId:'linkedin'},withTemplate=body=>body+'\n\n'+NEWSLETTER_BODY_INVITATION+'\n\n'+NEWSLETTER_FOOTER;
 const onlyTemplate=await templateService({antes:change.antes,despues:withTemplate(change.antes),donde:'Plantilla automática',context});
 assert.equal(onlyTemplate.status,'no_lessons');assert.equal(extracted.length,0);assert.match(onlyTemplate.reason,/plantilla automática/);
 const templateRecord=templateVoice.correcciones.find(c=>c.id===onlyTemplate.correctionId);assert.equal(templateRecord.before,change.antes);assert.equal(templateRecord.after,withTemplate(change.antes));assert.deepEqual(templateRecord.context,context);assert.equal(templateRecord.comparisonMetadata.after.newsletterBodyInvitation,1);assert.equal(templateRecord.comparisonMetadata.after.newsletterFooter,1);assert.deepEqual(onlyTemplate.comparisonMetadata,templateRecord.comparisonMetadata);
 const sameTemplate=await templateService({antes:withTemplate(change.antes),despues:withTemplate(change.antes),donde:'Sin cambios con plantilla',context});assert.equal(sameTemplate.status,'unchanged');assert.equal(extracted.length,0);
 const flexible=NEWSLETTER_BODY_INVITATION.replace(/ /g,'\t')+'\r\n\r\n'+NEWSLETTER_FOOTER.replace(/\s+/g,'  ');
 const onlyWhitespace=await templateService({antes:change.antes,despues:change.antes+'\n\n'+flexible,donde:'Plantilla con espacios variables',context});assert.equal(onlyWhitespace.status,'no_lessons');assert.equal(extracted.length,0);
 const legacyTemplate=await templateService({antes:change.antes+'\n\n—\n\n'+LINKEDIN_NEWSLETTER_FOOTER,despues:withTemplate(change.antes),donde:'Sustituir cierre legado',context});assert.equal(legacyTemplate.status,'no_lessons');assert.match(legacyTemplate.reason,/automátic/);assert.equal(extracted.length,0);
 const noBaseline=await templateService({antes:NEWSLETTER_FOOTER,despues:withTemplate(change.despues),donde:'Sin cuerpo anterior',context});assert.equal(noBaseline.status,'no_lessons');assert.match(noBaseline.reason,/falta una versión de contenido propio/);assert.equal(extracted.length,0);
 const realWithTemplate=await templateService({antes:change.antes,despues:withTemplate(change.despues),donde:'Corrección y cierre',context});assert.equal(realWithTemplate.status,'learned');assert.equal(extracted.length,1);assert.equal(extracted[0].antes,change.antes);assert.equal(extracted[0].despues,change.despues);assert.equal(extracted[0].context.analysisCoverage.mode,'exact-newsletter-phrases-excluded');assert.match(extracted[0].context.analysisCoverage.detail,/No atribuyas estas frases automáticas/);
 const realRecord=templateVoice.correcciones.find(c=>c.id===realWithTemplate.correctionId);assert.equal(realRecord.after,withTemplate(change.despues));assert.equal(realWithTemplate.lessons[0].after,withTemplate(change.despues));assert.deepEqual(realRecord.context,context);
 const customized=change.despues+'\n\nSuscríbete a la newsletter\nAquí comparo mis decisiones concretas, con dudas y con ejemplos que todavía estoy comprobando.\n'+NEWSLETTER_SIGNUP_URL;
 assert.deepEqual(editorialFeedbackComparison({before:change.antes,after:customized,context}),{before:change.antes,after:customized,metadata:null});
 await templateService({antes:change.antes,despues:customized,donde:'Llamada personalizada',context});assert.equal(extracted.length,2);assert.equal(extracted[1].despues,customized);
 const alteredUrl=NEWSLETTER_FOOTER+'?source=personal';assert.equal(editorialFeedbackComparison({before:change.antes,after:alteredUrl,context}).metadata,null,'A changed CTA/URL must not be erased by matching just a prefix');
 await templateService({antes:change.antes,despues:withTemplate(change.despues),donde:'Edición dentro de Newsletter',context:{origen:'newsletter'}});assert.equal(extracted.length,3);assert.equal(extracted[2].despues,withTemplate(change.despues));assert.equal(extracted[2].context.analysisCoverage,undefined);
 // Exercise the real Mi voz prompt builder and extractor, including changes after character 6000.
 const actualDir=path.join(dir,'actual');await fs.mkdir(actualDir);let actualMode='learn',modelPrompt='';
 montarMiVoz(express(),{dataDirectory:actualDir,requireAuth:(_req,_res,next)=>next(),openaiTextModel:'fixture',openaiChat:async body=>{
  const stored=JSON.parse(await fs.readFile(path.join(actualDir,'mi-voz.json'),'utf8'));assert.equal(stored.correcciones[0].status,'processing');modelPrompt=body.messages[1].content;
  if(actualMode==='malformed')return {text:'not JSON'};if(actualMode==='fail')throw Error('Provider failed');return {text:JSON.stringify({lecciones:['No inventes resultados medidos ni beneficios sin evidencia.']})};
 }});
 const prefix='Contexto que se conserva. '.repeat(280),original=prefix+'Esta aplicación promete multiplicar los beneficios y garantiza cualquier éxito sin mostrar datos.';
 const corrected=prefix+'Esta aplicación permite revisar campos. No inventes resultados medidos: explica solo los datos que se han comprobado.';
 const actual=await registrarCorreccion({antes:original,despues:corrected,donde:'Verificación larga',context:{channel:'linkedin'}});
 assert.equal(actual.status,'learned');assert(modelPrompt.includes('No inventes resultados medidos'));assert(JSON.parse(modelPrompt).inicioCambio>6000);assert(JSON.parse(modelPrompt).limitacion);
 const instruction=await instruccionVoz({maxEjemplos:0});assert(instruction.includes(actual.lessons[0].texto));assert(instruction.includes(actual.lessons[0].id));assert(instruction.includes(actual.correctionId));assert(instruction.includes('No inventes resultados medidos'));
 const actualFiltered=await registrarCorreccion({antes:change.antes,despues:withTemplate(change.despues),donde:'Editor con plantilla automática',context});assert.equal(actualFiltered.ok,true);const filteredPrompt=JSON.parse(modelPrompt);assert(!filteredPrompt.version_anterior.includes(NEWSLETTER_FOOTER));assert(!filteredPrompt.corregido_por_roberto.includes(NEWSLETTER_BODY_INVITATION));assert.equal(filteredPrompt.context.analysisCoverage.mode,'exact-newsletter-phrases-excluded');assert.equal((await leerVoz()).correcciones.find(c=>c.id===actualFiltered.correctionId).after,withTemplate(change.despues));
 actualMode='malformed';const bad=await registrarCorreccion({...change,donde:'Malformed actual'});assert.equal(bad.status,'failed');assert.equal(bad.ok,false);assert((await leerVoz()).correcciones.some(c=>c.id===bad.correctionId&&c.status==='failed'));
 actualMode='fail';await assert.rejects(aprenderDeCorreccion({...change,donde:'Legacy failure'}),error=>error.receipt?.status==='failed'&&error.receipt?.stored===true);
 console.log('PASS: correction evidence precedes extraction, truthful statuses/retries/idempotency, bounded history, and learned provenance reaches the real subsequent voice-instruction builder.');
}finally{if(savedRole===undefined)delete process.env.FLOW_ROLE;else process.env.FLOW_ROLE=savedRole;if(savedExecutor===undefined)delete process.env.FLOW_EXECUTOR_ONLY;else process.env.FLOW_EXECUTOR_ONLY=savedExecutor;await fs.rm(dir,{recursive:true,force:true});}
