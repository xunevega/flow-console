import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {enriquecerContenido} from '../stats-content.mjs';
import {LINKEDIN_NEWSLETTER_FOOTER,publicationBodyText} from '../publication-content.mjs';

const repo=fileURLToPath(new URL('../',import.meta.url));
const directory=await fs.mkdtemp(path.join(os.tmpdir(),'flow-publication-history-'));
const postsFile=path.join(directory,'instagram-posts.json'),blockedFile=path.join(directory,'blocked.jsonl'),preloadFile=path.join(directory,'offline.mjs');
const fixtures=Array.from({length:230},(_,index)=>({id:'history-'+index,targetId:'blog',target:{id:'blog',name:'Blog',webhookPath:'/webhook/publicar-blog'},action:'draft',status:'draft',caption:'Texto antiguo '+index,createdAt:'2026-01-01T10:00:00Z'}));
fixtures[227]={...fixtures[227],action:'publish',status:'published_by_user_confirmation',publishedAt:'2026-01-02T10:00:00Z',publicUrl:'https://example.test/archivo-antiguo'};
fixtures[228]={...fixtures[228],action:'schedule',status:'scheduled',scheduledAt:'2099-12-05T10:00:00Z'};
const due={id:'due-without-connector',targetId:'retired',target:{id:'retired',name:'Canal sin conector',webhookPath:''},action:'schedule',status:'scheduled',caption:'Programación que no debe enviar nada',scheduledAt:'2000-01-01T10:00:00Z',createdAt:'2026-01-01T10:00:00Z'};
await fs.writeFile(postsFile,JSON.stringify({posts:[...fixtures,due]}));
await fs.writeFile(preloadFile,`import fs from 'node:fs/promises';globalThis.fetch=async(input,options={})=>{const url=String(typeof input==='string'||input instanceof URL?input:input.url),method=String(options.method||input?.method||'GET').toUpperCase();await fs.appendFile(${JSON.stringify(blockedFile)},JSON.stringify({url,method})+'\\n');throw Error('All server outbound transport is disabled in this regression test');};`);
const listener=net.createServer();await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));
const child=spawn(process.execPath,['--import',preloadFile,'server.mjs'],{cwd:repo,env:{...process.env,PORT:String(port),NODE_ENV:'production',DATA_DIRECTORY:directory,CONSOLE_PASSWORD:'history-test',SESSION_SECRET:'history-test-secret',FLOW_ROLE:'test',FLOW_EXECUTOR_ONLY:'true',FLOW_BRAIN_URL:'http://127.0.0.1:1',FLOW_BRAIN_TOKEN:'history-test-token',FLOW_BRAIN_MIGRATE_FROM_LOCAL:'false',FLOW_SIN_TEMPORIZADORES:'1',N8N_URL:'',N8N_API_KEY:'',OPENAI_API_KEY:'',DATABASE_URL:'',EDITORIAL_BRAIN_URL:'',EDITORIAL_BRAIN_API_TOKEN:'',BREVO_API_KEY:'',PUBLICATION_EXTERNAL_WORKER_URL:''},stdio:['ignore','pipe','pipe']});
let logs='';child.stdout.on('data',chunk=>{logs+=chunk;});child.stderr.on('data',chunk=>{logs+=chunk;});
const base=`http://127.0.0.1:${port}`;
const stored=async()=>JSON.parse(await fs.readFile(postsFile,'utf8')).posts;
const assertPreserved=async()=>{const posts=await stored();for(const fixture of fixtures)assert.ok(posts.some(post=>post.id===fixture.id),'Missing '+fixture.id);assert.deepEqual(posts.find(post=>post.id===fixtures[228].id),fixtures[228]);assert.deepEqual(posts.find(post=>post.id===fixtures[229].id),fixtures[229]);return posts;};
try{
  for(let attempt=0;;attempt++){
    try{if((await fetch(base+'/health')).ok)break;}catch{/* wait for startup */}
    if(attempt===99||child.exitCode!==null)throw Error('Server did not start: '+logs.slice(-1800));
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  const login=await fetch(base+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:'history-test'})});assert.equal(login.status,200);
  const headers={cookie:login.headers.getSetCookie().map(value=>value.split(';')[0]).join('; '),'content-type':'application/json'};
  async function call(route,method='GET',body){const response=await fetch(base+route,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:response.status,data:await response.json()};}
  assert.deepEqual((await stored()).find(post=>post.id===due.id),due,'A due date does not authorize or change a scheduled publication');
  assert.equal((await assertPreserved()).length,231);
  const history=await call('/api/publications/posts');assert.equal(history.status,200);assert.equal(history.data.posts.length,231);assert.ok(history.data.posts.some(post=>post.id===fixtures[229].id));
  const enriched=enriquecerContenido([{canal:'Blog',url:fixtures[227].publicUrl,metricas:{lecturas:7}}],history.data.posts)[0];assert.equal(enriched.flowPostId,fixtures[227].id);assert.equal(enriched.texto,fixtures[227].caption);

  const draft=await call('/api/publications/post','POST',{action:'draft',targetId:'linkedin',caption:'Un borrador nuevo que conserva todo el historial.'});assert.equal(draft.status,200);assert.equal((await assertPreserved()).length,232);
  const revised=await call('/api/publications/post','POST',{action:'draft',postId:draft.data.post.id,targetId:'linkedin',caption:'El mismo borrador revisado.'});assert.equal(revised.status,200);assert.equal(revised.data.post.id,draft.data.post.id);assert.equal((await assertPreserved()).length,232);
  const beforeUnknown=await stored();
  for(const action of ['draft','publish','schedule']){
    const invalid=await call('/api/publications/post','POST',{action,targetId:'deleted-destination',caption:'Este contenido no pertenece a Instagram.',scheduledAt:'2099-12-05T10:00:00Z'});
    assert.equal(invalid.status,400,JSON.stringify(invalid.data));assert.match(invalid.data.error,/no está configurado/);assert.deepEqual(await stored(),beforeUnknown);
  }
  const wrongPreflight=await call('/api/publications/preflight','POST',{targetId:'deleted-destination',caption:'Diagnóstico sin cambiar de canal.'});assert.equal(wrongPreflight.status,400);assert.deepEqual(await stored(),beforeUnknown);
  const legacy=await call('/api/publications/post','POST',{action:'draft',caption:'Solicitud antigua sin id de destino.'});assert.equal(legacy.status,200);assert.equal(legacy.data.post.targetId,'instagram');assert.equal((await assertPreserved()).length,233);
  const manual=await call('/api/publications/post','POST',{action:'draft',manual:true,targetId:'community-unregistered',targetName:'Comunidad vecinal',caption:'Texto revisado para la comunidad.'});assert.equal(manual.status,200);assert.equal(manual.data.post.targetId,'community-unregistered');assert.equal((await assertPreserved()).length,234);
  const manualDone=await call('/api/publications/manual-delivery','POST',{postId:manual.data.post.id,targetId:'community-unregistered',targetName:'Comunidad vecinal',caption:manual.data.post.caption,publicUrl:'https://vecinos.example/hilo/confirmado'});assert.equal(manualDone.status,200);assert.equal(manualDone.data.post.status,'published_by_user_confirmation');assert.equal((await assertPreserved()).length,234);
  const calendar=await call('/api/calendar/tasks','POST',{title:'Artículo futuro',notes:'Se guarda como programación sin enviar.',project:'Blog',dueDate:'2099-12-06',time:'10:00',repeat:'none'});assert.equal(calendar.status,201);assert.equal(calendar.data.posts.length,1);assert.equal((await assertPreserved()).length,235);
  const confirmed=await call('/api/publications/posts/history-226/confirm','POST',{publicUrl:'https://example.test/confirmada',confirmedByUser:true});assert.equal(confirmed.status,200);assert.equal(confirmed.data.posts.length,235);assert.equal((await assertPreserved()).length,235);
  const finalHistory=await call('/api/publications/posts');assert.equal(finalHistory.data.posts.length,235);
  assert.equal(publicationBodyText('\n\n'+LINKEDIN_NEWSLETTER_FOOTER),'');
  assert.equal(publicationBodyText('Idea de Roberto.\n\n—\n\n'+LINKEDIN_NEWSLETTER_FOOTER),'Idea de Roberto.');
  const beforeTemplate=await stored();
  for(const action of ['publish','schedule']){
    const invalid=await call('/api/publications/post','POST',{action,targetId:'linkedin',caption:LINKEDIN_NEWSLETTER_FOOTER,scheduledAt:'2099-12-05T10:00:00Z'});
    assert.equal(invalid.status,400);assert.match(invalid.data.error,/cierre de newsletter/);assert.deepEqual(await stored(),beforeTemplate);
  }
  const templateDiagnostic=await call('/api/publications/preflight','POST',{targetId:'blog',caption:LINKEDIN_NEWSLETTER_FOOTER});
  assert.equal(templateDiagnostic.data.level,'block');assert(templateDiagnostic.data.checks.some(c=>c.id==='caption'&&c.level==='block'));
  const blogDiagnostic=await call('/api/publications/preflight','POST',{targetId:'blog',caption:'Cuerpo que sí pertenece al artículo.',options:{blogArticleDraft:{title:'Título elegido',excerpt:'Resumen elegido',lede:'Entradilla elegida'}}});
  assert.equal(blogDiagnostic.data.preview.title,'Título elegido');assert.equal(blogDiagnostic.data.preview.excerpt,'Resumen elegido');assert.equal(blogDiagnostic.data.preview.lede,'Entradilla elegida');assert(blogDiagnostic.data.preview.bodyHtml.includes('Cuerpo que sí pertenece al artículo.'));
  const articleDiagnostic=await call('/api/publications/preflight','POST',{targetId:'linkedin',caption:'Título del artículo\n\nDesarrollo del artículo.',captionHtml:'<h2>Título del artículo</h2><p>Desarrollo del artículo.</p>',options:{linkedinMode:'article'}});
  assert.equal(articleDiagnostic.data.preview.title,'Título del artículo');assert.equal(articleDiagnostic.data.preview.text,'Desarrollo del artículo.');assert.equal(articleDiagnostic.data.preview.bodyHtml,'<p>Desarrollo del artículo.</p>');
  assert.deepEqual((await stored()).find(post=>post.id===due.id),due,'The due publication remains identical after all API reads and draft operations; no scheduler mutation or execution is permitted');
  const blocked=await fs.readFile(blockedFile,'utf8').catch(error=>{if(error.code==='ENOENT')return '';throw error;});
  const attempted=blocked.trim()?blocked.trim().split('\n').map(line=>JSON.parse(line)):[];
  assert(attempted.every(call=>call.method==='GET'&&call.url==='http://127.0.0.1:1/api/brain/documents/avisos-flow.json'),'An unexpected provider, model or actuator request was attempted; only blocked stalled-notice storage reads are permitted in this fixture');
  console.log('PASS: real isolated executor preserves full history/schedules and analytics identity; unknown targets and footer-only sends reject without writes/transport; blog and LinkedIn article previews use actual delivery metadata; legacy default and arbitrary manual destinations still work. No model or external actions.');
}finally{
  if(child.exitCode===null){child.kill('SIGTERM');await new Promise(resolve=>child.once('exit',resolve));}
  await fs.rm(directory,{recursive:true,force:true});
}
