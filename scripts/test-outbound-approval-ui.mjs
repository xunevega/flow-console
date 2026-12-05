import assert from 'node:assert/strict';
import {confirmOutboundIntent,withOutboundApproval} from '../src/outbound-approval.js';
const previous=globalThis.window,calls=[];let prompts=0;
try{
  globalThis.window={confirm:()=>{prompts++;return true;}};
  const api=async(path,options)=>{calls.push({path,options});if(path==='/outbound/check')return{eligible:true,scopeHash:'fixture-scope'};if(path==='/outbound/session')return{csrfToken:'fixture-csrf'};if(path==='/outbound/authorize')return{approvalToken:'fixture-grant',scopeHash:'fixture-scope'};return{ok:true};};
  const descriptor={operation:'newsletter.test',resourceId:'one',payload:{baseHash:'saved-content'},path:'/newsletter/numeros/one/prueba'};
  assert.equal(confirmOutboundIntent({isTrusted:false},descriptor),null);assert.equal(calls.length,0);assert.equal(prompts,0);
  const intent=confirmOutboundIntent({isTrusted:true},descriptor);assert.equal(prompts,0,'A trusted click alone must not show approval before provenance is checked');
  await withOutboundApproval(api,descriptor,intent);
  assert.deepEqual(calls.map(v=>v.path),['/outbound/check','/outbound/session','/outbound/authorize','/newsletter/numeros/one/prueba']);assert.equal(prompts,0);
  assert.deepEqual(JSON.parse(calls[2].options.body),{operation:'newsletter.test',resourceId:'one',payload:{baseHash:'saved-content'},expectedScopeHash:'fixture-scope'});
  assert.equal(calls[3].options.headers['x-flow-approval'],'fixture-grant');
  await assert.rejects(withOutboundApproval(api,descriptor,intent),/Vuelve a pulsar/);assert.equal(calls.length,4);
  const probeCalls=[];await assert.rejects(withOutboundApproval(async path=>{probeCalls.push(path);throw Error('PROBE_CANNOT_REQUEST_APPROVAL');},descriptor,confirmOutboundIntent({isTrusted:true},descriptor)),/PROBE/);
  assert.deepEqual(probeCalls,['/outbound/check']);assert.equal(prompts,0,'A rejected probe never shows an approval dialog');
  calls.length=0;let finalCalled=false;
  const denied=async path=>{if(path==='/outbound/check')return{eligible:false};finalCalled=true;};
  await assert.rejects(withOutboundApproval(denied,descriptor,confirmOutboundIntent({isTrusted:true},descriptor)),/no cumple/);assert.equal(finalCalled,false);
  // Only a scope conflict may retry, once, and only for the original exact
  // scope. A second check cannot turn the first click into a different grant.
  async function retryCase({changed=false,status=409,code='SCOPE_CHANGED',failAgain=false,eligible=true}={}){
    let checks=0,authorizations=0,deliveries=0;
    const conflict=Object.assign(new Error('Scope conflict'),{status,response:{code}});
    const retryApi=async(route,options)=>{
      if(route==='/outbound/check')return{eligible:++checks===1||eligible,scopeHash:checks>1&&changed?'different-media-or-account':'reviewed-scope'};
      if(route==='/outbound/session')return{csrfToken:'fixture-csrf'};
      if(route==='/outbound/authorize'){
        assert.equal(JSON.parse(options.body).expectedScopeHash,'reviewed-scope','A retry cannot grant a new scope');
        if(++authorizations===1||failAgain)throw conflict;
        return{approvalToken:'retried-grant',scopeHash:'reviewed-scope'};
      }
      assert.equal(route,descriptor.path);deliveries++;return{ok:true};
    };
    const result=await withOutboundApproval(retryApi,descriptor,confirmOutboundIntent({isTrusted:true},descriptor)).then(()=>({ok:true}),error=>({ok:false,error}));
    return{...result,checks,authorizations,deliveries};
  }
  const recovered=await retryCase();assert.equal(recovered.ok,true);assert.equal(recovered.checks,2);assert.equal(recovered.authorizations,2);assert.equal(recovered.deliveries,1);
  const changed=await retryCase({changed:true});assert.equal(changed.ok,false);assert.equal(changed.checks,2);assert.equal(changed.authorizations,1);assert.equal(changed.deliveries,0);
  const unavailable=await retryCase({eligible:false});assert.equal(unavailable.ok,false);assert.equal(unavailable.authorizations,1);assert.equal(unavailable.deliveries,0);
  for(const options of [{code:'OTHER_CONFLICT'},{code:null},{status:403}]){
    const deniedRetry=await retryCase(options);assert.equal(deniedRetry.ok,false);assert.equal(deniedRetry.checks,1);assert.equal(deniedRetry.authorizations,1);assert.equal(deniedRetry.deliveries,0);
  }
  const bounded=await retryCase({failAgain:true});assert.equal(bounded.ok,false);assert.equal(bounded.checks,2);assert.equal(bounded.authorizations,2);assert.equal(bounded.deliveries,0);
  assert.equal(prompts,0,'Recovery must not add another confirmation');
  console.log('PASS: explicit final click authorizes one exact delivery; server provenance is checked before any grant; rejected probes cause zero prompts; denied checks never invoke the final action. Mock API only.');
}finally{if(previous===undefined)delete globalThis.window;else globalThis.window=previous;}
