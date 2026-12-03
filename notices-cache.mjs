import crypto from 'node:crypto';
const hash=value=>crypto.createHash('sha256').update(String(value)).digest('hex');
export const noticeTextHash=value=>hash(String(value??''));
const url=value=>{try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?u.href:'';}catch{return '';}};
export function noticeDraftText(body='') {
  const text=String(body||'').trim(),match=text.match(/(?:^|\n)\s*Borrador\s*\n+([\s\S]*)$/i);
  return match?match[1].replace(/^\s*(Comentario|Respuesta|Borrador)\s*:\s*/i,'').trim():text;
}
export function noticeConversationUrl(json={}) {
  const usable=value=>{const valid=url(value);if(!valid)return '';const u=new URL(valid);return !/^\/(?:submit|new|feed|latest)?\/?$/i.test(u.pathname)?valid:'';};
  for(const key of ['hn_url','post_url','thread_url','conversation_url']){const value=usable(json[key]);if(value)return value;}
  for(const key of ['external_url','url']){
    const value=usable(json[key]);
    if(value&&/(?:news\.ycombinator\.com\/item\?|reddit\.com\/.+\/comments\/|\/(?:comments|topics?|threads?|discussions?|questions|showthread|viewtopic)(?:[/.?]|$)|\/t\/[^/]+\/\d+)/i.test(value))return value;
  }
  return '';
}
export function canonicalNoticeUrl(value) {
  const valid=url(value);if(!valid)return '';
  const u=new URL(valid);
  for(const key of [...u.searchParams.keys()])if(/^utm_|^(?:fbclid|gclid|dclid|msclkid)$/i.test(key))u.searchParams.delete(key);
  u.searchParams.sort();
  return u.origin.toLowerCase()+u.pathname.replace(/\/$/,'')+u.search+(/^#(?:\/|!\/)/.test(u.hash)?u.hash:'');
}
export function noticeStableId(executionId,node,conversationUrl,subject,body) {
  return String(executionId)+':s:'+hash(JSON.stringify([String(node||''),canonicalNoticeUrl(conversationUrl)||[subject,body]])).slice(0,32);
}
const cacheOf=state=>state.__noticeCache||{schemaVersion:1,items:{},workflows:[],lastSync:null,identityWarnings:[]};
const isStateKey=key=>!key.startsWith('__');
function overlay(base,flags={}) {
  const draft=typeof flags.publicationDraft==='string'?flags.publicationDraft:noticeDraftText(base.body);
  const draftHash=noticeTextHash(draft);
  const source={...base};delete source.legacyId; // The current array position is not a verified alias.
  return {...source,...flags,id:base.id,status:flags.status||base.status||'unknown',read:Boolean(flags.read),archived:Boolean(flags.archived),trashed:Boolean(flags.trashed),done:flags.status==='managed',draftHash,feedback:flags.feedbackDraftHash===draftHash?flags.feedback||null:null};
}
export function noticeCacheView(state,{sourceOffline=false}={}) {
  const cache=cacheOf(state),notices=Object.values(cache.items||{}).filter(item=>!item.quarantined&&!state[item.id]?.deleted).map(item=>overlay(item,state[item.id]));
  const known=new Set(notices.flatMap(item=>[item.id,...(item.legacyIds||[])]));
  for(const [id,flags]of Object.entries(state)){
    if(!isStateKey(id)||!flags||typeof flags!=='object'||known.has(id)||flags.deleted||typeof flags.publicationDraft!=='string')continue;
    notices.push(overlay({id,legacyIds:[],executionId:id.split(':')[0],workflowId:flags.workflowId||'legacy-missing',workflowName:flags.workflowName||'Texto recuperado',subject:'Texto guardado sin aviso original',body:'',preview:flags.publicationDraft.replace(/\s+/g,' ').slice(0,180),startedAt:flags.publicationDraftUpdatedAt||null,urls:[],conversationUrl:'',sourceMissing:true,recovered:true,canRun:false,canRetry:false,channel:'recuperación'},flags));
  }
  const currentWorkflows=new Map((cache.currentWorkflows||[]).map(workflow=>[workflow.id,workflow]));
  const project=item=>{
    const workflow=currentWorkflows.get(item.workflowId),active=Boolean(workflow?.active);
    return {...item,sourceOffline,canRun:!sourceOffline&&active&&Boolean(workflow.canRun),canRetry:!sourceOffline&&!item.upstreamMissing&&Boolean(item.canRetry),formUrl:!sourceOffline&&active?workflow.formUrl||null:null};
  };
  return {notices:notices.map(project).sort((a,b)=>(Date.parse(b.startedAt)||0)-(Date.parse(a.startedAt)||0)),workflows:sourceOffline?(cache.workflows||[]).map(workflow=>({...workflow,canRun:false,formUrl:null,sourceOffline:true})):cache.workflows||[],lastSync:cache.lastSync||null,identityWarnings:cache.identityWarnings||[]};
}
export function mergeNoticeCache(state,fresh,workflows,now=new Date().toISOString()) {
  const previous=cacheOf(state),items={...(previous.items||{})},warnings=new Set(previous.identityWarnings||[]);
  const aliases=new Map();for(const item of Object.values(items))for(const alias of item.legacyIds||[])aliases.set(alias,item.id);
  for(const notice of fresh){
    if(state[notice.id]?.deleted){items[notice.id]={id:notice.id,executionId:notice.executionId,legacyIds:state[notice.id].legacyIds||items[notice.id]?.legacyIds||[],deleted:true};continue;}
    const legacyId=notice.legacyId,legacy=state[legacyId],known=items[notice.id];
    const aliasClaim=aliases.get(legacyId),hasLegacy=legacy&&Object.keys(legacy).length>0;
    let quarantined=Boolean(known?.quarantined),legacyIds=known?.legacyIds||[];
    if(hasLegacy&&!aliasClaim){
      warnings.add('El aviso antiguo '+legacyId+' no tiene identidad de origen verificable. Su texto guardado se conserva aparte y sus cambios no se aplican a otro mensaje.');
      if(legacy.deleted)quarantined=true;
    }else if(!aliasClaim||aliasClaim===notice.id){legacyIds=[...new Set([...legacyIds,legacyId])];aliases.set(legacyId,notice.id);}
    // A legacy alias already assigned to A can never migrate to B on reordering.
    items[notice.id]={...known,...notice,legacyIds,quarantined,upstreamMissing:false,lastSeenAt:now};
  }
  const current=new Set(fresh.map(item=>item.id));for(const item of Object.values(items))if(!current.has(item.id))item.upstreamMissing=true;
  const mergedWorkflows=[...new Map([...(previous.workflows||[]),...workflows].map(workflow=>[workflow.id,workflow])).values()];
  state.__noticeCache={schemaVersion:1,items,workflows:mergedWorkflows,currentWorkflows:workflows,lastSync:now,identityWarnings:[...warnings]};
  return noticeCacheView(state);
}
export function resolveCachedNotice(state,id) {
  const cache=cacheOf(state),visible=noticeCacheView(state).notices,exact=cache.items?.[id];
  if(exact)return visible.find(item=>item.id===id)||{...overlay(exact,state[id]),canRun:false,canRetry:false,formUrl:null};
  const candidates=Object.values(cache.items||{}).filter(item=>(item.legacyIds||[]).includes(id));
  if(candidates.length===1)return visible.find(item=>item.id===candidates[0].id)||{...overlay(candidates[0],state[candidates[0].id]),canRun:false,canRetry:false,formUrl:null};
  return visible.find(item=>item.id===id)||null;
}
