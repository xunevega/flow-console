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
if(process.env.CORRECTION_TEST_CHILD){
 // The real production storage adapter is used, but only in the controller's
 // temporary schema. All HTTP/model providers are replaced or blocked.
 globalThis.fetch=async()=>{throw Error('HTTP blocked by isolated PostgreSQL test');};
 const {montarMiVoz,registrarCorreccion,instruccionVoz,leerVoz}=await import('../mivoz.mjs');
 const {database,readVersionedDocument,closeBrainDatabase}=await import('../brain/runtime.mjs');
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
  if(process.env.CORRECTION_TEST_CHILD==='first'){
   const learned=await registrarCorreccion(input);assert.equal(learned.status,'learned');assert.equal(learned.stored,true);assert.equal(calls,1);
   const failed=await registrarCorreccion({...input,donde:input.donde+' failure'});assert.equal(failed.status,'failed');assert.equal(failed.stored,true);assert.equal(failed.lessonCount,0);
   const voice=await leerVoz();assert.equal(voice.lecciones.length,1);assert.equal(voice.correcciones.length,2);assert(voice.correcciones.some(c=>c.id===failed.correctionId&&c.status==='failed'));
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
 const admin=new pg.Client({connectionString:raw,ssl:/localhost|127\.0\.0\.1/.test(raw)?false:{rejectUnauthorized:false},connectionTimeoutMillis:10000});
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
