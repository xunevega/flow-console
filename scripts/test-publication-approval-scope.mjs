// Real local normalizer + permission policy. The fixture injects a consume-only
// boundary in memory; no publication route, model or external transport runs.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {fileURLToPath} from 'node:url';
import {ensureNewsletterContent} from '../publication-content.mjs';

const repo=fileURLToPath(new URL('../',import.meta.url));
const directory=await fs.mkdtemp(path.join(os.tmpdir(),'flow-publication-scope-'));
const blockedFile=path.join(directory,'blocked.jsonl'),preload=path.join(directory,'offline.mjs');
const consumeRoute='/api/__fixture/consume-only';
const fixtureBoundary=`
app.post(${JSON.stringify(consumeRoute)},requireAuth,async(req,res)=>{
  try { const approval=await outbound.consume(req,req.body);res.json({scopeHash:approval.scopeHash,duplicate:approval.duplicate,envelope:approval.envelope}); }
  catch(error) { res.status(error.status||500).json({error:error.message,code:error.code}); }
});
`;
await fs.writeFile(preload,`import fs from 'node:fs/promises';
import {registerHooks} from 'node:module';
globalThis.fetch=async input=>{await fs.appendFile(${JSON.stringify(blockedFile)},JSON.stringify({url:String(input)})+'\\n');throw Error('External/model/transport access forbidden');};
registerHooks({load(url,context,nextLoad){const result=nextLoad(url,context);if(url===${JSON.stringify(new URL('../server.mjs',import.meta.url).href)}){const marker='const server = app.listen(port, () => {';let source=String(result.source);if(!source.includes(marker))throw Error('Fixture consume-only injection marker missing');source=source.replace(marker,${JSON.stringify(fixtureBoundary)}+marker);return{...result,source};}return result;}});
`,{mode:0o600});
const listener=net.createServer();await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));
const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));const base='http://127.0.0.1:'+port;
const child=spawn(process.execPath,['--import',preload,'server.mjs'],{cwd:repo,env:{...process.env,PORT:String(port),NODE_ENV:'production',DATA_DIRECTORY:directory,CONSOLE_PASSWORD:'scope-fixture-only',SESSION_SECRET:'scope-fixture-secret',FLOW_CONSOLE_PUBLIC_URL:base,PUBLIC_BASE_URL:'',RAILWAY_PUBLIC_DOMAIN:'',FLOW_ROLE:'test',FLOW_EXECUTOR_ONLY:'false',FLOW_BRAIN_MIGRATE_FROM_LOCAL:'false',FLOW_SIN_TEMPORIZADORES:'1',N8N_URL:'',N8N_API_KEY:'',OPENAI_API_KEY:'',DATABASE_URL:'',EDITORIAL_BRAIN_URL:'',EDITORIAL_BRAIN_API_TOKEN:'',BREVO_API_KEY:'',AETERNAL_BLOG_API_TOKEN:'',LINKEDIN_CLIENT_ID:'',LINKEDIN_CLIENT_SECRET:'',PINTEREST_ACCESS_TOKEN:'',YOUTUBE_REFRESH_TOKEN:'',GOOGLE_REFRESH_TOKEN:'',PUBLICATION_EXTERNAL_WORKER_URL:'',INSTAGRAM_EXTERNAL_WORKER_URL:'',FLOW_BROWSER_JOB_TOKEN:''},stdio:['ignore','pipe','pipe']});
let logs='';child.stdout.on('data',value=>logs+=value);child.stderr.on('data',value=>logs+=value);
try{
 for(let attempt=0;;attempt++){try{if((await fetch(base+'/health')).ok)break;}catch{}if(attempt>80||child.exitCode!==null)throw Error('Fixture startup failed: '+logs.slice(-1000));await new Promise(resolve=>setTimeout(resolve,100));}
 const login=await fetch(base+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:'scope-fixture-only'})});assert.equal(login.status,200);
 const headers={cookie:login.headers.getSetCookie().map(value=>value.split(';')[0]).join('; '),origin:base,'content-type':'application/json'};
 const allowed=new Set(['/api/outbound/check','/api/outbound/session','/api/outbound/authorize','/api/publication-targets',consumeRoute]);
 async function call(route,body,extra={}){assert(allowed.has(route),'Only local review/permission/consume-only fixture routes may run');const response=await fetch(base+route,{method:body===undefined?'GET':'POST',headers:{...headers,...extra},...(body===undefined?{}:{body:JSON.stringify(body)})});return{status:response.status,...await response.json()};}
 const mediaFile=path.join(directory,'instagram-media','scope.png');await fs.mkdir(path.dirname(mediaFile),{recursive:true});await fs.writeFile(mediaFile,'frozen-local-media-bytes');
 const prepared=ensureNewsletterContent('Un proceso útil se puede revisar por sus entradas, sus pasos y sus resultados.');
 const payload={action:'publish',targetId:'blog',caption:prepared.text,imageUrl:base+'/media/publications/scope.png',options:{blogArticleDraft:{title:'Un proceso que se puede revisar',slug:'scope-fixture'}}};
 const descriptor={operation:'publication.publish',resourceId:'',payload};
 const first=await call('/api/outbound/check',descriptor);assert.equal(first.status,200,JSON.stringify(first));
 await new Promise(resolve=>setTimeout(resolve,12));
 const second=await call('/api/outbound/check',descriptor);assert.equal(second.status,200,JSON.stringify(second));assert.equal(second.scopeHash,first.scopeHash,'Wall-clock lifecycle metadata cannot change an identical permission scope');
 const targets=await call('/api/publication-targets');assert(targets.targets.every(target=>target.createdAt&&target.updatedAt),'Target configuration keeps lifecycle metadata');
 const session=await call('/api/outbound/session');assert(session.csrfToken);
 const authorize=body=>call('/api/outbound/authorize',body,{'x-flow-csrf':session.csrfToken});
 await fs.writeFile(mediaFile,'changed-before-authorization');
 const mediaChanged=await call('/api/outbound/check',descriptor);assert.equal(mediaChanged.status,200);assert.notEqual(mediaChanged.scopeHash,first.scopeHash,'Same URL with different bytes is a different delivery');
 const staleMedia=await authorize({...descriptor,expectedScopeHash:first.scopeHash});assert.equal(staleMedia.status,409);assert.equal(staleMedia.code,'SCOPE_CHANGED','Changed media cannot be authorized by the original click');
 await fs.writeFile(mediaFile,'frozen-local-media-bytes');
 const changed={...descriptor,payload:{...payload,caption:payload.caption+'\nUna corrección posterior.'}};
 const changedCheck=await call('/api/outbound/check',changed);assert.equal(changedCheck.status,200);assert.notEqual(changedCheck.scopeHash,first.scopeHash);
 const stale=await authorize({...changed,expectedScopeHash:first.scopeHash});assert.equal(stale.status,409,'A different draft cannot reuse the previous review hash');
 const authorization=await authorize({...descriptor,expectedScopeHash:first.scopeHash});assert.equal(authorization.status,200,JSON.stringify(authorization));assert.equal(authorization.scopeHash,first.scopeHash);
 const permission={'x-flow-approval':authorization.approvalToken};
 assert.equal((await call(consumeRoute,changed,permission)).status,409,'Content changes remain blocked before consume');
 await fs.writeFile(mediaFile,'different-local-media-bytes');
 assert.equal((await call(consumeRoute,descriptor,permission)).status,409,'Changing bytes at the same media URL remains blocked');
 await fs.writeFile(mediaFile,'frozen-local-media-bytes');
 const consumed=await call(consumeRoute,descriptor,permission);assert.equal(consumed.status,200,JSON.stringify(consumed));assert.equal(consumed.scopeHash,first.scopeHash);assert.equal(consumed.duplicate,false);
 assert(!Object.hasOwn(consumed.envelope.payload.target,'createdAt'));assert(!Object.hasOwn(consumed.envelope.payload.target,'updatedAt'));
 assert.equal(consumed.envelope.payload.caption,payload.caption);assert.equal(consumed.envelope.media[0].bytes,Buffer.byteLength('frozen-local-media-bytes'));
 assert.equal((await call(consumeRoute,descriptor,permission)).status,409,'An already consumed permission cannot start another action');
 const articleTitle='Alinear la IA también es definir procesos';
 const articleBody='Cada fase tiene una entrada, una función y un resultado que se puede revisar.';
 const articleUrl='https://aeternal-flow.es/blog.php?post=procesos&modo=amplio';
 const article=ensureNewsletterContent(articleTitle+'\n\n'+articleBody+'\n\n'+articleUrl,'<h2>'+articleTitle+'</h2><p><strong style="color:#4b7fbc">'+articleBody+'</strong></p><p><a href="'+articleUrl.replaceAll('&','&amp;')+'">'+articleUrl.replaceAll('&','&amp;')+'</a></p>');
 const originalCaption=articleTitle+'\n\nCada fase tiene una función que se puede revisar.';
 const feedbackNote='He añadido entradas y resultados verificables y he conservado el ejemplo sin promesas nuevas.';
 const articleDescriptor={operation:'publication.publish',resourceId:'',payload:{action:'publish',targetId:'linkedin',caption:'Copia antigua anterior al cambio de publicación a artículo',captionHtml:article.html,originalCaption,feedbackNote,options:{linkedinMode:'article'}}};
 const articleFirst=await call('/api/outbound/check',articleDescriptor);assert.equal(articleFirst.status,200,JSON.stringify(articleFirst));
 await new Promise(resolve=>setTimeout(resolve,12));
 const articleSecond=await call('/api/outbound/check',articleDescriptor);assert.equal(articleSecond.status,200,JSON.stringify(articleSecond));assert.equal(articleSecond.scopeHash,articleFirst.scopeHash,'LinkedIn article HTML, tracking and feedback context have a stable scope');
 const articleAuthorization=await authorize({...articleDescriptor,expectedScopeHash:articleFirst.scopeHash});assert.equal(articleAuthorization.status,200,JSON.stringify(articleAuthorization));assert.equal(articleAuthorization.scopeHash,articleFirst.scopeHash);
 const articleConsumed=await call(consumeRoute,articleDescriptor,{'x-flow-approval':articleAuthorization.approvalToken});assert.equal(articleConsumed.status,200,JSON.stringify(articleConsumed));assert.equal(articleConsumed.scopeHash,articleFirst.scopeHash);
 assert.equal(articleConsumed.envelope.target,'linkedin');assert.equal(articleConsumed.envelope.payload.options.linkedinMode,'article');assert.equal(articleConsumed.envelope.payload.originalCaption,originalCaption);assert.equal(articleConsumed.envelope.payload.feedbackNote,feedbackNote);assert.deepEqual(articleConsumed.envelope.media,[]);
 assert(!articleConsumed.envelope.payload.caption.includes('Copia antigua'));assert(articleConsumed.envelope.payload.captionHtml.includes('style="color:#4b7fbc"')||articleConsumed.envelope.payload.captionHtml.includes('style="color:#315e4d"')||articleConsumed.envelope.payload.captionHtml.includes('style='),'Late mode conversion preserves actual rich formatting');
 assert(articleConsumed.envelope.payload.caption.includes('utm_source=linkedin'));assert(articleConsumed.envelope.payload.captionHtml.includes('utm_source=linkedin'),'The same tracked HTML is bound at every permission boundary');
 assert.equal(await fs.readFile(blockedFile,'utf8').catch(error=>{if(error.code==='ENOENT')return '';throw error;}),'','No provider, model or actuator was requested');
 assert.equal(logs.includes('External/model/transport access forbidden'),false);
 console.log('PASS: real local blog and LinkedIn article normalization keep one stable scope across check/check/authorize/consume-only, including HTML, tracked links and feedback context; target lifecycle dates stay in configuration; altered content or same-URL media bytes reject, and a consumed grant cannot repeat. No publication route, model, provider or actuator ran.');
}finally{
 if(child.exitCode===null){child.kill('SIGTERM');await new Promise(resolve=>child.once('exit',resolve));}
 await fs.rm(directory,{recursive:true,force:true});
}
