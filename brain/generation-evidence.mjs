import crypto from 'node:crypto';
import {database} from './runtime.mjs';

export const MAX_GENERATION_RECORDS=200,MAX_GENERATION_RECORD_BYTES=400000;
export const generationHash=value=>crypto.createHash('sha256').update(String(value)).digest('hex');
let ready;
export async function initializeGenerationEvidence(){
  ready||=(async()=>{
    const db=await database();
    await db.query(`CREATE TABLE IF NOT EXISTS flow_generation_evidence (id text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(), value jsonb NOT NULL);
      CREATE TABLE IF NOT EXISTS flow_generation_evidence_state (id integer PRIMARY KEY CHECK(id=1), installed_at timestamptz NOT NULL DEFAULT now());
      INSERT INTO flow_generation_evidence_state(id) VALUES(1) ON CONFLICT(id) DO NOTHING;`);
  })().catch(error=>{ready=null;throw error;});
  return ready;
}

// Freeze the rules used to build this request. IDs alone never prove inclusion.
export function generationSources(voiceDocument,learned={}){
  const raw=voiceDocument?.value,exists=Boolean(voiceDocument);
  const schemaValid=exists&&raw&&typeof raw.reglas==='string'&&Array.isArray(raw.lecciones)&&Array.isArray(raw.correcciones)&&Array.isArray(raw.ejemplos);
  const active=(Array.isArray(raw?.lecciones)?raw.lecciones:[]).filter(rule=>rule.activa!==false);
  const selected=active.slice(0,25),version=voiceDocument?.version??null;
  const sourceRules=selected.filter(rule=>typeof rule.id==='string'&&typeof rule.texto==='string').map(rule=>({id:rule.id,text:rule.texto,source:'mi-voz',sourceVersion:version,correctionId:rule.correctionId||null}));
  if(typeof raw?.reglas==='string'&&raw.reglas.trim())sourceRules.push({id:'voice-rules:'+generationHash(raw.reglas.trim()),text:raw.reglas.trim(),source:'mi-voz-explicit',sourceVersion:version});
  for(const rule of learned.rules||[])if(typeof rule.id==='string'&&typeof rule.text==='string')sourceRules.push({id:rule.id,text:rule.text,source:'knowledge-context',sourceVersion:null});
  return {sourceRules,voiceSource:{exists,schemaValid,documentVersion:version,availableLessonCount:active.length,selectedLessonIds:selected.map(rule=>rule.id),selectionLimit:25}};
}

export function generationEvidence({generationId=crypto.randomUUID(),at=new Date().toISOString(),requestJson,responseJson=null,httpStatus=null,responseOk=false,requestDispatched=false,error=null,sourceRules=[],voiceSource=null,completedAt=new Date().toISOString()}){
  if(typeof requestJson!=='string')throw new Error('La evidencia necesita el cuerpo exacto de la petición.');
  let request=null,response=null;try{request=JSON.parse(requestJson);}catch{/* Captured invalid input remains explicit evidence. */}
  if(typeof responseJson==='string')try{response=JSON.parse(responseJson);}catch{/* A non-JSON provider response cannot be hidden. */}
  const returnedOutputText=responseOk?String(response?.choices?.[0]?.message?.content||'').trim():null;
  const record={id:generationId,generationId,at,completedAt,model:request?.model||null,status:responseOk?'succeeded':'failed',requestDispatched,providerResponded:typeof httpStatus==='number',httpStatus,
    requestJson,requestHash:generationHash(requestJson),responseJson,responseHash:typeof responseJson==='string'?generationHash(responseJson):null,returnedOutputText,outputHash:returnedOutputText===null?null:generationHash(returnedOutputText),
    providerId:response?.id||null,sourceRules:structuredClone(sourceRules),voiceSource:structuredClone(voiceSource),sourceChecks:request?.response_format?.type==='json_object'?[{type:'json_object'}]:[],evidenceComplete:true,
    ...(error?{error:String(error.message||error).slice(0,1000)}:{})};
  if(Buffer.byteLength(JSON.stringify(record))>MAX_GENERATION_RECORD_BYTES){
    Object.assign(record,{requestJson:null,responseJson:null,returnedOutputText:null,evidenceComplete:false,retentionReason:'size_limit'});
    if(Buffer.byteLength(JSON.stringify(record))>MAX_GENERATION_RECORD_BYTES)Object.assign(record,{sourceRules:[],voiceSource:null,retentionReason:'source_and_payload_size_limit'});
  }
  return record;
}

export async function saveGenerationEvidence(record){
  await initializeGenerationEvidence();
  const client=await (await database()).connect();
  try{
    await client.query('BEGIN');
    await client.query('SET LOCAL statement_timeout = 3000');
    await client.query('SET LOCAL lock_timeout = 2000');
    // Serialize the short retention mutation; no provider/model runs inside it.
    await client.query('SELECT id FROM flow_generation_evidence_state WHERE id=1 FOR UPDATE');
    await client.query('INSERT INTO flow_generation_evidence(id,created_at,value) VALUES($1,$2,$3::jsonb) ON CONFLICT(id) DO NOTHING',[record.id,record.at,JSON.stringify(record)]);
    await client.query('DELETE FROM flow_generation_evidence WHERE id IN (SELECT id FROM flow_generation_evidence ORDER BY created_at DESC,id DESC OFFSET $1)',[MAX_GENERATION_RECORDS]);
    await client.query('COMMIT');return {stored:true,generationId:record.id,evidenceComplete:record.evidenceComplete};
  }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
}

export async function readGenerationEvidence(){
  const db=await database();
  const state=await db.query('SELECT installed_at FROM flow_generation_evidence_state WHERE id=1');
  if(!state.rows.length)throw new Error('La instrumentación de generaciones todavía no está instalada.');
  const rows=await db.query('SELECT value FROM flow_generation_evidence ORDER BY created_at DESC,id DESC LIMIT $1',[MAX_GENERATION_RECORDS]);
  const items=rows.rows.map(row=>row.value);
  return {items,complete:true,totalKnown:items.length,metadata:{schemaVersion:1,installedAt:new Date(state.rows[0].installed_at).toISOString(),scope:'recorded-generations',retainedTotal:items.length,maxRetained:MAX_GENERATION_RECORDS,historyComplete:false,firstRetainedAt:items.at(-1)?.at||null,lastRetainedAt:items[0]?.at||null},reason:'Ventana retenida; no acredita generaciones anteriores a la instrumentación ni registros fuera de retención.'};
}
