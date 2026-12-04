import assert from 'node:assert/strict';
import {boundedMessages} from '../brain/context.mjs';
import {generationEvidence,generationSources,generationHash,MAX_GENERATION_RECORD_BYTES} from '../brain/generation-evidence.mjs';
import {instruccionVoz} from '../mivoz.mjs';

const voice={ejemplos:[],reglas:'Usa español de España.',lecciones:[{id:'one',texto:'Evita promesas sin pruebas.',activa:true,correctionId:'correction-one'},{id:'off',texto:'Regla desactivada',activa:false}],correcciones:[]};
const source=generationSources({value:voice,version:7},{rules:[{id:'knowledge-one',text:'Cita el material recibido.'}]});
assert.equal(source.voiceSource.documentVersion,7);assert.equal(source.voiceSource.schemaValid,true);assert.deepEqual(source.voiceSource.selectedLessonIds,['one']);assert(!source.sourceRules.some(r=>r.id==='off'));
const instructions=await instruccionVoz({voiceSnapshot:voice});assert(instructions.includes('[one]'));assert(!instructions.includes('Regla desactivada'));
const requestJson=JSON.stringify({model:'fixture',messages:boundedMessages([{role:'system',content:instructions},{role:'user',content:'Material de prueba'}]),response_format:{type:'json_object'}});
const responseJson=' '+JSON.stringify({id:'fixture-response',choices:[{message:{content:'  {"texto":"Resultado"}  '}}]})+' ';
const evidence=generationEvidence({generationId:'fixture',requestJson,responseJson,httpStatus:200,responseOk:true,requestDispatched:true,...source});
assert.equal(evidence.requestJson,requestJson,'Preserve the exact dispatched body, including JSON order');assert.equal(evidence.responseJson,responseJson,'Preserve the provider response bytes as text, including whitespace');
assert.equal(evidence.requestHash,generationHash(requestJson));assert.equal(evidence.responseHash,generationHash(responseJson));assert.equal(evidence.returnedOutputText,'{"texto":"Resultado"}');assert.equal(evidence.outputHash,generationHash(evidence.returnedOutputText));assert.deepEqual(evidence.sourceChecks,[{type:'json_object'}]);
voice.lecciones[0].texto='Cambió después';source.sourceRules[0].text='Otro cambio';assert.equal(evidence.sourceRules[0].text,'Evita promesas sin pruebas.','Evidence must retain the exact source snapshot');
const missing=generationSources(null);assert.equal(missing.voiceSource.exists,false);assert.equal(missing.voiceSource.schemaValid,false);assert.deepEqual(missing.voiceSource.selectedLessonIds,[]);
const invalid=generationSources({value:{reglas:'algo'},version:1});assert.equal(invalid.voiceSource.schemaValid,false,'Missing collections do not masquerade as a valid empty voice');
const failure=generationEvidence({requestJson,responseJson:'{"error":{"message":"fixture-only"}}',httpStatus:429,requestDispatched:true,error:new Error('fixture-only')});assert.equal(failure.status,'failed');assert.equal(failure.returnedOutputText,null);assert.equal(failure.httpStatus,429);assert.equal(failure.providerResponded,true);
const notSent=generationEvidence({requestJson,error:new Error('Missing fixture key')});assert.equal(notSent.requestDispatched,false);assert.equal(notSent.providerResponded,false);
const huge=generationEvidence({requestJson:JSON.stringify({messages:[{role:'system',content:'x'.repeat(MAX_GENERATION_RECORD_BYTES)}]}),responseJson,httpStatus:200,responseOk:true});assert.equal(huge.evidenceComplete,false);assert.equal(huge.requestJson,null);assert(huge.requestHash);assert.equal(huge.returnedOutputText,null,'Never silently truncate a payload then claim complete evidence');
// The observer retains omissions after the real budget function; it never reinserts rules.
const clipped=JSON.stringify({messages:boundedMessages([{role:'system',content:'x'.repeat(80000)+'\n[one] Evita promesas sin pruebas.'}])});
const clipEvidence=generationEvidence({requestJson:clipped,responseJson,httpStatus:200,responseOk:true,...generationSources({value:{...voice,lecciones:[{id:'one',texto:'Evita promesas sin pruebas.'}]},version:8})});
assert(!JSON.parse(clipEvidence.requestJson).messages[0].content.includes('[one]'));assert.equal(clipEvidence.sourceRules[0].id,'one','The independent auditor must be able to detect the omitted rule');
console.log('PASS: exact final request/response/output hashes, frozen voice version and selected rules, real budget omissions, empty/invalid sources, provider failures and explicit oversize evidence. No network, models or database.');
