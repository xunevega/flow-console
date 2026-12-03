import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {isBrain, readVersionedDocument} from './brain/runtime.mjs';

const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().filter(k=>value[k]!==undefined).map(k=>[k,canonical(value[k])])) : value;
export const supervisionHash = value => crypto.createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
const equal = (a,b) => {const x=Buffer.from(a||''),y=Buffer.from(b||'');return x.length>=32&&x.length===y.length&&crypto.timingSafeEqual(x,y);};
const text = (value,max=2000) => String(value??'').trim().slice(0,max);
const fail = (message,status=403,code='AUDIT_SCOPE_DENIED') => Object.assign(new Error(message),{status,code});
const load = async file => JSON.parse(await fs.readFile(file,'utf8'));
const write = async (file,value) => {await fs.mkdir(path.dirname(file),{recursive:true});const tmp=file+'.'+crypto.randomUUID()+'.tmp';await fs.writeFile(tmp,JSON.stringify(value,null,2),{mode:0o600});await fs.rename(tmp,file);};
const pick = (v,keys) => Object.fromEntries(keys.filter(k=>v?.[k]!==undefined).map(k=>[k,v[k]]));

// Un agente puede imponer esta retención; ningún token de agente puede levantarla.
export async function assertOutboundNotQuarantined(directory) {
  try {
    const hold=await load(path.join(directory,'outbound-quarantine.json'));
    if(hold.held!==false)throw fail('Auditoría ha retenido las salidas. Revisa el informe de Atascos antes de continuar.',403,'OUTBOUND_QUARANTINED');
  } catch(error) {
    if(error.code==='ENOENT')return;
    if(error.code==='OUTBOUND_QUARANTINED')throw error;
    throw fail('No se pudo comprobar el bloqueo de seguridad. Las salidas quedan retenidas.',503,'OUTBOUND_HOLD_UNREADABLE');
  }
}

export function mountSupervision(app,{dataDirectory,registerIncident,clock=Date.now,role=isBrain()?'brain':'flow'}) {
  const contractFile=new URL('./contracts/flow-outbound.v1.json',import.meta.url);
  const policyFile=path.join(dataDirectory,'outbound-policy.json');
  let serial=Promise.resolve();
  const sequence=fn=>{const task=serial.catch(()=>{}).then(fn);serial=task;return task;};
  const internal=(envName,req)=>equal(String(process.env[envName]||''),String(req.headers.authorization||'').replace(/^Bearer\s+/i,''));
  const handle=fn=>async(req,res)=>{res.set('Cache-Control','no-store');try {res.json(await fn(req));}catch(error){res.status(error.status||503).json({error:error.message,code:error.code||'AUDIT_UNAVAILABLE'});}};
  const observed=()=>new Date(clock()).toISOString();
  const policy=async()=>sequence(async()=>{
    try {return await load(policyFile);} catch(error) {if(error.code!=='ENOENT')throw error;}
    const value={enforcedSince:observed(),contractId:'flow-outbound-v1',build:process.env.RAILWAY_GIT_COMMIT_SHA||null};
    await write(policyFile,value);return value;
  });
  if(role==='flow')void policy().catch(error=>console.error('No se pudo registrar el inicio del contrato de salida:',error.message));
  // No temporizadores, modelos, proveedores ni operaciones de publicación en este módulo.
  async function document(name) {
    if(role==='brain')return (await readVersionedDocument(name)).value;
    return load(path.join(dataDirectory,name));
  }
  async function section(name) {
    if(name==='summary') {
      const contract=await load(contractFile),activation=role==='flow'?await policy():null;
      let hold=null;
      if(role==='flow')try {hold=await load(path.join(dataDirectory,'outbound-quarantine.json'));}catch(e){if(e.code!=='ENOENT')throw e;}
      return {items:[{id:role,role,build:process.env.RAILWAY_GIT_COMMIT_SHA||null,contract,contractHash:supervisionHash(contract),activation,hold}],complete:true};
    }
    if(role==='flow'&&name==='publications') {
      const v=await document('instagram-posts.json');
      return {items:(v.posts||[]).map(p=>({...pick(p,['id','status','createdAt','updatedAt','publishedAt','approvalId','jobHash','sourcePieceId','sourceVersionId']),channel:p.targetId||p.target?.id||null,publicUrl:p.publicUrl||p.finalUrl||null,contentHash:supervisionHash({caption:p.caption||'',imageUrl:p.imageUrl||'',videoUrl:p.videoUrl||''})})),complete:true};
    }
    if(role==='flow'&&name==='calendar') {
      const v=await document('calendar-tasks.json'),rows=Array.isArray(v)?v:v.tasks||[];
      return {items:rows.map(p=>pick(p,['id','status','dueDate','time','done','publicationPostId','sourcePublicationId','recordKind','completion','relations'])),complete:true};
    }
    if(role==='flow'&&['outbox','outbound-approvals'].includes(name)) {
      const folder=path.join(dataDirectory,name==='outbox'?'brain-outbox':'outbound-approvals');
      const files=(await fs.readdir(folder).catch(e=>{if(e.code==='ENOENT')return [];throw e;})).filter(n=>/^[a-zA-Z0-9-]+\.json$/.test(n)).sort();
      const rows=[];for(const file of files.slice(0,2000)) {
        const v=await load(path.join(folder,file));
        rows.push(name==='outbox'?pick(v,['id','kind','at','source']):{...pick(v,['id','operation','resourceId','target','scopeHash','issuedAt','expiresAt','status','consumedAt']),job:v.job?pick(v.job,['postId','jobHash']):null,receipt:v.receipt?pick(v.receipt,['approvalId','scopeHash','finishedAt','result']):null});
      }
      return {items:rows,complete:files.length<=2000,totalKnown:files.length,reason:files.length>2000?'La ventana está limitada a 2000 registros.':null};
    }
    if(role==='brain'&&['corrections','lessons'].includes(name)) {
      const voz=await document('mi-voz.json');
      const rows=name==='corrections'?voz.correcciones||[]:voz.lecciones||[];
      return {items:rows.map(v=>pick(v,['id','correctionId','fingerprint','status','stored','fecha','createdAt','updatedAt','lessonIds','lessons','sourceCorrectionId','sourceCorrectionIds','activa','active'])),complete:false,reason:'Historial con retención limitada; no acredita todo el historial ni su uso en el prompt final.'};
    }
    if(role==='brain'&&name==='radar') {
      const v=await document('visibility-radar.json');
      return {items:[{id:'radar',...pick(v,['updatedAt','lastRefresh','lastRefreshAt','lastCheckedAt','providers','coverage','errors']),signalCount:Array.isArray(v.signals)?v.signals.length:null,opportunityCount:Array.isArray(v.opportunities)?v.opportunities.length:null}],complete:false,reason:'Sin registro exhaustivo por ejecución de señales evaluadas y omitidas.'};
    }
    return {items:[],complete:false,unavailable:true,reason:'No hay una fuente de evidencias verificable implementada para esta sección; no se ejecuta ningún flujo para obtenerla.'};
  }
  app.get('/api/internal/audit/snapshot',handle(async req=>{
    if(!internal('AUDIT_READ_TOKEN',req))throw fail('No autorizado',401);
    const name=text(req.query.section,64)||'summary';
    const allowed=role==='flow'?['summary','publications','calendar','outbox','outbound-approvals','n8n-workflows','n8n-executions','metrics']:['summary','corrections','lessons','radar','generation-evidence'];
    if(!allowed.includes(name))throw fail('Sección de auditoría no permitida.',404);
    const limit=Math.max(1,Math.min(200,Number(req.query.limit)||100));
    const cursor=String(req.query.cursor||'0');if(!/^\d{1,8}$/.test(cursor))throw fail('Cursor inválido.',400);
    let data;
    try {data=await section(name);}catch(error){data={items:[],complete:false,unavailable:true,reason:error.code==='ENOENT'?'La fuente todavía no existe.':text(error.message,300)};}
    const offset=Number(cursor),items=data.items.slice(offset,offset+limit),next=offset+items.length;
    const result={schemaVersion:1,service:role,observedAt:observed(),section:name,items,coverage:{status:data.unavailable?'unavailable':data.complete?'complete':'partial',returned:items.length,totalKnown:data.totalKnown??data.items.length,nextCursor:next<data.items.length?String(next):null,reason:data.reason||null}};
    result.snapshotId=supervisionHash({service:role,section:name,data:data.items});
    if(Buffer.byteLength(JSON.stringify(result))>512000)throw fail('La evidencia excede el límite. Solicita una página menor.',413);
    return result;
  }));
  app.post('/api/internal/audit/quarantine',handle(async req=>{
    if(role!=='flow'||!internal('AUDIT_HOLD_TOKEN',req))throw fail('No autorizado',401);
    const b=req.body||{};if(!/^[a-zA-Z0-9:_.-]{1,160}$/.test(b.incidentId||'')||!text(b.reason))throw fail('Falta identificar el bloqueo y su causa.',400);
    return sequence(async()=>{
      const file=path.join(dataDirectory,'outbound-quarantine.json');
      let previous=null;try {previous=await load(file);}catch(e){if(e.code!=='ENOENT')throw e;}
      const hold={held:true,imposedBy:'auditoria',incidentId:b.incidentId,reason:text(b.reason),evidenceHash:text(b.evidenceHash,64),since:previous?.since||observed(),updatedAt:observed()};
      await write(file,hold);
      await registerIncident({key:'audit-hold:'+b.incidentId,operation:'salidas retenidas por Auditoría',resourceId:b.incidentId,code:'OUTBOUND_QUARANTINED',reason:hold.reason,source:'Auditoría',actionRequired:'Revisa las evidencias del informe. Ningún agente puede levantar este bloqueo.'});
      return hold;
    });
  }));
  app.post('/api/internal/audit/reports',handle(async req=>{
    if(role!=='flow')throw fail('Los informes se entregan únicamente a Flow.',404);
    const producer=internal('AUDIT_REPORT_TOKEN',req)?'Auditoría':internal('IVAN_REPORT_TOKEN',req)?'Iván':null;
    if(!producer)throw fail('No autorizado',401);
    const b=req.body||{};
    if(Buffer.byteLength(JSON.stringify(b))>512000)throw fail('Informe demasiado grande.',413);
    if(b.schemaVersion!==1||!/^[a-zA-Z0-9:_.-]{1,160}$/.test(b.incidentId||'')||!b.contract||!b.report||!Array.isArray(b.report.findings)||!['PASS','FAIL','NO_COMPROBADO','NO_APLICA'].includes(b.report.status))throw fail('Informe sin contrato, identidad o resultados válidos.',400);
    if(b.contractHash!==supervisionHash(b.contract))throw fail('El contrato no coincide con su huella.',409);
    if(b.contract.probeOutboundAllowed!==false||b.contract.probeApprovalRequestsAllowed!==false)throw fail('El contrato no prohíbe expresamente las pruebas de salida y autorización.',400);
    return sequence(async()=>{
      const id=supervisionHash({producer,incidentId:b.incidentId}),bodyHash=supervisionHash(b),file=path.join(dataDirectory,'supervision-reports',id+'.json');
      let previous;try {previous=await load(file);}catch(e){if(e.code!=='ENOENT')throw e;}
      if(previous&&previous.bodyHash!==bodyHash)throw fail('El identificador ya corresponde a otro informe. No se sustituye la evidencia.',409);
      const record=previous||{...b,producer,bodyHash,receivedAt:observed()};
      if(!previous)await write(file,record);
      let notice=previous?.notice||null;
      if(!previous?.noticeStored&&['FAIL','NO_COMPROBADO'].includes(b.report.status)) {
        notice=await registerIncident({key:'report:'+id,observation:true,operation:producer+' · '+text(b.report.title||'informe',150),resourceId:b.incidentId,code:'SUPERVISION_'+b.report.status,source:producer,reason:text(b.report.summary||'Revisa los resultados junto a su contrato.'),actionRequired:'Consulta el informe y su contrato. Este aviso no permite publicar, enviar ni autorizar salidas.',evidence:{producer,report:b.report,contract:b.contract,contractHash:b.contractHash,receivedAt:record.receivedAt}});
        await write(file,{...record,notice,noticeStored:true});
      }
      return {ok:true,duplicate:Boolean(previous),stored:true,notice};
    });
  }));
  return {section};
}
