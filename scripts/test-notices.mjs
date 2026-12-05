// Real isolated HTTP and local file persistence. n8n/model boundaries are
// fixtures; no real publication, paid model or external transport is allowed.
import assert from 'node:assert/strict';
import express from 'express';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {montarAvisosFlow,avisoExterno,registrarAtasco,revisarTodo,revisarEstado,revisarWeb} from '../avisos-flow.mjs';
import {noticeTextHash,noticeStableId} from '../notices-cache.mjs';

const repo=fileURLToPath(new URL('../',import.meta.url)),directory=await fs.mkdtemp(path.join(os.tmpdir(),'flow-notices-test-'));
const controlFile=path.join(directory,'control.json'),blockedFile=path.join(directory,'blocked.jsonl'),preloadFile=path.join(directory,'offline.mjs'),n8nRequestsFile=path.join(directory,'n8n-requests.jsonl');
const envKeys=['FLOW_ROLE','FLOW_EXECUTOR_ONLY','FLOW_SIN_TEMPORIZADORES'],savedEnv=Object.fromEntries(envKeys.map(key=>[key,process.env[key]]));
const nativeFetch=globalThis.fetch,nativeRename=fs.rename;
const webOrigin='https://origin.fixture.invalid/',webTarget='https://target.fixture.invalid/manual?lang=es&v=1';
let linkRemoved=false,linkRecovered=false;const webRequests=[];
let child,server,logs='';
const workflow={id:'forum-fixture',name:'Foro de prueba',active:true,nodes:[{type:'n8n-nodes-base.webhook',parameters:{path:'fixture-trigger',httpMethod:'POST'}}]};
const execution=(id,items)=>({id,workflowId:workflow.id,status:'success',startedAt:'2026-12-03T10:00:00Z',data:{resultData:{runData:{Format:[{data:{main:[items.map(json=>({json}))]}}]}}}});
const itemA={title:'Hilo A',draft:'Original A',hn_url:'https://news.ycombinator.com/item?id=101&lang=es'},itemB={title:'Hilo B',draft:'Original B',hn_url:'https://news.ycombinator.com/item?id=102'};
const control={workflows:[workflow],executions:[execution('101',[itemA,itemB]),execution('102',[{title:'Borrado antiguo',draft:'No debe reaparecer',hn_url:'https://news.ycombinator.com/item?id=103'}]),{...execution('retry',[{title:'Ejecución reintentable',draft:'Resultado previo con error',hn_url:'https://news.ycombinator.com/item?id=104'}]),status:'error'}]};
const updateControl=()=>fs.writeFile(controlFile,JSON.stringify(control));
try {
 const stable=(link)=>noticeStableId('identity','node',link,'Title','Body');
 assert.equal(stable('https://forum.example.test/thread?id=11&lang=es'),stable('https://forum.example.test/thread?utm_source=x&lang=es&id=11&fbclid=x#anchor'));
 assert.notEqual(stable('https://forum.example.test/thread?id=11'),stable('https://forum.example.test/thread?id=12'));
 assert.notEqual(stable('https://forum.example.test/#/thread/11'),stable('https://forum.example.test/#/thread/12'));
 assert.notEqual(stable('https://forum.example.test/#!/thread/11'),stable('https://forum.example.test/#!/thread/12'));
 await updateControl();
 await fs.writeFile(path.join(directory,'notices.json'),JSON.stringify({'legacy:0':{publicationDraft:'Texto legado recuperable sin adivinar original',archived:true},'102:0':{deleted:true}}));
 await fs.writeFile(preloadFile,`import fs from 'node:fs/promises';const rename=fs.rename;fs.rename=async(from,to)=>{if(String(to).includes('brain-outbox')){const c=JSON.parse(await fs.readFile(${JSON.stringify(controlFile)},'utf8'));if(c.failOutbox)throw Error('Injected queue persistence failure');}return rename(from,to);};globalThis.fetch=async input=>{const url=new URL(String(input));if(url.hostname!=='n8n.fixture.invalid'){await fs.appendFile(${JSON.stringify(blockedFile)},url.href+'\\n');throw Error('Blocked external request: '+url.href);}await fs.appendFile(${JSON.stringify(n8nRequestsFile)},url.href+'\\n');const v=JSON.parse(await fs.readFile(${JSON.stringify(controlFile)},'utf8'));if(v.fail)return Response.json({message:'n8n fixture offline'},{status:503});if(url.pathname.endsWith('/workflows'))return Response.json({data:v.workflows});if(url.pathname.endsWith('/executions'))return Response.json({data:v.executions});throw Error('Unexpected mocked endpoint '+url.href);};`);
 const listener=net.createServer();await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));
 child=spawn(process.execPath,['--import',preloadFile,'server.mjs'],{cwd:repo,env:{...process.env,PORT:String(port),NODE_ENV:'production',DATA_DIRECTORY:directory,CONSOLE_PASSWORD:'notices-only',SESSION_SECRET:'notices-test-secret',FLOW_ROLE:'test',FLOW_EXECUTOR_ONLY:'true',FLOW_BRAIN_URL:'http://127.0.0.1:1',FLOW_BRAIN_TOKEN:'notices-test-token',FLOW_BRAIN_MIGRATE_FROM_LOCAL:'false',FLOW_SIN_TEMPORIZADORES:'1',N8N_URL:'https://n8n.fixture.invalid',N8N_API_KEY:'mock-only',OPENAI_API_KEY:'',DATABASE_URL:'',EDITORIAL_BRAIN_URL:'',EDITORIAL_BRAIN_API_TOKEN:'',BREVO_API_KEY:'',PUBLICATION_EXTERNAL_WORKER_URL:''},stdio:['ignore','pipe','pipe']});
 child.stdout.on('data',v=>logs+=v);child.stderr.on('data',v=>logs+=v);const base='http://127.0.0.1:'+port;
 for(let i=0;;i++){try{if((await fetch(base+'/health')).ok)break;}catch{}if(i>80||child.exitCode!==null)throw Error(logs.slice(-1500));await new Promise(resolve=>setTimeout(resolve,80));}
 const login=await fetch(base+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:'notices-only'})});assert.equal(login.status,200);const headers={cookie:login.headers.getSetCookie().map(s=>s.split(';')[0]).join('; '),'content-type':'application/json'};
 const call=async(route,method='GET',body)=>{const r=await fetch(base+route,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:r.status,value:await r.json()};};
 let r=await call('/api/notices');assert.equal(r.status,200);assert.equal(r.value.sourceStatus,'live');assert(r.value.lastSync);assert(r.value.identityWarnings.length);
 const liveLastSync=r.value.lastSync,requestsBeforeCache=await fs.readFile(n8nRequestsFile,'utf8'),stateBeforeCache=await fs.readFile(path.join(directory,'notices.json'),'utf8');const cacheOnly=await call('/api/notices?cache=only');assert.equal(cacheOnly.status,200);assert.equal(cacheOnly.value.cacheOnly,true);assert.equal(cacheOnly.value.sourceStatus,'cache');assert.equal(cacheOnly.value.lastSync,liveLastSync);assert(cacheOnly.value.notices.every(n=>n.sourceOffline&&!n.canRun&&!n.canRetry));assert.equal(await fs.readFile(n8nRequestsFile,'utf8'),requestsBeforeCache,'Cache-only GET must not contact n8n');assert.equal(await fs.readFile(path.join(directory,'notices.json'),'utf8'),stateBeforeCache,'Cache-only GET must not mutate persisted history');
 let a=r.value.notices.find(n=>n.subject==='Hilo A'),b=r.value.notices.find(n=>n.subject==='Hilo B');assert(a&&b);assert.equal(a.conversationUrl,itemA.hn_url);assert(a.id.includes(':s:'));assert.equal(a.canRun,true);assert.equal(r.value.notices.find(n=>n.executionId==='retry').canRetry,true);
 const orphan=r.value.notices.find(n=>n.id==='legacy:0');assert.equal(orphan.sourceMissing,true);assert.equal(orphan.body,'');assert.equal(orphan.publicationDraft,'Texto legado recuperable sin adivinar original');assert.equal(orphan.archived,true);assert(!r.value.notices.some(n=>n.subject==='Borrado antiguo'));
 const edited=await call('/api/notices/'+encodeURIComponent(a.id),'PATCH',{publicationDraft:'Edited A',originalDraft:'Original A',archived:true});assert.equal(edited.status,200);assert.equal(edited.value.feedback.status,'queued');assert.equal(edited.value.originalDraft,'Original A');
 const stale=await call('/api/notices/'+encodeURIComponent(a.id),'PATCH',{publicationDraft:'Must not overwrite',originalDraft:'Original A'});assert.equal(stale.status,409);assert.equal(stale.value.notice.publicationDraft,'Edited A');
 const repeated=await call('/api/notices/'+encodeURIComponent(a.id),'PATCH',{publicationDraft:'Edited A',originalDraft:'Edited A'});assert.equal(repeated.status,200);assert.equal(repeated.value.feedback.correctionId,edited.value.feedback.correctionId);
 assert.equal((await fs.readdir(path.join(directory,'brain-outbox'))).filter(name=>name.endsWith('.json')).length,1);
 await Promise.all([call('/api/notices/'+encodeURIComponent(a.id),'PATCH',{read:true,status:'managed'}),call('/api/notices/'+encodeURIComponent(b.id),'PATCH',{trashed:true,archived:true})]);
 control.executions=[execution('101',[itemB,itemA])];control.workflows=[{...workflow,active:false}];await updateControl();r=await call('/api/notices');
 a=r.value.notices.find(n=>n.subject==='Hilo A');b=r.value.notices.find(n=>n.subject==='Hilo B');assert.equal(a.publicationDraft,'Edited A');assert.equal(a.status,'managed');assert.equal(a.read,true);assert.equal(b.publicationDraft,undefined);assert.equal(b.trashed,true);assert.equal(b.archived,true);assert.equal(a.canRun,false,'An inactive workflow is not advertised as runnable');
 assert(a.legacyIds.includes('101:0'));assert(!b.legacyIds.includes('101:0'));
 control.executions.push(execution('250',Array.from({length:25},(_,i)=>({title:'Conversación '+i,draft:'Respuesta '+i,hn_url:'https://news.ycombinator.com/item?id='+String(500+i)}))));await updateControl();r=await call('/api/notices');assert.equal(r.value.notices.filter(n=>n.executionId==='250').length,25);
 control.executions=[];control.workflows=[workflow];await updateControl();r=await call('/api/notices');assert(r.value.notices.some(n=>n.id===a.id));assert.equal(r.value.notices.find(n=>n.id===a.id).upstreamMissing,true);assert.equal(r.value.notices.find(n=>n.id===a.id).canRun,true,'An old notice can launch a currently observed active/runnable workflow');assert.equal(r.value.notices.find(n=>n.executionId==='retry').canRetry,false,'The historical execution is no longer observed');
 control.workflows=[];await updateControl();r=await call('/api/notices');assert.equal(r.value.notices.find(n=>n.id===a.id).canRun,false,'A workflow absent from the current source must not inherit cached operational capability');
 control.workflows=[workflow];await updateControl();await call('/api/notices');
 control.fail=true;await updateControl();r=await call('/api/notices');assert.equal(r.status,200);assert.equal(r.value.sourceStatus,'cache');assert.equal(r.value.stale,true);assert.match(r.value.error,/offline/);assert(r.value.notices.some(n=>n.publicationDraft==='Edited A'));assert(r.value.notices.every(n=>n.sourceOffline===true&&!n.canRun&&!n.canRetry&&!n.formUrl));assert.equal(JSON.parse(await fs.readFile(path.join(directory,'notices.json'),'utf8')).__noticeCache.items[a.id].canRun,true,'Offline response projection must not rewrite persisted capability evidence');
 const cachedState=await fs.readFile(path.join(directory,'notices.json'),'utf8');await fs.writeFile(path.join(directory,'notices.json'),'{}');const unavailable=await call('/api/notices');assert.equal(unavailable.status,200);assert.equal(unavailable.value.sourceStatus,'unavailable');assert.equal(unavailable.value.stale,true);assert.equal(unavailable.value.notices.length,0);await fs.writeFile(path.join(directory,'notices.json'),cachedState);delete control.fail;
 control.failOutbox=true;await updateControl();r=await call('/api/notices/'+encodeURIComponent(a.id),'PATCH',{publicationDraft:'Edited A final',originalDraft:'Edited A'});assert.equal(r.status,200);assert.equal(r.value.feedback.status,'failed');
 let state=JSON.parse(await fs.readFile(path.join(directory,'notices.json'),'utf8'));assert.equal(state[a.id].publicationDraft,'Edited A final');
 control.failOutbox=false;await updateControl();r=await call('/api/notices/'+encodeURIComponent(a.id),'PATCH',{publicationDraft:'Edited A final',originalDraft:'Edited A final'});assert.equal(r.value.feedback.status,'queued');
 r=await call('/api/notices/'+encodeURIComponent(a.id),'PATCH',{publicationDraft:'Original A',originalDraft:'Edited A final'});assert.equal(r.status,200);assert.equal(r.value.feedback,null);
 await call('/api/notices/'+encodeURIComponent(a.id),'DELETE');control.workflows=[workflow];control.executions=[execution('101',[itemA,itemB])];await updateControl();r=await call('/api/notices');assert(!r.value.notices.some(n=>n.id===a.id));
 const trackedA={...itemA,hn_url:'https://news.ycombinator.com/item?utm_source=flow&lang=es&fbclid=tracking&id=101#reply'},trackedB={...itemB,hn_url:'https://news.ycombinator.com/item?utm_campaign=flow&id=102#comment'};
 control.executions=[execution('101',[trackedA,trackedB])];await updateControl();r=await call('/api/notices');assert(!r.value.notices.some(n=>n.subject==='Hilo A'),'Deleted notices cannot return via tracker/order/anchor variants');const bTracked=r.value.notices.find(n=>n.subject==='Hilo B');assert.equal(bTracked.id,b.id);assert.equal(bTracked.conversationUrl,trackedB.hn_url,'The real opening URL remains unchanged');
 state=JSON.parse(await fs.readFile(path.join(directory,'notices.json'),'utf8'));assert.equal(state[a.id].deleted,true);assert.equal(state.__noticeCache.items[a.id]?.body,undefined);assert.equal(JSON.stringify(state).includes('Edited A final'),false);
 assert.equal((await call('/api/notices/'+encodeURIComponent(a.id),'PATCH',{read:true})).status,410);
 const blocked=await fs.readFile(blockedFile,'utf8').catch(error=>{if(error.code==='ENOENT')return '';throw error;});assert.equal(blocked,'');
 child.kill('SIGTERM');await new Promise(resolve=>child.once('exit',resolve));child=null;

 // Native-file Flow notices: full RMW serialization, evidence persisted before
 // a slow/fallible analysis, concurrent reader/state changes, complete history.
 process.env.FLOW_ROLE='test';process.env.FLOW_EXECUTOR_ONLY='false';process.env.FLOW_SIN_TEMPORIZADORES='1';
 const flowDir=path.join(directory,'flow'),flowFile=path.join(flowDir,'avisos-flow.json');await fs.mkdir(flowDir);
 await fs.writeFile(path.join(flowDir,'visibilidad.json'),JSON.stringify({fichas:[{id:'fixture',nombre:'Proyecto comprobado',hechos:'Dato disponible',buscar:'fixture',url:webOrigin}],borradores:[]}));
 const history=Array.from({length:350},(_,i)=>({id:'h-'+i,clave:'h-'+i,tipo:'web',estado:'hecho',titulo:'Aviso '+i}));
 const autoClosure={cerradoPor:'sistema',cerradoMotivo:'El enlace ya responde',cerradoEn:'2026-12-03T10:00:00Z'};
 for(const notice of history.slice(0,3))Object.assign(notice,autoClosure);
 await fs.writeFile(flowFile,JSON.stringify({avisos:[{id:'a',clave:'a',tipo:'conversacion',estado:'nuevo',respuesta:'Original Flow A'},{id:'b',clave:'b',tipo:'conversacion',estado:'nuevo',respuesta:'Original Flow B'},...history],estado:{ultimaWeb:new Date().toISOString()},extra:{preserved:true}}));
 const corrections=[];let correctionGate=null,failCorrection=true,modelEntered=false,releaseModel;const modelGate=new Promise(resolve=>releaseModel=resolve);
 let failPostLookup=false;
 const fixturePosts=[{id:'post-waiting',targetId:'linkedin',caption:'Una pieza concreta para revisar.',options:{title:'El Loco Iván'},status:'scheduled'},{id:'another-post',targetId:'instagram',caption:'Una pieza concreta para revisar.'}];
 const app=express();app.use(express.json());montarAvisosFlow(app,{dataDirectory:flowDir,readPublicationPosts:async()=>{if(failPostLookup)throw Error('Controlled publication lookup failure');return fixturePosts;},requireAuth:(_req,_res,next)=>next(),registrarCorreccion:async input=>{corrections.push(structuredClone(input));const gate=correctionGate;correctionGate=null;if(gate)await gate;return {ok:!failCorrection,stored:true,status:failCorrection?'failed':'no_lessons',correctionId:'controlled-'+noticeTextHash(input.despues),lessons:[],lessonCount:0,...(failCorrection?{retryable:true,error:'Controlled model failure'}:{})};},openaiChat:async input=>{if(input.messages[0].content.startsWith('Valoras')){modelEntered=true;await modelGate;return {text:JSON.stringify({valoraciones:[{id:'hn-500',puntuacion:8,modo:'ayuda',titulo_es:'Conversación pertinente'}]})};}return {text:JSON.stringify({respuesta:'Respuesta comprobada nueva.',respuesta_es:'Traducción comprobada.'})};}});
 server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));const local='http://127.0.0.1:'+server.address().port;
 globalThis.fetch=async(input,options)=>{const value=String(input);if(value.startsWith(local))return nativeFetch(input,options);if([webOrigin,webTarget,'https://aeternal-flow.es/','https://aeternal-flow.es/sitemap.php'].includes(value)){webRequests.push(value);if(value===webOrigin)return new Response('<title>Documentación comprobada</title><nav><a href="'+(linkRemoved?'/removed':webTarget)+'">Manual</a></nav><footer><a href="'+(linkRemoved?'/removed':webTarget)+'">Ayuda</a></footer>');if(value===webTarget)return new Response('',{status:linkRecovered?200:404});return new Response(value.endsWith('sitemap.php')?'<urlset/>':'<p>Portada</p>');}if(value.startsWith('https://hn.algolia.com/'))return Response.json({hits:[{objectID:'500',title:'Pregunta de prueba',comment_text:'Detalle de una pregunta aportada para evaluar.',created_at:'2026-12-03T12:00:00Z'}]});throw Error('Unexpected external request: '+value);};
 const flowCall=async(route='',method='GET',body)=>{const result=await fetch(local+'/api/avisos-flow'+route,{method,headers:{'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:result.status,value:await result.json()};};
 r=await flowCall();assert.equal(r.value.avisos.length,352);const originalA=r.value.avisos.find(n=>n.id==='a');
 await avisoExterno({clave:'waiting-fixture',tipo:'atasco',operation:'publication.waiting-for-owner',resourceId:'post-waiting',titulo:'Título técnico antiguo'});
 await avisoExterno({clave:'unidentified-fixture',tipo:'atasco',operation:'publication.publish',resourceId:'',titulo:'Intento antiguo sin datos'});
 const beforeLookup=await fs.readFile(flowFile,'utf8');r=await flowCall();
 const linkedNotice=r.value.avisos.find(a=>a.clave==='waiting-fixture');assert.equal(linkedNotice.publication.postId,'post-waiting');assert.equal(linkedNotice.publication.title,'El Loco Iván');assert.equal(linkedNotice.publication.targetName,'LinkedIn');assert.equal(linkedNotice.publication.available,true);
 assert.equal(r.value.avisos.find(a=>a.clave==='unidentified-fixture').publication,null,'Never choose another post by text, date or channel similarity');assert.equal(await fs.readFile(flowFile,'utf8'),beforeLookup,'Reading a linked notice must not change its state or the publication');
 r=await flowCall('/'+linkedNotice.id,'PATCH',{read:true});assert.equal(r.value.publication.postId,'post-waiting','A read/status update keeps the exact publication visible');assert.equal(r.value.publication.title,'El Loco Iván');
 failPostLookup=true;r=await flowCall();assert.equal(r.status,200);assert.equal(r.value.avisos.find(a=>a.clave==='waiting-fixture').publicationLookupFailed,true);failPostLookup=false;
 await registrarAtasco({key:'new-unsaved-attempt',operation:'publication.publish',reason:'Conflicto de alcance',publication:{targetId:'instagram',title:'Un intento nuevo',excerpt:'Texto de referencia',postId:''}});
 r=await flowCall();const unsaved=r.value.avisos.find(a=>a.clave==='atasco:new-unsaved-attempt');assert.equal(unsaved.publication.title,'Un intento nuevo');assert.equal(unsaved.publication.excerpt,'Texto de referencia');assert.equal(unsaved.publication.available,false);assert.equal(unsaved.publication.postId,'');
 r=await flowCall('/h-0','PATCH',{read:true});assert.equal(r.value.cerradoPor,'sistema','Reading preserves the actual automatic closure');
 for(const [index,estado] of ['nuevo','hecho','descartado'].entries()){
   r=await flowCall('/h-'+index,'PATCH',{estado});assert.equal(r.status,200);assert.equal(r.value.estado,estado);assert.equal(r.value.estadoPor,'usuario');
   for(const key of Object.keys(autoClosure))assert.equal(Object.hasOwn(r.value,key),false,'A manual state cannot retain automatic closure: '+key);
 }
 await Promise.all([flowCall('/a','PATCH',{estado:'hecho',archived:true,read:true}),flowCall('/b','PATCH',{estado:'descartado'})]);
 r=await flowCall();assert.equal(r.value.avisos.find(n=>n.id==='a').estado,'hecho');assert.equal(r.value.avisos.find(n=>n.id==='b').estado,'descartado');
 r=await flowCall('/a','PATCH',{respuesta:'Flow A corregida',baseRespuestaHash:originalA.respuestaHash});assert.equal(r.status,200);assert.equal(r.value.feedback.status,'failed');assert.equal(r.value.originalRespuesta,'Original Flow A');
 const savedA=r.value;assert.equal((await flowCall('/a','PATCH',{respuesta:'No sobrescribir',baseRespuestaHash:originalA.respuestaHash})).status,409);
 failCorrection=false;r=await flowCall('/a','PATCH',{respuesta:savedA.respuesta,baseRespuestaHash:savedA.respuestaHash});assert.equal(r.value.feedback.status,'no_lessons');assert.deepEqual(corrections[0],corrections[1]);
 r=await flowCall('/a','PATCH',{respuesta:'Original Flow A',baseRespuestaHash:r.value.respuestaHash});assert.equal(r.value.feedback,null,'Reverting to the original cannot display feedback for another text');
 let releaseCorrection;correctionGate=new Promise(resolve=>releaseCorrection=resolve);const correctionsBefore=corrections.length;
 const slowSave=flowCall('/a','PATCH',{respuesta:'Edición lenta A',baseRespuestaHash:r.value.respuestaHash});while(corrections.length===correctionsBefore)await new Promise(resolve=>setTimeout(resolve,5));
 const newerSave=await flowCall('/a','PATCH',{respuesta:'Flow A corregida',baseRespuestaHash:noticeTextHash('Edición lenta A'),archived:false});assert.equal(newerSave.status,200);await flowCall('/a','PATCH',{read:true,estado:'nuevo'});releaseCorrection();
 const slowResult=await slowSave;assert.equal(slowResult.value.respuesta,'Flow A corregida');assert.equal(slowResult.value.estado,'nuevo');assert.equal(slowResult.value.read,true);assert.equal(slowResult.value.feedback.correctionId,newerSave.value.feedback.correctionId,'Late feedback must not replace the canonical response/receipt of the newer saved text');
 let cas=true;fs.rename=async(from,to)=>{if(String(to)===flowFile&&cas){cas=false;const latest=JSON.parse(await fs.readFile(flowFile,'utf8'));latest.concurrentMarker='keep';await fs.writeFile(flowFile,JSON.stringify(latest));throw Object.assign(Error('Controlled CAS conflict'),{status:409});}return nativeRename(from,to);};
 assert.equal((await flowCall('/a','PATCH',{read:false})).status,200);fs.rename=nativeRename;assert.equal(JSON.parse(await fs.readFile(flowFile,'utf8')).concurrentMarker,'keep');
 const reviewing=revisarTodo();while(!modelEntered)await new Promise(resolve=>setTimeout(resolve,5));
 r=await flowCall('/a','PATCH',{estado:'nuevo',archived:false});assert.equal(r.status,200);await flowCall('/b','DELETE');
 await Promise.all([avisoExterno({clave:'external-1',tipo:'robot',titulo:'Uno'}),avisoExterno({clave:'external-2',tipo:'robot',titulo:'Dos'})]);
 releaseModel();await reviewing;r=await flowCall();const aAfter=r.value.avisos.find(n=>n.id==='a');assert.equal(aAfter.estado,'nuevo');assert.equal(aAfter.archived,false);assert.equal(aAfter.respuesta,'Flow A corregida');assert(!r.value.avisos.some(n=>n.id==='b'));assert(r.value.avisos.some(n=>n.clave==='conversacion:hn-500'));assert(r.value.avisos.some(n=>n.clave==='external-1'));assert(r.value.avisos.some(n=>n.clave==='external-2'));assert.equal(r.value.avisos.filter(n=>n.id.startsWith('h-')).length,350);
 assert.equal(await avisoExterno({clave:'b',tipo:'robot',titulo:'Should not resurrect'}),false);assert.equal(JSON.parse(await fs.readFile(flowFile,'utf8')).extra.preserved,true);
 const webState={avisos:[{id:'unvisited',clave:'web:https://unvisited.fixture.invalid/',tipo:'web',estado:'nuevo'}],estado:{}};
 await revisarWeb(webState);const web=webState.avisos.find(a=>a.url===webTarget);assert(web);assert.equal(web.webLink.occurrences.length,2);assert.equal(web.webLink.occurrences[0].text,'Manual');assert.equal(web.webLink.occurrences[0].location,'Menú de navegación');assert(!web.texto.includes('[object Object]'));assert(web.texto.includes(webOrigin));
 await avisoExterno({clave:'legacy-web',tipo:'web',url:webTarget,titulo:'Enlace roto (404)',texto:'Sale en: '+webOrigin,estado:'hecho',archived:true,read:true});
 r=await flowCall();const oldWeb=r.value.avisos.find(a=>a.clave==='legacy-web'),requestsBeforeOrigin=webRequests.length;
 r=await flowCall('/'+oldWeb.id+'/localizar-enlace','POST',{sourceUrl:'https://arbitrary.fixture.invalid/'});assert.equal(r.status,200);assert.equal(r.value.found,2);assert.equal(r.value.aviso.webLink.targetUrl,webTarget);assert.equal(r.value.aviso.estado,'hecho');assert.equal(r.value.aviso.archived,true);assert.equal(r.value.aviso.read,true);assert.equal(r.value.aviso.fecha,oldWeb.fecha);assert.deepEqual(webRequests.slice(requestsBeforeOrigin),[webOrigin],'Locating reads only the stored source, never the broken destination or a request-supplied URL');
 linkRemoved=true;r=await flowCall('/'+oldWeb.id+'/localizar-enlace','POST',{});assert.equal(r.status,200);assert.equal(r.value.found,0);assert.equal(r.value.aviso.webLink.occurrences[0].found,false);assert.equal(r.value.aviso.estado,'hecho');linkRemoved=false;
 linkRecovered=true;await revisarWeb(webState);assert.equal(webState.avisos.find(a=>a.url===webTarget).estado,'hecho');assert.equal(webState.avisos.find(a=>a.id==='unvisited').estado,'nuevo','Unvisited links cannot be closed by a successful round');
 // Fresh visibility rounds replace the active summary, including zero ideas.
 const ideasState={avisos:[],estado:{}};
 for(const [round,count] of [3,6,8,2,0,2].entries()){
   await fs.writeFile(path.join(flowDir,'visibilidad.json'),JSON.stringify({ideas:{fecha:'fixture-round-'+round,lista:Array.from({length:count},(_,i)=>({titulo:'Idea '+i}))},borradores:[]}));
   await revisarEstado(ideasState);
   const active=ideasState.avisos.filter(a=>a.tipo==='ideas'&&a.estado==='nuevo'&&!a.archived);
   assert.equal(active.length,count?1:0,'An empty round must retire the previous ideas notice');
   if(count)assert.equal(active[0].titulo,`${count} ideas nuevas en VISIBILIDAD`);
   assert.equal(ideasState.avisos.filter(a=>a.tipo==='ideas').length,1,'The same summary is reused after an empty round');
   const snapshot=JSON.stringify(ideasState);await revisarEstado(ideasState);assert.equal(JSON.stringify(ideasState),snapshot,'The same round is idempotent');
 }
 // The executor never starts recommendation timers; Cerebro owns that work.
 const savedTimeout=globalThis.setTimeout,savedInterval=globalThis.setInterval;process.env.FLOW_EXECUTOR_ONLY='true';delete process.env.FLOW_SIN_TEMPORIZADORES;
 try {globalThis.setTimeout=()=>{throw Error('Executor started a recommendation timer');};globalThis.setInterval=globalThis.setTimeout;montarAvisosFlow(express(),{dataDirectory:flowDir,requireAuth:(_req,_res,next)=>next()});}finally{globalThis.setTimeout=savedTimeout;globalThis.setInterval=savedInterval;}
 assert.equal(noticeTextHash('a'),noticeTextHash('a'));
 console.log('PASS: isolated server HTTP keeps normalized notice history/cache, stable IDs on reorder, safe legacy recovery/deletion quarantine, tombstones and physical content removal; saved-text guards, exact queued/failed receipts and retries; Flow full history >300, concurrent writes/CAS retry, model-outside-lock merge preserving edits/deletion, and executor timer boundary. n8n/model mocked; no external publishing or paid calls.');
} finally {
 fs.rename=nativeRename;globalThis.fetch=nativeFetch;if(child&&child.exitCode===null){child.kill('SIGTERM');await new Promise(resolve=>child.once('exit',resolve));}if(server)await new Promise(resolve=>server.close(resolve));for(const[key,value]of Object.entries(savedEnv)){if(value===undefined)delete process.env[key];else process.env[key]=value;}await fs.rm(directory,{recursive:true,force:true});
}
