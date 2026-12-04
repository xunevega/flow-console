import crypto from 'node:crypto';
import {editorialFeedbackComparison} from './editorial-feedback.mjs';

export const MAX_CORRECTIONS = 100;
export const MAX_CORRECTION_LESSONS = 40;
const MAX_TEXT = 50000;
const canonical = value => {
 if(Array.isArray(value))return value.map(canonical);
 if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().filter(key=>value[key]!==undefined).map(key=>[key,canonical(value[key])]));
 return value;
};
const cleanContext = value => {
 const serialized=JSON.stringify(canonical(value??{}));
 if(!serialized||serialized.length>10000)throw Error('El contexto de la corrección no es válido o es demasiado largo.');
 return JSON.parse(serialized);
};
export function correctionIdentity({antes,despues,donde='',context={}}) {
 return crypto.createHash('sha256').update(JSON.stringify({before:antes,after:despues,where:String(donde).trim(),context:cleanContext(context)})).digest('hex');
}
const failure = (error,extra={}) => ({ok:false,stored:false,correctionId:null,status:'failed',lessons:[],lessonCount:0,retryable:true,error:String(error.message||error),message:'No se pudo registrar o analizar la corrección.',...extra});
function receipt(record,voice,{duplicate=false}={}) {
 const lessons=(record.lessonIds||[]).map(id=>(voice.lecciones||[]).find(l=>l.id===id)||(record.lessons||[]).find(l=>l.id===id)).filter(Boolean);
 const status=record.status;
 return {ok:status!=='failed'&&status!=='processing',stored:true,correctionId:record.id,status:status==='processing'?'failed':status,lessons,lessonCount:lessons.length,...(duplicate?{duplicate:true}:{}),...(record.error?{error:record.error}:{}),...(record.reason?{reason:record.reason}:{}),...(record.comparisonMetadata?{comparisonMetadata:record.comparisonMetadata}:{}),retryable:status==='failed'||status==='processing',message:status==='recovered'?'Edición histórica recuperada y guardada. No acredita análisis ni aprendizaje de Cerebro en la fecha original.':status==='learned'?`${lessons.length} ${lessons.length===1?'lección guardada':'lecciones guardadas'} con su corrección de origen.`:status==='no_lessons'?'Corrección guardada; no se ha añadido una regla de estilo.':status==='unchanged'?'Los textos son iguales; no hay una corrección de la que aprender.':'La corrección se guardó, pero el análisis falló. Puedes reintentarlo.'};
}
function changeSize(a,b) {
 let start=0,endA=a.length,endB=b.length;
 while(start<endA&&start<endB&&a[start]===b[start])start++;
 while(endA>start&&endB>start&&a[endA-1]===b[endB-1]){endA--;endB--;}
 return endA-start+endB-start;
}

// Persistence is supplied by Mi voz so the same document remains authoritative
// in local development and in the existing PostgreSQL-backed brain storage.
export function createCorrectionService({read,update,extract,clock=()=>new Date().toISOString()}) {
 const inFlight=new Map();
 async function process(input,fingerprint) {
  const before=input.antes,after=input.despues,where=String(input.donde||'').trim().slice(0,200),context=cleanContext(input.context);
  const comparison=editorialFeedbackComparison({before,after,context});
  let record,voice,stored=false,wasDuplicate=false;
  try {
   voice=await update(v=>{
    v.correcciones=Array.isArray(v.correcciones)?v.correcciones:[];v.lecciones=Array.isArray(v.lecciones)?v.lecciones:[];
    const existing=v.correcciones.find(c=>c.fingerprint===fingerprint);
    if(existing&&!['failed','processing'].includes(existing.status)){record=existing;wasDuplicate=true;return v;}
    if(input.id&&v.correcciones.some(c=>c.id===String(input.id)&&c.fingerprint!==fingerprint))throw Error('Ese identificador pertenece a otra corrección.');
    const now=clock();record={...(existing||{}),id:existing?.id||String(input.id||'correction:'+fingerprint).slice(0,200),fingerprint,before,after,where,context,...(comparison.metadata?{comparisonMetadata:comparison.metadata}:{}),status:'processing',lessonIds:[],lessons:[],attempts:(existing?.attempts||0)+1,createdAt:existing?.createdAt||now,updatedAt:now,retryable:true};
    delete record.error;delete record.reason;
    if(!comparison.metadata)delete record.comparisonMetadata;
    v.correcciones=[record,...v.correcciones.filter(c=>c.id!==record.id)].slice(0,MAX_CORRECTIONS);return v;
   });
   stored=true;
   if(wasDuplicate)return receipt(record,voice,{duplicate:true});
   let nextStatus,reason='',newLessons=[];
   if(before.trim()===after.trim()){nextStatus='unchanged';reason='El texto no ha cambiado.';}
   else if(comparison.metadata&&comparison.before===comparison.after){nextStatus='no_lessons';reason='El cambio solo añade o retira frases de la plantilla automática de newsletter. Se conserva íntegro, sin atribuir aprendizaje al autor.';}
   else if(comparison.metadata&&(!comparison.before.trim()||!comparison.after.trim())){nextStatus='no_lessons';reason='Tras excluir las frases automáticas falta una versión de contenido propio para comparar. Se conserva el cambio íntegro sin inferir una preferencia.';}
   else if(changeSize(comparison.before,comparison.after)<40){nextStatus='no_lessons';reason=comparison.metadata?'Tras excluir las frases automáticas de newsletter, el cambio restante es menor de 40 caracteres; se conserva íntegro sin inferir una preferencia general.':'Cambio menor de 40 caracteres; se conserva como evidencia, sin inferir una preferencia general.';}
   else {
    const proposed=await extract({antes:comparison.before,despues:comparison.after,donde:where,context:comparison.metadata?{...context,analysisCoverage:comparison.metadata}:context,lecciones:voice.lecciones||[],correctionId:record.id});
    if(!Array.isArray(proposed)||proposed.some(t=>typeof t!=='string'))throw Error('El analizador devolvió un formato de lecciones no válido.');
    newLessons=[...new Set(proposed.map(t=>t.trim().slice(0,240)).filter(Boolean))].slice(0,3);
    nextStatus=newLessons.length?'learned':'no_lessons';reason=newLessons.length?'':'Los cambios no aportan una regla de estilo general reutilizable.';
   }
   voice=await update(v=>{
    const finished=(v.correcciones||[]).find(c=>c.id===record.id&&!['processing','failed'].includes(c.status));
    if(finished){record=finished;wasDuplicate=true;return v;}
    const known=new Set((v.lecciones||[]).map(l=>String(l.texto).trim().toLowerCase()));
    const added=[];
    for(const text of newLessons){if(known.has(text.toLowerCase()))continue;known.add(text.toLowerCase());added.push({id:crypto.randomUUID(),texto:text,fecha:clock(),donde:where,where,context,activa:true,source:'correction',correctionId:record.id,before,after});}
    if(nextStatus==='learned'&&!added.length){nextStatus='no_lessons';reason='Las reglas propuestas ya existen; se respetan también las lecciones desactivadas o rechazadas.';}
    record={...record,status:nextStatus,lessonIds:added.map(l=>l.id),lessons:added.map(({id,texto,activa,source,correctionId})=>({id,texto,activa,source,correctionId})),updatedAt:clock(),retryable:false,...(reason?{reason}:{})};
    v.lecciones=[...added,...(v.lecciones||[])].slice(0,MAX_CORRECTION_LESSONS);
    v.correcciones=[record,...(v.correcciones||[]).filter(c=>c.id!==record.id)].slice(0,MAX_CORRECTIONS);return v;
   });
   return receipt(record,voice,{duplicate:wasDuplicate});
  }catch(error){
   if(!stored)return failure(error,{correctionId:record?.id||null});
   record={...record,status:'failed',lessonIds:[],lessons:[],error:String(error.message||error),reason:'El análisis no pudo completarse. No se ha registrado aprendizaje nuevo.',updatedAt:clock(),retryable:true};
   try{voice=await update(v=>{const finished=(v.correcciones||[]).find(c=>c.id===record.id&&!['processing','failed'].includes(c.status));if(finished){record=finished;wasDuplicate=true;return v;}v.correcciones=[record,...(v.correcciones||[]).filter(c=>c.id!==record.id)].slice(0,MAX_CORRECTIONS);return v;});return receipt(record,voice,{duplicate:wasDuplicate});}
   catch(persistenceError){return failure(error,{stored:true,correctionId:record.id,message:'La corrección inicial se guardó, pero no se pudo confirmar su estado final.',persistenceError:persistenceError.message});}
  }
 }
 return async function registrar(input={}) {
  let fingerprint;
  try{
   if(typeof input.antes!=='string'||typeof input.despues!=='string'||!input.antes.trim()||!input.despues.trim())return failure(Error('Falta el texto original o el texto corregido. No se puede aprender sin ambos.'));
   if(input.antes.length>MAX_TEXT||input.despues.length>MAX_TEXT)return failure(Error('Los textos superan el límite de 50.000 caracteres.'));
   fingerprint=correctionIdentity(input);
  }catch(error){return failure(error);}
  if(inFlight.has(fingerprint)){const result=await inFlight.get(fingerprint);return {...result,duplicate:true};}
  const operation=(async()=>{
   const existing=await read().catch(()=>null);
   const saved=existing?.correcciones?.find(c=>c.fingerprint===fingerprint&&!['failed','processing'].includes(c.status));
   return saved?receipt(saved,existing,{duplicate:true}):process(input,fingerprint);
  })();inFlight.set(fingerprint,operation);
  try{return await operation;}finally{inFlight.delete(fingerprint);}
 };
}
