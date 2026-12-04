import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {publicationListItem} from '../publication-list.mjs';

const repo=fileURLToPath(new URL('../',import.meta.url)),directory=await fs.mkdtemp(path.join(os.tmpdir(),'flow-list-test-'));
const postsFile=path.join(directory,'instagram-posts.json'),traceFile=path.join(directory,'transport.jsonl'),releaseFile=path.join(directory,'release-calendar'),preloadFile=path.join(directory,'offline.mjs');
const posts=Array.from({length:33},(_,i)=>({id:'list-'+i,targetId:i===31?'instagram':'blog',target:{id:i===31?'instagram':'blog',name:i===31?'Instagram':'Blog',webhookPath:'/webhook/publicar-blog'},action:i<3?'publish':'draft',status:i<3?'published_to_aeternal_blog':'draft',caption:'Título '+i+'\n\n'+('Material completo. '.repeat(30)),captionHtml:'<p>Texto maquetado.</p>',imageUrl:'https://images.example.test/'+i+'.png',options:{title:'Título '+i,linkedinMode:'article',tiktokMode:'draft',mediaFit:'contain',mediaPosition:{x:4,y:5},blogArticleDraft:{title:'Título propio',slug:'conservar',excerpt:'Entradilla',published:1}},createdAt:'2026-12-01T10:00:00Z',updatedAt:'2026-12-03T10:00:00Z',...(i<3?{publishedAt:'2026-12-03T10:00:00Z',publicUrl:'https://public.example.test/'+i}:{})}));
posts[0].caption += '\n'+ 'a'.repeat(6500)+' search-after-6000';
posts[32].captionHtml='<p>Texto con <strong>formato original</strong>.</p><img src="data:image/png;base64,'+'A'.repeat(8*1024*1024)+'">';
posts[32].originalCaption='Original preservado';posts[32].sourcePieceId='piece-exact';posts[32].visibilityDraftId='visibility-exact';posts[32].feedbackNote='Corrección a conservar';
await fs.writeFile(postsFile,JSON.stringify({posts}));
await fs.writeFile(preloadFile,`import fs from 'node:fs/promises';
const trace=${JSON.stringify(traceFile)},release=${JSON.stringify(releaseFile)},nativeWrite=fs.writeFile.bind(fs);
const log=value=>fs.appendFile(trace,JSON.stringify({...value,at:Date.now()})+'\\n');
fs.writeFile=async(file,...args)=>{if(String(file).includes('calendar-tasks.json.')&&String(file).endsWith('.tmp')){await log({kind:'calendar-start'});while(!await fs.stat(release).then(()=>true).catch(()=>false))await new Promise(r=>setTimeout(r,5));}return nativeWrite(file,...args);};
globalThis.fetch=async input=>{const url=String(input);if(url.endsWith('/health')||url==='https://oauth2.googleapis.com/token'){await log({kind:'start',url});await new Promise(r=>setTimeout(r,120));await log({kind:'end',url});return Response.json(url.endsWith('/health')?{ok:true,loggedIn:true}:{access_token:'fixture-only',expires_in:3600});}await log({kind:'blocked'});throw Error('External transport is forbidden in this fixture');};`);
const listener=net.createServer();await new Promise(r=>listener.listen(0,'127.0.0.1',r));const port=listener.address().port;await new Promise(r=>listener.close(r));
const child=spawn(process.execPath,['--import',preloadFile,'server.mjs'],{cwd:repo,env:{...process.env,PORT:String(port),NODE_ENV:'production',DATA_DIRECTORY:directory,CONSOLE_PASSWORD:'list-fixture',SESSION_SECRET:'list-fixture-secret',FLOW_ROLE:'test',FLOW_EXECUTOR_ONLY:'true',FLOW_BRAIN_URL:'http://127.0.0.1:1',FLOW_BRAIN_TOKEN:'fixture-token',FLOW_BRAIN_MIGRATE_FROM_LOCAL:'false',FLOW_SIN_TEMPORIZADORES:'1',N8N_URL:'',N8N_API_KEY:'',OPENAI_API_KEY:'',DATABASE_URL:'',EDITORIAL_BRAIN_URL:'',EDITORIAL_BRAIN_API_TOKEN:'',BREVO_API_KEY:'',PUBLICATION_EXTERNAL_WORKER_URL:'https://fixture-worker.invalid',INSTAGRAM_EXTERNAL_WORKER_URL:'https://fixture-instagram.invalid',YOUTUBE_CLIENT_ID:'fixture-client',YOUTUBE_CLIENT_SECRET:'fixture-secret',YOUTUBE_REFRESH_TOKEN:'fixture-refresh',GOOGLE_CLIENT_ID:'',GOOGLE_CLIENT_SECRET:''},stdio:['ignore','pipe','pipe']});
let logs='';child.stdout.on('data',v=>logs+=v);child.stderr.on('data',v=>logs+=v);
const base='http://127.0.0.1:'+port,trace=async()=>{const v=await fs.readFile(traceFile,'utf8').catch(()=> '');return v.trim()?v.trim().split('\n').map(line=>JSON.parse(line)):[];};
try{
  for(let i=0;;i++){try{if((await fetch(base+'/health')).ok)break;}catch{}if(i>100||child.exitCode!==null)throw Error('Fixture did not start: '+logs.slice(-600));await new Promise(r=>setTimeout(r,30));}
  assert.equal((await fetch(base+'/api/publications/posts/list-32')).status,401);
  const login=await fetch(base+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:'list-fixture'})});const headers={cookie:login.headers.getSetCookie().map(v=>v.split(';')[0]).join('; '),'content-type':'application/json'};
  const call=async(route,method='GET',body)=>{const response=await fetch(base+route,{method,headers,signal:AbortSignal.timeout(4000),...(body===undefined?{}:{body:JSON.stringify(body)})});const raw=await response.text();return{status:response.status,data:JSON.parse(raw),bytes:Buffer.byteLength(raw)};};
  // Calendar writes are held by a fixture gate. Reading history must still finish.
  const full=await call('/api/publications/posts');assert.equal(full.status,200);assert.equal(full.data.posts.length,33);assert.deepEqual(full.data.posts[32],posts[32]);
  const summary=await call('/api/publications/posts?view=summary');assert.equal(summary.status,200);assert.equal(summary.data.projection,'summary');assert.equal(summary.data.posts.length,33);assert.equal(summary.data.posts[0].caption,posts[0].caption);assert(summary.data.posts[0].caption.includes('search-after-6000'));
  const short=summary.data.posts[32];assert.equal(short.detailAvailable,true);assert.equal(short.hasImage,true);assert.equal(short.hasRichText,true);assert.equal(short.sourcePieceId,'piece-exact');assert.equal(short.visibilityDraftId,'visibility-exact');assert.equal(short.options.blogArticleDraft.slug,'conservar');assert.equal(short.captionHtml,undefined);assert.equal(short.originalCaption,undefined);assert(!JSON.stringify(summary.data).includes('data:image/'));assert(summary.bytes<full.bytes*.03);
  const detail=await call('/api/publications/posts/list-32');assert.equal(detail.status,200);assert.deepEqual(detail.data.post,posts[32]);assert.equal((await call('/api/publications/posts/missing')).status,404);
  await fs.writeFile(releaseFile,'ready');
  for(let i=0;;i++){const tasks=JSON.parse(await fs.readFile(path.join(directory,'calendar-tasks.json'),'utf8').catch(()=>'{"tasks":[]}')).tasks;if(tasks.length===3)break;if(i>100)throw Error('Calendar repair did not complete');await new Promise(r=>setTimeout(r,10));}
  const calendarWrites=(await trace()).filter(e=>e.kind==='calendar-start').length;assert.equal(calendarWrites,3);
  await call('/api/publications/posts?view=summary');await call('/api/publications/posts?view=summary');await new Promise(r=>setTimeout(r,30));assert.equal((await trace()).filter(e=>e.kind==='calendar-start').length,3,'Repeated reads do not rewrite unchanged calendar tasks');
  const resumed=await call('/api/publications/posts/list-32/resume','POST',{});assert.equal(resumed.status,200);assert.equal(resumed.data.post.captionHtml,posts[32].captionHtml);assert.equal(resumed.data.post.originalCaption,posts[32].originalCaption);assert.deepEqual(resumed.data.post.options,posts[32].options);
  const unconfirmed=await call('/api/publications/posts/list-31/confirm','POST',{publicUrl:'https://www.instagram.com/p/fixture_confirmed/'});assert.equal(unconfirmed.status,400);
  const invalid=await call('/api/publications/posts/list-31/confirm','POST',{confirmedByUser:true,publicUrl:'https://wrong.example/p/fixture/'});assert.equal(invalid.status,400);
  const confirmed=await call('/api/publications/posts/list-31/confirm?view=summary','POST',{confirmedByUser:true,publicUrl:'https://www.instagram.com/p/fixture_confirmed/'});assert.equal(confirmed.status,200);assert.equal(confirmed.data.post.publicUrl,'https://www.instagram.com/p/fixture_confirmed/');assert.equal(confirmed.data.post.status,'published_by_user_confirmation');assert.equal(confirmed.data.posts.length,33);assert(confirmed.data.posts.every(p=>p.detailAvailable));assert(confirmed.bytes<full.bytes*.03);
  const largePreview=await call('/api/publications/preflight','POST',{targetId:'blog',caption:posts[32].caption,captionHtml:posts[32].captionHtml});assert.equal(largePreview.status,200,'Large rich article diagnostics use the authenticated large parser, not a 413');assert(largePreview.data.preview.bodyHtml.includes('formato original'));
  const status=await call('/api/publications/channels/status');assert.equal(status.status,200);const transport=await trace();const starts=transport.filter(e=>e.kind==='start'),ends=transport.filter(e=>e.kind==='end');assert.equal(starts.length,3);assert(Math.max(...starts.map(e=>e.at))<Math.min(...ends.map(e=>e.at)),'Independent health and OAuth checks start in parallel');
  const diagnostic=await call('/api/publications/preflight','POST',{targetId:'linkedin',caption:'Contenido válido.'});assert.equal(diagnostic.status,200);assert.equal((await trace()).filter(e=>e.kind==='start'&&e.url.endsWith('/health')).length,2,'Preflight reuses a short, dated health result');
  assert.equal((await trace()).filter(e=>e.kind==='blocked').length,0);
  const stored=JSON.parse(await fs.readFile(postsFile,'utf8')).posts;assert.equal(stored.length,33);assert.equal(stored.find(p=>p.id==='list-32').captionHtml,posts[32].captionHtml);
  const inline=publicationListItem({id:'inline',caption:'<p>Texto</p><img src="data:image/png;base64,AAAA">',imageUrl:'data:image/png;base64,AAAA'});assert.equal(inline.imageUrl,'');assert.equal(inline.caption,'Texto');
  console.log(JSON.stringify({result:'PASS',fullBytes:full.bytes,summaryBytes:summary.bytes,records:33,calendarRepairWrites:calendarWrites,detailPreserved:true,health:'parallel and shared with preflight',providers:'controlled; no live requests, models, publication or mail'}));
}finally{
  if(child.exitCode===null){child.kill('SIGTERM');await new Promise(r=>child.once('exit',r));}
  await fs.rm(directory,{recursive:true,force:true});
}
