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
  console.log('PASS: explicit final click authorizes one exact delivery; server provenance is checked before any grant; rejected probes cause zero prompts; denied checks never invoke the final action. Mock API only.');
}finally{if(previous===undefined)delete globalThis.window;else globalThis.window=previous;}
