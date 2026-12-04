// Real local Flow routes. All provider/model/transport access is denied.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {fileURLToPath} from 'node:url';
import {ensureNewsletterContent,NEWSLETTER_FOOTER} from '../publication-content.mjs';

const repo=fileURLToPath(new URL('../',import.meta.url)),directory=await fs.mkdtemp(path.join(os.tmpdir(),'flow-newsletter-preflight-'));
const blockedFile=path.join(directory,'blocked.jsonl'),preload=path.join(directory,'offline.mjs');
await fs.writeFile(preload,`import fs from 'node:fs/promises';globalThis.fetch=async input=>{await fs.appendFile(${JSON.stringify(blockedFile)},JSON.stringify({url:String(input)})+'\\n');throw Error('All external/provider/model calls forbidden in this fixture');};`);
const listener=net.createServer();await new Promise(r=>listener.listen(0,'127.0.0.1',r));const port=listener.address().port;await new Promise(r=>listener.close(r));
const child=spawn(process.execPath,['--import',preload,'server.mjs'],{cwd:repo,env:{...process.env,PORT:String(port),NODE_ENV:'production',DATA_DIRECTORY:directory,CONSOLE_PASSWORD:'newsletter-local-only',SESSION_SECRET:'newsletter-local-secret',FLOW_ROLE:'test',FLOW_EXECUTOR_ONLY:'false',FLOW_BRAIN_MIGRATE_FROM_LOCAL:'false',FLOW_SIN_TEMPORIZADORES:'1',N8N_URL:'',N8N_API_KEY:'',OPENAI_API_KEY:'',DATABASE_URL:'',EDITORIAL_BRAIN_URL:'',EDITORIAL_BRAIN_API_TOKEN:'',BREVO_API_KEY:'',LINKEDIN_CLIENT_ID:'',LINKEDIN_CLIENT_SECRET:'',PINTEREST_ACCESS_TOKEN:'',YOUTUBE_REFRESH_TOKEN:'',GOOGLE_REFRESH_TOKEN:'',PUBLICATION_EXTERNAL_WORKER_URL:'',INSTAGRAM_EXTERNAL_WORKER_URL:'',FLOW_BROWSER_JOB_TOKEN:''},stdio:['ignore','pipe','pipe']});
let logs='';child.stdout.on('data',v=>logs+=v);child.stderr.on('data',v=>logs+=v);const base='http://127.0.0.1:'+port;
try{
 for(let i=0;;i++){try{if((await fetch(base+'/health')).ok)break;}catch{}if(i>80||child.exitCode!==null)throw Error('Fixture failed to start: '+logs.slice(-1000));await new Promise(r=>setTimeout(r,100));}
 const login=await fetch(base+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:'newsletter-local-only'})});assert.equal(login.status,200);
 const headers={cookie:login.headers.getSetCookie().map(s=>s.split(';')[0]).join('; '),'content-type':'application/json',origin:base};
 async function post(route,body){const r=await fetch(base+route,{method:'POST',headers,body:JSON.stringify(body)}),data=await r.json();return{...data,status:r.status,reportStatus:data.status};}
 const body='Un caso verificable: cada fase del proceso tiene una entrada y un resultado que se puede revisar.';
 const prepared=ensureNewsletterContent(body);
 assert.equal((await fetch(base+'/api/brain/editorial-review/check',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({targetId:'blog',caption:prepared.text})})).status,401,'Editorial evidence requires the authenticated local fixture session');
 const unavailable=await post('/api/brain/editorial-review/check',{targetId:'blog',caption:prepared.text});assert.equal(unavailable.status,200);assert.equal(unavailable.ready,false);assert.equal(unavailable.reportStatus,'unavailable','Missing persistence cannot invent a review receipt');
 const unavailableAdvice=await post('/api/brain/editorial-review',{targetId:'blog',caption:prepared.text});assert.equal(unavailableAdvice.status,200);assert.equal(unavailableAdvice.ready,false);assert.equal(unavailableAdvice.reportStatus,'unavailable');
 for(const field of ['approvalId','approvalToken','scopeHash','canPublish','authorized'])assert.equal(Object.hasOwn(unavailableAdvice,field),false,'Optional editorial advice must not issue output authority');
 const noticesAfterAdvice=JSON.parse(await fs.readFile(path.join(directory,'avisos-flow.json'),'utf8').catch(error=>{if(error.code==='ENOENT')return '{"avisos":[]}';throw error;}));
 assert.equal((noticesAfterAdvice.avisos||[]).some(notice=>notice.tipo==='atasco'&&(notice.operation==='editorial.review'||String(notice.code||'').startsWith('EDITORIAL_REVIEW_'))),false,'An unavailable optional suggestion must not create an Atasco that implies publication is blocked');
 for(const [targetId,title]of [['pinterest','Un proceso por fases'],['youtube','Un proceso en vídeo']]){
  const diagnostic=await post('/api/publications/preflight',{targetId,caption:prepared.text,options:{title}});assert.equal(diagnostic.status,200);
  assert.equal(diagnostic.preview.title,title);assert.equal(diagnostic.preview.text,prepared.text);assert.equal(diagnostic.preview.description,prepared.text,'The effective provider description matches the review exactly');
  assert(diagnostic.checks.filter(c=>c.id.startsWith('newsletter-')).every(c=>c.level==='ok'));
  const tooLong=await post('/api/publications/preflight',{targetId,caption:prepared.text+'x'.repeat(targetId==='pinterest'?801:5001),options:{title}});
  assert.equal(tooLong.preview.text.length,targetId==='pinterest'?prepared.text.length+801:prepared.text.length+5001,'Preflight displays all characters rather than silently truncating');
  assert(tooLong.checks.some(c=>c.id==='newsletter-length'&&c.level==='block'));
  const titleTooLong=await post('/api/publications/preflight',{targetId,caption:prepared.text,options:{title:'x'.repeat(101)}});assert.equal(titleTooLong.preview.title.length,101);assert(titleTooLong.checks.some(c=>c.id==='newsletter-title-length'&&c.level==='block'));
 }
 const html=ensureNewsletterContent(body,'<p><b>'+body+'</b></p>');
 const visible='<h2>Título del artículo convertido</h2>'+html.html.replace('resultado','resultado visible');
 for(const targetId of ['blog','linkedin']){
  const converted=await post('/api/publications/preflight',{targetId,caption:'Texto antiguo antes de cambiar a artículo',captionHtml:visible,options:{linkedinMode:'article'}});
  assert.equal(converted.status,200);assert(!converted.checks.some(c=>c.id==='newsletter-html'&&c.level==='block'));
  assert(converted.preview.bodyHtml.includes('resultado visible'));assert(!converted.preview.bodyHtml.includes('Texto antiguo'));
 }
 for(const targetId of ['instagram','linkedin','pinterest','youtube','blog']){
  const rejected=await post('/api/publications/post',{action:'publish',targetId,caption:body});assert.equal(rejected.status,400);assert.equal(rejected.code,'PUBLICATION_NEWSLETTER_INVALID');
 }
 const template=await post('/api/publications/post',{action:'publish',targetId:'blog',caption:NEWSLETTER_FOOTER});assert.equal(template.status,400);assert.match(template.error,/cierre de newsletter/);
 const grantRejected=await post('/api/outbound/check',{operation:'publication.publish',payload:{action:'publish',targetId:'blog',caption:body}});assert.equal(grantRejected.status,400);assert.equal(grantRejected.code,'PUBLICATION_NEWSLETTER_INVALID');
 const withoutAdvice=await post('/api/outbound/check',{operation:'publication.publish',payload:{action:'publish',targetId:'blog',caption:prepared.text}});assert.equal(withoutAdvice.status,200);assert.equal(withoutAdvice.eligible,true,'A valid publication can be checked without an optional editorial receipt');assert.notEqual(withoutAdvice.code,'EDITORIAL_REVIEW_REQUIRED');assert.equal(Object.hasOwn(withoutAdvice,'approvalToken'),false,'Eligibility is not permission');
 const unapproved=await post('/api/publications/post',{action:'publish',targetId:'blog',caption:prepared.text});assert.equal(unapproved.status,403);assert.equal(unapproved.code,'OUTBOUND_APPROVAL_REQUIRED','The owner permission remains mandatory even when editorial advice is optional');
 const retired=await post('/api/outbound/check',{operation:'blog.visibility.publish',resourceId:'local-visibility-only',payload:{}});assert.equal(retired.status,409);assert.equal(retired.code,'PUBLICATION_EDITOR_REQUIRED','The retired entry point cannot request permission or invoke publication');
 assert.equal(await fs.readFile(blockedFile,'utf8').catch(e=>{if(e.code==='ENOENT')return '';throw e;}),'','No provider, model or actuator request was attempted');
 assert.equal((await fs.readdir(directory)).includes('outbound-approvals'),false,'Validation cannot issue an owner permission');
 console.log('PASS: real isolated preflight preserves exact descriptions/titles and CTA/HTML/limits; editorial advice is optional and its unavailability creates no publication-blocking Atasco, while publishing still requires owner permission403. No review or eligibility result issues approval; 0 provider/model/actuator requests.');
}finally{if(child.exitCode===null){child.kill('SIGTERM');await new Promise(r=>child.once('exit',r));}await fs.rm(directory,{recursive:true,force:true});}
