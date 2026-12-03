import {readVersionedDocument,remote,database} from './runtime.mjs';
import {compactContext} from './context.mjs';
import {identity} from './runtime.mjs';
export const sourceNames=['avisos-flow.json','mi-voz.json','brain-settings.json','project-catalog.json','visibilidad.json','distribucion.json','visibility-radar.json','newsletter-weekly.json','calendar-signals.json','rag-memory.json','calendar-notes.json','calendar-tasks.json','instagram-posts.json','newsletter.json','estadisticas-manual.json','estadisticas-meses.json','monthly-stats.json'];
const operational=new Set(['calendar-notes.json','calendar-tasks.json','instagram-posts.json','newsletter.json','estadisticas-manual.json','estadisticas-meses.json','monthly-stats.json']);
const text=v=>typeof v==='string'?v:JSON.stringify(v);
const strip=v=>text(compactContext(v,{text:200000,items:10000,depth:12}).data);
export function recordsForSource(name,v){
 const row=(id,title,body,extra={})=>({id:String(id),title,text:typeof body==='string'?body:strip(body),...extra});
 if(name==='calendar-notes.json')return (v.notes||[]).filter(n=>!n.deletedAt).map(n=>row(n.id,n.title||n.body?.split('\n')[0]||'Nota',n.body,{sourceGroup:'note',tags:n.tags||[]}));
 if(name==='project-catalog.json')return (v.projects||[]).filter(p=>p.editorialEnabled&&!p.missing&&p.stage==='activo').map(p=>row(p.id,p.name,{summary:p.summary,evidence:p.evidence,checkedAt:p.checkedAt,commit:p.commit},{sourceGroup:'project'}));
 if(name==='mi-voz.json')return [row('rules','Reglas actuales de Mi voz',v.reglas||'',{sourceGroup:'voice'}),...(v.ejemplos||[]).map((e,i)=>row(e.id||i,'Ejemplo de voz '+(e.nombre||e.titulo||i+1),e.texto||e.text||e.contenido||e,{sourceGroup:'voice'})),...(v.lecciones||[]).map((e,i)=>row('lesson:'+i,'Lección de estilo',e,{sourceGroup:'voice'}))].filter(r=>r.text);
 if(name==='brain-settings.json')return Object.entries(v.rules||{}).map(([id,t])=>row(id,'Criterio editorial: '+id,t,{sourceGroup:'settings'}));
 if(name==='instagram-posts.json')return (v.posts||[]).map(p=>row(p.id,p.title||p.caption?.slice(0,100)||'Publicación',{text:p.caption,status:p.status,channel:p.targetId||p.target?.id,url:p.publicUrl,error:p.lastError,publishedAt:p.publishedAt,opportunityId:p.opportunityId,sourcePieceId:p.sourcePieceId,sourceVersionId:p.sourceVersionId},{sourceGroup:'publication'}));
 if(name==='newsletter-weekly.json'){const edition=(v.editions||[]).find(e=>e.id===v.activeEditionId&&e.status==='collecting');return edition?(edition.sources||[]).map(s=>row(s.id,s.title||'Material para el próximo número',{notice:'Publicación confirmada como material editorial; el próximo correo sigue siendo un borrador, no un envío.',editionId:edition.id,periodStart:edition.periodStart,periodEnd:edition.periodEnd,text:s.text,channel:s.channel,channels:s.channels,url:s.canonicalUrl,publishedAt:s.publishedAt||null,confirmedBy:s.confirmedBy,sourcePieceId:s.sourcePieceId,sourceVersionId:s.sourceVersionId,contentHash:s.contentHash,links:s.links||[]},{sourceGroup:'newsletter_plan'})):[];}
 if(name==='newsletter.json')return (v.numeros||[]).map(n=>row(n.id,n.asunto||'Newsletter',{subject:n.asunto,text:n.cuerpo,blocks:n.bloques,status:n.estado,sentAt:n.enviado,opportunityId:n.opportunityId},{sourceGroup:'newsletter'}));
 if(name==='calendar-tasks.json')return (v.tasks||[]).map(n=>row(n.id,n.title||'Tarea del calendario',{title:n.title,notes:n.notes,date:n.dueDate,plannedDate:n.recordKind==='publication'||n.sourcePublicationId?null:n.dueDate,time:n.time,duration:n.durationMinutes,status:n.status,done:n.done,project:n.project,recordKind:n.recordKind,publicationPostId:n.publicationPostId,sourcePublicationId:n.sourcePublicationId,completion:n.completion,completionHistory:n.completionHistory,relations:n.relations,meaning:'Una actividad de publicación acredita un hecho, no un plan. La fecha prevista y la realización son datos distintos. Una relación no completa tareas ni acredita una publicación; solo completion registra la realización confirmada.'},{sourceGroup:'calendar'}));
 if(name==='rag-memory.json')return (v.documents||[]).map((d,i)=>row(d.id||i,d.title||'Documento anterior',d.content||d.summary||'',{sourceGroup:'legacy',url:d.url}));
 if(name==='visibilidad.json')return [...(v.fichas||[]).filter(f=>!f.archived&&!f.desactivado).map((f,i)=>row('card:'+(f.id||i),f.nombre||f.name||f.titulo||'Ficha de proyecto',f,{sourceGroup:'editorial'})),...(v.borradores||[]).map((b,i)=>row('draft:'+(b.id||i),b.titulo||'Borrador editorial',b,{sourceGroup:'editorial'}))];
 if(name==='avisos-flow.json')return [row('summary','Avisos y oportunidades guardadas',v,{sourceGroup:'notice'})];
 if(name==='distribucion.json')return (v.piezas||[]).map((p,i)=>row(p.id||i,p.titulo||'Distribución',p,{sourceGroup:'distribution'}));
 if(name==='visibility-radar.json')return [row('settings','Intereses y fuentes del Radar',v.settings||{},{sourceGroup:'settings'}),...(v.opportunities||[]).filter(o=>!['dismissed','postponed'].includes(o.status)&&(!o.expiresAt||Date.parse(o.expiresAt)>Date.now())).map(o=>row(o.id,o.title||'Oportunidad editorial',{notice:'Propuesta editorial pendiente de revisión; no prueba hechos ni resultados.',...o},{sourceGroup:'opportunity',type:'candidate',expiresAt:o.expiresAt||null,url:(v.signals||[]).find(s=>(o.sourceIds||[]).includes(s.id))?.url})),...(v.selectionFeedback||[]).map((f,i)=>row('feedback:'+(f.id||i),'Preferencia de selección del Radar',f,{sourceGroup:'result',type:'feedback',evidenceKind:'recommendation_feedback',observedAt:f.at}))];
 if(name==='calendar-signals.json')return Object.entries(v).map(([id,r])=>row(id,r.title||'Propuesta del calendario',r,{sourceGroup:'calendar'}));
 return [row('summary','Métricas guardadas · '+name,v,{sourceGroup:'metrics'})];
}
export function chunksForRecords(source,records){return records.flatMap(record=>{
 const raw=record.text||'',out=[];
 for(let offset=0;offset<raw.length;offset+=3500){const content=raw.slice(offset,offset+4000);out.push({...record,id:'source:'+source+':'+record.id+':'+offset,text:content,type:record.type||'document',provenance:'flow',managed:true,sourceKey:source,sourceRecord:record.id,sourceOffset:offset,sourceHash:identity(content),retention:record.type==='candidate'?'temporary':'permanent',...(record.expiresAt?{expiresAt:record.expiresAt}:{}),evidenceIds:[source+':'+record.id]});}
 return out;
});}
export function createSourceCollector({read=readVersionedDocument,snapshot=name=>remote('/api/internal/brain/snapshot/'+name,{toFlow:true}),events=async()=>{const r=await (await database()).query("SELECT value FROM flow_brain_events WHERE kind IN ('correction','publication','publication_state','newsletter_result','metrics_observed','recommendation_feedback','feedback') ORDER BY created_at ASC");return r.rows.map(r=>r.value);}}={}){
 const cache=new Map();
 const collect=async()=>{
  const sources=[];
  for(const name of sourceNames){try{let r;if(operational.has(name)){const cached=cache.get(name);if(cached&&Date.now()-cached.at<15*60000)r=cached.value;else{r=await snapshot(name);cache.set(name,{at:Date.now(),value:r});}}else r=await read(name);sources.push({name,items:chunksForRecords(name,recordsForSource(name,r.value||{})),checkedAt:new Date().toISOString()});}catch(e){if(e.code==='ENOENT')sources.push({name,items:[],checkedAt:new Date().toISOString()});else sources.push({name,error:e.message,checkedAt:new Date().toISOString()});}}
  try{const values=await events();sources.push({name:'events',items:chunksForRecords('events',values.map(e=>({id:e.id,title:e.kind+' · '+(e.where||e.post?.channel||e.number?.subject||e.at||''),text:strip(e),sourceGroup:'result',evidenceKind:e.kind,observedAt:e.at}))),checkedAt:new Date().toISOString()});}catch(e){sources.push({name:'events',error:e.message,checkedAt:new Date().toISOString()});}
  return sources;
 };
 collect.invalidate=name=>name?cache.delete(name):cache.clear();return collect;
}
