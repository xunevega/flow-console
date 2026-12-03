import crypto from 'node:crypto';
import {readVersionedDocument,writeDocument,isBrain} from './runtime.mjs';
import {createHarvestingTools} from './research-harvesting.mjs';
const file='brain-knowledge.json';
const DAY=86400000;
export const canonicalText=v=>String(v||'').replace(/\s+/g,' ').trim();
const key=v=>canonicalText(v).normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[-_/]+/g,' ').replace(/\s+/g,' ').trim();
export {key as canonicalKey};
const hash=v=>crypto.createHash('sha256').update(v).digest('hex').slice(0,32);
const unique=(values,limit=80)=>[...new Set(values.map(canonicalText).filter(Boolean))].slice(0,limit);
export const emptyKnowledge=()=>({items:[],research:{enabled:false,queries:[],sources:['hacker-news','github'],lastStartedAt:null,lastCompletedAt:null,errors:[]}});
export function normalizeItem(input,now=Date.now()){
 const type=['document','rule','candidate','feedback'].includes(input.type)?input.type:'document';
 const explicit=input.provenance==='manual';
 const retention=['temporary','semi-permanent','permanent'].includes(input.retention)?input.retention:type==='candidate'?'temporary':type==='rule'&&explicit?'permanent':'semi-permanent';
 return {...input,id:input.id||hash(`${input.url||''}:${input.text||input.summary||''}`),title:canonicalText(input.title||'Sin título').slice(0,200),text:String(input.text||input.summary||'').slice(0,20000),type,provenance:input.provenance||'legacy',stage:['observation','learning','permanent'].includes(input.stage)?input.stage:'observation',retention,createdAt:input.createdAt||new Date(now).toISOString(),expiresAt:retention==='permanent'?null:input.expiresAt||new Date(now+(retention==='temporary'?30:180)*DAY).toISOString(),evidenceIds:unique(input.evidenceIds||[]),tags:unique(input.tags||[],20),archived:input.archived===true};
}
export function usable(item,now=Date.now()){return !item.archived&&!item.sourceInactive&&!item.sourceUnavailable&&(!item.expiresAt||Date.parse(item.expiresAt)>now);}
export function mergeKnowledge(items,incoming){
 const normalized=normalizeItem(incoming);
 // Repetir un evento o una importación no multiplica sus evidencias.
 const index=items.findIndex(i=>i.id===normalized.id||(normalized.text&&i.type===normalized.type&&key(i.text)===key(normalized.text)));
 if(index<0)return [...items,normalized];
 const current=items[index];
 return items.map((i,n)=>n===index?{...current,...(normalized.type==='rule'&&incoming.provenance==='manual'?{stage:normalized.stage,retention:normalized.retention,expiresAt:normalized.expiresAt}:{}),evidenceIds:unique([...(current.evidenceIds||[]),...normalized.evidenceIds],10000),tags:unique([...(current.tags||[]),...normalized.tags],20)}:i);
}
export function knowledgeReport(items,now=Date.now()){
 const duplicates=[],contradictions=[];
 const seen=new Map();
 for(const i of items){const k=key(i.text);if(k&&seen.has(k))duplicates.push([seen.get(k),i.id]);else seen.set(k,i.id);}
 const rules=items.filter(i=>i.type==='rule'&&usable(i,now));
 // Candidatos explícitos para revisar, no un supuesto detector semántico infalible.
 for(let a=0;a<rules.length;a++)for(let b=a+1;b<rules.length;b++){
  const left=key(rules[a].text),right=key(rules[b].text),strip=s=>s.replace(/\b(no|nunca|jamas)\b/g,'').replace(/\s+/g,' ').trim();
  if(left!==right&&strip(left)===strip(right))contradictions.push([rules[a].id,rules[b].id]);
 }
 return {total:items.length,active:items.filter(i=>usable(i,now)).length,expired:items.filter(i=>i.expiresAt&&Date.parse(i.expiresAt)<=now).map(i=>i.id),duplicates,possibleContradictions:contradictions};
}
export function knowledgeContext(items,query='',now=Date.now(),semantic=[]){
 const stopwords=new Set('para como con los las una uno del que por sin sobre desde hasta entre donde cuando this that with from into your their them what when where how and the for are was were una unos unas este esta estos estas pero porque sobre'.split(' '));
 const words=unique(key(query).split(/\W+/).filter(w=>w.length>=2&&!stopwords.has(w)),100);
 const live=items.filter(i=>usable(i,now)&&i.type!=='candidate'&&i.type!=='feedback');
 const rules=live.filter(i=>i.type==='rule'&&['learning','permanent'].includes(i.stage));
 const semanticScores=new Map(semantic.map(r=>[r.id,r.score]));
 const bySource=new Map(),byRecord=new Map();
 const docs=live.filter(i=>i.type==='document').map(i=>({i,score:words.filter(w=>key(i.title+' '+i.text).includes(w)).length+(semanticScores.get(i.id)||0)*10})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).filter(({i})=>{const source=i.sourceKey||i.provenance,record=i.sourceRecord||i.id;if((bySource.get(source)||0)>=2||(byRecord.get(record)||0)>=2)return false;bySource.set(source,(bySource.get(source)||0)+1);byRecord.set(record,(byRecord.get(record)||0)+1);return true;}).slice(0,8).map(x=>x.i);
 const researchCandidates=items.filter(i=>usable(i,now)&&i.type==='candidate').map(i=>({i,score:words.filter(w=>key(i.title+' '+i.text+' '+i.query).includes(w)).length})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,3).map(({i})=>({id:i.id,title:i.title,text:i.text.slice(0,1200),url:i.url,date:i.publishedAt,status:'pendiente de revisión; solo pista editorial, no hecho verificado'}));
 const outcomeRecords=new Set(),outcomeKinds=new Map();
 const outcomes=live.filter(i=>i.sourceGroup==='result').sort((a,b)=>String(b.observedAt||'').localeCompare(String(a.observedAt||''))).filter(i=>{if(outcomeRecords.has(i.sourceRecord)||(outcomeKinds.get(i.evidenceKind)||0)>=2)return false;outcomeRecords.add(i.sourceRecord);outcomeKinds.set(i.evidenceKind,(outcomeKinds.get(i.evidenceKind)||0)+1);return true;}).slice(0,6).map(i=>({id:i.id,title:i.title,text:i.text.slice(0,1800),source:i.sourceKey,kind:i.evidenceKind,at:i.observedAt}));
 return {researchCandidates,outcomes,rules:rules.slice(0,40).map(i=>({id:i.id,text:i.text.slice(0,2000),mode:i.stage==='permanent'?'confirmada por el autor':'en validación; aplicar con cautela',source:i.url||i.sourceKey||i.provenance,sourceGroup:i.sourceGroup,sourceRecord:i.sourceRecord})),references:docs.map(i=>({id:i.id,title:i.title,text:i.text.slice(0,1800),source:i.url||i.sourceKey||i.provenance,sourceGroup:i.sourceGroup,sourceRecord:i.sourceRecord}))};
}
export function createKnowledgeService({read=readVersionedDocument,write=writeDocument,legacy=async()=>({documents:[]}),harvest,clock=Date.now,sources,semantic}={}){
 const tools=harvest||createHarvestingTools({canonicalText,canonicalKey:key,uniqueStrings:unique,triageEnabled:false});
 async function load(){try{const r=await read(file);return {...r,value:{...emptyKnowledge(),...r.value,research:{...emptyKnowledge().research,...r.value.research}}};}catch(e){if(e.code!=='ENOENT')throw e;return {value:emptyKnowledge(),version:0};}}
 async function change(mutator,expected){
  for(let attempt=0;attempt<3;attempt++){
   const current=await load();if(expected!==undefined&&expected!==current.version)throw Object.assign(new Error('La memoria cambió. Recarga antes de guardar.'),{status:409});
   const value=await mutator(structuredClone(current.value));
   try{const version=await write(file,value,current.version?{expectedVersion:current.version}:{onlyMissing:true});if(version===null)throw Object.assign(new Error('Conflicto de memoria'),{status:409});return {value,version};}catch(e){if(e.status!==409||expected!==undefined||attempt===2)throw e;}
  }
 }
 let syncing,indexing;
 async function sync({force=false}={}){
  if(syncing)return syncing;
  syncing=(async()=>{
   if(!sources){const old=await legacy();return change(state=>{for(const d of old.documents||[])state.items=mergeKnowledge(state.items,{...d,id:'legacy:'+(d.id||hash(JSON.stringify(d))),title:d.title,text:d.content||d.summary||'',type:/feedback|correction/.test(d.type||'')?'feedback':'document',provenance:'legacy',url:d.url||d.sourceUrl,createdAt:d.rememberedAt||d.createdAt,tags:d.tags,evidenceIds:['legacy:'+d.id]});return state;});}
   const collected=await sources(),signature=hash(JSON.stringify(collected.map(s=>({name:s.name,error:s.error,items:s.items?.map(i=>[i.id,i.title,i.sourceHash,i.tags])}))));
   let current=await load();
   if(force||current.value.sourceSignature!==signature)current=await change(state=>{
    const map=new Map(state.items.map(i=>[i.id,i]));
    for(const source of collected){
     for(const i of map.values())if(i.managed&&i.sourceKey===source.name){i.sourceUnavailable=!!source.error;if(!source.error)i.sourceInactive=true;}
     if(source.error)continue;
     for(const item of source.items){const old=map.get(item.id);map.set(item.id,{...normalizeItem(item,clock()),archived:old?.archived||false,sourceInactive:false,sourceUnavailable:false});}
    }
    state.items=[...map.values()];state.sourceSignature=signature;state.sources=collected.map(s=>({name:s.name,count:s.items?.length||0,error:s.error||null,checkedAt:s.checkedAt}));state.syncedAt=new Date(clock()).toISOString();return state;
   });
   return current;
  })().finally(()=>{syncing=null;});return syncing;
 }
 async function index(){if(indexing)return indexing;indexing=(async()=>{await sync();if(!semantic)throw new Error('Búsqueda semántica no configurada');const snapshot=(await load()).value;try{const result=await semantic.index(snapshot.items.filter(i=>usable(i,clock())&&i.type==='document'));return change(state=>{state.semantic={...result,ready:true,sourceSignature:snapshot.sourceSignature,indexedAt:new Date(clock()).toISOString()};return state;});}catch(e){await change(state=>{state.semantic={...state.semantic,ready:false,error:e.message};return state;});throw e;}})().finally(()=>{indexing=null;});return indexing;}
 async function context(query){await sync();let state=(await load()).value;if(semantic&&state.semantic?.ready&&state.semantic.sourceSignature!==state.sourceSignature){try{await index();}catch{}state=(await load()).value;}let matches=[],method='lexical',error=null;if(semantic&&state.semantic?.ready){try{matches=await semantic.search(query,state.items.filter(i=>usable(i,clock())&&i.type==='document'));method='hybrid';}catch(e){error=e.message;}}
  const result={...knowledgeContext(state.items,query,clock(),matches),coverage:{method,semanticError:error||state.semantic?.error||null,sources:state.sources||[],syncedAt:state.syncedAt||null}};
  return result;
 }

 async function event(event){if(event.kind==='source_changed'){sources?.invalidate?.(event.source);return;}if(event.kind!=='correction'||!event.before||!event.after)return;return change(state=>{state.items=mergeKnowledge(state.items,{id:'feedback:'+event.id,title:'Corrección · '+(event.where||'editor'),text:'Antes:\n'+String(event.before).slice(0,8000)+'\nDespués:\n'+String(event.after).slice(0,8000),type:'feedback',provenance:'correction',evidenceIds:[event.id]});return state;});}
 async function patch(id,body,version){if(!Number.isInteger(version)||version<0)throw Object.assign(new Error('Recarga la memoria antes de guardar'),{status:400});return change(state=>{
  const found=state.items.find(i=>i.id===id);if(!found)throw Object.assign(new Error('Recuerdo no encontrado'),{status:404});
  if(body.action==='archive'||body.action==='restore')found.archived=body.action==='archive';
  else if(body.action==='accept'&&found.type==='candidate'){if(state.semantic)state.semantic.sourceSignature=null;found.type='document';found.retention='semi-permanent';found.expiresAt=new Date(clock()+180*DAY).toISOString();found.reviewedAt=new Date(clock()).toISOString();}
  else if(body.action==='rule'){
   const text=canonicalText(body.text);if(!text||text.length>3000)throw Object.assign(new Error('Escribe una regla de hasta 3.000 caracteres'),{status:400});
   const stage=body.stage==='permanent'?'permanent':'learning';
   state.items=mergeKnowledge(state.items,{id:'rule:'+hash(text),title:text.slice(0,100),text,type:'rule',stage,provenance:'manual',retention:stage==='permanent'?'permanent':'semi-permanent',evidenceIds:[id],tags:found.tags});
  }else throw Object.assign(new Error('Acción no válida'),{status:400});return state;
 },version);}
 async function configure(body,version){if(!Number.isInteger(version)||version<0)throw Object.assign(new Error('Recarga la memoria antes de guardar'),{status:400});return change(state=>{
  const queries=Array.isArray(body.queries)?body.queries.map(q=>canonicalText(q).slice(0,200)).filter(q=>q.length>=3).slice(0,3):[];
  const sources=(Array.isArray(body.sources)?body.sources:[]).filter(s=>['hacker-news','github','reddit'].includes(s));
  if(body.enabled&&(!queries.length||!sources.length))throw Object.assign(new Error('Configura consultas y fuentes antes de activar la investigación diaria'),{status:400});
  state.research={...state.research,queries,sources,enabled:body.enabled===true};return state;
 },version);}
 async function research({automatic=false}={}){
  const claimed=await change(state=>{
   const r=state.research;if(automatic&&!r.enabled)throw Object.assign(new Error('Investigación automática desactivada'),{status:409});
   if(!r.queries.length||!r.sources.length)throw Object.assign(new Error('Configura primero las consultas y fuentes'),{status:400});
   if(r.lastStartedAt&&clock()-Date.parse(r.lastStartedAt)<(automatic?DAY:60000))throw Object.assign(new Error(automatic?'Ya se ha investigado en las últimas 24 horas':'Espera un minuto antes de repetir la investigación'),{status:429});
   r.lastStartedAt=new Date(clock()).toISOString();return state;
  });
  const candidates=[],errors=[];
  for(const query of claimed.value.research.queries){try{
   const result=await tools.gatherResearchData({query,sources:claimed.value.research.sources,limit:5});errors.push(...result.errors);
   for(const c of result.candidates.filter(c=>c.triage?.keep).slice(0,5))candidates.push({id:'research:'+hash(c.url||c.id),title:c.title,text:c.content,type:'candidate',provenance:c.source,url:c.url,query,publishedAt:c.date||null,discoveredAt:c.discoveredAt||new Date(clock()).toISOString(),tags:c.tags,evidenceIds:[c.url||c.id],triage:c.triage});
  }catch(e){errors.push(query+': '+e.message);}}
  return change(state=>{for(const c of candidates)state.items=mergeKnowledge(state.items,c);state.research.lastCompletedAt=new Date(clock()).toISOString();state.research.errors=errors;state.research.accepted=candidates.length;return state;});
 }
 return {load,change,sync,index,event,patch,configure,research,context};
}
export function mountKnowledge(app,{requireAuth,service,isEnabled=isBrain}){
 const handle=fn=>async(req,res)=>{try{if(!isEnabled())throw Object.assign(new Error('Esta memoria se gestiona en el cerebro'),{status:503});const r=await fn(req);res.json({...r,report:knowledgeReport(r.value.items)});}catch(e){res.status(e.status||503).json({error:e.message});}};
 app.post('/api/brain/knowledge/query',requireAuth,async(req,res)=>{try{if(!isEnabled())throw new Error('Solo disponible en el cerebro');const query=String(req.body.query||'').trim();if(query.length<3||query.length>10000)return res.status(400).json({error:'Consulta de 3 a 10.000 caracteres'});res.json(await service.context(query));}catch(e){res.status(e.status||503).json({error:e.message});}});
 app.get('/api/brain/knowledge',requireAuth,handle(()=>service.load()));
 app.post('/api/brain/knowledge/sync',requireAuth,handle(()=>service.sync({force:true})));
 app.post('/api/brain/knowledge/index',requireAuth,handle(()=>service.index()));
 app.patch('/api/brain/knowledge/items/:id',requireAuth,handle(req=>service.patch(req.params.id,req.body,req.body.version)));
 app.put('/api/brain/knowledge/research',requireAuth,handle(req=>service.configure(req.body,req.body.version)));
 app.post('/api/brain/knowledge/research',requireAuth,handle(()=>service.research()));
 if(isEnabled()&&!process.env.FLOW_SIN_TEMPORIZADORES){
  const recover=async()=>{const r=await service.load();if(!r.value.research.enabled||r.value.research.lastStartedAt&&Date.now()-Date.parse(r.value.research.lastStartedAt)<DAY)return;await service.sync({force:true});if(r.value.semantic?.ready)await service.index();await service.research({automatic:true});};
  const run=()=>recover().catch(e=>{if(![409,429].includes(e.status))console.error('Investigación diaria:',e.message);});
  setTimeout(run,1000).unref?.();const timer=setInterval(run,60*60*1000);timer.unref();
 }
}
