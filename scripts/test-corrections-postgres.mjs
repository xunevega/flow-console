import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';

const input={antes:'Verificación: esta aplicación promete duplicar beneficios y garantiza resultados sin aportar datos, mediciones ni un ejemplo comprobado.',despues:'Verificación: describe solo un resultado observado. No inventes beneficios medidos ni resultados que no constan en la evidencia.',donde:'Verificación aislada PostgreSQL',context:{source:'verification',channel:'fixture'}};
const rule='Verificación: no inventes beneficios medidos ni resultados sin evidencia.';
const self=fileURLToPath(import.meta.url);
const legacyVoice=()=>({ejemplos:Array.from({length:7},(_,i)=>({id:'legacy-'+i,texto:'Texto conservado íntegro '+i+'. '.repeat(15),donde:'Archivo del autor',fecha:'2026-01-01T10:00:00Z'})),reglas:'Reglas del autor: conservar los hechos y no inventar resultados.',lecciones:[],legacyExtra:{preserved:true}});
if(process.argv.includes('--schema-unit')){
 const {initializeVoiceCorrectionRegistry,normalizeVoice}=await import('../mivoz.mjs');
 const previousRole=process.env.FLOW_ROLE;process.env.FLOW_ROLE='brain';
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'flow-voice-schema-'));
 const initializedAt='2026-12-04T10:00:00.000Z';
 const makeStore=()=>({value:legacyVoice(),version:1});
 let current=makeStore(),writes=0;
 const read=async()=>structuredClone(current);
 const write=async(name,value,options)=>{
  assert.equal(name,'mi-voz.json');assert.equal(options.expectedVersion,current.version);
  const backups=await fs.readdir(path.join(directory,'schema-backups'));
  const saved=await Promise.all(backups.map(async file=>JSON.parse(await fs.readFile(path.join(directory,'schema-backups',file),'utf8'))));
  assert(saved.some(backup=>backup.sourceVersion===current.version&&JSON.stringify(backup.original)===JSON.stringify(current.value)),'A complete native backup must exist before the CAS write');
  current={value:structuredClone(value),version:current.version+1};writes++;return current.version;
 };
 try{
  const baseline=structuredClone(current.value);
  const result=await initializeVoiceCorrectionRegistry({dataDirectory:directory,read,write,clock:()=>initializedAt});
  assert.equal(result.changed,true);assert.equal(current.version,2);assert.deepEqual(current.value.ejemplos,baseline.ejemplos);assert.equal(current.value.reglas,baseline.reglas);assert.deepEqual(current.value.legacyExtra,baseline.legacyExtra);assert.deepEqual(current.value.correcciones,[]);
  assert.deepEqual(current.value.correctionCoverage,{version:1,initializedAt,historyBefore:'unknown',source:'legacy-profile-initialization',sourceVersion:1,legacyExampleCount:7,legacyLessonCount:0,retainedCorrectionsAtInitialization:0});
  assert.equal((await fs.stat(result.backupPath)).mode&0o777,0o600);assert.deepEqual(JSON.parse(await fs.readFile(result.backupPath,'utf8')).original,baseline);
  const again=await initializeVoiceCorrectionRegistry({dataDirectory:directory,read,write,clock:()=> '2027-01-01T00:00:00Z'});assert.equal(again.changed,false);assert.equal(writes,1);assert.equal(current.version,2);
  const normalized=normalizeVoice(current.value);normalized.reglas='Edición posterior de las reglas';assert.deepEqual(normalized.correctionCoverage,current.value.correctionCoverage);assert.deepEqual(normalized.ejemplos,baseline.ejemplos);assert.deepEqual(normalized.legacyExtra,baseline.legacyExtra);
  const raceDirectory=path.join(directory,'race');let raced=makeStore(),attempts=0;
  await initializeVoiceCorrectionRegistry({dataDirectory:raceDirectory,read:async()=>structuredClone(raced),clock:()=>initializedAt,write:async(_name,value,options)=>{
   attempts++;if(attempts===1){raced={value:{...raced.value,reglas:'Regla modificada en paralelo'},version:2};throw Object.assign(new Error('CAS fixture'),{status:409});}
   assert.equal(options.expectedVersion,2);raced={value,version:3};return 3;
  }});
  assert.equal(attempts,2);assert.equal(raced.value.reglas,'Regla modificada en paralelo');assert.equal(raced.value.correctionCoverage.sourceVersion,2);assert.equal((await fs.readdir(path.join(raceDirectory,'schema-backups'))).length,2);
  let invalidWrites=0;await assert.rejects(initializeVoiceCorrectionRegistry({dataDirectory:path.join(directory,'invalid'),read:async()=>({value:{...legacyVoice(),correcciones:{old:'must not erase'}},version:1}),write:async()=>{invalidWrites++;},clock:()=>initializedAt}),/No se borra/);assert.equal(invalidWrites,0);
  await assert.rejects(fs.access(path.join(directory,'invalid','schema-backups')));
  let conflicts=0;await assert.rejects(initializeVoiceCorrectionRegistry({dataDirectory:path.join(directory,'conflict'),read:async()=>makeStore(),clock:()=>initializedAt,write:async()=>{conflicts++;throw Object.assign(new Error('CAS limit'),{status:409});}}),/CAS limit/);assert.equal(conflicts,3);
  let fresh;const created=await initializeVoiceCorrectionRegistry({dataDirectory:path.join(directory,'missing'),read:async()=>{throw Object.assign(new Error('Missing fixture'),{code:'ENOENT'});},clock:()=>initializedAt,write:async(_name,value,options)=>{assert.deepEqual(options,{onlyMissing:true});fresh=value;return 1;}});
  assert.equal(created.changed,true);assert.deepEqual(fresh.correcciones,[]);assert.equal(fresh.correctionCoverage.sourceVersion,null);assert.equal(fresh.correctionCoverage.historyBefore,'unknown');assert.equal(fresh.correctionCoverage.source,'new-profile-initialization');
  process.env.FLOW_ROLE='executor';assert.equal((await initializeVoiceCorrectionRegistry({read:()=>{throw Error('An executor must not initialize the owner document');}})).skipped,'not-brain-owner');
  console.log('PASS: native private backup before CAS, seven exact legacy examples/rules/extra fields preserved, immutable coverage, idempotency, concurrent edits, three-attempt bound, invalid existing ledger and missing-profile bootstrap. Unit fixtures only; no PostgreSQL, HTTP or model.');
 }finally{if(previousRole===undefined)delete process.env.FLOW_ROLE;else process.env.FLOW_ROLE=previousRole;await fs.rm(directory,{recursive:true,force:true});}
}else if(process.env.CORRECTION_TEST_CHILD){
 // The real production storage adapter is used, but only in the controller's
 // temporary schema. All HTTP/model providers are replaced or blocked.
 globalThis.fetch=async()=>{throw Error('HTTP blocked by isolated PostgreSQL test');};
 const {montarMiVoz,registrarCorreccion,instruccionVoz,leerVoz,initializeVoiceCorrectionRegistry}=await import('../mivoz.mjs');
 const {database,readVersionedDocument,writeDocument,closeBrainDatabase}=await import('../brain/runtime.mjs');
 const {default:express}=await import('express');
 let calls=0;
 montarMiVoz(express(),{dataDirectory:process.env.DATA_DIRECTORY,requireAuth:(_req,_res,next)=>next(),openaiTextModel:'fixture',openaiChat:async body=>{
  calls++;const current=await readVersionedDocument('mi-voz.json');assert.equal(current.value.correcciones[0].status,'processing');assert.equal(current.value.correcciones[0].before,input.antes);assert.equal(current.value.correcciones[0].after,input.despues);
  if(process.env.CORRECTION_TEST_CHILD==='reopen')throw Error('A duplicate after restart must not call a model');
  if(JSON.parse(body.messages[1].content).donde.includes('failure'))throw Error('Simulated provider outage');
  return {text:JSON.stringify({lecciones:[rule]})};
 }});
 try{
  const db=await database();const current=await db.query('SELECT current_schema() AS schema');assert.equal(current.rows[0].schema,process.env.CORRECTION_TEST_SCHEMA);
  if(process.env.CORRECTION_TEST_CHILD==='first')await writeDocument('mi-voz.json',legacyVoice(),{onlyMissing:true});
  const schemaInit=await initializeVoiceCorrectionRegistry({dataDirectory:process.env.DATA_DIRECTORY});
  assert.equal(schemaInit.changed,process.env.CORRECTION_TEST_CHILD==='first');
  const initialized=(await readVersionedDocument('mi-voz.json')).value,coverage=structuredClone(initialized.correctionCoverage);assert.deepEqual(initialized.ejemplos,legacyVoice().ejemplos);assert.equal(initialized.reglas,legacyVoice().reglas);assert.equal(coverage.historyBefore,'unknown');assert.equal(coverage.sourceVersion,1);assert.equal(coverage.legacyExampleCount,7);
  if(schemaInit.changed){assert.equal((await fs.stat(schemaInit.backupPath)).mode&0o777,0o600);assert.deepEqual(JSON.parse(await fs.readFile(schemaInit.backupPath,'utf8')).original,legacyVoice());}
  if(process.env.CORRECTION_TEST_CHILD==='first'){
   const learned=await registrarCorreccion(input);assert.equal(learned.status,'learned');assert.equal(learned.stored,true);assert.equal(calls,1);
   const failed=await registrarCorreccion({...input,donde:input.donde+' failure'});assert.equal(failed.status,'failed');assert.equal(failed.stored,true);assert.equal(failed.lessonCount,0);
   const voice=await leerVoz();assert.equal(voice.lecciones.length,1);assert.equal(voice.correcciones.length,2);assert(voice.correcciones.some(c=>c.id===failed.correctionId&&c.status==='failed'));assert.deepEqual(voice.correctionCoverage,coverage);assert.deepEqual(voice.ejemplos,legacyVoice().ejemplos);assert.equal(voice.reglas,legacyVoice().reglas);
   const prompt=await instruccionVoz({maxEjemplos:0});assert(prompt.includes(rule));assert(prompt.includes(learned.correctionId));assert(prompt.includes(learned.lessons[0].id));
  }else{
   const before=await readVersionedDocument('mi-voz.json');const duplicate=await registrarCorreccion(input);assert.equal(duplicate.duplicate,true);assert.equal(duplicate.status,'learned');assert.equal(duplicate.lessonCount,1);assert.equal(calls,0);assert.equal((await readVersionedDocument('mi-voz.json')).version,before.version);
   const voice=await leerVoz();assert.equal(voice.lecciones.length,1);assert.equal(voice.correcciones.length,2);assert((await instruccionVoz({maxEjemplos:0})).includes(rule));
  }
  await assert.rejects(fs.access(path.join(process.env.DATA_DIRECTORY,'mi-voz.json')),'No local-file fallback for the brain document');
  console.log('PASS child '+process.env.CORRECTION_TEST_CHILD+': real PostgreSQL adapter, isolated schema, truthful persisted receipts and voice prompt.');
 }finally{await closeBrainDatabase();}
}else{
 const raw=process.env.BRAIN_TEST_DATABASE_URL;
 if(!raw)throw Error('BRAIN_TEST_DATABASE_URL is required; credentials are never logged.');
 const admin=new pg.Client({connectionString:raw,ssl:/localhost|127\.0\.0\.1|\.railway\.internal/.test(raw)?false:{rejectUnauthorized:false},connectionTimeoutMillis:10000});
 const schema='flow_corrections_test_'+crypto.randomBytes(10).toString('hex');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'flow-corrections-pg-'));
 let created=false;
 try{
  await admin.connect();const publicBefore=(await admin.query("SELECT to_regclass('public.flow_brain_documents')::text AS name")).rows[0].name;
  await admin.query(`CREATE SCHEMA "${schema}"`);created=true;
  const url=new URL(raw);url.searchParams.set('options','-c search_path='+schema);
  for(const phase of ['first','reopen'])await new Promise((resolve,reject)=>{
   const child=spawn(process.execPath,[self],{env:{...process.env,DATABASE_URL:url.href,DATA_DIRECTORY:dir,FLOW_ROLE:'brain',FLOW_EXECUTOR_ONLY:'false',CORRECTION_TEST_CHILD:phase,CORRECTION_TEST_SCHEMA:schema,OPENAI_API_KEY:'',FLOW_BRAIN_TOKEN:''},stdio:['ignore','pipe','pipe']});
   let output='';child.stdout.on('data',v=>output+=v);child.stderr.on('data',v=>output+=v);child.once('error',reject);child.once('exit',code=>{if(code===0){process.stdout.write(output);resolve();}else reject(Error('PostgreSQL child failed: '+output.replaceAll(raw,'[redacted]')));});
  });
  const tables=await admin.query('SELECT tablename FROM pg_tables WHERE schemaname=$1 ORDER BY tablename',[schema]);assert.deepEqual(tables.rows.map(r=>r.tablename),['flow_brain_documents','flow_brain_events']);
  assert.equal((await admin.query("SELECT to_regclass('public.flow_brain_documents')::text AS name")).rows[0].name,publicBefore);
  console.log('PASS: two independent processes used production brain/storage in a private temporary PostgreSQL schema; no HTTP/model calls or local document fallback.');
 }finally{
  if(created){await admin.query(`DROP SCHEMA "${schema}" CASCADE`);assert.equal((await admin.query('SELECT 1 FROM pg_namespace WHERE nspname=$1',[schema])).rowCount,0);console.log('PASS: temporary schema removed.');}
  await admin.end().catch(()=>{});await fs.rm(dir,{recursive:true,force:true});
 }
}
