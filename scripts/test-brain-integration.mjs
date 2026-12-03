import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';import {spawn} from 'node:child_process';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import assert from 'node:assert/strict';
const repo=fileURLToPath(new URL('../',import.meta.url));const require=createRequire(repo+'/package.json');const {Client}=require('pg');
if(!process.env.BRAIN_TEST_DATABASE_URL)throw Error('Indica BRAIN_TEST_DATABASE_URL para una cuenta PostgreSQL que pueda crear una base temporal.');const v={DATABASE_PUBLIC_URL:process.env.BRAIN_TEST_DATABASE_URL};
const baseDb=new Client({connectionString:v.DATABASE_PUBLIC_URL,ssl:/localhost|127\.0\.0\.1/.test(v.DATABASE_PUBLIC_URL)?false:{rejectUnauthorized:false},connectionTimeoutMillis:10000});await baseDb.connect();const name='flow_brain_test_'+Date.now();await baseDb.query(`CREATE DATABASE "${name}"`);const url=new URL(v.DATABASE_PUBLIC_URL);url.pathname='/'+name;
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'flow-brain-integration-'));for(const [n,value]of Object.entries({'instagram-posts.json':{posts:[]},'publication-targets.json':[],'calendar-tasks.json':{tasks:[]},'newsletter.json':{numeros:[],pendientes:{'private@example.test':{token:'private-confirmation'}},listaId:123}}))await fs.writeFile(path.join(dir,n),JSON.stringify(value));
const common={...process.env,NODE_ENV:'production',FLOW_BRAIN_TOKEN:'integration-token',FLOW_SIN_TEMPORIZADORES:'1',CONSOLE_PASSWORD:'test-password',SESSION_SECRET:'test-session-secret',OPENAI_API_KEY:'',EDITORIAL_BRAIN_URL:'',EDITORIAL_BRAIN_API_TOKEN:'',N8N_URL:'',N8N_API_KEY:'',DATABASE_URL:url.href,DATA_DIRECTORY:dir};let logs='',children=[];
const start=(role,port)=>{const p=spawn('node',['server.mjs'],{cwd:repo,env:{...common,FLOW_ROLE:role,FLOW_EXECUTOR_ONLY:role==='executor'?'true':'false',PORT:String(port),FLOW_BRAIN_URL:'http://127.0.0.1:14372',FLOW_CONSOLE_URL:'http://127.0.0.1:14371'},stdio:['ignore','pipe','pipe']});p.stdout.on('data',b=>logs+=b);p.stderr.on('data',b=>logs+=b);children.push(p);return p;};
async function wait(port){for(let i=0;i<60;i++){try{if((await fetch(`http://127.0.0.1:${port}/health`)).ok)return;}catch{}await new Promise(r=>setTimeout(r,200));}throw Error('No inició el servidor: '+logs.slice(-1000));}
const headers={authorization:'Bearer integration-token','content-type':'application/json'};async function brain(p,method='GET',body){const r=await fetch('http://127.0.0.1:14372'+p,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:r.status,value:await r.json()};}
try{
 start('executor',14371);let b=start('brain',14372);await Promise.all([wait(14371),wait(14372)]);
 assert.equal((await brain('/api/brain/import','POST',{documents:{'mi-voz.json':{reglas:'voz previa',ejemplos:[],lecciones:[]},'visibilidad.json':{fichas:[],borradores:[],ideas:{lista:[]}},'calendar-signals.json':{}}})).status,200);
 const l=await fetch('http://127.0.0.1:14371/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:'test-password'})});assert.equal(l.status,200);const cookie=l.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ');
 const h={cookie,'content-type':'application/json'};
 const voice=await fetch('http://127.0.0.1:14371/api/mivoz',{headers:h});assert.equal(voice.status,200);assert.equal((await voice.json()).reglas,'voz previa');
 const memory=await fetch('http://127.0.0.1:14371/api/rag/memory',{headers:h});assert.equal(memory.status,200);
 const snapshot=await fetch('http://127.0.0.1:14371/api/internal/brain/snapshot/newsletter.json',{headers});assert.deepEqual((await snapshot.json()).value,{numeros:[]});

 // Memoria enriquecida: recorrido real Flow -> cerebro -> PostgreSQL, sin fuentes externas.
 const knowledgeUrl='http://127.0.0.1:14371/api/brain/knowledge';
 const knowledge=await (await fetch(knowledgeUrl,{headers:h})).json();assert.equal(knowledge.version,0);
 const feedbackEvent={id:'knowledge-correction',kind:'correction',before:'Una frase genérica',after:'Un ejemplo documentado',where:'newsletter'};
 assert.equal((await brain('/api/brain/events','POST',feedbackEvent)).status,200);
 const learned=await (await fetch(knowledgeUrl,{headers:h})).json();assert.ok(learned.value.items.some(i=>i.id==='feedback:knowledge-correction'));
 const ruleResponse=await fetch(knowledgeUrl+'/items/feedback%3Aknowledge-correction',{method:'PATCH',headers:h,body:JSON.stringify({action:'rule',text:'Usar ejemplos documentados',stage:'learning',version:learned.version})});assert.equal(ruleResponse.status,200);
 const staleKnowledge=await fetch(knowledgeUrl+'/research',{method:'PUT',headers:h,body:JSON.stringify({queries:[],sources:[],enabled:false,version:learned.version})});assert.equal(staleKnowledge.status,409);
 assert.equal((await brain('/api/brain/events','POST',feedbackEvent)).status,200);
 const same=await (await fetch(knowledgeUrl,{headers:h})).json();assert.equal(same.value.items.filter(i=>i.id==='feedback:knowledge-correction').length,1);
 // Las notas largas y sus bajas llegan a la recuperación desde Flow.
 const note=await (await fetch('http://127.0.0.1:14371/api/calendar/notes',{method:'POST',headers:h,body:JSON.stringify({title:'Astrofotografía de prueba',body:'Una nota para preparar una newsletter de telescopios y galaxias'})})).json();
 const syncKnowledge=await fetch(knowledgeUrl+'/sync',{method:'POST',headers:h,body:'{}'});assert.equal(syncKnowledge.status,200);
 const queryKnowledge=async query=>(await fetch(knowledgeUrl+'/query',{method:'POST',headers:h,body:JSON.stringify({query})})).json();
 let refs=await queryKnowledge('telescopios galaxias');assert.ok(refs.references.some(r=>r.title==='Astrofotografía de prueba'));
 await fetch('http://127.0.0.1:14371/api/calendar/notes/'+note.note.id,{method:'PATCH',headers:h,body:JSON.stringify({deleted:true})});
 // Invalida el caché mediante el mismo evento que entrega la bandeja de Flow.
 await brain('/api/brain/events','POST',{id:'notes-change',kind:'source_changed',source:'calendar-notes.json'});
 refs=await queryKnowledge('telescopios galaxias');assert.ok(!refs.references.some(r=>r.title==='Astrofotografía de prueba'));
 // Ajustes y catálogo siguen el mismo recorrido Flow -> cerebro -> PostgreSQL.
 const settingsResponse=await fetch('http://127.0.0.1:14371/api/brain/settings',{headers:h});assert.equal(settingsResponse.status,200);const settings=await settingsResponse.json();assert.equal(settings.version,0);
 const putSettings=await fetch('http://127.0.0.1:14371/api/brain/settings',{method:'PUT',headers:h,body:JSON.stringify({rules:{...settings.defaults,newsletter:'Regla de prueba de newsletter'},version:0})});assert.equal(putSettings.status,200);const savedSettings=await putSettings.json();assert.equal(savedSettings.value.rules.newsletter,'Regla de prueba de newsletter');
 const conflict=await fetch('http://127.0.0.1:14371/api/brain/settings',{method:'PUT',headers:h,body:JSON.stringify({rules:settings.defaults,version:0})});assert.equal(conflict.status,409);
 const payload={roots:[{path:'/test',ok:true}],projects:[{id:'a'.repeat(24),name:'Proyecto de prueba',path:'/test/proyecto',root:'/test',stage:'activo',summary:'Solo una prueba documentada',evidence:['README.md']}]};
 const sync=await brain('/api/brain/catalog/sync','POST',payload);assert.equal(sync.status,200);assert.equal(sync.value.count,1);
 const cat=await (await fetch('http://127.0.0.1:14371/api/brain/catalog',{headers:h})).json();assert.equal(cat.value.projects[0].name,'Proyecto de prueba');
 const disabled=await fetch('http://127.0.0.1:14371/api/brain/catalog/'+payload.projects[0].id,{method:'PATCH',headers:h,body:JSON.stringify({version:cat.version,editorialEnabled:false})});assert.equal(disabled.status,200);assert.equal((await disabled.json()).value.projects[0].editorialEnabled,false);
 process.env.DATABASE_URL=url.href;
 const {editorialSettingsContext}=await import('../brain/settings.mjs');
 const context=await editorialSettingsContext([{role:'user',content:'Proyecto de prueba'}]);assert.ok(context.includes('Regla de prueba de newsletter'));assert.ok(context.includes('"excluded":["Proyecto de prueba"]'));assert.ok(!context.includes('Solo una prueba documentada'));
 await (await import('../brain/runtime.mjs')).closeBrainDatabase();
 const edit=await fetch('http://127.0.0.1:14371/api/mivoz/reglas',{method:'PUT',headers:h,body:JSON.stringify({reglas:'voz central editada'})});assert.equal(edit.status,200);
 assert.equal((await brain('/api/brain/documents/mi-voz.json')).value.value.reglas,'voz central editada');
 const stale=(await brain('/api/brain/documents/mi-voz.json')).value;
 await brain('/api/brain/documents/mi-voz.json','PUT',{value:{...stale.value,reglas:'otra edición'},expectedVersion:stale.version});
 assert.equal((await brain('/api/brain/documents/mi-voz.json','PUT',{value:stale.value,expectedVersion:stale.version})).status,409);
 assert.ok([401,403].includes((await brain('/api/publications/post','POST',{})).status));
 assert.equal((await brain('/api/newsletter/numeros/a/enviar','POST',{})).status,403);
 assert.equal((await brain('/api/calendar/tasks','POST',{})).status,403);
 const vis=await fetch('http://127.0.0.1:14371/api/visibilidad',{headers:h});assert.equal(vis.status,200);
 b.kill('SIGTERM');await new Promise(r=>b.once('exit',r));b=start('brain',14372);await wait(14372);assert.equal((await brain('/api/brain/documents/mi-voz.json')).value.value.reglas,'otra edición');
 const afterRestart=await (await fetch(knowledgeUrl,{headers:h})).json();assert.ok(afterRestart.value.items.some(i=>i.type==='rule'&&i.text==='Usar ejemplos documentados'));
 console.log('PASS: dos procesos reales, memoria PostgreSQL, migración, edición desde Flow, versiones concurrentes, bloqueo de publicaciones/envíos/calendario y persistencia tras reiniciar. Sin llamadas a IA, publicaciones ni correos.');
}finally{
 for(const c of children)if(c.exitCode===null)c.kill('SIGTERM');await Promise.all(children.filter(c=>c.exitCode===null).map(c=>new Promise(r=>c.once('exit',r))));
 await baseDb.query(`DROP DATABASE "${name}" WITH (FORCE)`);await baseDb.end();await fs.rm(dir,{recursive:true,force:true});
}
