// Real executor HTTP and operational files; external transport is disabled.
// No publisher, model, email, browser or PostgreSQL service is involved.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const repo=fileURLToPath(new URL('../',import.meta.url));
const directory=await fs.mkdtemp(path.join(os.tmpdir(),'flow-manual-delivery-'));
const blockedFile=path.join(directory,'blocked-requests.jsonl'),preloadFile=path.join(directory,'block-network.mjs');
const listener=net.createServer();await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));
await fs.writeFile(preloadFile,`import fs from 'node:fs/promises';const original=globalThis.fetch;globalThis.fetch=async(input,options)=>{const url=new URL(typeof input==='string'||input instanceof URL?input:input.url);if(['127.0.0.1','localhost'].includes(url.hostname))return original(input,options);await fs.appendFile(${JSON.stringify(blockedFile)},JSON.stringify({url:url.href})+'\\n');throw Error('Network disabled in manual-delivery integration');};`);
const child=spawn(process.execPath,['--import',preloadFile,'server.mjs'],{cwd:repo,env:{...process.env,
  PORT:String(port),NODE_ENV:'production',DATA_DIRECTORY:directory,CONSOLE_PASSWORD:'manual-test',SESSION_SECRET:'manual-test-secret',
  FLOW_ROLE:'test',FLOW_EXECUTOR_ONLY:'true',FLOW_BRAIN_MIGRATE_FROM_LOCAL:'false',FLOW_SIN_TEMPORIZADORES:'1',
  FLOW_BRAIN_URL:'http://127.0.0.1:1',FLOW_BRAIN_TOKEN:'manual-internal-test-token',OPENAI_API_KEY:'',DATABASE_URL:'',EDITORIAL_BRAIN_URL:'',EDITORIAL_BRAIN_API_TOKEN:'',
  N8N_URL:'',N8N_API_KEY:'',BREVO_API_KEY:'',PUBLICATION_EXTERNAL_WORKER_URL:'',
},stdio:['ignore','pipe','pipe']});
let logs='';child.stdout.on('data',chunk=>{logs+=chunk;});child.stderr.on('data',chunk=>{logs+=chunk;});
const base=`http://127.0.0.1:${port}`;
const read=async name=>JSON.parse(await fs.readFile(path.join(directory,name),'utf8'));
const posts=async()=>(await read('instagram-posts.json')).posts;
const tasks=async()=>(await read('calendar-tasks.json')).tasks;
async function queue(){const folder=path.join(directory,'brain-outbox');return Promise.all((await fs.readdir(folder)).filter(name=>name.endsWith('.json')).map(async name=>JSON.parse(await fs.readFile(path.join(folder,name),'utf8'))));}
try{
  for(let attempt=0;;attempt++){
    try{if((await fetch(base+'/health')).ok)break;}catch{/* wait for startup */}
    if(attempt===99||child.exitCode!==null)throw Error('Executor did not start: '+logs.slice(-1800));
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  const login=await fetch(base+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:'manual-test'})});assert.equal(login.status,200);
  const headers={cookie:login.headers.getSetCookie().map(value=>value.split(';')[0]).join('; '),'content-type':'application/json'};
  async function call(route,method='GET',body,customHeaders=headers){const response=await fetch(base+route,{method,headers:customHeaders,...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:response.status,data:await response.json()};}
  const original='Descubre una solución revolucionaria que garantiza resolver todos los problemas de organización del barrio sin explicar ninguna comprobación realizada.';
  const caption='En la asociación encontramos dos calendarios con fechas diferentes. Comparamos las actas y confirmamos la fecha antes de preparar el aviso. El ejemplo explica la revisión sin prometer resultados que no se han medido.';
  const body={manual:true,targetId:'community-centro',targetName:'Asociación vecinal Centro',caption,originalCaption:original,
    opportunityId:'radar-centro-123',sourcePieceId:'distribution-piece-123',sourceVersionId:'distribution-piece-123:community-centro',
    sourceUrl:'https://vecinos.example/noticia',contextUrl:'https://vecinos.example/hilo',communityUrl:'https://vecinos.example/',rulesUrl:'https://vecinos.example/normas',participationType:'reply'};
  const draft=await call('/api/publications/post','POST',{...body,action:'draft'});
  assert.equal(draft.status,200,JSON.stringify(draft.data));assert.equal(draft.data.post.targetId,body.targetId);assert.equal(draft.data.post.target.name,body.targetName);assert.equal(draft.data.post.manual,true);assert.equal(draft.data.post.status,'draft');
  assert.equal(draft.data.post.originalCaption,original);assert.equal(draft.data.feedback.status,'queued');assert.equal(draft.data.learned,false);
  for(const key of ['opportunityId','sourcePieceId','sourceVersionId','sourceUrl','contextUrl','communityUrl','rulesUrl','participationType'])assert.equal(draft.data.post[key],body[key]);
  for(const action of ['publish','schedule']){
    const forbidden=await call('/api/publications/post','POST',{...body,action,postId:draft.data.post.id,scheduledAt:'2099-12-05T10:00:00Z'});
    assert.equal(forbidden.status,409,JSON.stringify(forbidden.data));assert.match(forbidden.data.error,/manual/i);
  }
  assert.equal((await posts()).length,1);assert.equal((await posts())[0].status,'draft');
  const delivery={...body,id:'distribution:'+body.sourcePieceId+':'+body.targetId,postId:draft.data.post.id,publicUrl:'https://vecinos.example/hilo/respuesta-123',correctionAlreadyRecorded:true,correctionId:'untrusted-client-receipt'};
  const unauthorized=await call('/api/publications/manual-delivery','POST',delivery,{'content-type':'application/json'});assert.equal(unauthorized.status,401);
  const invalid=await call('/api/publications/manual-delivery','POST',{...delivery,publicUrl:''});assert.equal(invalid.status,400);
  const registered=await call('/api/publications/manual-delivery','POST',delivery);
  assert.equal(registered.status,200,JSON.stringify(registered.data));const post=registered.data.post;
  assert.equal(post.id,draft.data.post.id);assert.equal(post.status,'published_by_user_confirmation');assert.equal(post.confirmedBy,'user');assert.equal(post.publicUrl,delivery.publicUrl);assert.equal(post.caption,caption);assert.equal(post.originalCaption,original);assert.ok(post.publishedAt);
  assert.equal(registered.data.learned,false);assert.equal(registered.data.feedback.status,'queued');assert.equal(registered.data.feedback.stored,true);
  assert.equal(post.correctionId,undefined,'An untrusted user-supplied receipt must not skip the analysis');
  for(const key of ['targetId','opportunityId','sourcePieceId','sourceVersionId','sourceUrl','contextUrl','communityUrl','rulesUrl','participationType'])assert.equal(post[key],body[key]);
  assert.equal(Object.hasOwn(post,'metricas'),false,'Confirming a publication must not invent performance measurements');
  const done=(await tasks()).filter(task=>task.id==='publication-'+post.id);assert.equal(done.length,1);assert.equal(done[0].status,'done');assert.equal(done[0].project,body.targetName);
  const events=await queue();
  const publication=events.find(event=>event.kind==='publication'&&event.post?.id===post.id);assert.ok(publication);assert.equal(publication.post.url,delivery.publicUrl);assert.equal(publication.post.original,original);
  const correction=events.find(event=>event.kind==='correction'&&event.before===original&&event.after===caption);assert.ok(correction);assert.equal(correction.context.targetId,body.targetId);
  const repeated=await call('/api/publications/manual-delivery','POST',delivery);assert.equal(repeated.status,200);assert.equal(repeated.data.duplicate,true);assert.equal(repeated.data.post.id,post.id);assert.equal((await posts()).length,1);assert.equal((await tasks()).filter(task=>task.id==='publication-'+post.id).length,1);
  const wrongUrl=await call('/api/publications/manual-delivery','POST',{...delivery,publicUrl:'https://vecinos.example/hilo/otra'});assert.equal(wrongUrl.status,409);assert.equal((await posts())[0].publicUrl,delivery.publicUrl);

  const correctionsBeforeInternal=(await queue()).filter(event=>event.kind==='correction').length;
  const internalBody={...body,id:'distribution:internal:community-centro',caption:caption+'\n\nEsta versión ya fue revisada.',publicUrl:'https://vecinos.example/hilo/respuesta-interna',correctionAlreadyRecorded:true,correctionId:'verified-brain-receipt'};
  const denied=await call('/api/internal/brain/manual-delivery','POST',internalBody,{authorization:'Bearer incorrect-token','content-type':'application/json'});assert.equal(denied.status,401);assert.equal((await posts()).length,1);
  const internal=await call('/api/internal/brain/manual-delivery','POST',internalBody,{authorization:'Bearer manual-internal-test-token','content-type':'application/json'});assert.equal(internal.status,200,JSON.stringify(internal.data));assert.equal(internal.data.post.targetId,body.targetId);assert.equal((await posts()).length,2);
  assert.equal(internal.data.post.correctionId,internalBody.correctionId);assert.equal(internal.data.post.originalCaption,original);assert.equal(internal.data.feedback.status,'already_recorded');assert.equal((await queue()).filter(event=>event.kind==='correction').length,correctionsBeforeInternal,'A trusted current correction must not be queued twice');
  const internalReplay=await call('/api/internal/brain/manual-delivery','POST',internalBody,{authorization:'Bearer manual-internal-test-token','content-type':'application/json'});assert.equal(internalReplay.status,200);assert.equal(internalReplay.data.post.id,internal.data.post.id);assert.equal(internalReplay.data.duplicate,true);assert.equal((await posts()).length,2);assert.equal((await tasks()).length,2);

  const metricBody={canal:body.targetName,tipo:'publicacion',flowPostId:post.id,opportunityId:body.opportunityId,fecha:'2026-12-03',titulo:'Aviso revisado de la asociación',url:delivery.publicUrl,metricas:{comentarios:3,clics:0}};
  const measured=await call('/api/estadisticas/manual','POST',metricBody);assert.equal(measured.status,200,JSON.stringify(measured.data));assert.equal(measured.data.entrada.canal,body.targetName);assert.equal(measured.data.entrada.flowPostId,post.id);assert.equal(measured.data.entrada.opportunityId,body.opportunityId);assert.deepEqual(measured.data.entrada.metricas,metricBody.metricas);assert.equal(Object.hasOwn(measured.data.entrada.metricas,'impresiones'),false);
  const absentMetrics=await call('/api/estadisticas/manual','POST',{...metricBody,metricas:{}});assert.equal(absentMetrics.status,400,'No measurements must not be stored as invented zeros');
  const savedMetrics=await call('/api/estadisticas/manual');assert.equal(savedMetrics.status,200);assert.equal(savedMetrics.data.entradas.length,1);assert.deepEqual(savedMetrics.data.entradas[0].metricas,metricBody.metricas);
  const blocked=await fs.readFile(blockedFile,'utf8').catch(error=>{if(error.code==='ENOENT')return '';throw error;});assert.equal(blocked,'','The executor attempted an external request');
  console.log('PASS: real executor HTTP preserves manual draft targets and provenance, forbids automated publish/schedule, registers user/internal confirmations in common posts/calendar/outbox, deduplicates replay and rejects changed URLs, enforces both auth boundaries, and preserves arbitrary community metrics with observed zero distinct from missing data. No external actions, model or PostgreSQL.');
}finally{
  if(child.exitCode===null){child.kill('SIGTERM');await new Promise(resolve=>child.once('exit',resolve));}
  await fs.rm(directory,{recursive:true,force:true});
}
