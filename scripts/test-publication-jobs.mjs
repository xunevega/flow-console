// Isolated protocol fixtures. The only HTTP server is localhost; n8n is a
// function stub, and no browser, email or social actuator exists in this test.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createOutboundApproval,outboundHash,guardN8nFetch} from '../outbound-approval.mjs';
import {mountPublicationJobs,deliverApprovedInstagram} from '../publication-jobs.mjs';
const directory=await fs.mkdtemp(path.join(os.tmpdir(),'flow-job-protocol-')),file=path.join(directory,'immutable.png'),bytes=Buffer.from('local fixture bytes, no actual image');await fs.writeFile(file,bytes);
const mediaUrl='https://flow.example.test/media/publications/immutable.png',token='local-worker-only-credential-'.padEnd(48,'x');
let now=Date.now(),hold=false,synthetic=false,stages=0,transports=0,confirmed=0;const rows=new Map(),incidents=[];
const proof=async()=>{const content=await fs.readFile(file);return[{url:mediaUrl,sha256:crypto.createHash('sha256').update(content).digest('hex'),bytes:content.length}];};
const envelope=async payload=>({operation:'publication.publish',resourceId:'',target:'instagram',payload,media:await proof(),transport:{accountId:'123456789',protocol:'flow-browser-job-v1'},provenance:{probe:synthetic}});
const policy=createOutboundApproval({directory,secret:'local-policy-fixture-secret',clock:()=>now,humanSession:req=>req.human===true,sessionToken:req=>req.cookie,expectedOrigin:()=> 'https://flow.example.test',assertSafety:async()=>{if(hold)throw Object.assign(new Error('Local quarantine fixture'),{status:403,code:'OUTBOUND_QUARANTINED'});},jobEnvelope:post=>envelope(post.fixturePayload),onBlocked:async event=>incidents.push(event)});
policy.register('publication.publish',({payload})=>envelope(payload));
const payload={action:'publish',targetId:'instagram',target:{id:'instagram'},caption:'Una línea revisada.\nOtra línea #IA',imageUrl:mediaUrl,options:{mediaAspect:'4-5'}};
const descriptor={operation:'publication.publish',payload};
const owner=()=>({human:true,cookie:'local-owner-session',headers:{origin:'https://flow.example.test'},body:structuredClone(payload)});
async function authorize(req){req.headers['x-flow-csrf']=policy.session(req).csrfToken;const checked=await policy.check(req,descriptor);const grant=await policy.authorize(req,{...descriptor,expectedScopeHash:checked.scopeHash});req.headers['x-flow-approval']=grant.approvalToken;return grant;}
let writes=Promise.resolve();const updatePost=(id,change)=>{const operation=writes.then(async()=>{const current=rows.get(id)||null,next=await change(current);if(next)rows.set(id,next);return next;});writes=operation.catch(()=>{});return operation;};
const app=express();app.use(express.json());mountPublicationJobs(app,{outbound:policy,workerToken:token,updatePost,onConfirmed:async post=>{confirmed++;return{...post,feedback:{ok:false,status:'failed',stored:true,error:'Local memory fixture unavailable'}};},onBlocked:async event=>incidents.push(event),clock:()=>new Date(now).toISOString()});
const server=await new Promise(r=>{const s=app.listen(0,'127.0.0.1',()=>r(s));}),base='http://127.0.0.1:'+server.address().port;
const call=async(id,action,body,credential=token)=>{const response=await fetch(base+'/api/internal/publication-jobs/'+id+'/'+action,{method:'POST',headers:{authorization:'Bearer '+credential,'content-type':'application/json'},body:JSON.stringify(body)});return{http:response.status,...await response.json()};};
const deps={outbound:policy,onBlocked:async event=>incidents.push(event),stage:async(value,approval)=>{stages++;const post={id:crypto.randomUUID(),...structuredClone(value),fixturePayload:structuredClone(value),status:'authorized_job_ready',approvalId:approval.id,publishedAt:null};Object.assign(post,await policy.bindJob(approval,post));rows.set(post.id,post);return post;},load:async id=>rows.get(id),markUncertain:async(id,error)=>{const row=rows.get(id);rows.set(id,{...row,status:'publication_uncertain',lastError:error.message});}};
try{
 const req=owner();const checked=await policy.check(req,descriptor);assert.equal(checked.eligible,true);assert.equal(checked.review.mediaCount,1);assert.equal(await fs.stat(path.join(directory,'outbound-approvals')).then(()=>true).catch(()=>false),false,'A check cannot issue or persist a grant');
 synthetic=true;await assert.rejects(()=>policy.check(req,descriptor),error=>error.code==='PROBE_CANNOT_REQUEST_APPROVAL');synthetic=false;
 await assert.rejects(()=>policy.authorize({...req,headers:{...req.headers,'x-flow-csrf':policy.session(req).csrfToken}},{...descriptor,expectedScopeHash:'stale'}),error=>error.status===409);
 await assert.rejects(()=>deliverApprovedInstagram(owner(),{...deps,transport:async()=>transports++}));assert.equal(stages,0);assert.equal(transports,0);
 await authorize(req);
 const response=await deliverApprovedInstagram(req,{...deps,transport:async references=>{
  transports++;assert.deepEqual(Object.keys(references).sort(),['approvalId','jobHash','jobId','postId','protocol'].sort());assert.equal(rows.get(references.postId).jobHash,references.jobHash);assert.equal(await policy.canDispatch(rows.get(references.postId)),true,'The job must already be persisted and bound before the mocked relay');
  assert.equal((await call(references.postId,'claim',{jobHash:references.jobHash},'wrong')).http,401);
  const claim=await call(references.postId,'claim',{jobHash:references.jobHash,caption:'Untrusted relay text is ignored'});assert.equal(claim.http,200);assert.deepEqual(claim.payload,payload);assert.equal(claim.payloadHash,outboundHash(payload));assert.equal(claim.accountId,'123456789');assert.equal(claim.targetId,'instagram');
  const commit={jobHash:claim.jobHash,leaseToken:claim.leaseToken,payloadHash:claim.payloadHash,media:claim.media,accountId:claim.accountId,caption:claim.payload.caption};
  assert.equal((await call(references.postId,'commit',{...commit,caption:'Texto distinto'})).http,409);assert.equal((await call(references.postId,'commit',{...commit,accountId:'999'})).http,409);assert.equal((await call(references.postId,'commit',{...commit,payloadHash:'wrong'})).http,409);
  await fs.writeFile(file,'changed fixture bytes');assert.equal((await call(references.postId,'commit',commit)).http,409);await fs.writeFile(file,bytes);
  hold=true;assert.equal((await call(references.postId,'commit',commit)).http,403);hold=false;
  assert.equal((await call(references.postId,'report',{...commit,status:'published',publicUrl:'https://www.instagram.com/p/fixture_only/'})).http,403,'A report is not permission to skip commit');
  const committed=await call(references.postId,'commit',{...commit,caption:commit.caption.replace(/\n/g,'\r\n')});assert.equal(committed.http,200);assert.equal((await call(references.postId,'commit',commit)).http,409,'The final permission can be consumed only once');
  now+=6*60000;
  const report={...commit,status:'published',publicUrl:'https://www.instagram.com/p/fixture_only/'};
  const reported=await call(references.postId,'report',report);assert.equal(reported.http,200);assert.equal(reported.post.feedback.status,'failed','A feedback failure cannot erase a confirmed fixture receipt');assert.equal((await call(references.postId,'report',report)).duplicate,true);assert.equal(confirmed,1);
  assert.equal((await call(references.postId,'report',{...report,publicUrl:'https://www.instagram.com/p/different_fixture/'})).http,409);
  throw Error('Mock relay lost its response after the receipt was stored');
 }});
 assert.equal(response.post.status,'published_by_external_worker');assert(response.post.publishedAt);assert.equal(stages,1);assert.equal(transports,1);
 // A relay's claimed success is not a worker receipt and cannot turn green.
 const second=owner();await authorize(second);const pending=await deliverApprovedInstagram(second,{...deps,transport:async()=>({ok:true,status:'published_by_external_worker',url:'https://www.instagram.com/p/not_evidence/'})});assert.equal(pending.post.publishedAt,null);assert.equal(pending.post.workerReceipt,undefined);assert.equal(pending.result.pending,true);assert(incidents.some(event=>event.code==='PUBLICATION_RECEIPT_PENDING'));
 const before=rows.size;await deliverApprovedInstagram(second,{...deps,transport:async()=>{throw Error('Must not dispatch twice');}});assert.equal(rows.size,before);
 let escaped=0;const guarded=guardN8nFetch({n8nUrl:'https://relay.example.test',policy,fetchImpl:async()=>{escaped++;return{ok:true};},verifyJobDispatch:async()=>false});await assert.rejects(()=>guarded('https://relay.example.test/webhook/instagram',{method:'POST',body:'{}'}));assert.equal(escaped,0);
 console.log('PASS: isolated job protocol uses authoritative payload/media/account, persists before the mocked relay, verifies final DOM text and media proof, consumes one final permission, retains late receipts and never trusts relay-only success. Zero external requests, browsers, clicks or messages.');
}finally{await new Promise(r=>server.close(r));await fs.rm(directory,{recursive:true,force:true});}
