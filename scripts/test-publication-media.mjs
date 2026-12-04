import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {fileURLToPath} from 'node:url';
import {ensureNewsletterContent} from '../publication-content.mjs';
const repo=fileURLToPath(new URL('../',import.meta.url)),dir=await fs.mkdtemp(path.join(os.tmpdir(),'flow-media-test-'));
const child=spawn('node',['server.mjs'],{cwd:repo,env:{...process.env,PORT:'14412',NODE_ENV:'production',DATA_DIRECTORY:dir,CONSOLE_PASSWORD:'test',SESSION_SECRET:'test-secret',FLOW_ROLE:'test',FLOW_EXECUTOR_ONLY:'false',FLOW_BRAIN_MIGRATE_FROM_LOCAL:'false',FLOW_SIN_TEMPORIZADORES:'1',OPENAI_API_KEY:'',N8N_URL:'',N8N_API_KEY:'',DATABASE_URL:'',EDITORIAL_BRAIN_URL:'',EDITORIAL_BRAIN_API_TOKEN:'',BREVO_API_KEY:'',PUBLICATION_MEDIA_FTP_HOST:'',INSTAGRAM_ACCESS_TOKEN:'',INSTAGRAM_EXTERNAL_WORKER_URL:''},stdio:['ignore','pipe','pipe']});let logs='';child.stdout.on('data',b=>logs+=b);child.stderr.on('data',b=>logs+=b);const base='http://127.0.0.1:14412';
try{for(let i=0;i<60;i++){try{if((await fetch(base+'/health')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));if(i===59)throw Error(logs);}
assert.equal((await fetch(base+'/api/publications/media/edit-source',{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).status,401);
const login=await fetch(base+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:'test'})});const headers={cookie:login.headers.getSetCookie().map(s=>s.split(';')[0]).join('; '),'content-type':'application/json'};
const call=async(p,body)=>{const r=await fetch(base+p,{method:'POST',headers,body:JSON.stringify(body)});return {status:r.status,...await r.json()};};
const dataUrl='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL1cAAAAASUVORK5CYII=';
const media=await call('/api/publications/media',{name:'fixture.png',type:'image/png',dataUrl,targetId:'instagram'});assert.equal(media.status,200);
const source=await call('/api/publications/media/edit-source',{imageUrl:media.url});assert.equal(source.status,200);assert.equal(source.dataUrl,dataUrl);
const library=await call('/api/publications/library',{target:'instagram',name:'fixture-library.png',dataUrl});assert.ok(library.status<300);
const files=JSON.parse(await (await fetch(base+'/api/publications/library?target=instagram',{headers})).text());const item=files.items.find(i=>i.url.includes('/publication-library/'));assert.ok(item);
const stored=await call('/api/publications/media/edit-source',{imageUrl:item.url});assert.equal(stored.status,200);assert.equal(stored.dataUrl,dataUrl);
const denied=await call('/api/publications/media/edit-source',{imageUrl:'https://example.test/does-not-exist.png'});assert.equal(denied.status,400);
const prepared=await call('/api/publications/post',{action:'publish',targetId:'instagram',caption:ensureNewsletterContent('Prueba sin conexión').text,imageUrl:media.url,options:{mediaAspect:'4-5'}});assert.equal(prepared.status,409);assert.match(prepared.error,/n8n/i);
const fixturePosts=[{id:'scheduled',action:'schedule',status:'scheduled',calendarTaskId:'linked',caption:'fixture',captionHtml:'<b>fixture</b>',imageUrl:media.url,options:{mediaAspect:'4-5'},target:{id:'instagram'}},{id:'published',action:'publish',status:'published_to_instagram',publishedAt:new Date().toISOString(),target:{id:'instagram'}},{id:'working',status:'publishing',target:{id:'instagram'}}];
await fs.writeFile(path.join(dir,'instagram-posts.json'),JSON.stringify({posts:fixturePosts}));
await fs.writeFile(path.join(dir,'calendar-tasks.json'),JSON.stringify({tasks:[{id:'linked',publicationPostId:'scheduled'},{id:'unrelated',title:'fixture'}]}));
assert.equal((await fetch(base+'/api/publications/posts/scheduled',{method:'DELETE'})).status,401);
assert.equal((await fetch(base+'/api/publications/posts/working',{method:'DELETE',headers})).status,409);
assert.equal((await fetch(base+'/api/publications/posts/scheduled/resume',{method:'POST'})).status,401);
assert.equal((await call('/api/publications/posts/published/resume',{})).status,409);
assert.equal((await call('/api/publications/posts/working/resume',{})).status,409);
const resumed=await call('/api/publications/posts/scheduled/resume',{});assert.equal(resumed.status,200);assert.equal(resumed.wasScheduled,true);assert.equal(resumed.post.status,'draft');assert.equal(resumed.post.captionHtml,'<b>fixture</b>');assert.equal(resumed.post.imageUrl,media.url);assert.equal(resumed.post.options.mediaAspect,'4-5');
assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir,'calendar-tasks.json'),'utf8')).tasks.map(t=>t.id),['unrelated']);
const update={postId:'scheduled',action:'draft',targetId:'instagram',caption:'fixture edited',captionHtml:'<i>fixture edited</i>',imageUrl:media.url,options:{mediaAspect:'1-1'}};
for(let i=0;i<2;i++){const saved=await call('/api/publications/post',update);assert.equal(saved.status,200);assert.equal(saved.post.id,'scheduled');assert.equal(saved.post.captionHtml,update.captionHtml);assert.equal(saved.post.imageUrl,media.url);}
assert.equal(JSON.parse(await fs.readFile(path.join(dir,'instagram-posts.json'),'utf8')).posts.filter(p=>p.id==='scheduled').length,1);
assert.equal((await call('/api/publications/post',{...update,postId:'published'})).status,409);
assert.equal((await call('/api/publications/post',{...update,postId:'missing'})).status,404);

assert.equal((await fetch(base+'/api/publications/posts/scheduled',{method:'DELETE',headers})).status,200);
assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir,'calendar-tasks.json'),'utf8')).tasks.map(t=>t.id),['unrelated']);
assert.equal((await fetch(base+'/api/publications/posts/published',{method:'DELETE',headers})).status,200);
assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir,'instagram-posts.json'),'utf8')).posts.map(p=>p.id),['working']);
assert.equal((await fetch(base+'/api/publications/posts/missing',{method:'DELETE',headers})).status,404);
console.log('PASS: edición y biblioteca, autenticación, bloqueo sin conexión, eliminación de historial y cancelación de programación; no se borran otras tareas ni se interrumpe una publicación en curso. Sin publicaciones externas.');
}finally{child.kill('SIGTERM');await new Promise(r=>child.once('exit',r));await fs.rm(dir,{recursive:true,force:true});}
