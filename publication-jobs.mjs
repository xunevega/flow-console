import crypto from 'node:crypto';

const fail=(message,status=403)=>Object.assign(new Error(message),{status,code:'PUBLICATION_JOB_DENIED'});
const same=(a,b)=>{const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));return x.length>=32&&x.length===y.length&&crypto.timingSafeEqual(x,y);};
const permalink=value=>{try{const u=new URL(String(value));if(u.protocol!=='https:'||!['instagram.com','www.instagram.com'].includes(u.hostname)||!/^\/(?:p|reel)\/[A-Za-z0-9_-]+\/?$/.test(u.pathname))return '';return'https://www.instagram.com'+u.pathname.replace(/\/?$/,'/');}catch{return '';}};

export async function deliverApprovedInstagram(req,{outbound,stage,transport,load,markUncertain,onBlocked}){
 let approval,post;
 try{
  approval=await outbound.consume(req,{operation:'publication.publish',payload:req.body||{}});
  if(approval.duplicate)return approval.receipt.result;
  post=await stage(approval.envelope.payload,approval);
  const job=await outbound.beginDispatch(post);
  const references={postId:post.id,jobId:post.id,jobHash:post.jobHash,approvalId:approval.id,protocol:'flow-browser-job-v1'};
  try{await outbound.run({...approval,job},()=>transport(references,post));}
  catch(error){
   const current=await load(post.id);
   if(!current?.publishedAt){await markUncertain(post.id,error);throw error;}
  }
  const current=await load(post.id);if(!current)throw fail('No se pudo recuperar el resultado de esta entrega.',503);
  const confirmed=Boolean(current.publishedAt&&current.workerReceipt?.status==='published');
  if(!confirmed)await onBlocked?.({key:`publication-worker-receipt:${post.id}`,operation:'publication.waiting-for-owner',resourceId:post.id,code:'PUBLICATION_RECEIPT_PENDING',reason:current.lastError||'El transporte respondió, pero todavía no hay un recibo confirmado por el publicador.',source:'Flow',actionRequired:'Revisa el estado real. Un acuse de n8n no acredita una publicación y no se repite automáticamente.'});
  const response={ok:true,post:current,result:current.result||{ok:false,status:current.status,pending:true},feedback:current.feedback||null,approvalId:approval.id};
  await outbound.finish(approval,response);return response;
 }catch(error){
  if(approval)await outbound.finish(approval,{ok:false,status:'uncertain',error:error.message}).catch(()=>{});
  if(post)error.postId=post.id;
  await onBlocked?.({key:`publication-dispatch:${post?.id||approval?.id||'blocked'}`,operation:'publication.waiting-for-owner',resourceId:post?.id||'',code:error.code||'PUBLICATION_DISPATCH_FAILED',reason:error.message,source:'Flow',actionRequired:'No se reintenta automáticamente. Comprueba el resultado antes de autorizar otra entrega.'});
  throw error;
 }
}

// The transport carries references only. The worker obtains the reviewed
// content from Flow and cannot create permissions or choose another payload.
export function mountPublicationJobs(app,{outbound,workerToken,updatePost,onConfirmed,onBlocked,clock=()=>new Date().toISOString()}){
 const auth=req=>same(typeof workerToken==='function'?workerToken():workerToken,String(req.headers.authorization||'').replace(/^Bearer\s+/i,''));
 const handler=fn=>async(req,res)=>{
  if(!auth(req))return res.status(401).json({error:'No autorizado'});
  try{res.json(await fn(req));}catch(error){await onBlocked?.({key:`publication-job:${req.params.id}:${error.code||'denied'}`,operation:'publication-job',resourceId:req.params.id,code:error.code||'PUBLICATION_JOB_DENIED',reason:error.message,source:'Flow'}).catch(()=>{});res.status(error.status||503).json({error:error.message,code:error.code||'PUBLICATION_JOB_DENIED'});}
 };
 app.post('/api/internal/publication-jobs/:id/claim',handler(async req=>{
  let claimed;
  await updatePost(req.params.id,async post=>{
   if(!post)throw fail('Trabajo no encontrado.',404);
   if((post.targetId||post.target?.id)!=='instagram'||post.action!=='publish'||req.body?.jobHash!==post.jobHash)throw fail('El trabajo no coincide con la entrega autorizada.',409);
   if(!['authorized_job_ready','external_publishing'].includes(post.status))throw fail('Este trabajo ya terminó o no está listo para el publicador.',409);
   claimed=await outbound.claimJob(post,req.body.jobHash);
   if(claimed.targetId!=='instagram'||claimed.payload?.action!=='publish')throw fail('El contenido autoritativo no corresponde a Instagram.');
   return{...post,status:'external_publishing',workerClaimedAt:post.workerClaimedAt||clock(),updatedAt:clock()};
  });
  return{...claimed,postId:req.params.id};
 }));
 app.post('/api/internal/publication-jobs/:id/commit',handler(async req=>{
  let receipt;await updatePost(req.params.id,async post=>{
   if(!post)throw fail('Trabajo no encontrado.',404);
   if((post.targetId||post.target?.id)!=='instagram'||post.action!=='publish'||req.body?.jobHash!==post.jobHash||post.status!=='external_publishing')throw fail('El trabajo no está en la fase autorizada de publicación.',409);
   receipt=await outbound.commitJob(post,req.body||{});return post;
  });return receipt;
 }));
 app.post('/api/internal/publication-jobs/:id/report',handler(async req=>{
  let saved,duplicate=false;
  await updatePost(req.params.id,async post=>{
   if(!post||(post.targetId||post.target?.id)!=='instagram'||post.action!=='publish'||req.body?.jobHash!==post.jobHash)throw fail('El recibo no corresponde a un trabajo de Instagram.',409);
   const state=req.body?.status;if(!['published','failed','uncertain'].includes(state))throw fail('Estado de recibo no válido.',400);
   await outbound.verifyJobReport(post,{...req.body,estado:state==='published'?'publicado':'fallo'});
   const url=state==='published'?permalink(req.body.publicUrl):'';
   if(state==='published'&&!url)throw fail('Falta el enlace real de Instagram para confirmar la publicación.',400);
   if(post.publishedAt){if(state!=='published'||post.publicUrl!==url)throw fail('El trabajo ya tiene un resultado confirmado diferente.',409);saved=post;duplicate=true;return post;}
   const now=clock(),status=state==='published'?'published_by_external_worker':state==='uncertain'?'publication_uncertain':'publication_failed';
   saved={...post,status,publicUrl:url||post.publicUrl||'',finalUrl:url||post.finalUrl||'',publishedAt:state==='published'?now:null,updatedAt:now,lastError:state==='published'?null:String(req.body.error||'El publicador no confirmó la entrega.').slice(0,2000),workerReceipt:{status:state,approvalId:post.approvalId,jobHash:post.jobHash,payloadHash:req.body.payloadHash||null,publicUrl:url||null,receivedAt:now},result:{ok:state==='published',status,publicUrl:url||null,approvalId:post.approvalId,jobHash:post.jobHash}};
   return saved;
  });
  if(saved.publishedAt&&!duplicate){
   try{const enriched=await onConfirmed?.(saved);if(enriched?.id===saved.id)saved=enriched;}
   catch(error){saved={...saved,feedbackPersistenceError:error.message};await onBlocked?.({key:`publication-feedback:${saved.id}`,operation:'publication.feedback',resourceId:saved.id,code:'PUBLICATION_FEEDBACK_PENDING',reason:'La publicación está confirmada; no se pudo completar su registro de memoria: '+error.message,source:'Flow'}).catch(()=>{});}
  }
  if(!saved.publishedAt)await onBlocked?.({key:`publication-job-result:${saved.id}`,operation:'publication.waiting-for-owner',resourceId:saved.id,code:saved.status==='publication_uncertain'?'PUBLICATION_UNCERTAIN':'PUBLICATION_FAILED',reason:saved.lastError,source:'Worker Instagram',actionRequired:'Comprueba el resultado real. No se repite el envío automáticamente.'});
  return{ok:true,stored:true,duplicate,post:saved,receipt:saved.workerReceipt};
 }));
}
