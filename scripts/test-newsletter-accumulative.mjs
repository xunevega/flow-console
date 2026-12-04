// Real local HTTP + newsletter.json persistence. Weekly/model/Brevo boundaries
// are controlled fixtures; no model credits, email or other external requests.
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {montarNewsletter} from '../newsletter.mjs';
import {weeklySourceBlocks,assembleWeeklyNumber,updateWeeklySources,newsletterHash} from '../newsletter-assembly.mjs';
import {createNewsletterWeeklyService} from '../brain/newsletter-weekly.mjs';
import {LINKEDIN_NEWSLETTER_FOOTER} from '../publication-content.mjs';

const directory=await fs.mkdtemp(path.join(os.tmpdir(),'flow-newsletter-weekly-'));
const file=path.join(directory,'newsletter.json');
const originalFetch=globalThis.fetch,previousKey=process.env.BREVO_API_KEY;
const source=(id,text='Texto publicado íntegro de '+id)=>({id,postIds:['post-'+id],channel:'linkedin',title:'Título '+id,text,imageUrl:id==='a'?'https://images.example/a.png':'',videoUrl:'',publishedAt:'2026-12-03T11:00:00.000Z',provenance:{sourcePieceId:'piece-'+id},deliveries:[{postId:'post-'+id,channel:'linkedin',publicUrl:'https://public.example/'+id,publishedAt:'2026-12-03T11:00:00.000Z'}]});
const ordered=assembleWeeklyNumber(null,{id:'ordered',revision:1,sources:[{...source('old'),publishedAt:'2025-01-01T10:00:00Z'},{...source('unknown'),publishedAt:null},{...source('new'),publishedAt:'2026-12-03T10:00:00Z'}]});
assert.deepEqual(ordered.bloques.filter(b=>b.tipo==='titulo').map(b=>b.titulo),['Título new','Título old','Título unknown']);
let weekly={edition:{id:'edition-a',revision:1,sources:[source('a')]},coverage:{partial:false,notes:[]}},modelCalls=0,weeklyError=false,modelGate=null,sendGate=null;
const events=[],transport=[],blocked=[],modelInputs=[];let failFeedback=false,providerError=false,modelError=false,statsMode='default';
const app=express();app.use(express.json({limit:'1mb'}));
montarNewsletter(app,{
 dataDirectory:directory,requireAuth:(_req,_res,next)=>next(),
 weekly:{sync:async()=>{if(weeklyError)throw new Error('Cerebro temporalmente inaccesible');return structuredClone(weekly);},load:async()=>structuredClone(weekly)},
 redactarNumero:async body=>{modelCalls++;modelInputs.push(body);if(modelError)throw new Error('Créditos simulados agotados');assert.ok(body.currentDraft?.cuerpo||body.notas);if(modelGate)await modelGate;return {id:'model-'+modelCalls,asunto:'Propuesta del autor',preencabezado:'Adelanto real',cuerpo:'Desarrollo propuesto desde el borrador.\n\n'+body.currentDraft.cuerpo,bloques:[{id:'proposal-body',tipo:'texto',texto:'Desarrollo propuesto desde el borrador.\n\n'+body.currentDraft.cuerpo}],original:'Desarrollo propuesto desde el borrador.',estado:'borrador',creado:new Date().toISOString(),actualizado:new Date().toISOString()};},
 feedback:async event=>{events.push(event);if(failFeedback)throw new Error('Fallo al registrar el feedback');return {ok:true,status:'queued',stored:true};},
});
const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
const origin='http://127.0.0.1:'+server.address().port;
globalThis.fetch=async(input,init={})=>{
 const url=new URL(String(input));
 if(url.origin===origin)return originalFetch(input,init);
 if(url.hostname!=='api.brevo.com'){blocked.push(url.href);throw new Error('Blocked external request: '+url.href);}
 transport.push({url:url.href,method:init.method,body:init.body?JSON.parse(init.body):null});
 if(url.pathname.startsWith('/v3/contacts/lists/'))return Response.json(statsMode==='missing'?{}:statsMode==='zero'?{uniqueSubscribers:0}:{uniqueSubscribers:12});
 if(url.pathname==='/v3/emailCampaigns'&&init.method==='GET')return Response.json({campaigns:[{subject:'Métricas no disponibles',statistics:{globalStats:{}}},{subject:'Cero medido',statistics:{globalStats:{delivered:0,uniqueViews:0,uniqueClicks:0,unsubscriptions:0}}}]});
 if(providerError&&url.pathname.endsWith('/sendNow'))throw new Error('Timeout simulado después de intentar entregar');
 if(url.pathname.endsWith('/sendNow')){
   const stored=JSON.parse(await fs.readFile(file,'utf8'));assert.equal(stored.numeros.find(n=>n.envioEnCurso)?.envioEnCurso.prueba,false);
   if(sendGate)await sendGate;
 }
 return Response.json(url.pathname==='/v3/contacts/lists'?{lists:[{id:7,name:'Newsletter Æternal Flow'}]}:url.pathname.startsWith('/v3/contacts/lists/')?{uniqueSubscribers:12}:url.pathname==='/v3/emailCampaigns'&&init.method==='POST'?{id:42}:{});
};
const request=async(route,method='GET',body)=>{
 const r=await fetch(origin+route,{method,headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:r.status,value:await r.json()};
};
const guard=n=>({baseHash:n.contentHash,version:n.autoWeekly.version});
const get=async()=>{const r=await request('/api/newsletter');assert.equal(r.status,200);return r.value;};
const current=async id=>(await get()).numeros.find(n=>n.id===id);
const add=(id,text)=>{weekly.edition.sources.push(source(id,text));weekly.edition.revision++;};
try {
 delete process.env.BREVO_API_KEY;
 const exact=weeklySourceBlocks(source('fidelity','Título fidelity\n\nPárrafo real.\n\n'+LINKEDIN_NEWSLETTER_FOOTER));
 assert.equal(exact.filter(b=>b.titulo==='Título fidelity').length,1);assert.equal(exact.some(b=>b.texto?.includes('Apúntate aquí')),false);assert.equal(exact.some(b=>b.texto?.includes('Párrafo real.')),true);
 const shortened=weeklySourceBlocks({...source('short'),'title':'Inicio',text:'Inicio más largo que el título.\n\nTexto íntegro.'});assert.equal(shortened.some(b=>b.texto?.includes('Inicio más largo que el título.')),true);
 let revisions=assembleWeeklyNumber(null,{id:'three-revisions',revision:1,sources:[{...source('versioned'),sourceVersion:'v1'}]});
 for(const sourceVersion of ['v2','v3']){revisions=assembleWeeklyNumber(revisions,{id:'three-revisions',revision:2,sources:[{...source('versioned','Texto real de '+sourceVersion),sourceVersion}]});updateWeeklySources(revisions,{sourceIds:['versioned'],action:'insert',baseHash:newsletterHash(revisions),version:revisions.autoWeekly.version});}
 assert.equal(new Set(revisions.bloques.map(b=>b.id)).size,revisions.bloques.length);
 const capped=assembleWeeklyNumber(null,{id:'cap-blocks',revision:1,sources:Array.from({length:30},(_,i)=>source('limit-'+i))});assert.equal(capped.bloques.length,78);assert.match(capped.autoWeekly.sourceLedger['limit-26'].pendingReason,/80 bloques/);
 // A single deterministic draft, exact supplied media/link/text; repeated GETs
 // never invoke a model or create duplicate operating copies.
 let data=await get(),n=data.numeros[0];const id=n.id;
 assert.equal(modelCalls,0);assert.equal(n.autoWeekly.editionId,'edition-a');assert.equal(n.autoWeekly.version,1);
 assert.equal(n.cuerpo.includes('Texto publicado íntegro de a'),true);
 assert.equal(n.bloques.find(b=>b.tipo==='imagen').url,'https://images.example/a.png');
 assert.equal(n.bloques.find(b=>b.tipo==='boton').url,'https://public.example/a');
 const first=structuredClone(n);
 weekly.edition.sources[0].collectedAt='2026-12-03T11:01:00Z';weekly.edition.sources[0].deliveries[0].updatedAt='2026-12-03T11:01:00Z';weekly.edition.revision++;
 n=await current(id);assert.equal(n.autoWeekly.pendingSourceIds.length,0);assert.equal(n.contentHash,first.contentHash);assert.equal(n.autoWeekly.version,first.autoWeekly.version);assert.equal(n.actualizado,first.actualizado);
 for(let i=0;i<3;i++){data=await get();assert.equal(data.numeros.length,1);assert.equal(data.numeros[0].actualizado,first.actualizado);assert.equal(data.numeros[0].autoWeekly.version,1);}
 add('b');n=(await request('/api/newsletter/semanal/sync','POST',{})).value.number;
 assert.equal(n.cuerpo.includes('Texto publicado íntegro de b'),true);assert.equal(n.autoWeekly.pendingSourceIds.length,0);
 const stale=await request('/api/newsletter/numeros/'+id,'PATCH',{...guard(first),asunto:'No debe sobrescribir'});
 assert.equal(stale.status,409);assert.equal(stale.value.number.contentHash,n.contentHash);
 // Editing keeps the user's work; later new and changed evidence are pending.
 let edit=await request('/api/newsletter/numeros/'+id,'PATCH',{...guard(n),asunto:'Mi asunto revisado'});assert.equal(edit.status,200);n=edit.value;
 const authoredHash=n.contentHash;add('c');n=await current(id);assert.equal(n.contentHash,authoredHash);assert.equal(n.asunto,'Mi asunto revisado');assert.deepEqual(n.autoWeekly.pendingSourceIds,['c']);
 weekly.edition.sources[0].text='Texto publicado a actualizado';weekly.edition.revision++;
 n=await current(id);assert.equal(n.cuerpo.includes('Texto publicado a actualizado'),false);assert.equal(n.autoWeekly.sourceLedger.a.state,'pending');
 assert.equal(n.autoWeekly.sourceLedger.a.source.text,'Texto publicado a actualizado');
 assert.equal(n.autoWeekly.sourceLedger.a.insertedSource.text,'Texto publicado íntegro de a');
 let r=await request('/api/newsletter/numeros/'+id+'/fuentes','POST',{...guard(first),sourceIds:['c'],action:'insert'});assert.equal(r.status,409);
 r=await request('/api/newsletter/numeros/'+id+'/fuentes','POST',{...guard(n),sourceIds:['c'],action:'insert'});assert.equal(r.status,200);n=r.value.number;
 assert.equal(n.cuerpo.includes('Texto publicado íntegro de c'),true);
 r=await request('/api/newsletter/numeros/'+id+'/fuentes','POST',{...guard(n),sourceIds:['a'],action:'exclude'});n=r.value.number;
 assert.equal(n.autoWeekly.excludedSourceIds.includes('a'),false);assert.equal(n.autoWeekly.sourceLedger.a.state,'inserted');assert.equal(n.autoWeekly.sourceLedger.a.ignoredVersionHash,n.autoWeekly.sourceLedger.a.hash);assert.equal(n.autoWeekly.insertedSourceIds.includes('a'),true);assert.equal(n.autoWeekly.sourceLedger.a.insertedSource.text,'Texto publicado íntegro de a');assert.equal(n.cuerpo.includes('Texto publicado a actualizado'),false);
 const ignoredHash=n.contentHash;n=await current(id);assert.equal(n.contentHash,ignoredHash);assert.equal(n.autoWeekly.sourceLedger.a.state,'inserted');
 // Removing a source block is a durable editorial decision, not a cue to
 // regenerate the missing image/text on the next sync.
 const buttonB=n.bloques.find(b=>n.autoWeekly.sourceLedger.b.blockIds.includes(b.id)&&b.tipo==='boton');
 r=await request('/api/newsletter/numeros/'+id,'PATCH',{...guard(n),bloques:n.bloques.filter(b=>b.id!==buttonB.id)});assert.equal(r.status,200);n=r.value;assert.equal(n.autoWeekly.insertedSourceIds.includes('b'),true);
 n=await current(id);assert.equal(n.bloques.some(b=>b.id===buttonB.id),false);
 const removedIds=n.autoWeekly.sourceLedger.b.blockIds;
 r=await request('/api/newsletter/numeros/'+id,'PATCH',{...guard(n),bloques:n.bloques.filter(b=>!removedIds.includes(b.id))});assert.equal(r.status,200);n=r.value;
 assert.equal(n.autoWeekly.excludedSourceIds.includes('b'),true);
 n=await current(id);assert.equal(n.bloques.some(b=>removedIds.includes(b.id)),false);
 assert.equal(n.autoWeekly.pendingSourceIds.includes('b'),false);
 // Oversized sources are kept whole in the ledger with a visible reason.
 add('huge','Z'.repeat(21000));n=await current(id);
 assert.equal(n.autoWeekly.sourceLedger.huge.source.text.length,21000);
 r=await request('/api/newsletter/numeros/'+id+'/fuentes','POST',{...guard(n),sourceIds:['huge'],action:'insert'});n=r.value.number;
 assert.match(n.autoWeekly.sourceLedger.huge.pendingReason,/20000/);assert.equal(n.cuerpo.includes('ZZZZ'),false);
 const overlong=await request('/api/newsletter/numeros/'+id,'PATCH',{...guard(n),cuerpo:'X'.repeat(20001)});assert.equal(overlong.status,400);assert.equal((await current(id)).contentHash,n.contentHash);
 // Proposal generation receives current draft and confirmed sources, is saved
 // separately, and can never apply to a newer edited draft.
 r=await request('/api/newsletter/numeros/'+id+'/ampliar','POST',{...guard(n),notas:'Amplía el ejemplo sin inventar resultados.'});assert.equal(r.status,200);
 const proposal=r.value.proposal;assert.equal(modelCalls,1);assert.equal(r.value.number.contentHash,n.contentHash);assert.equal(proposal.baseHash,n.contentHash);assert.equal(proposal.content.asunto,'Propuesta del autor');assert.deepEqual(modelInputs[0].materialConfirmado.map(s=>s.id),['a','c']);assert.equal(modelInputs[0].materialConfirmado[0].text,'Texto publicado íntegro de a');
 assert.equal(modelInputs[0].currentDraft.asunto,'Mi asunto revisado');
 r=await request('/api/newsletter/numeros/'+id,'PATCH',{...guard(n),asunto:'Corrección posterior a la propuesta'});n=r.value;
 r=await request('/api/newsletter/numeros/'+id+'/propuesta/aplicar','POST',{...guard(n),proposalId:proposal.id});assert.equal(r.status,409);assert.equal(r.value.number.asunto,n.asunto);
 // A model running outside the lock does not block autosave, create another
 // number, or silently overwrite manual content when it completes.
 let release;modelGate=new Promise(resolve=>{release=resolve;});
 const pendingProposal=request('/api/newsletter/numeros/'+id+'/ampliar','POST',{...guard(n),notas:'Desarrolla la misma idea.'});
 while(modelCalls<2)await new Promise(resolve=>setTimeout(resolve,5));
 r=await request('/api/newsletter/numeros/'+id,'PATCH',{...guard(n),asunto:'Editado durante el análisis'});assert.equal(r.status,200);n=r.value;release();modelGate=null;
 r=await pendingProposal;assert.equal(r.status,200);assert.equal(r.value.number.asunto,'Editado durante el análisis');
 r=await request('/api/newsletter/numeros/'+id+'/propuesta/aplicar','POST',{...guard(n),proposalId:r.value.proposal.id});assert.equal(r.status,409);
 r=await request('/api/newsletter/numeros/'+id+'/ampliar','POST',{...guard(n),notas:'Desarrolla conservando lo revisado.'});
 const goodProposal=r.value.proposal;
 r=await request('/api/newsletter/numeros/'+id+'/propuesta/aplicar','POST',{...guard(n),proposalId:goodProposal.id});assert.equal(r.status,200);n=r.value;
 assert.equal(n.original,goodProposal.content.cuerpo);assert.equal(n.autoWeekly.insertedSourceIds.includes('c'),true);
 r=await request('/api/newsletter/numeros/'+id,'PATCH',{...guard(n),asunto:'Corrección tras aplicar la propuesta',bloques:n.bloques});assert.equal(r.status,200);n=r.value;assert.equal(n.autoWeekly.insertedSourceIds.includes('c'),true,'Reformatted model blocks retain source provenance');
 modelError=true;r=await request('/api/newsletter/numeros/'+id+'/ampliar','POST',{...guard(n),notas:'No perder el borrador si falla Cerebro.'});assert.equal(r.status,400);assert.match(r.value.error,/Créditos/);modelError=false;assert.equal((await current(id)).contentHash,n.contentHash);
 // A temporarily unavailable brain preserves the saved operating draft.
 weeklyError=true;data=await get();assert.match(data.weekly.error,/inaccesible/);assert.equal(data.numeros[0].contentHash,n.contentHash);weeklyError=false;
 // A deleted auto draft stays deleted until explicit recreation. History is
 // preserved even above the former 60-number retention cap.
 await fs.writeFile(file,JSON.stringify({...JSON.parse(await fs.readFile(file,'utf8')),extraMetadata:{retained:true}}));
 r=await request('/api/newsletter/numeros/'+id,'DELETE',guard(n));assert.equal(r.status,200);
 for(let i=0;i<2;i++){data=await get();assert.equal(data.weekly.suppressed,true);assert.equal(data.numeros.length,0);}
 weeklyError=true;data=await get();assert.equal(data.weekly.suppressed,true);assert.match(data.weekly.error,/inaccesible/);weeklyError=false;
 r=await request('/api/newsletter/semanal/recrear','POST',{});n=r.value.number;assert.equal(n.id,id);assert.equal(r.value.weekly.suppressed,false);
 assert.match(n.autoWeekly.sourceLedger.huge.pendingReason,/20000/);
 const saved=JSON.parse(await fs.readFile(file,'utf8'));saved.numeros.push(...Array.from({length:65},(_,i)=>({id:'old-'+i,asunto:'Histórico '+i,cuerpo:'Enviado',estado:'enviado'})));await fs.writeFile(file,JSON.stringify(saved));
 await request('/api/newsletter/borrador','POST',{});data=await get();assert.equal(data.numeros.length,67);assert.equal(JSON.parse(await fs.readFile(file,'utf8')).extraMetadata.retained,true);
 // Neither a test nor a real send is authorized by mounting the module. A
 // blocked request must preserve the draft, receipts and pending edition.
 const imageBlock=n.bloques.find(b=>b.tipo==='imagen');r=await request('/api/newsletter/numeros/'+id,'PATCH',{...guard(n),bloques:n.bloques.filter(b=>b.id!==imageBlock.id)});assert.equal(r.status,200);n=r.value;assert.equal(n.autoWeekly.insertedSourceIds.includes('a'),true);n=await current(id);assert.equal(n.bloques.some(b=>b.id===imageBlock.id),false);
 process.env.BREVO_API_KEY='fixture-only';
 statsMode='missing';data=await get();assert.equal(data.suscriptores,null);assert.deepEqual([data.envios[0].entregados,data.envios[0].abiertos,data.envios[0].clics,data.envios[0].bajas],[null,null,null,null]);assert.deepEqual([data.envios[1].entregados,data.envios[1].abiertos,data.envios[1].clics,data.envios[1].bajas],[0,0,0,0]);
 statsMode='zero';assert.equal((await get()).suscriptores,0);statsMode='default';
 const draftBeforeBlocked=JSON.parse(await fs.readFile(file,'utf8')),eventsBeforeBlocked=structuredClone(events),transportBeforeBlocked=transport.length;
 for(const action of ['prueba','enviar','enviar']){r=await request('/api/newsletter/numeros/'+id+'/'+action,'POST',guard(n));assert.equal(r.status,403);assert.deepEqual(JSON.parse(await fs.readFile(file,'utf8')),draftBeforeBlocked);assert.deepEqual(events,eventsBeforeBlocked);assert.equal(transport.length,transportBeforeBlocked);}
 n=await current(id);assert.equal(n.estado,'borrador');assert.equal(n.envioEnCurso,undefined);assert.equal(n.autoWeekly.editionId,'edition-a');
 assert.equal(transport.filter(t=>t.url.endsWith('/sendNow')).length,0);
 // Review an explicitly seeded legacy uncertain attempt. This fixture does
 // not create that state by attempting an unauthorized transport operation.
 failFeedback=false;r=await request('/api/newsletter/borrador','POST',{});let manual=r.value;
 r=await request('/api/newsletter/numeros/'+manual.id,'PATCH',{asunto:'Entrega incierta',cuerpo:'Contenido verificable'});manual=r.value;providerError=true;
 const manualBeforeBlocked=JSON.parse(await fs.readFile(file,'utf8'));
 r=await request('/api/newsletter/numeros/'+manual.id+'/enviar','POST',{});assert.equal(r.status,403);assert.deepEqual(JSON.parse(await fs.readFile(file,'utf8')),manualBeforeBlocked);providerError=false;
 const uncertainFixture=JSON.parse(await fs.readFile(file,'utf8'));uncertainFixture.numeros.find(x=>x.id===manual.id).envioEnCurso={status:'uncertain',token:'legacy-uncertain-fixture',prueba:false,startedAt:'2026-12-03T12:00:00Z',baseHash:manual.contentHash};await fs.writeFile(file,JSON.stringify(uncertainFixture));
 manual=await current(manual.id);assert.equal(manual.envioEnCurso.status,'uncertain');
 const during=await request('/api/newsletter/numeros/'+manual.id,'PATCH',{baseHash:manual.contentHash,asunto:'No editar durante intento incierto'});assert.equal(during.status,409);
 r=await request('/api/newsletter/numeros/'+manual.id+'/enviar','POST',{});assert.equal(r.status,403);assert.equal((await current(manual.id)).envioEnCurso.token,'legacy-uncertain-fixture');
 const beforeUnlock=transport.length,unlock={confirmadoNoEnviado:true,attemptToken:manual.envioEnCurso.token,baseHash:manual.contentHash};
 r=await request('/api/newsletter/numeros/'+manual.id+'/desbloquear-envio','POST',{...unlock,confirmadoNoEnviado:false});assert.equal(r.status,400);
 r=await request('/api/newsletter/numeros/'+manual.id+'/desbloquear-envio','POST',{...unlock,attemptToken:'old-attempt'});assert.equal(r.status,409);
 r=await request('/api/newsletter/numeros/'+manual.id+'/desbloquear-envio','POST',unlock);assert.equal(r.status,200);assert.equal(r.value.envioEnCurso,undefined);assert.equal(r.value.revisionEnvio.result,'not_sent');assert.equal(transport.length,beforeUnlock,'Unlock must never send a message');
 const unlockedBeforeBlocked=JSON.parse(await fs.readFile(file,'utf8')),eventsBeforeRetry=structuredClone(events);
 r=await request('/api/newsletter/numeros/'+manual.id+'/enviar','POST',{});assert.equal(r.status,403);assert.deepEqual(JSON.parse(await fs.readFile(file,'utf8')),unlockedBeforeBlocked);assert.deepEqual(events,eventsBeforeRetry);assert.equal(transport.length,beforeUnlock);assert.equal((await current(manual.id)).estado,'borrador');assert.equal(transport.filter(t=>t.url.endsWith('/sendNow')).length,0);
 // Exercise the real weekly consumption service as well as the HTTP ledger:
 // rejecting an update retains the inserted source and consumes it exactly
 // once, so none of its old material is carried into the next edition.
 const consumption=createNewsletterWeeklyService({dataDirectory:path.join(directory,'consumption'),readPublicationPosts:async()=>[],readNewsletterNumbers:async()=>[],leerVisibilidad:async()=>({})});
 const post={id:'consume-real',channel:'linkedin',status:'published_on_linkedin',caption:'Versión original ya incorporada.',title:'Material original',publishedAt:'2026-12-03T10:00:00Z',publicUrl:'https://public.example/consume-real'};
 let evidence=await consumption.ingestPublication(post),assembled=assembleWeeklyNumber(null,evidence.edition),sourceId=evidence.edition.sources[0].id;
 const nativeSnapshot=structuredClone(evidence.edition);nativeSnapshot.revision++;nativeSnapshot.sources[0].collectedAt='2026-12-03T12:00:00Z';nativeSnapshot.sources[0].deliveries[0].updatedAt='2026-12-03T12:00:00Z';
 const observed=assembleWeeklyNumber(assembled,nativeSnapshot);assert.equal(observed.autoWeekly.version,assembled.autoWeekly.version);assert.equal(observed.contentHash,assembled.contentHash);assert.equal(observed.autoWeekly.pendingSourceIds.length,0);
 evidence=await consumption.ingestPublication({...post,caption:'Nueva revisión todavía sin aprobar.',updatedAt:'2026-12-03T12:00:00Z'});assembled=assembleWeeklyNumber(assembled,evidence.edition);assert.deepEqual(assembled.autoWeekly.pendingSourceIds,[sourceId]);
 const oldBody=assembled.cuerpo;updateWeeklySources(assembled,{sourceIds:[sourceId],action:'exclude',baseHash:newsletterHash(assembled),version:assembled.autoWeekly.version});assert.equal(assembled.cuerpo,oldBody);assert.deepEqual(assembled.autoWeekly.insertedSourceIds,[sourceId]);
 evidence=await consumption.sent({number:{id:assembled.id,status:'enviado',sentAt:new Date().toISOString(),editionId:assembled.autoWeekly.editionId,sourceIds:assembled.autoWeekly.insertedSourceIds}});assert.equal(evidence.receipt.consumed,1);assert.equal(evidence.edition,null);assert.equal(evidence.coverage.counts.sources,0);
 const consumedReplay=await consumption.ingestPublication(post);assert.equal(consumedReplay.receipt.reason,'already_in_sent_newsletter');assert.equal(consumedReplay.edition,null);
 assert.equal(blocked.length,0);assert.equal(modelCalls,4);
 console.log('PASS: isolated real HTTP weekly draft accumulation, source ledger/exclusions/limits, stale guards, separate proposals, concurrent edits, suppression/recreate and full history; unapproved tests/sends return403 with draft/receipts unchanged and zero sendNow; seeded uncertain-attempt review never sends; source consumption starts another edition. Weekly/model/Brevo mocked; no external delivery or paid calls.');
} finally {
 globalThis.fetch=originalFetch;if(previousKey===undefined)delete process.env.BREVO_API_KEY;else process.env.BREVO_API_KEY=previousKey;
 await new Promise(resolve=>server.close(resolve));await fs.rm(directory,{recursive:true,force:true});
}
