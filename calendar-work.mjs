import crypto from 'node:crypto';

export const calendarWorkError=(message,status=400,extra={})=>Object.assign(new Error(message),{status,...extra});
export function calendarWorkDay(value){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value||'')))return '';
 const date=new Date(value+'T12:00:00Z');return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value?value:'';
}
export function calendarWorkMoment(value){const time=value&&Date.parse(value);return Number.isFinite(time)?new Date(time).toISOString():null;}
export function calendarWorkParts(value){
 const exact=calendarWorkMoment(value);if(!exact)return{day:'',time:''};
 const parts=Object.fromEntries(new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(exact)).map(p=>[p.type,p.value]));
 return{day:`${parts.year}-${parts.month}-${parts.day}`,time:`${parts.hour}:${parts.minute}`};
}
export function assertCalendarWorkVersion(task,body,{required=true}={}){
 if(!Object.hasOwn(body||{},'expectedUpdatedAt')){if(required)throw calendarWorkError('Recarga la tarea antes de guardar.',400,{task});return;}
 if(body.expectedUpdatedAt!==(task.updatedAt||task.createdAt||null))throw calendarWorkError('La tarea ha cambiado. Recárgala antes de guardar.',409,{task});
}
export function calendarCompletion(task,body,{tasks,posts,confirmed,now=new Date().toISOString()}){
 const kind=body.source?.kind,id=String(body.source?.id||'').trim();
 if(!['publication','task','manual'].includes(kind)||(kind!=='manual'&&!id))throw calendarWorkError('Selecciona el trabajo realizado o una confirmación manual.');
 const explicit=body.completedOn===undefined?'':calendarWorkDay(body.completedOn);if(body.completedOn!==undefined&&!explicit)throw calendarWorkError('La fecha de realización no es válida.');
 let completedAt=null,completedOn='',sourceSnapshot,source={kind,...(kind==='manual'?{}:{id})};
 if(kind==='publication'){
  const post=posts.find(p=>p.id===id);if(!post)throw calendarWorkError('La publicación ya no está disponible.',404);
  if(!confirmed(post))throw calendarWorkError('La publicación todavía no está confirmada.',409);
  completedAt=calendarWorkMoment(post.publishedAt);completedOn=calendarWorkParts(completedAt).day||explicit;
  sourceSnapshot={id:post.id,title:post.options?.title||post.title||String(post.caption||'').split('\n')[0]||'Publicación',publicUrl:post.publicUrl||post.finalUrl||'',targetName:post.target?.name||post.targetId||'',status:post.status,completedAt,completedOn};
 }else if(kind==='task'){
  if(id===task.id)throw calendarWorkError('Una tarea no puede justificarse a sí misma.');
  const other=tasks.find(t=>t.id===id);if(!other)throw calendarWorkError('La tarea realizada ya no está disponible.',404);
  if(other.status!=='done')throw calendarWorkError('La tarea que eliges como trabajo realizado todavía no está hecha.',409);
  completedAt=calendarWorkMoment(other.completion?.completedAt);completedOn=calendarWorkParts(completedAt).day||calendarWorkDay(other.completion?.completedOn)||explicit;
  sourceSnapshot={id:other.id,title:other.title,status:other.status,completedAt,completedOn,...(other.completion?.sourceSnapshot?.publicUrl?{publicUrl:other.completion.sourceSnapshot.publicUrl}:{})};
 }else{
  completedAt=explicit?null:now;completedOn=explicit||calendarWorkParts(now).day;sourceSnapshot={id:task.id,title:task.title};
 }
 if(!completedOn)throw calendarWorkError('No conocemos la fecha real de ese trabajo. Indica el día en que se hizo.');
 if(explicit&&completedOn!==explicit)throw calendarWorkError('La fecha indicada no coincide con la fecha real guardada del trabajo.',409);
 return{source,completedAt,completedOn,recordedAt:now,confirmedBy:'user',sourceSnapshot,note:String(body.note||'').trim().slice(0,2000),previousStatus:task.status==='done'?'pending':task.status||'pending'};
}
export function sameCalendarCompletion(a,b){return Boolean(a&&b&&a.source?.kind===b.source?.kind&&(a.source?.id||'')===(b.source?.id||'')&&a.completedOn===b.completedOn);}
export function reopenCalendarWork(task,now=new Date().toISOString()){
 if(task.recordKind==='publication')throw calendarWorkError('Una publicación ya realizada no se puede reabrir como tarea pendiente.',409,{task});
 const completionHistory=[...(task.completionHistory||[]),...(task.completion?[{...task.completion,reopenedAt:now}]:[])].slice(-20);
 return{...task,status:['pending','pending_confirmation','blocked','ignored'].includes(task.completion?.previousStatus)?task.completion.previousStatus:'pending',completion:null,completionHistory,updatedAt:now};
}
export function addCalendarRelation(task,body,tasks,now=new Date().toISOString()){
 const taskId=String(body.taskId||''),type=body.type;
 if(!['related','depends_on'].includes(type))throw calendarWorkError('Tipo de relación no válido.');
 if(taskId===task.id)throw calendarWorkError('Una tarea no puede relacionarse consigo misma.');
 if(!tasks.some(t=>t.id===taskId))throw calendarWorkError('La otra tarea no está disponible.',404);
 if((task.relations||[]).some(r=>r.taskId===taskId&&r.type===type))throw calendarWorkError('Esta relación ya existe.',409,{task});
 if(type==='depends_on'){
  const seen=new Set(),pending=[taskId];while(pending.length){const id=pending.pop();if(id===task.id)throw calendarWorkError('Esta dependencia formaría un ciclo.',409,{task});if(seen.has(id))continue;seen.add(id);pending.push(...(tasks.find(t=>t.id===id)?.relations||[]).filter(r=>r.type==='depends_on').map(r=>r.taskId));}
 }
 return{...task,relations:[...(task.relations||[]),{id:crypto.randomUUID(),type,taskId,createdAt:now}],updatedAt:now};
}
export function retainCalendarWork(tasks){
 const unique=[...new Map(tasks.map(t=>[t.id,t])).values()],referenced=new Set();
 for(const task of unique){
  if(task.publicationPostId||task.userEditedAt||task.relations?.length||task.completionHistory?.length||(task.completion?.confirmedBy==='user'&&task.recordKind!=='publication'))referenced.add(task.id);
  for(const relation of task.relations||[])referenced.add(relation.taskId);
  if(task.completion?.source?.kind==='task')referenced.add(task.completion.source.id);
  for(const previous of task.completionHistory||[])if(previous.source?.kind==='task')referenced.add(previous.source.id);
 }
 return unique.filter((task,index)=>index<300||referenced.has(task.id));
}
