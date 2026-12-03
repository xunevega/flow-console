import assert from 'node:assert/strict';
import express from 'express';
import {createKnowledgeService,normalizeItem,usable,knowledgeContext,knowledgeReport,mergeKnowledge,mountKnowledge,canonicalKey,canonicalText} from '../brain/knowledge.mjs';
const {createHarvestingTools}=await import('../brain/research-harvesting.mjs');
let fetched=[];const tools=createHarvestingTools({canonicalText,canonicalKey,uniqueStrings:(v,n=80)=>[...new Set(v)].slice(0,n),fetchImpl:async url=>{fetched.push(String(url));return {ok:true,text:async()=>JSON.stringify({hits:[]})};}});assert.equal(tools.normalizeSource('hacker-news'),'hacker-news');await tools.gatherResearchData({query:'rag examples',sources:['hacker-news'],limit:5});assert.equal(fetched.length,1);assert.ok(fetched[0].includes('algolia'));
const now=Date.parse('2026-12-03T10:00:00Z');let time=now,value,version=0;
const read=async()=>{if(!value)throw Object.assign(Error('missing'),{code:'ENOENT'});return {value:structuredClone(value),version};};
const write=async(name,next,options)=>{assert.equal(name,'brain-knowledge.json');if((options.onlyMissing&&value)||(options.expectedVersion!==undefined&&options.expectedVersion!==version))throw Object.assign(Error('conflict'),{status:409});value=structuredClone(next);return ++version;};
let calls=0;
const service=createKnowledgeService({read,write,clock:()=>time,legacy:async()=>({documents:[{id:'one',title:'Referencia',summary:'Newsletter con ejemplos concretos',tags:['newsletter']},{id:'empty1',title:'Sin resumen'},{id:'empty2',title:'Otro sin resumen'}]}),harvest:{gatherResearchData:async()=>{calls++;return {candidates:[{url:'https://example.test/article',title:'Caso con código',content:'Una referencia con pasos comprobables',source:'github',triage:{keep:true,reason:'Solución concreta'}},{url:'https://example.test/spam',triage:{keep:false}}],errors:[]};}}});
const initial=await service.load();assert.equal(initial.version,0);
let state=await service.sync();assert.equal(state.value.items.length,3);await service.sync();assert.equal(value.items.length,3);
await service.event({id:'correction1',kind:'correction',before:'Una frase',after:'Otra frase',where:'newsletter'});await service.event({id:'correction1',kind:'correction',before:'Una frase',after:'Otra frase'});assert.equal(value.items.filter(i=>i.type==='feedback').length,1);
assert.equal(knowledgeContext(value.items,'newsletter',time).rules.length,0);
state=await service.patch('feedback:correction1',{action:'rule',text:'Usar ejemplos concretos',stage:'learning'},version);const rule=state.value.items.find(i=>i.type==='rule');assert.equal(rule.stage,'learning');assert.equal(rule.evidenceIds.length,1);
await service.patch('legacy:one',{action:'rule',text:'Usar ejemplos concretos',stage:'permanent'},version);const permanent=value.items.find(i=>i.type==='rule');assert.equal(permanent.stage,'permanent');assert.equal(permanent.expiresAt,null);assert.equal(permanent.evidenceIds.length,2);
await assert.rejects(service.patch(permanent.id,{action:'archive'},version-1),e=>e.status===409);
await service.patch(permanent.id,{action:'archive'},version);assert.equal(knowledgeContext(value.items,'newsletter',time).rules.length,0);await service.patch(permanent.id,{action:'restore'},version);assert.equal(knowledgeContext(value.items,'newsletter',time).rules.length,1);
const expired=normalizeItem({id:'expired',text:'Viejo',type:'document',expiresAt:'2020-01-01T00:00:00Z'});assert.equal(usable(expired,time),false);assert.equal(knowledgeContext([expired],'viejo',time).references.length,0);
assert.equal(mergeKnowledge([permanent],{...permanent,evidenceIds:permanent.evidenceIds}).length,1);
const opposing=['Usar emojis','No usar emojis'].map((text,i)=>normalizeItem({id:String(i),text,type:'rule',provenance:'manual',stage:'permanent'}));assert.equal(knowledgeReport(opposing,time).possibleContradictions.length,1);
await service.configure({queries:['rag error solutions'],sources:['github'],enabled:true},version);
await service.research({automatic:true});assert.equal(calls,1);assert.equal(value.items.filter(i=>i.type==='candidate').length,1);assert.equal(knowledgeContext(value.items,'pasos',time).references.length,0);
await assert.rejects(service.research({automatic:true}),e=>e.status===429);assert.equal(calls,1);await assert.rejects(service.research(),e=>e.status===429);
// El límite queda guardado: sobrevive a reinicios y tampoco duplica evidencias.
const restarted=createKnowledgeService({read,write,clock:()=>time});await assert.rejects(restarted.research({automatic:true}),e=>e.status===429);
const candidate=value.items.find(i=>i.type==='candidate');await service.patch(candidate.id,{action:'accept'},version);assert.equal(knowledgeContext(value.items,'pasos',time).references.length,1);
time+=86400001;await service.research({automatic:true});assert.equal(calls,2);assert.equal(value.items.filter(i=>i.url==='https://example.test/article').length,1);assert.equal(value.items.find(i=>i.url==='https://example.test/article').type,'document');
// HTTP: la versión del formulario impide sobrescribir y el acceso requiere sesión.
const app=express();app.use(express.json());mountKnowledge(app,{service,isEnabled:()=>true,requireAuth:(req,res,next)=>req.headers.cookie==='session=yes'?next():res.sendStatus(401)});const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
try{assert.equal((await fetch(base+'/api/brain/knowledge')).status,401);const response=await fetch(base+'/api/brain/knowledge',{headers:{cookie:'session=yes'}});assert.equal(response.status,200);assert.equal((await response.json()).report.total,value.items.length);}finally{await new Promise(r=>server.close(r));}
console.log('PASS: memoria anterior preservada, versiones, caducidad, reglas revisadas, evidencias deduplicadas, candidatos aislados, archivo reversible, investigación diaria persistente y API autenticada.');
