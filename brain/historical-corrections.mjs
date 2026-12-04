import crypto from 'node:crypto';
import nativeFs from 'node:fs/promises';
import path from 'node:path';
import {isBrain,readVersionedDocument,writeDocument} from './runtime.mjs';
import {correctionIdentity,MAX_CORRECTIONS} from './corrections.mjs';

const PRODUCTION_URL='https://flow-console-production.up.railway.app/';
const HASH=/^[a-f0-9]{64}$/;
const BROWSERS=new Set(['com.brave.Browser','com.google.Chrome','com.apple.Safari','org.mozilla.firefox','com.microsoft.edgemac']);
const CHANNELS=new Set(['instagram','linkedin','pinterest','youtube','tiktok','blog','newsletter','facebook','x','mastodon']);
const EVIDENCE_KEYS=new Set(['schemaVersion','kind','sourceFileHash','sourceFile','sourceSegment','events','beforeEventId','afterEventId','recoveredAt','authorship','historicalRegistration','historicalLearning','publicationEvidence','evidenceHash']);
const REASON='Edición de texto observada recuperada de una sesión local. No se ha comprobado su registro ni aprendizaje históricos; no se ha realizado ningún análisis nuevo.';
const invalid=message=>Object.assign(new Error(message),{code:'INVALID_RECOVERY_EVIDENCE',status:400});
const conflict=message=>Object.assign(new Error(message),{code:'RECOVERY_CONFLICT',status:409});
const sha=value=>crypto.createHash('sha256').update(value).digest('hex');
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.getPrototypeOf(value)===Object.prototype;
const canonical=value=>Array.isArray(value)?value.map(canonical):plain(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const encoded=value=>JSON.stringify(canonical(value));
function assertJson(value,depth=0){
 if(depth>30)throw invalid('La evidencia excede la profundidad permitida.');
 if(value===null||typeof value==='string'||typeof value==='boolean')return;
 if(typeof value==='number'&&Number.isFinite(value))return;
 if(Array.isArray(value)){for(const item of value)assertJson(item,depth+1);return;}
 if(!plain(value))throw invalid('La evidencia debe contener únicamente datos JSON.');
 for(const [key,item] of Object.entries(value)){
  if(['__proto__','prototype','constructor'].includes(key))throw invalid('La evidencia contiene una clave no permitida.');
  assertJson(item,depth+1);
 }
}
function iso(value,label){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value))throw invalid(`${label} debe ser una fecha ISO con zona UTC explícita.`);
 const time=Date.parse(value);
 if(!Number.isFinite(time)||new Date(time).toISOString().slice(0,19)!==value.slice(0,19))throw invalid(`${label} no es una fecha válida.`);
 return time;
}
const positive=value=>Number.isSafeInteger(value)&&value>0;
function exactKeys(value,allowed){return Object.keys(value).every(key=>allowed.has(key));}
export function historicalEvidenceHash(evidence){
 assertJson(evidence);
 if(!plain(evidence))throw invalid('Falta el objeto de evidencia.');
 const unsigned={...evidence};delete unsigned.evidenceHash;
 return sha(encoded(unsigned));
}
export function historicalChainHash(evidence){
 return sha(encoded({sourceFileHash:evidence.sourceFileHash,sourceSegment:evidence.sourceSegment,events:evidence.events.map(({line,sha256})=>({line,sha256})),beforeEventId:evidence.beforeEventId,afterEventId:evidence.afterEventId,prodresource:PRODUCTION_URL}));
}

// Text is derived exclusively from the retained keyboard events. Presentation
// labels, publication metadata and caller-supplied prose cannot supply a pair.
export function validateHistoricalCorrectionBundle(bundle){
 assertJson(bundle);
 if(!plain(bundle)||bundle.schemaVersion!==1||!exactKeys(bundle,new Set(['schemaVersion','label','channel','recoveryEvidence'])))throw invalid('El paquete de recuperación no tiene el esquema admitido.');
 if(typeof bundle.label!=='string'||!bundle.label.trim()||bundle.label.length>200||/[\u0000-\u001f]/.test(bundle.label))throw invalid('Falta una etiqueta breve para la edición recuperada.');
 if(!CHANNELS.has(bundle.channel))throw invalid('El canal de la edición recuperada no está admitido.');
 const e=bundle.recoveryEvidence;
 if(!plain(e)||!exactKeys(e,EVIDENCE_KEYS)||e.schemaVersion!==1||e.kind!=='observed-editor-edit'||e.authorship!=='local-session-observed'||e.historicalRegistration!=='NO_COMPROBADO'||e.historicalLearning!=='NO_COMPROBADO')throw invalid('La evidencia no distingue la edición observada del aprendizaje histórico no comprobado.');
 if(!HASH.test(e.sourceFileHash)||!HASH.test(e.evidenceHash)||historicalEvidenceHash(e)!==e.evidenceHash)throw invalid('El hash de la evidencia no coincide o falta el hash del archivo original.');
 const segment=/^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})Z$/.exec(e.sourceSegment);
 if(!segment||typeof e.sourceFile!=='string'||e.sourceFile.length>2048||!path.isAbsolute(e.sourceFile)||path.normalize(e.sourceFile)!==e.sourceFile||!e.sourceFile.endsWith(`/Skysight/segments/${e.sourceSegment}/events.jsonl`))throw invalid('Los eventos deben proceder de un único segmento original de Skysight.');
 const segmentTime=iso(`${segment[1]}T${segment[2]}:${segment[3]}:${segment[4]}Z`,'El segmento');
 const recoveredTime=iso(e.recoveredAt,'La fecha de reconstrucción');
 if(!Array.isArray(e.events)||e.events.length<2||e.events.length>200)throw invalid('La evidencia debe conservar entre 2 y 200 eventos del mismo segmento.');
 let priorId=0,priorLine=0,priorTime=-Infinity,appKey,windowId,first,last;
 for(const item of e.events){
  if(!plain(item)||!exactKeys(item,new Set(['line','sha256','raw']))||!positive(item.line)||item.line<=priorLine||typeof item.raw!=='string'||!item.raw||Buffer.byteLength(item.raw,'utf8')>256000||/[\r\n]/.test(item.raw)||!HASH.test(item.sha256)||sha(item.raw)!==item.sha256)throw invalid('Una línea original falta, está alterada o no conserva su orden exacto.');
  let event;try{event=JSON.parse(item.raw);}catch{throw invalid('Una línea original no contiene JSON válido.');}
  assertJson(event);
  if(!plain(event)||!positive(event.id)||event.id<=priorId||!['keyboard.text_input','keyboard.shortcut'].includes(event.kind)||event.keyboard?.target?.role!=='AXTextArea'||typeof event.keyboard.target.value!=='string'||event.keyboard.target.value.length>50000)throw invalid('La secuencia debe conservar IDs crecientes y valores originales de un editor de texto.');
  const time=iso(event.timestamp,'La fecha del evento');
  if(time<priorTime||time<segmentTime||event.timestamp.slice(0,10)!==segment[1]||time>recoveredTime)throw invalid('Las fechas de los eventos no respetan el orden o la reconstrucción del segmento.');
  if(event.window?.url!==PRODUCTION_URL||!positive(event.window?.windowID)||!plain(event.app)||!BROWSERS.has(event.app.bundleIdentifier)||!positive(event.app.processIdentifier)||typeof event.app.name!=='string'||!event.app.name)throw invalid('La edición debe corresponder al editor de Flow de producción en una sesión de navegador identificada.');
  const currentApp=encoded(event.app);
  if(appKey!==undefined&&(currentApp!==appKey||event.window.windowID!==windowId))throw invalid('La secuencia cambia de aplicación o de ventana.');
  appKey=currentApp;windowId=event.window.windowID;priorId=event.id;priorLine=item.line;priorTime=time;first??=event;last=event;
 }
 if(e.beforeEventId!==first.id||e.afterEventId!==last.id||!first.keyboard.target.value.trim()||!last.keyboard.target.value.trim()||first.keyboard.target.value===last.keyboard.target.value)throw invalid('El inicio y el final deben identificar dos versiones distintas conservadas en los eventos.');
 if(e.publicationEvidence!==undefined){
  const p=e.publicationEvidence;
  if(!plain(p)||p.source!=='retained-publication-record'||typeof p.postId!=='string'||!p.postId||p.postId.length>200||!HASH.test(p.captionHash)||p.captionHash!==sha(last.keyboard.target.value))throw invalid('La referencia de publicación no coincide exactamente con el texto final conservado.');
  for(const key of ['createdAt','publishedAt'])if(p[key])iso(p[key],`La referencia de publicación (${key})`);
  if(p.publicUrl){let u;try{u=new URL(p.publicUrl);}catch{throw invalid('La referencia de publicación no tiene un enlace válido.');}if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw invalid('El enlace de publicación no es una dirección pública admitida.');}
 }
 if(Buffer.byteLength(encoded(e),'utf8')>400000)throw invalid('El paquete de evidencia supera 400.000 bytes; no se recorta para importarlo.');
 const before=first.keyboard.target.value,after=last.keyboard.target.value;
 const where=`Edición recuperada · ${bundle.label}`;
 const context={source:'historical-recovery',channel:bundle.channel,chainHash:historicalChainHash(e)};
 const record={id:`recovery:${context.chainHash}`,fingerprint:correctionIdentity({antes:before,despues:after,donde:where,context}),before,after,where,context,status:'recovered',source:'historical-recovery',originalGeneration:'NO_COMPROBADO',lessonIds:[],lessons:[],analysisStatus:'not_performed',retryable:false,reason:REASON,sourceEditedAt:last.timestamp,recoveryEvidence:structuredClone(e)};
 if(Buffer.byteLength(JSON.stringify(record),'utf8')>450000)throw invalid('El registro completo supera 450.000 bytes; no se recorta para importarlo.');
 return record;
}

function assertVoice(value,version){
 if(!plain(value)||!Array.isArray(value.ejemplos)||typeof value.reglas!=='string'||!Array.isArray(value.lecciones)||!Array.isArray(value.correcciones)||value.correcciones.some(c=>!plain(c))||!Number.isSafeInteger(version)||version<1)throw conflict('Mi voz no tiene un registro válido y versionado. No se reemplaza ningún dato.');
}
function assertDuplicate(existing,proposed){
 for(const key of ['id','fingerprint','before','after','where','context','source','status','originalGeneration','lessonIds','lessons','analysisStatus','retryable','reason','sourceEditedAt','recoveryEvidence'])if(encoded(existing[key])!==encoded(proposed[key]))throw conflict('Una identidad o un hash de recuperación ya existe con datos diferentes. No se sobrescribe.');
 iso(existing.createdAt,'La fecha de registro existente');iso(existing.importedAt,'La fecha de importación existente');
 if(existing.createdAt!==existing.importedAt||Date.parse(existing.importedAt)<Date.parse(existing.recoveryEvidence.recoveredAt))throw conflict('La procedencia de la recuperación existente tiene fechas incompatibles.');
}
async function backupVoice({dataDirectory,value,version,now,evidenceHashes}){
 const directory=path.join(dataDirectory,'historical-correction-backups');
 await nativeFs.mkdir(directory,{recursive:true,mode:0o700});await nativeFs.chmod(directory,0o700);
 const backupPath=path.join(directory,`mi-voz-v${version}-${crypto.randomUUID()}.json`),file=await nativeFs.open(backupPath,'wx',0o600);
 try{await file.writeFile(JSON.stringify({document:'mi-voz.json',sourceVersion:version,backedUpAt:now,operation:'historical-correction-recovery',evidenceHashes,original:value},null,2));await file.sync();}finally{await file.close();}
 for(const folder of [directory,dataDirectory]){const handle=await nativeFs.open(folder,'r');try{await handle.sync();}finally{await handle.close();}}
 return backupPath;
}
const metadata=record=>({id:record.id,status:record.status,sourceEditedAt:record.sourceEditedAt,createdAt:record.createdAt,importedAt:record.importedAt,chainHash:record.context.chainHash,evidenceHash:record.recoveryEvidence.evidenceHash,eventCount:record.recoveryEvidence.events.length,beforeEventId:record.recoveryEvidence.beforeEventId,afterEventId:record.recoveryEvidence.afterEventId,historicalRegistration:'NO_COMPROBADO',historicalLearning:'NO_COMPROBADO',originalGeneration:'NO_COMPROBADO',analysisStatus:'not_performed',lessonCount:0});

// A single CAS commits the whole validated batch. Existing corrections, examples,
// rules and coverage metadata are retained, and no model/event hook is invoked.
export async function recoverHistoricalCorrections({dataDirectory,bundles,read=readVersionedDocument,write=writeDocument,clock=()=>new Date().toISOString()}={}){
 if(!isBrain())throw Object.assign(new Error('Solo Cerebro puede registrar evidencia editorial histórica.'),{code:'RECOVERY_NOT_OWNER',status:403});
 if(typeof dataDirectory!=='string'||!path.isAbsolute(dataDirectory))throw invalid('Falta el directorio absoluto para la copia previa.');
 if(!Array.isArray(bundles)||!bundles.length||bundles.length>MAX_CORRECTIONS)throw invalid('Se necesita un lote de 1 a 100 ediciones recuperadas.');
 const proposed=new Map();let repeatedInBatch=0;
 for(const bundle of bundles){const record=validateHistoricalCorrectionBundle(bundle);if(proposed.has(record.id)){assertDuplicate({...proposed.get(record.id),createdAt:record.recoveryEvidence.recoveredAt,importedAt:record.recoveryEvidence.recoveredAt},record);repeatedInBatch++;}else proposed.set(record.id,record);}
 for(let attempt=0;attempt<3;attempt++){
  const current=await read('mi-voz.json');assertVoice(current.value,current.version);
  const next=structuredClone(current.value),added=[],existing=[];
  const now=clock(),nowTime=iso(now,'La fecha de importación');
  for(const record of proposed.values()){
   if(Date.parse(record.recoveryEvidence.recoveredAt)>nowTime)throw invalid('La reconstrucción no puede ser posterior a su importación.');
   const matches=next.correcciones.filter(c=>c.id===record.id||c.recoveryEvidence?.evidenceHash===record.recoveryEvidence.evidenceHash||c.fingerprint===record.fingerprint);
   if(matches.length>1)throw conflict('La evidencia histórica ya tiene identidades contradictorias en Mi voz.');
   if(matches.length){assertDuplicate(matches[0],record);existing.push(matches[0]);}
   else {
    const saved={...record,createdAt:now,updatedAt:now,importedAt:now};
    if(Buffer.byteLength(JSON.stringify(saved),'utf8')>450000)throw invalid('El registro completo supera 450.000 bytes; no se recorta para importarlo.');
    added.push(saved);
   }
  }
  if(next.correcciones.length+added.length>MAX_CORRECTIONS)throw Object.assign(conflict('El registro superaría 100 correcciones. No se elimina historial para importar el lote.'),{code:'RECOVERY_CAPACITY'});
  if(!added.length)return {ok:true,stored:true,changed:false,version:current.version,addedCount:0,duplicateCount:existing.length+repeatedInBatch,totalCorrections:next.correcciones.length,records:existing.map(metadata)};
  next.correcciones=[...added,...next.correcciones];
  const backupPath=await backupVoice({dataDirectory,value:current.value,version:current.version,now,evidenceHashes:added.map(c=>c.recoveryEvidence.evidenceHash)});
  try{
   const version=await write('mi-voz.json',next,{expectedVersion:current.version});
   if(!Number.isSafeInteger(version)||version<=current.version)throw Error('No se pudo confirmar la nueva versión de Mi voz.');
   return {ok:true,stored:true,changed:true,version,sourceVersion:current.version,addedCount:added.length,duplicateCount:existing.length+repeatedInBatch,totalCorrections:next.correcciones.length,backupPath,records:[...added,...existing].map(metadata)};
  }catch(error){if(error.status!==409||attempt===2)throw error;}
 }
}
