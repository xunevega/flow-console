// Permission-policy unit checks only. No HTTP, model, email or social actuator.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createOutboundApproval,guardN8nFetch} from '../outbound-approval.mjs';
const directory=await fs.mkdtemp(path.join(os.tmpdir(),'flow-permission-policy-'));
let now=1000000,quarantined=false,synthetic=false,counter=0;const alerts=[];
const req=()=>({human:true,cookie:'unit-session',headers:{origin:'https://flow.example.test'}});
const policy=createOutboundApproval({directory,secret:'unit-secret',clock:()=>now,humanSession:r=>r.human,sessionToken:r=>r.cookie,expectedOrigin:()=> 'https://flow.example.test',ttlMs:1000,assertSafety:async()=>{if(quarantined)throw Object.assign(new Error('Quarantine'),{status:403,code:'OUTBOUND_QUARANTINED'});},onBlocked:async event=>alerts.push(event)});
policy.register('unit.local',({operation,resourceId,payload})=>({operation,resourceId,target:'memory-only',payload,provenance:{synthetic}}));
const descriptor={operation:'unit.local',resourceId:'counter',payload:{value:'reviewed',mediaHash:'frozen-local-bytes',recipients:['local-only']}};
async function grant(request=req(),input=descriptor){request.headers['x-flow-csrf']=policy.session(request).csrfToken;const authorization=await policy.authorize(request,input);request.headers['x-flow-approval']=authorization.approvalToken;return{request,authorization};}
const deny=fn=>assert.rejects(fn,error=>[403,409].includes(error.status));
try{
 await deny(()=>policy.authorize(null,descriptor));
 await deny(()=>policy.authorize({...req(),human:false},descriptor));
 await deny(()=>policy.authorize({...req(),headers:{origin:'https://other.example.test'}},descriptor));
 await deny(()=>policy.authorize(req(),descriptor));
 const bearer=req();bearer.headers.authorization='Bearer service-token';await deny(()=>grant(bearer));
 const robot=req();robot.headers['x-robot-token']='worker-token';await deny(()=>grant(robot));
 await deny(()=>policy.consume(req(),descriptor));assert.throws(()=>policy.assert('unit.local'));
 const first=await grant();const approval=await policy.consume(first.request,descriptor);assert.equal(approval.duplicate,false);
 await policy.run(approval,async()=>{policy.assert('unit.local');counter++;});assert.equal(counter,1);
 await policy.finish(approval,{ok:true,status:'local-counter',id:'local-only'});
 const replay=await policy.consume(first.request,descriptor);assert.equal(replay.duplicate,true);assert.equal(replay.receipt.result.status,'local-counter');assert.equal(counter,1);await deny(()=>policy.run(replay,()=>counter++));
 const changed=await grant();await deny(()=>policy.consume(changed.request,{...descriptor,payload:{...descriptor.payload,value:'different'}}));await deny(()=>policy.consume(changed.request,{...descriptor,payload:{...descriptor.payload,mediaHash:'changed-bytes'}}));await deny(()=>policy.consume(changed.request,{...descriptor,payload:{...descriptor.payload,recipients:['different']}}));
 const checked=await policy.check(changed.request,descriptor),alertsBefore=alerts.length;
 await assert.rejects(()=>policy.authorize(changed.request,{...descriptor,payload:{...descriptor.payload,mediaHash:'changed-at-same-url'},expectedScopeHash:checked.scopeHash}),error=>error.status===409&&error.code==='SCOPE_CHANGED');
 assert.equal(alerts.length,alertsBefore+1,'A changed exact scope must reach Atascos rather than disappear');assert.equal(alerts.at(-1).code,'SCOPE_CHANGED');
 policy.register('publication.publish',({payload})=>({target:payload.targetId,payload}));
 const publicationRequest=req();publicationRequest.headers['x-flow-csrf']=policy.session(publicationRequest).csrfToken;
 await deny(()=>policy.authorize(publicationRequest,{operation:'publication.publish',resourceId:'',expectedScopeHash:'stale',payload:{targetId:'linkedin',caption:'Texto nuevo no guardado',options:{title:'Título reconocible',privateToken:'must-not-leak'}}}));
 const publicationAlert=alerts.at(-1);assert.equal(publicationAlert.publication.title,'Título reconocible');assert.equal(publicationAlert.publication.targetName,'LinkedIn');assert.equal(publicationAlert.publication.excerpt,'Texto nuevo no guardado');assert.equal(publicationAlert.publication.postId,'');assert(!JSON.stringify(publicationAlert).includes('must-not-leak'));
 const other={...changed.request,cookie:'another-session'};await deny(()=>policy.consume(other,descriptor));
 const raced=await grant();const attempts=await Promise.allSettled([policy.consume(raced.request,descriptor),policy.consume(raced.request,descriptor)]);assert.equal(attempts.filter(v=>v.status==='fulfilled').length,1);
 const pending=await grant();await policy.consume(pending.request,descriptor);await deny(()=>policy.consume(pending.request,descriptor));
 const expired=await grant();now+=1001;await deny(()=>policy.consume(expired.request,descriptor));
 const revoked=await grant();quarantined=true;await deny(()=>policy.consume(revoked.request,descriptor));await deny(()=>grant());quarantined=false;
 synthetic=true;await assert.rejects(()=>grant(),error=>error.code==='PROBE_CANNOT_REQUEST_APPROVAL');synthetic=false;
 const mutable=await grant();const frozen=await policy.consume(mutable.request,descriptor);frozen.envelope.payload.value='changed-after-consume';await deny(()=>policy.run(frozen,()=>counter++));
 const paused=await grant();const accepted=await policy.consume(paused.request,descriptor);quarantined=true;await deny(()=>policy.run(accepted,()=>counter++));quarantined=false;
 assert.equal(counter,1);assert(alerts.some(v=>v.code==='PROBE_CANNOT_REQUEST_APPROVAL'));assert(alerts.some(v=>v.code==='OUTBOUND_QUARANTINED'));
 let mockTransportCalls=0;const guarded=guardN8nFetch({n8nUrl:'https://n8n.example.test',policy,fetchImpl:async()=>{mockTransportCalls++;return{ok:true};}});
 await deny(()=>guarded('https://n8n.example.test/webhook/opaque',{method:'POST'}));await deny(()=>guarded('https://n8n.example.test/api/v1/workflows/id/activate',{method:'POST'}));assert.equal(mockTransportCalls,0);
 // Hold a claim after its record read. A concurrent receipt must wait before
 // reading, then merge the newly saved lease rather than overwrite its proof.
 let holdClaim=false,enteredClaim,releaseClaim;const claimEntered=new Promise(resolve=>{enteredClaim=resolve;});
 const jobPayload={action:'publish',caption:'Local reviewed fixture',targetId:'instagram'},jobMedia=[{url:'local-fixture',sha256:'frozen-fixture',bytes:14}];
 const jobEnvelope={operation:'publication.publish',resourceId:'',target:'instagram',payload:jobPayload,media:jobMedia,transport:{accountId:'1234'}};
 const jobs=createOutboundApproval({directory:path.join(directory,'record-race'),secret:'unit-job-secret',clock:()=>now,humanSession:r=>r.human,sessionToken:r=>r.cookie,expectedOrigin:()=> 'https://flow.example.test',jobEnvelope:async()=>{if(holdClaim){enteredClaim();await new Promise(resolve=>{releaseClaim=resolve;});}return jobEnvelope;}});
 jobs.register('publication.publish',()=>jobEnvelope);const jobRequest=req(),jobDescriptor={operation:'publication.publish',payload:jobPayload};jobRequest.headers['x-flow-csrf']=jobs.session(jobRequest).csrfToken;
 const jobGrant=await jobs.authorize(jobRequest,jobDescriptor);jobRequest.headers['x-flow-approval']=jobGrant.approvalToken;const jobApproval=await jobs.consume(jobRequest,jobDescriptor),post={id:'local-job',approvalId:jobApproval.id};Object.assign(post,await jobs.bindJob(jobApproval,post));
 holdClaim=true;const claimPromise=jobs.claimJob(post,post.jobHash);await claimEntered;
 const recordFile=path.join(directory,'record-race','outbound-approvals',jobApproval.id+'.json'),originalRead=fs.readFile;let competingReads=0;
 fs.readFile=function(file,...args){if(file===recordFile)competingReads++;return originalRead.call(this,file,...args);};
 let finishPromise;
 try{finishPromise=jobs.finish(jobApproval,{ok:true,status:'local-receipt'});await Promise.resolve();assert.equal(competingReads,0,'Receipt read must wait for the full claim read/update/write');}
 finally{fs.readFile=originalRead;releaseClaim();}
 const [claimed]=await Promise.all([claimPromise,finishPromise]),record=JSON.parse(await fs.readFile(recordFile,'utf8'));
 assert.equal(record.status,'completed');assert.equal(record.receipt.result.status,'local-receipt');assert.equal(record.job.leaseToken,claimed.leaseToken);assert.equal(record.job.payloadHash,claimed.payloadHash);assert.deepEqual(record.job.media,jobMedia);assert.equal(record.job.accountId,'1234');
 console.log('PASS: local permission policy defaults deny; cookie/origin/CSRF, one-use signed scope, replay, content/media/recipient binding, expiry, quarantine, synthetic lineage and concurrent consumption. No HTTP or outbound actuator was called.');
}finally{await fs.rm(directory,{recursive:true,force:true});}
