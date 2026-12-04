// Isolated service contracts. All model calls are stubs; no network, database,
// browser, email, social actuator or authorization issuer is available here.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {createEditorialReviewer,postgresEditorialReviewStore} from '../brain/editorial-review.mjs';
import {DEFAULT_EDITORIAL_CONTROL} from '../brain/editorial-agent.mjs';
import {ensureNewsletterContent,NEWSLETTER_BODY_INVITATION,NEWSLETTER_FOOTER} from '../publication-content.mjs';

const clone=value=>structuredClone(value),sentence='Un proceso útil se diseña antes de automatizarlo.';
const keys=['purpose','attention','technicalReserve','programmingBridge'];
const goodCriteria=(quote=sentence)=>Object.fromEntries(keys.map(key=>[key,{status:'pass',quote,reason:'La pieza aporta un criterio concreto y comprensible.',suggestion:''}]));
const response=criteria=>({text:JSON.stringify({criteria}),generationId:'local-generation'});
const adviceOnly=report=>{for(const key of ['approvalId','approvalToken','scopeHash','canPublish','authorized'])assert.equal(Object.hasOwn(report,key),false,'An editorial result is advice, never permission to publish');};
function memoryStore(){
 const records=new Map(),claimedKeys=new Set();let failClaim=false,failFinish=false;
 return{records,claimedKeys,setFailClaim:value=>{failClaim=value;},setFailFinish:value=>{failFinish=value;},
  async get(key){return records.has(key)?clone(records.get(key)):claimedKeys.has(key)?{status:'expired',ready:false,error:'Receipt no longer retained'}:null;},
  async claim(key,record){if(failClaim)throw Error('Local reservation failure');if(claimedKeys.has(key))return{claimed:false,record:await this.get(key)};claimedKeys.add(key);records.set(key,clone(record));return{claimed:true,record:clone(record)};},
  async finish(key,record){if(failFinish)throw Error('Local receipt failure');const current=records.get(key);if(current?.status==='processing')records.set(key,clone(record));return this.get(key);},
 };
}
function setup({model,store=memoryStore()}={}){
 let clock=Date.parse('2026-12-04T10:00:00Z'),calls=0;const requests=[];
 const settings={version:3,value:{rules:{linkedin:'Referencia privada de estilo OWNER_RULE_ONLY'},editorialControl:{...DEFAULT_EDITORIAL_CONTROL}}};
 const voice={version:7,value:{reglas:'Regla privada OWNER_VOICE_ONLY',lecciones:[{id:'one',texto:'No inventes beneficios medidos.',activa:true,correctionId:'correction',before:'DO_NOT_SEND_CORRECTION_BEFORE',after:'DO_NOT_SEND_CORRECTION_AFTER'}],ejemplos:Array.from({length:5},(_,i)=>({id:'example-'+i,texto:'Ejemplo íntegro '+i,donde:'Referencia'})),correcciones:[]}};
 const dependencies={readSettings:async()=>settings,readVoice:async()=>voice,store,now:()=>clock,modelReview:async args=>{calls++;requests.push(args);assert([...store.records.values()].some(record=>record.status==='processing'),'A durable reservation must precede the model call');return model?model(args):response(goodCriteria());}};
 return{reviewer:createEditorialReviewer(dependencies),dependencies,settings,voice,store,requests,calls:()=>calls,advance:ms=>{clock+=ms;}};
}
const payload=()=>({targetId:'instagram',caption:ensureNewsletterContent(sentence).text,imageUrl:'https://fixture.invalid/frozen-image',captionHtml:'',options:{title:'Una idea antes de automatizar'}});
const oldFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('No external network in editorial review fixtures');};
try{
 const f=setup(),p=payload(),unchanged=clone(p);const missing=await f.reviewer.check(p);assert.equal(missing.ready,false);assert.equal(missing.status,'not_reviewed');assert.equal(missing.coverage.captionReviewed,false);assert.equal(f.calls(),0);
 const [first,concurrent]=await Promise.all([f.reviewer.review(p),f.reviewer.review(p)]);assert.equal(first.ready,true);assert.equal(concurrent.ready,true);assert.equal(f.calls(),1);assert.equal(concurrent.cached,true);assert.equal(first.contract.maxModelCalls,1);assert(first.contract.maxOutputTokens<=2000);assert.equal(first.contract.mediaReviewed,false);assert.equal(first.contract.truthVerified,false);assert.equal(first.coverage.captionReviewed,true);assert.equal(first.coverage.titleReviewed,true);assert.equal(first.coverage.htmlReviewed,false);assert.deepEqual(p,unchanged,'Review must not rewrite the publication');
 assert.equal((await f.reviewer.review(p)).cached,true);assert.equal((await f.reviewer.check(p)).ready,true);assert.equal(f.calls(),1);
 const legacyControl={...DEFAULT_EDITORIAL_CONTROL};delete legacyControl.reviewRequired;
 const canonical=value=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
 const legacyPolicyHash=crypto.createHash('sha256').update(JSON.stringify(canonical({control:legacyControl,rules:f.settings.value.rules}))).digest('hex');
 assert.equal(first.contract.policyHash,legacyPolicyHash,'Making advice optional preserves existing observations without another model call');
 assert(!JSON.stringify(first).includes('OWNER_RULE_ONLY'));assert(!JSON.stringify(first).includes('OWNER_VOICE_ONLY'));assert(!JSON.stringify(first).includes('approvalToken'));assert(!JSON.stringify(first).includes('settingsSnapshot'));
 adviceOnly(first);adviceOnly(missing);
 const request=f.requests[0];assert.equal(request.editorialScope,'review');assert.equal(request.editorialTarget,'instagram');assert.equal(request.editorialReviewSources.voiceSnapshot.version,7);assert.equal(request.json,true);assert(request.messages[1].content.startsWith('BORRADOR EXACTO'));assert(request.messages[0].content.includes('No inventes beneficios medidos.'));assert(request.messages[0].content.includes('Ejemplo íntegro 3'));assert(!request.messages[0].content.includes('Ejemplo íntegro 4'));assert(!request.messages[0].content.includes('DO_NOT_SEND_CORRECTION_BEFORE'));
 for(const change of [value=>{value.caption+=' Otra frase.';},value=>{value.imageUrl+='-different';},value=>{value.captionHtml='<p>Versión HTML diferente</p>';},value=>{value.options.title+=' diferente';}]){const changed=clone(p);change(changed);assert.equal((await f.reviewer.check(changed)).ready,false);assert.equal(f.calls(),1,'Check must never invoke the model');}
 f.settings.version++;assert.equal((await f.reviewer.check(p)).ready,false);await f.reviewer.review(p);assert.equal(f.calls(),2);f.voice.version++;assert.equal((await f.reviewer.check(p)).ready,false);await f.reviewer.review(p);assert.equal(f.calls(),3);f.voice.value.reglas+=' Cambio sin versión';assert.equal((await f.reviewer.check(p)).ready,false,'Voice content hash also binds the snapshot');

 let entered,release;const started=new Promise(resolve=>{entered=resolve;}),slow=setup({model:async()=>{entered();await new Promise(resolve=>{release=resolve;});return response(goodCriteria());}});
 const pending=slow.reviewer.review(payload());await started;const another=createEditorialReviewer(slow.dependencies);const cross=await another.review(payload());assert.equal(cross.status,'processing');assert.equal(slow.calls(),1,'Separate service instances must share the durable claim');
 const originalVoice=slow.requests[0].editorialReviewSources.voiceSnapshot.value.reglas;slow.voice.value.reglas='Changed while the model waits';assert.equal(slow.requests[0].editorialReviewSources.voiceSnapshot.value.reglas,originalVoice);release();await pending;

 for(const makeBad of [()=>response({...goodCriteria(),purpose:{...goodCriteria().purpose,quote:NEWSLETTER_BODY_INVITATION}}),()=>response({...goodCriteria(),attention:{...goodCriteria().attention,quote:'Fabricated literal'}}),()=>response({...goodCriteria(),purpose:{...goodCriteria().purpose,status:'not_applicable',quote:'',reason:'No aplica'}}),()=>({text:JSON.stringify({ready:true,criteria:goodCriteria()})}),()=>({text:'not JSON'}),()=>response({purpose:goodCriteria().purpose})]){
  const bad=setup({model:async()=>makeBad()}),result=await bad.reviewer.review(payload());assert.equal(result.ready,false);assert.equal(result.status,'failed');assert.equal(result.coverage.captionReviewed,false);await bad.reviewer.review(payload());await bad.reviewer.check(payload());assert.equal(bad.calls(),1,'Malformed reviews cannot be retried automatically on the same key');
 }
 const titleQuote='Una idea antes de automatizar',titleReview=setup({model:async()=>response(goodCriteria(titleQuote))});assert.equal((await titleReview.reviewer.review(payload())).ready,true,'A real publication title can carry the hook');
 const notTechnical=setup({model:async()=>response({...goodCriteria(),technicalReserve:{status:'not_applicable',quote:'',reason:'Es una reflexión personal, sin un desarrollo técnico que reservar.',suggestion:''},programmingBridge:{status:'not_applicable',quote:'',reason:'El tema personal no ofrece una conexión pertinente con programación.',suggestion:''}})});assert.equal((await notTechnical.reviewer.review(payload())).ready,true);
 const revise=setup({model:async()=>response({...goodCriteria(),attention:{status:'revise',quote:'',reason:'Falta un inicio con interés reconocible.',suggestion:'Abre con la pregunta concreta que resuelve el texto.'}})});const revised=await revise.reviewer.review(payload());assert.equal(revised.ready,false);assert.equal(revised.status,'revise');assert.equal(revised.coverage.captionReviewed,true);adviceOnly(revised);
 const offline=setup({model:async()=>{throw Error('Local unavailable model fixture');}});const failedAdvice=await offline.reviewer.review(payload());assert.equal(failedAdvice.status,'failed');adviceOnly(failedAdvice);await offline.reviewer.review(payload());assert.equal(offline.calls(),1);
 const noSource=setup();const unavailable=createEditorialReviewer({...noSource.dependencies,readSettings:async()=>{throw Error('No settings available in isolated fixture');}});const unavailableAdvice=await unavailable.review(payload());assert.equal(unavailableAdvice.status,'unavailable');assert.equal(unavailableAdvice.ready,false);adviceOnly(unavailableAdvice);assert.equal(noSource.calls(),0);

 let enteredStale,releaseStale;const staleStarted=new Promise(resolve=>{enteredStale=resolve;}),stale=setup({model:async()=>{enteredStale();await new Promise(resolve=>{releaseStale=resolve;});return response(goodCriteria());}});
 const late=stale.reviewer.review(payload());await staleStarted;stale.advance(120001);assert.equal((await stale.reviewer.check(payload())).status,'failed');releaseStale();assert.equal((await late).ready,false,'A late model result cannot revive an expired reservation');assert.equal(stale.calls(),1);
 let elapsed;elapsed=setup({model:async()=>{elapsed.advance(120001);return response(goodCriteria());}});assert.equal((await elapsed.reviewer.review(payload())).ready,false,'A late result cannot approve even if no check request expired it first');assert.equal(elapsed.calls(),1);
 const retained=setup();await retained.reviewer.review(payload());const retainedKey=[...retained.store.claimedKeys][0];retained.store.records.delete(retainedKey);assert.equal((await retained.reviewer.review(payload())).status,'expired');assert.equal(retained.calls(),1,'A pruned receipt keeps a permanent non-retryable key');
 const claimFailed=setup();claimFailed.store.setFailClaim(true);assert.equal((await claimFailed.reviewer.review(payload())).ready,false);assert.equal(claimFailed.calls(),0);
 const writeFailed=setup();writeFailed.store.setFailFinish(true);assert.equal((await writeFailed.reviewer.review(payload())).ready,false);assert.equal((await writeFailed.reviewer.review(payload())).status,'processing');assert.equal(writeFailed.calls(),1);
 const noBody=setup();const footer=payload();footer.caption=NEWSLETTER_FOOTER;assert.equal((await noBody.reviewer.review(footer)).status,'failed');assert.equal(noBody.calls(),0,'A newsletter template or title alone is not reviewable content');
 const huge=setup();huge.voice.value.reglas='x'.repeat(100000);assert.equal((await huge.reviewer.review(payload())).status,'failed');assert.equal(huge.calls(),0,'No model approval is possible after truncating voice or draft');
 const full=setup({model:async args=>{assert(args.messages[1].content.includes('a'.repeat(30000)));return response(goodCriteria('a'.repeat(20)));}});const fullPayload=payload();fullPayload.caption='a'.repeat(30000);assert.equal((await full.reviewer.review(fullPayload)).ready,true);assert.equal(full.calls(),1);
 const tooLong=payload();tooLong.caption='x'.repeat(30001);await assert.rejects(full.reviewer.review(tooLong),error=>error.status===400);
 let databaseCalls=0;const pg=postgresEditorialReviewStore({database:async()=>{databaseCalls++;throw Error('Database intentionally unavailable');}});assert.equal(databaseCalls,0);await assert.rejects(pg.get('key'));assert.equal(databaseCalls,1,'Store initialization is lazy and never falls back to local or model work');
 console.log('PASS: durable-before-model editorial review, one call per exact revision/policy/voice, concurrent/cache/check/stale/expired/failure behavior, literal non-CTA and title quotes, frozen snapshots, no truncation approvals, safe receipts and no output authority. All models/stores mocked; no external calls or database.');
}finally{globalThis.fetch=oldFetch;}
