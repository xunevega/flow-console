import native from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {isBrain,isExecutor,documents,operational,database,writeDocument,recentEvents,saveEvent,remote,identity,brainScope,readVersionedDocument} from './runtime.mjs';
const safeEqual=(a,b)=>!!a&&Buffer.byteLength(a)===Buffer.byteLength(b)&&crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b));
const prefixes=['/api/brain/knowledge','/api/brain/settings','/api/brain/catalog','/api/visibilidad','/api/distribucion','/api/radar','/api/mivoz','/api/avisos-flow','/api/generator','/api/rag','/api/calendar/signals'];
export function editorialRequest(req) {
 const p=req.path;
 if(p==='/api/visibilidad/imagenes'||/^\/api\/visibilidad\/borradores\/[^/]+\/(publicar|medios|enlaces)(\/|$)/.test(p))return false;
 // Las ediciones que validan archivos locales se ejecutan en Flow y guardan el documento en el cerebro.
 if(req.method==='PATCH'&&/^\/api\/visibilidad\/borradores\/[^/]+$/.test(p))return false;
 return prefixes.some(prefix=>p===prefix||p.startsWith(prefix+'/'));
}
export function bridgeAuthorized(req) {
 const expected=process.env.FLOW_BRAIN_TOKEN||'',actual=String(req.headers.authorization||'').replace(/^Bearer\s+/i,'');
 return !!expected&&Buffer.byteLength(actual)===Buffer.byteLength(expected)&&crypto.timingSafeEqual(Buffer.from(actual),Buffer.from(expected));
}
let lastContext=0,refreshing;
export async function refreshSavedContext(){
 if(!isBrain()||Date.now()-lastContext<15*60000)return;
 if(refreshing)return refreshing;
 refreshing=(async()=>{
  const names=['instagram-posts.json','calendar-tasks.json','estadisticas-manual.json','estadisticas-meses.json','newsletter.json'];
  for(const name of names){try{const {value}=await remote('/api/internal/brain/snapshot/'+name,{toFlow:true});
    const filtered=name==='newsletter.json'?{numeros:(value.numeros||[]).filter(n=>n.estado==='enviado').slice(0,6).map(n=>({id:n.id,asunto:n.asunto,enviado:n.enviado,cuerpo:n.cuerpo}))}:name==='instagram-posts.json'?{posts:(value.posts||[]).slice(0,50).map(p=>({id:p.id,text:p.caption,status:p.status,url:p.publicUrl,error:p.lastError}))}:value;
    await saveEvent({id:'context:'+name+':'+identity(filtered),kind:'context_snapshot',source:name,at:new Date().toISOString(),data:filtered});
  }catch(e){console.error('Contexto no disponible:',name,e.message);}}
  lastContext=Date.now();
 })().finally(()=>{refreshing=null;});return refreshing;
}
let feedbackQueue=Promise.resolve();
export function enqueueFeedback(directory,event){
 if(!isExecutor())return Promise.resolve();
 feedbackQueue=feedbackQueue.catch(()=>{}).then(async()=>{
  const dir=path.join(directory,'brain-outbox');await native.mkdir(dir,{recursive:true});
  const id=event.id||identity(event);const value={...event,id,at:event.at||new Date().toISOString()};
  const file=path.join(dir,identity(id)+'.json');const tmp=file+'.tmp';await native.writeFile(tmp,JSON.stringify(value),{mode:0o600});await native.rename(tmp,file);
 });return feedbackQueue;
}
let draining=false;
export async function drainFeedback(directory){
 if(!isExecutor()||draining)return;draining=true;
 try{await feedbackQueue;const dir=path.join(directory,'brain-outbox');const files=await native.readdir(dir).catch(e=>{if(e.code==='ENOENT')return [];throw e;});
 let firstError;
 for(const name of files.filter(n=>n.endsWith('.json')).slice(0,50)){
  try{const file=path.join(dir,name);const event=JSON.parse(await native.readFile(file,'utf8'));await remote('/api/brain/events',{method:'POST',body:event});await native.unlink(file);}
  catch(error){firstError ||= error;} // Una corrección fallida no bloquea el resto de entregas.
 }
 if(firstError)throw firstError;
 }finally{draining=false;}
}
export function mountBrainBridge(app,{requireAuth,dataDirectory,openaiChat,escribirNumero,aprenderDeCorreccion,registrarCorreccion,requestAeternalBlogArticles,knowledge,newsletterWeekly}){
 app.use((req,res,next)=>brainScope.run(new Map(),next));
 const handle=fn=>async(req,res)=>{try{res.json(await fn(req));}catch(e){res.status(e.status||503).json(e.receipt||{error:e.message});}};
 const correction=async input=>{const receipt=await registrarCorreccion(input);if(!receipt.ok)throw Object.assign(new Error(receipt.error||receipt.message),{status:receipt.stored?502:400,receipt});return receipt;};
 const internal=(req,res,next)=>bridgeAuthorized(req)?next():res.status(401).json({error:'No autorizado'});
 app.get('/api/internal/brain/export',internal,handle(async()=>{
  if(isBrain()||isExecutor())throw Object.assign(new Error('La migración inicial ya está cerrada.'),{status:409});
  const result={};for(const name of documents){try{result[name]=JSON.parse(await native.readFile(path.join(dataDirectory,name),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}}
  return {documents:result};
 }));
 app.get('/api/internal/brain/blog',internal,handle(async req=>{if(isBrain())throw new Error('Solo disponible en Flow');const slug=String(req.query.slug||'').trim();return requestAeternalBlogArticles(slug?'?slug='+encodeURIComponent(slug):'');}));
 app.get('/api/internal/brain/snapshot/:name',internal,handle(async req=>{
  if(isBrain()||!operational.has(req.params.name))throw Object.assign(new Error('Contexto no permitido'),{status:404});
  const value=JSON.parse(await native.readFile(path.join(dataDirectory,req.params.name),'utf8').catch(e=>{if(e.code==='ENOENT')return '{}';throw e;}));
  if(req.params.name==='newsletter.json')return {value:{numeros:value.numeros||[]}}; // Nunca exportar emails ni tokens de confirmación.
  return {value};
 }));
 app.get('/api/brain/status',requireAuth,handle(async()=>{
  if(isExecutor())return remote('/api/brain/status');
  if(!isBrain())return {role:'legacy',ready:false};
  const db=await database();const r=await db.query('SELECT name,updated_at FROM flow_brain_documents ORDER BY name');
  return {role:'brain',ready:true,storage:'postgresql',documents:r.rows,events:(await recentEvents(20)).map(e=>({id:e.id,kind:e.kind,at:e.at})),publishes:false};
 }));
 app.use(async(req,res,next)=>{
  if(isBrain()){
   if(req.path==='/health'||req.path==='/healthz'||req.path==='/api/health')return next();
   if(!bridgeAuthorized(req))return res.status(401).json({error:'No autorizado'});
   if(!editorialRequest(req)&&!req.path.startsWith('/api/brain/'))return res.status(403).json({error:'El cerebro no ejecuta publicaciones, envíos ni cambios de calendario.'});
  }
  if(isExecutor()&&editorialRequest(req)){
   const robot=req.path==='/api/mivoz/robot'&&safeEqual(process.env.ESTADISTICAS_ROBOT_TOKEN||'',String(req.headers['x-robot-token']||''));
   const catalogSync=req.path==='/api/brain/catalog/sync'&&req.method==='POST'&&safeEqual(process.env.FLOW_CATALOG_SYNC_TOKEN||'',String(req.headers.authorization||'').replace(/^Bearer\s+/i,''));
   if(!bridgeAuthorized(req)&&!robot&&!catalogSync){let allowed=false;requireAuth(req,res,()=>{allowed=true;});if(!allowed)return;}
   try{const value=await remote(req.path==='/api/mivoz/robot'?'/api/mivoz/ejemplos':req.originalUrl,{method:req.method,...(['GET','HEAD'].includes(req.method)?{}:{body:req.body||{}})});if(req.path==='/api/generator'&&req.method==='POST'&&Array.isArray(value.variantes))return res.json({...value,source:'flow-brain',editorial_brain:{...(value.editorial_brain||{}),configured:true,live:true,applied:true,wroteText:true,source:'flow-brain'}});return res.json(value);}
   catch(e){return res.status(e.status||503).json(e.receipt||{error:`Cerebro: ${e.message}`,brainUnavailable:true});}
  }
  next();
 });
 if(newsletterWeekly&&!isExecutor()){
  const weeklyAuth=(req,res,next)=>bridgeAuthorized(req)?next():requireAuth(req,res,next);
  app.get('/api/brain/newsletter/weekly',weeklyAuth,handle(()=>newsletterWeekly.load()));
  app.post('/api/brain/newsletter/weekly/sync',weeklyAuth,handle(()=>newsletterWeekly.sync()));
 }
 if(!isBrain())return;
 if(!process.env.FLOW_SIN_TEMPORIZADORES){const timer=setInterval(()=>refreshSavedContext().catch(()=>{}),6*3600000);timer.unref();}
 app.get('/api/brain/documents/:name',internal,handle(req=>readVersionedDocument(req.params.name)));
 app.put('/api/brain/documents/:name',internal,handle(async req=>({ok:true,version:await writeDocument(req.params.name,req.body.value,{expectedVersion:req.body.expectedVersion})})));
 app.post('/api/brain/import',internal,handle(async req=>{
  for(const [name,value]of Object.entries(req.body.documents||{})){if(!documents.has(name))throw new Error('Documento no permitido');await writeDocument(name,value,{onlyMissing:true});}
  return {ok:true,documents:(await (await database()).query('SELECT name FROM flow_brain_documents')).rows.map(r=>r.name)};
 }));
 app.post('/api/brain/events',internal,handle(async req=>{
  const event=req.body;await saveEvent(event);
  if(newsletterWeekly&&event.kind==='publication')await newsletterWeekly.ingestPublication(event);
  if(newsletterWeekly&&event.kind==='newsletter_result')await newsletterWeekly.sent(event);
  if(knowledge)await knowledge.event(event);
  if(event.kind==='correction'&&(!String(event.before||'').trim()||!String(event.after||'').trim()))return {ok:true,stored:true,status:'no_lessons',lessons:[],lessonCount:0,reason:'Evidencia guardada sin comparación de estilo: falta una de las versiones de texto.'};
  if(event.kind==='correction')return correction({antes:event.before,despues:event.after,donde:event.where||'editor',context:event.context||{}});
  return {ok:true};
 }));
 app.post('/api/brain/chat',internal,handle(req=>openaiChat(req.body)));
 app.post('/api/brain/newsletter',internal,handle(req=>escribirNumero({...req.body,persistir:false})));
 app.post('/api/brain/correction',internal,handle(req=>correction(req.body)));
 app.post('/api/brain/feedback',internal,handle(async req=>{
  const body=req.body||{};
  if(body.original!==undefined||body.antes!==undefined||body.before!==undefined)return correction({antes:body.original??body.antes??body.before,despues:body.edited??body.despues??body.after,donde:body.where||body.donde||'Generador',context:body.context||{}});
  await saveEvent({...body,id:body.id||crypto.randomUUID(),kind:'feedback',at:new Date().toISOString()});return {ok:true,stored:true};
 }));
}
