import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {historicalEvidenceHash,validateHistoricalCorrectionBundle,recoverHistoricalCorrections} from '../brain/historical-corrections.mjs';

globalThis.fetch=async()=>{throw Error('Network/model providers blocked in historical recovery tests');};
const priorRole=process.env.FLOW_ROLE;process.env.FLOW_ROLE='brain';
const directory=await fs.mkdtemp(path.join(os.tmpdir(),'flow-historical-recovery-'));
const importedAt='2026-12-04T10:00:00.000Z';
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
function bundle({start=100,texts=['Borrador original.\n\nSegundo párrafo.','Borrador corregido.\n\nSegundo párrafo.'],times}={}){
 const events=texts.map((value,i)=>{
  const raw=JSON.stringify({id:start+i,kind:i%2?'keyboard.text_input':'keyboard.shortcut',timestamp:times?.[i]||`2026-12-03T14:16:${String(30+i).padStart(2,'0')}Z`,app:{bundleIdentifier:'com.brave.Browser',name:'Brave Browser',processIdentifier:123},window:{url:'https://flow-console-production.up.railway.app/',windowID:456},keyboard:{target:{role:'AXTextArea',value}}});
  return {line:10+i,sha256:hash(raw),raw};
 });
 const recoveryEvidence={schemaVersion:1,kind:'observed-editor-edit',sourceFileHash:hash('Controlled source file; not production history'),sourceFile:'/Users/fixture/Library/Group Containers/fixture/Library/Caches/ComputerUse/Skysight/segments/2026-12-03T14-10-00Z/events.jsonl',sourceSegment:'2026-12-03T14-10-00Z',events,beforeEventId:start,afterEventId:start+texts.length-1,recoveredAt:'2026-12-04T09:00:00.000Z',authorship:'local-session-observed',historicalRegistration:'NO_COMPROBADO',historicalLearning:'NO_COMPROBADO'};
 recoveryEvidence.evidenceHash=historicalEvidenceHash(recoveryEvidence);
 return {schemaVersion:1,label:'Edición controlada para comprobar conservación',channel:'instagram',recoveryEvidence};
}
const reseal=b=>{b.recoveryEvidence.evidenceHash=historicalEvidenceHash(b.recoveryEvidence);return b;};
function changeEvent(b,index,fn){const item=b.recoveryEvidence.events[index],event=JSON.parse(item.raw);fn(event);item.raw=JSON.stringify(event);item.sha256=hash(item.raw);return reseal(b);}
const voice=()=>({reglas:'Reglas exactas del autor, sin sustituir ni inferir preferencias.',ejemplos:Array.from({length:7},(_,i)=>({id:'example-'+i,texto:'Texto completo del autor '+i+'\n\nCon formato conservado.',fecha:'2026-11-20T10:00:00Z'})),lecciones:[{id:'lesson-existing',texto:'Una regla previa que se conserva.',activa:false}],correcciones:[{id:'existing-correction',before:'Una versión anterior',after:'Su versión posterior',status:'no_lessons',lessonIds:[],lessons:[]}],correctionCoverage:{version:1,initializedAt:'2026-12-04T08:30:00Z',historyBefore:'unknown',sourceVersion:1},futureMetadata:{preserve:['all','fields']}});
try{
 const original=bundle({texts:['Texto privado del fixture 😀\n\nSegundo párrafo.','Texto privado del fixture 😀\n\nSegundo párrafo.','Texto privado del fixture ✨\n\nSegundo párrafo.'],times:['2026-12-03T14:16:30Z','2026-12-03T14:16:30Z','2026-12-03T14:16:31Z']});
 const record=validateHistoricalCorrectionBundle(original);
 assert.equal(record.before,JSON.parse(original.recoveryEvidence.events[0].raw).keyboard.target.value);
 assert.equal(record.after,JSON.parse(original.recoveryEvidence.events[2].raw).keyboard.target.value);
 assert.equal(record.recoveryEvidence.events.length,3,'Unchanged cursor/shortcut observations must remain intact');
 assert.equal(record.status,'recovered');assert.equal(record.originalGeneration,'NO_COMPROBADO');assert.equal(record.generatedOriginal,undefined);assert.equal(record.analysisStatus,'not_performed');assert.deepEqual(record.lessons,[]);assert.equal(record.retryable,false);
 const whitespace=bundle({start:200,texts:['Párrafo uno.\nPárrafo dos.','Párrafo uno.\n\nPárrafo dos.']});
 assert.notEqual(validateHistoricalCorrectionBundle(whitespace).before,validateHistoricalCorrectionBundle(whitespace).after);
 const bad=[];
 const hashTamper=structuredClone(original);hashTamper.recoveryEvidence.events[0].raw+=' ';bad.push(hashTamper);
 const evidenceTamper=structuredClone(original);evidenceTamper.recoveryEvidence.sourceFileHash=hash('Changed full-file hash');bad.push(evidenceTamper);
 bad.push(changeEvent(structuredClone(original),1,e=>{e.window.windowID++;}));
 bad.push(changeEvent(structuredClone(original),1,e=>{e.app.processIdentifier++;}));
 bad.push(changeEvent(structuredClone(original),1,e=>{e.window.url='http://localhost:14404/';}));
 bad.push(changeEvent(structuredClone(original),1,e=>{e.keyboard.target.role='AXTextField';}));
 bad.push(changeEvent(structuredClone(original),1,e=>{e.id=100;}));
 bad.push(changeEvent(structuredClone(original),2,e=>{e.timestamp='2026-12-03T14:16:29Z';}));
 const lineOrder=structuredClone(original);lineOrder.recoveryEvidence.events[1].line=10;bad.push(reseal(lineOrder));
 const wrongBoundary=structuredClone(original);wrongBoundary.recoveryEvidence.beforeEventId=101;bad.push(reseal(wrongBoundary));
 const crossSegment=structuredClone(original);crossSegment.recoveryEvidence.sourceSegment='2026-12-03T15-10-00Z';bad.push(reseal(crossSegment));
 const falseClaim=structuredClone(original);falseClaim.recoveryEvidence.historicalLearning='PASS';bad.push(reseal(falseClaim));
 const suppliedText=structuredClone(original);suppliedText.before='Caller text must not replace the observation';bad.push(suppliedText);
 const same=bundle({texts:['Sin cambio','Sin cambio']});bad.push(same);
 const wrongProof=structuredClone(original);wrongProof.recoveryEvidence.publicationEvidence={source:'retained-publication-record',postId:'publication-1',captionHash:hash('A different publication')};bad.push(reseal(wrongProof));
 for(const candidate of bad)assert.throws(()=>validateHistoricalCorrectionBundle(candidate),e=>e.code==='INVALID_RECOVERY_EVIDENCE');
 const evidenceTooLarge=bundle({texts:Array.from({length:9},(_,i)=>String(i)+'x'.repeat(47000))});
 assert.throws(()=>validateHistoricalCorrectionBundle(evidenceTooLarge),/400.000 bytes/);
 const rowTooLarge=bundle({texts:Array.from({length:7},(_,i)=>String(i)+'x'.repeat(49899))});
 assert(Buffer.byteLength(JSON.stringify(rowTooLarge.recoveryEvidence),'utf8')<400000);
 assert.throws(()=>validateHistoricalCorrectionBundle(rowTooLarge),/450.000 bytes/);
 const proof=structuredClone(original);proof.recoveryEvidence.publicationEvidence={source:'retained-publication-record',postId:'publication-1',captionHash:hash(record.after),status:'published_by_user_confirmation',publishedAt:'2026-12-03T15:00:00Z',publicUrl:'https://www.instagram.com/p/fixture-reference/'};reseal(proof);
 assert.deepEqual(validateHistoricalCorrectionBundle(proof).recoveryEvidence.publicationEvidence,proof.recoveryEvidence.publicationEvidence);

 let current={value:voice(),version:10},writes=0;
 const baseline=structuredClone(current.value);
 const read=async()=>structuredClone(current);
 const write=async(name,value,options)=>{
  assert.equal(name,'mi-voz.json');assert.deepEqual(options,{expectedVersion:current.version});
  const backups=await fs.readdir(path.join(directory,'historical-correction-backups'));
  const saved=await Promise.all(backups.map(async n=>JSON.parse(await fs.readFile(path.join(directory,'historical-correction-backups',n),'utf8'))));
  assert(saved.some(x=>x.sourceVersion===current.version&&JSON.stringify(x.original)===JSON.stringify(current.value)),'A complete native backup must finish before the CAS write');
  current={value:structuredClone(value),version:current.version+1};writes++;return current.version;
 };
 const result=await recoverHistoricalCorrections({dataDirectory:directory,bundles:[original,whitespace,original],read,write,clock:()=>importedAt});
 assert.equal(result.addedCount,2);assert.equal(result.duplicateCount,1);assert.equal(writes,1);assert.equal(current.value.correcciones.length,3);
 assert.deepEqual(current.value.ejemplos,baseline.ejemplos);assert.equal(current.value.reglas,baseline.reglas);assert.deepEqual(current.value.lecciones,baseline.lecciones);assert.deepEqual(current.value.correctionCoverage,baseline.correctionCoverage);assert.deepEqual(current.value.futureMetadata,baseline.futureMetadata);assert.deepEqual(current.value.correcciones.at(-1),baseline.correcciones[0]);
 const saved=current.value.correcciones.find(c=>c.id===record.id);assert.equal(saved.createdAt,importedAt);assert.equal(saved.importedAt,importedAt);assert.equal(saved.sourceEditedAt,'2026-12-03T14:16:31Z');assert.deepEqual(saved.recoveryEvidence,original.recoveryEvidence);assert.equal(saved.recoveryEvidence.recoveredAt,'2026-12-04T09:00:00.000Z');
 assert.equal((await fs.stat(result.backupPath)).mode&0o777,0o600);assert.equal((await fs.stat(path.dirname(result.backupPath))).mode&0o777,0o700);assert.deepEqual(JSON.parse(await fs.readFile(result.backupPath,'utf8')).original,baseline);
 assert(!JSON.stringify(result).includes(record.before));assert(!JSON.stringify(result).includes('"raw"'));
 const again=await recoverHistoricalCorrections({dataDirectory:directory,bundles:[original,whitespace],read,write,clock:()=> '2027-01-01T00:00:00Z'});assert.equal(again.changed,false);assert.equal(again.addedCount,0);assert.equal(again.duplicateCount,2);assert.equal(writes,1);assert.equal((await fs.readdir(path.dirname(result.backupPath))).length,1);assert.equal(again.records[0].importedAt,importedAt);
 const repacked=structuredClone(original);repacked.recoveryEvidence.recoveredAt='2026-12-04T09:30:00Z';reseal(repacked);
 assert.equal(validateHistoricalCorrectionBundle(repacked).id,record.id,'A new reconstruction date must not create another identity for the same retained chain');
 assert.equal(validateHistoricalCorrectionBundle(repacked).fingerprint,record.fingerprint);assert.notEqual(repacked.recoveryEvidence.evidenceHash,original.recoveryEvidence.evidenceHash);
 await assert.rejects(recoverHistoricalCorrections({dataDirectory:directory,bundles:[repacked],read,write,clock:()=>importedAt}),e=>e.code==='RECOVERY_CONFLICT');assert.equal(writes,1);
 const augmented=structuredClone(original);augmented.recoveryEvidence.publicationEvidence=proof.recoveryEvidence.publicationEvidence;reseal(augmented);
 assert.equal(validateHistoricalCorrectionBundle(augmented).id,record.id);assert.equal(validateHistoricalCorrectionBundle(augmented).fingerprint,record.fingerprint);
 await assert.rejects(recoverHistoricalCorrections({dataDirectory:directory,bundles:[augmented],read,write,clock:()=>importedAt}),e=>e.code==='RECOVERY_CONFLICT');assert.equal(writes,1);
 let invalidWrites=0;
 const wrongExisting=structuredClone(current);wrongExisting.value.correcciones[0].after='A silently overwritten edit';
 await assert.rejects(recoverHistoricalCorrections({dataDirectory:directory,bundles:[original],read:async()=>wrongExisting,write:async()=>invalidWrites++,clock:()=>importedAt}),e=>e.code==='RECOVERY_CONFLICT');
 await assert.rejects(recoverHistoricalCorrections({dataDirectory:directory,bundles:[original],read:async()=>({value:{...voice(),correcciones:{}},version:1}),write:async()=>invalidWrites++,clock:()=>importedAt}),e=>e.code==='RECOVERY_CONFLICT');
 await assert.rejects(recoverHistoricalCorrections({dataDirectory:directory,bundles:[original],read,write:async()=>invalidWrites++,clock:()=> '2026-12-03T00:00:00Z'}),e=>e.code==='INVALID_RECOVERY_EVIDENCE');
 const full=voice();full.correcciones=Array.from({length:100},(_,i)=>({id:'retained-'+i}));
 await assert.rejects(recoverHistoricalCorrections({dataDirectory:directory,bundles:[original],read:async()=>({value:full,version:1}),write:async()=>invalidWrites++,clock:()=>importedAt}),e=>e.code==='RECOVERY_CAPACITY');assert.equal(invalidWrites,0);

 const raceDirectory=path.join(directory,'race');let raced={value:voice(),version:20},attempts=0;
 const raceResult=await recoverHistoricalCorrections({dataDirectory:raceDirectory,bundles:[original],read:async()=>structuredClone(raced),clock:()=>importedAt,write:async(_name,value,{expectedVersion})=>{
  attempts++;if(attempts===1){raced={value:{...raced.value,reglas:'Regla editada en paralelo',correcciones:[{id:'parallel-correction'},...raced.value.correcciones]},version:21};throw Object.assign(new Error('Controlled CAS conflict'),{status:409});}
  assert.equal(expectedVersion,21);raced={value,version:22};return 22;
 }});
 assert.equal(attempts,2);assert.equal(raceResult.addedCount,1);assert.equal(raced.value.reglas,'Regla editada en paralelo');assert(raced.value.correcciones.some(c=>c.id==='parallel-correction'));assert.equal((await fs.readdir(path.join(raceDirectory,'historical-correction-backups'))).length,2);
 let conflicts=0;await assert.rejects(recoverHistoricalCorrections({dataDirectory:path.join(directory,'conflicts'),bundles:[original],read:async()=>({value:voice(),version:1}),clock:()=>importedAt,write:async()=>{conflicts++;throw Object.assign(new Error('Controlled CAS limit'),{status:409});}}),/Controlled CAS limit/);assert.equal(conflicts,3);
 process.env.FLOW_ROLE='executor';let reads=0;
 await assert.rejects(recoverHistoricalCorrections({dataDirectory:directory,bundles:[original],read:async()=>{reads++;}}),e=>e.code==='RECOVERY_NOT_OWNER');assert.equal(reads,0);process.env.FLOW_ROLE='brain';
 const inputFile=path.join(directory,'fixture.json');await fs.writeFile(inputFile,JSON.stringify([original]),{mode:0o600});
 const cli=fileURLToPath(new URL('./recover-historical-corrections.mjs',import.meta.url));
 const checked=spawnSync(process.execPath,[cli,'--file',inputFile,'--validate-only'],{encoding:'utf8',env:{...process.env,FLOW_ROLE:'executor',DATABASE_URL:'not-a-database',OPENAI_API_KEY:'',FLOW_BRAIN_TOKEN:''}});assert.equal(checked.status,0,checked.stderr);const cliResult=JSON.parse(checked.stdout);assert.equal(cliResult.validatedOnly,true);assert.equal(cliResult.records[0].status,'not_imported');assert(!checked.stdout.includes('Texto privado del fixture'));assert(!checked.stdout.includes('"raw"'));
 const denied=spawnSync(process.execPath,[cli,'--file',inputFile],{encoding:'utf8',env:{...process.env,FLOW_ROLE:'executor',DATA_DIRECTORY:directory,DATABASE_URL:'not-a-database',OPENAI_API_KEY:'',FLOW_BRAIN_TOKEN:''}});assert.equal(denied.status,1);assert.equal(JSON.parse(denied.stderr).code,'RECOVERY_NOT_OWNER');
 console.log('PASS: exact event-derived text, emoji/paragraph/cursor preservation, hashes/order/window/production validation, native private backup before CAS, unchanged profile/coverage/history, idempotency, conflicts/capacity/type protection, concurrent edits, three-attempt bound, and metadata-only CLI. Injected storage only; no PostgreSQL, HTTP, model, event or external action.');
}finally{
 if(priorRole===undefined)delete process.env.FLOW_ROLE;else process.env.FLOW_ROLE=priorRole;
 await fs.rm(directory,{recursive:true,force:true});
}
