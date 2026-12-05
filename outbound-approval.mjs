import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {AsyncLocalStorage} from 'node:async_hooks';
import {publicationNoticeContext} from './publication-list.mjs';

const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().filter(k=>value[k]!==undefined).map(k=>[k,canonical(value[k])])):value;
export const outboundHash=value=>crypto.createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
const failure=(message,status=403,extra={})=>Object.assign(new Error(message),{status,code:'OUTBOUND_APPROVAL_REQUIRED',...extra});
const equal=(a,b)=>{const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));return x.length>0&&x.length===y.length&&crypto.timingSafeEqual(x,y);};
const receiptResult=value=>{
 if(!value||typeof value!=='object')return value;
 const allowed=['ok','status','approvalId','publicUrl','url','id','duplicate','error'];
 const result=Object.fromEntries(allowed.filter(k=>value[k]!==undefined).map(k=>[k,value[k]]));
 if(value.post)result.post=Object.fromEntries(['id','targetId','status','publishedAt','publicUrl','finalUrl','approvalId','deliveryMode'].filter(k=>value.post[k]!==undefined).map(k=>[k,value.post[k]]));
 return result;
};

export function guardN8nFetch({fetchImpl=globalThis.fetch,n8nUrl,policy,onBlocked,verifyJobDispatch}){
 return async(input,options={})=>{
  const url=new URL(String(input?.url||input)),method=String(options.method||input?.method||'GET').toUpperCase();
  if(n8nUrl&&url.origin===new URL(n8nUrl).origin&&!['GET','HEAD'].includes(method)){
   const current=policy.current(),expected=current?.operation==='workflow.deactivate'?`/api/v1/workflows/${encodeURIComponent(current.envelope.resourceId)}/deactivate`:'';
   let jobAllowed=false;if(current?.operation==='publication.publish'&&verifyJobDispatch){let body;try{body=JSON.parse(options.body);}catch{}jobAllowed=await verifyJobDispatch(current,body,url);}
   if((!expected||url.pathname!==expected)&&!jobAllowed){const error=failure('Un webhook o workflow sin efectos finales acreditados no puede realizar salidas.');await onBlocked?.({key:outboundHash({origin:url.origin,path:url.pathname,method}),operation:'n8n.external-write',resourceId:url.pathname,code:error.code,reason:error.message});throw error;}
   policy.assert(jobAllowed?'publication.publish':'workflow.deactivate');
  }
  return fetchImpl(input,options);
 };
}

// Approval is issued only from a cookie session and same-origin CSRF exchange.
// Model, n8n, worker and service bearer credentials have no issuance capability.
export function createOutboundApproval({directory,secret,humanSession,sessionToken,expectedOrigin,isBrain=()=>false,clock=Date.now,ttlMs=5*60000,jobEnvelope,onBlocked,assertSafety=async()=>{}}){
 const folder=path.join(directory,'outbound-approvals'),resolvers=new Map(),scope=new AsyncLocalStorage(),recordLocks=new Map();
 const withRecordLock=(id,change)=>{
  const pending=(recordLocks.get(id)||Promise.resolve()).catch(()=>{}).then(change);recordLocks.set(id,pending);
  return pending.finally(()=>{if(recordLocks.get(id)===pending)recordLocks.delete(id);});
 };
 const mac=value=>crypto.createHmac('sha256',secret||'').update(value).digest('base64url');
 const filename=id=>{if(!/^[a-f0-9-]{36}$/.test(String(id)))throw failure('Autorización no válida.');return path.join(folder,id+'.json');};
 const read=async id=>JSON.parse(await fs.readFile(filename(id),'utf8').catch(()=>{throw failure('No existe una autorización válida.');}));
 const save=async record=>{await fs.mkdir(folder,{recursive:true});const file=filename(record.id),tmp=file+'.'+crypto.randomUUID()+'.tmp';await fs.writeFile(tmp,JSON.stringify(record),{mode:0o600});await fs.rename(tmp,file);};
 const checkSession=(req,{origin=true}={})=>{
  if(!req||!req.headers||isBrain()||!secret||!humanSession(req)||req.headers.authorization||req.headers['x-robot-token'])throw failure('Esta salida requiere tu sesión humana de Flow.');
  if(origin){const expected=expectedOrigin(req),actual=String(req.headers.origin||'');if(!expected||actual!==expected)throw failure('La autorización debe solicitarse desde el propio Flow.');}
  return outboundHash(String(sessionToken(req)||''));
 };
 const csrf=req=>mac('csrf:'+checkSession(req,{origin:false}));
 const normalize=async(descriptor,req)=>{
  await assertSafety();
  const operation=String(descriptor?.operation||'');const resolve=resolvers.get(operation);
  if(!resolve)throw failure('Esta salida no tiene un contrato de autorización registrado.');
  const envelope=await resolve({operation,resourceId:String(descriptor.resourceId||''),payload:descriptor.payload||{},req});
  if(!envelope||typeof envelope!=='object')throw failure('No se pudo concretar la salida para revisión.');
  if(envelope.provenance?.probe||envelope.provenance?.synthetic||envelope.provenance?.ancestors?.some(item=>item.probe||item.synthetic))throw Object.assign(failure('Un artefacto de prueba no puede solicitar autorización de salida.'),{code:'PROBE_CANNOT_REQUEST_APPROVAL'});
  return canonical({...envelope,operation});
 };
 const authorize=async(req,descriptor)=>{
  const sessionHash=checkSession(req);if(!equal(req.headers['x-flow-csrf'],csrf(req)))throw failure('Falta la confirmación CSRF de tu sesión.');
  const envelope=await normalize(descriptor,req),scopeHash=outboundHash(envelope),id=crypto.randomUUID(),issuedAt=clock(),expiresAt=issuedAt+Math.min(ttlMs,10*60000);
  if(descriptor.expectedScopeHash&&descriptor.expectedScopeHash!==scopeHash)throw failure('El contenido, medio o destinatario cambió desde la revisión. Vuelve a comprobarlo antes de autorizar.',409,{code:'SCOPE_CHANGED'});
  const record={id,sessionHash,scopeHash,operation:envelope.operation,target:envelope.target||'',resourceId:envelope.resourceId||'',issuedAt,expiresAt,nonce:crypto.randomBytes(24).toString('base64url'),status:'authorized'};
  await save(record);const encoded=Buffer.from(JSON.stringify(record)).toString('base64url');
  return{approvalId:id,approvalToken:encoded+'.'+mac(encoded),expiresAt:new Date(expiresAt).toISOString(),scopeHash};
 };
 const consume=async(req,descriptor)=>{
  const sessionHash=checkSession(req),token=String(req.headers['x-flow-approval']||''),[encoded,signature]=token.split('.');
  if(!encoded||!equal(signature,mac(encoded)))throw failure('Autoriza expresamente este envío antes de continuar.');
  let claims;try{claims=JSON.parse(Buffer.from(encoded,'base64url').toString());}catch{throw failure('Autorización no válida.');}
  const envelope=await normalize(descriptor,req),scopeHash=outboundHash(envelope),record=await read(claims.id);
  if(record.sessionHash!==sessionHash||claims.sessionHash!==sessionHash||record.scopeHash!==scopeHash||claims.scopeHash!==scopeHash||record.nonce!==claims.nonce)throw failure('La autorización no corresponde a esta sesión, contenido, medio o destinatario.',409);
  const used=filename(record.id)+'.used';
  try{
   await fs.access(used);const current=await read(record.id);if(current.status==='completed')return{...current,envelope,duplicate:true,receipt:current.receipt};
   throw failure('Esta autorización ya se consumió. No se repite una salida con resultado pendiente.',409,{approvalId:record.id,receipt:current.receipt||{status:current.status}});
  }catch(error){if(error.code!=='ENOENT')throw error;}
  if(record.expiresAt<=clock())throw failure('La autorización ha caducado. Revisa y autoriza de nuevo.',409);
  try{const file=await fs.open(used,'wx',0o600);await file.writeFile(JSON.stringify({consumedAt:new Date(clock()).toISOString()}));await file.close();}catch(error){if(error.code==='EEXIST')throw failure('La autorización ya se está utilizando.',409,{approvalId:record.id});throw error;}
  const active={...record,envelope,status:'consumed',consumedAt:new Date(clock()).toISOString()};await save(active);
  return{...active,envelope,duplicate:false};
 };
 const finish=(approval,result)=>withRecordLock(approval.id,async()=>{const current=await read(approval.id),receipt={approvalId:approval.id,scopeHash:current.scopeHash,finishedAt:new Date(clock()).toISOString(),result:receiptResult(result)};await save({...current,status:'completed',receipt});return receipt;});
 const run=async(approval,fn)=>{await assertSafety();if(!approval||approval.duplicate||approval.status!=='consumed'||approval.expiresAt<=clock()||outboundHash(approval.envelope)!==approval.scopeHash)throw failure('No hay una autorización consumida y vigente para esta operación.');return scope.run(approval,fn);};
 const assert=operation=>{const current=scope.getStore();if(!current||current.operation!==operation||current.expiresAt<=clock())throw failure('No hay autorización humana vigente para esta salida.');return current;};
 const register=(operation,resolver)=>{if(resolvers.has(operation))throw new Error('Contrato de salida duplicado: '+operation);resolvers.set(operation,resolver);};
 // Los cambios reales de alcance también deben quedar visibles en Atascos.
 const blocked=fn=>async(req,descriptor)=>{try{return await fn(req,descriptor);}catch(error){if(onBlocked)await onBlocked({key:outboundHash({operation:descriptor?.operation,resourceId:descriptor?.resourceId,payload:descriptor?.payload,code:error.code||'OUTBOUND_BLOCKED'}),operation:descriptor?.operation,resourceId:descriptor?.resourceId||'',code:error.code||'OUTBOUND_BLOCKED',reason:error.message,...(descriptor?.operation==='publication.publish'?{publication:publicationNoticeContext({...descriptor.payload,id:descriptor.resourceId||descriptor.payload?.postId||''})}:{})}).catch(()=>{});throw error;}};
 const bindJob=async(approval,post)=>withRecordLock(approval.id,async()=>{
  if(approval.operation!=='publication.publish')throw failure('Esta autorización no permite crear un trabajo de publicación.');
  const record=await read(approval.id),jobHash=outboundHash({approvalId:approval.id,scopeHash:record.scopeHash,postId:post.id});
  await save({...record,job:{postId:post.id,jobHash}});return{approvalId:approval.id,jobHash};
 });
 const checkedJob=async post=>{
  await assertSafety();
  if(!post?.approvalId||!post?.jobHash||!jobEnvelope)throw failure('Este trabajo no tiene una autorización humana vinculada.');
  const record=await read(post.approvalId);
  if(record.expiresAt<=clock()||record.job?.postId!==post.id||record.job?.jobHash!==post.jobHash)throw failure('La autorización del trabajo no es válida o ha caducado.');
  const envelope=await jobEnvelope(post,record);if(envelope.provenance?.probe||envelope.provenance?.synthetic)throw Object.assign(failure('Un artefacto de prueba no puede salir.'),{code:'PROBE_CANNOT_REQUEST_APPROVAL'});if(outboundHash(envelope)!==record.scopeHash||(record.envelope&&outboundHash(record.envelope)!==record.scopeHash))throw failure('El contenido o medio del trabajo cambió después de la autorización.',409);
  return record;
 };
 const canDispatch=async post=>{let record;try{record=await checkedJob(post);}catch{return false;}try{await fs.access(filename(record.id)+'.commit');return false;}catch(error){return error.code==='ENOENT';}};
 const beginDispatch=async post=>{
  const record=await checkedJob(post);try{const file=await fs.open(filename(record.id)+'.dispatch','wx',0o600);await file.writeFile(JSON.stringify({postId:post.id,jobHash:post.jobHash,at:new Date(clock()).toISOString()}));await file.close();}catch(error){if(error.code==='EEXIST')throw failure('Esta entrega ya se remitió al publicador; no se repite automáticamente.',409);throw error;}
  return{postId:post.id,jobHash:post.jobHash};
 };
 const claimJob=async(post,requestedHash)=>withRecordLock(post?.approvalId,async()=>{
  const record=await checkedJob(post);if(requestedHash!==post.jobHash)throw failure('La versión del trabajo ha cambiado.',409);
  try{await fs.access(filename(record.id)+'.commit');throw failure('El permiso de publicación de este trabajo ya se consumió.',409);}catch(error){if(error.code!=='ENOENT')throw error;}
  const authoritative=record.envelope||await jobEnvelope(post,record),payload=authoritative.payload,proof={payloadHash:outboundHash(payload),media:authoritative.media||[],accountId:authoritative.transport?.accountId||null};
  if(record.job.leaseToken)return{approvalId:record.id,scopeHash:record.scopeHash,jobHash:post.jobHash,leaseToken:record.job.leaseToken,expiresAt:new Date(record.expiresAt).toISOString(),targetId:record.target,payload,...proof};
  const encoded=Buffer.from(JSON.stringify({approvalId:record.id,postId:post.id,jobHash:post.jobHash,nonce:crypto.randomBytes(24).toString('base64url'),expiresAt:record.expiresAt})).toString('base64url'),leaseToken=encoded+'.'+mac('job:'+encoded);
  await save({...record,job:{...record.job,leaseToken,...proof}});return{approvalId:record.id,scopeHash:record.scopeHash,jobHash:post.jobHash,leaseToken,expiresAt:new Date(record.expiresAt).toISOString(),targetId:record.target,payload,...proof};
 });
 const validLease=async(post,body)=>{const record=await checkedJob(post),[encoded,signature]=String(body.leaseToken||'').split('.');if(body.jobHash!==post.jobHash||body.leaseToken!==record.job.leaseToken||!equal(signature,mac('job:'+encoded)))throw failure('No hay permiso válido para esta versión del trabajo.');return record;};
 const commitJob=async(post,body)=>{
  const record=await validLease(post,body);
  if(record.target==='instagram'){
   const caption=String(body.caption??'').replace(/\r\n?/g,'\n'),expected=String(record.envelope?.payload?.caption??'').replace(/\r\n?/g,'\n');
   if(body.payloadHash!==record.job.payloadHash||outboundHash(body.media)!==outboundHash(record.job.media)||typeof body.caption!=='string'||caption!==expected||!/^\d+$/.test(String(record.job.accountId||''))||String(body.accountId||'')!==String(record.job.accountId))throw failure('El texto, la cuenta o el archivo comprobado antes de publicar no coincide con lo autorizado.',409);
  }
  try{const file=await fs.open(filename(record.id)+'.commit','wx',0o600);await file.writeFile(JSON.stringify({committedAt:new Date(clock()).toISOString(),postId:post.id,jobHash:post.jobHash,payloadHash:body.payloadHash||null}));await file.close();}catch(error){if(error.code==='EEXIST')throw failure('Este permiso ya se consumió; no se repite el clic de publicación.',409);throw error;}
  return{ok:true,approvalId:record.id,jobHash:post.jobHash};
 };
 const verifyJobReport=async(post,body)=>{
  if(body.estado==='publicando'){await validLease(post,body);return true;}
  // Reporting a past outcome grants no execution capability. Keep its evidence
  // even if the lease expired or an emergency block was applied meanwhile.
  const record=await read(post.approvalId),[encoded,signature]=String(body.leaseToken||'').split('.');
  if(record.job?.postId!==post.id||record.job?.jobHash!==post.jobHash||body.jobHash!==post.jobHash||body.leaseToken!==record.job.leaseToken||!equal(signature,mac('job:'+encoded)))throw failure('El recibo no corresponde al trabajo autorizado.');
  if(record.target==='instagram'&&body.payloadHash!==record.job.payloadHash)throw failure('El recibo no identifica el contenido autorizado.',409);
  if(body.estado==='publicado')try{await fs.access(filename(record.id)+'.commit');}catch{throw failure('No hay un recibo de autorización consumida para marcar este trabajo publicado.');}
  return true;
 };
 const check=async(req,descriptor)=>{checkSession(req);const envelope=await normalize(descriptor,req);return{eligible:true,scopeHash:outboundHash(envelope),operation:envelope.operation,target:envelope.target||'',resourceId:envelope.resourceId||'',review:{target:envelope.target||'',recipients:envelope.recipients||[],mediaCount:envelope.media?.length||0}};};
 return{register,check:blocked(check),authorize:blocked(authorize),consume:blocked(consume),finish,run,assert,session:req=>({csrfToken:csrf(req)}),current:()=>scope.getStore(),normalize,bindJob,canDispatch,beginDispatch,claimJob,commitJob,verifyJobReport};
}
