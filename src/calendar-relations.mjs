import {contentPlainText} from './content-library.mjs';
import {calendarPostConfirmed} from './calendar-data.mjs';

export const calendarVersion = task => task?.updatedAt || task?.createdAt || null;
export function completionDay(value) {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(value+'T12:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===value ? value : '';
  }
  if (!Number.isFinite(Date.parse(value))) return '';
  const parts = new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value));
  return ['year','month','day'].map(key=>parts.find(part=>part.type===key)?.value).join('-');
}
export function calendarWorkSources(task, tasks = [], posts = []) {
  const published = posts.filter(calendarPostConfirmed), postIds = new Set(published.map(post=>post.id));
  return [
    ...published.map(post=>({key:'publication:'+post.id,source:{kind:'publication',id:post.id},title:post.options?.title || post.options?.blogArticleDraft?.title || post.title || contentPlainText(post.caption||'').split('\n').find(Boolean)?.slice(0,180) || 'Publicación sin título',label:post.target?.name || post.targetName || post.targetId || 'Publicación',completedOn:completionDay(post.publishedAt),publicUrl:post.publicUrl || post.finalUrl || post.result?.publicUrl || post.result?.url || ''})),
    ...tasks.filter(value=>value.id!==task?.id && value.status==='done' && !(value.sourcePublicationId && postIds.has(value.sourcePublicationId))).map(value=>({key:'task:'+value.id,source:{kind:'task',id:value.id},title:value.title || 'Tarea sin título',label:value.recordKind==='publication'?'Actividad publicada':'Tarea realizada',completedOn:completionDay(value.completion?.completedOn || value.completion?.completedAt || value.completedOn || value.completedAt)})),
  ];
}
export function filterCalendarSources(values, query='') {
  const fold=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es-ES');
  const words=fold(query).trim().split(/\s+/).filter(Boolean);
  return values.filter(value=>words.every(word=>fold([value.title,value.label,value.completedOn].join(' ')).includes(word)));
}
export function calendarCompletionBody(task, source, completedOn, note='') {
  if (!source || !['publication','task','manual'].includes(source.kind)) throw Error('Selecciona el trabajo que completa esta tarea.');
  if (source.kind!=='manual' && !source.id) throw Error('Elige un trabajo concreto de la lista.');
  if (!completionDay(completedOn)) throw Error('Indica la fecha real en que se hizo el trabajo.');
  return {source,completedOn,note,expectedUpdatedAt:calendarVersion(task)};
}
export function calendarIncomingWork(task,tasks=[]) {
  if(!task)return {completions:[],relations:[]};
  const others=tasks.filter(value=>value.id!==task.id);
  return {
    completions:others.filter(value=>value.completion && ((value.completion.source?.kind==='task'&&value.completion.source.id===task.id)||(task.sourcePublicationId&&value.completion.source?.kind==='publication'&&value.completion.source.id===task.sourcePublicationId))),
    relations:others.flatMap(value=>(value.relations||[]).filter(relation=>relation.taskId===task.id).map(relation=>({task:value,relation}))),
  };
}
export function calendarPendingTargets(task,tasks=[]) {
  return tasks.filter(value=>value.id!==task?.id && value.recordKind!=='publication' && ['pending','pending_confirmation','blocked'].includes(value.status)).map(value=>({key:'task:'+value.id,source:{kind:'task',id:value.id},title:value.title,label:'Tarea prevista',completedOn:value.dueDate}));
}
export function calendarCompleteOtherBody(sourceTask,target,explicitDay,note='') {
  if(!target)throw Error('Selecciona la tarea prevista que completa este trabajo.');
  const actualDay=completionDay(sourceTask?.completion?.completedOn || sourceTask?.completion?.completedAt);
  return calendarCompletionBody(target,{kind:'task',id:sourceTask.id},actualDay||explicitDay,note);
}
