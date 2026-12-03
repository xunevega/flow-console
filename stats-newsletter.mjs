import fs from './brain/storage.mjs';
import path from 'node:path';
import crypto from 'node:crypto';
import { consultarBrevoLectura } from './newsletter.mjs';
import { hoyMadrid } from './stats-periods.mjs';

const LIMIT = 50;
const COUNT_NAME = 'Newsletter Æternal Flow';
let snapshotQueue = Promise.resolve();
const finite = value => (typeof value === 'number' || typeof value === 'string' && value.trim() !== '') && Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null;
async function read(file, empty) { try { return JSON.parse(await fs.readFile(file,'utf8')); } catch(e) { if(e.code==='ENOENT') return empty; throw e; } }
async function snapshot(file, point) {
 const operation=snapshotQueue.then(async()=>{
  const stored=await read(file,{historial:[]});
  const rows=(Array.isArray(stored.historial)?stored.historial:[]).filter(p=>/^\d{4}-\d{2}-\d{2}$/.test(p.fecha||'')&&finite(p.suscriptores)!==null);
  const next=rows.filter(p=>!(p.fecha===point.fecha&&Number(p.listaId)===point.listaId));next.push(point);next.sort((a,b)=>a.fecha.localeCompare(b.fecha));
  await fs.mkdir(path.dirname(file),{recursive:true});const tmp=file+'.'+crypto.randomUUID()+'.tmp';await fs.writeFile(tmp,JSON.stringify({historial:next.slice(-730)},null,2),{mode:0o600});await fs.rename(tmp,file);return next;
 });snapshotQueue=operation.catch(()=>{});return operation;
}
const periodDate = value => { const date=new Date(value);return Number.isFinite(date.getTime())?hoyMadrid(date):null; };

// Read only: the existing sender/list-creation functions are deliberately absent.
export async function estadisticasNewsletter({dataDirectory,desde,hasta}) {
 const consulted=new Date().toISOString(), issues=[];
 const result={estado:'sin_conectar',detalle:'Falta conectar Brevo.',fuente:'Brevo',consultadoEn:null,suscriptores:null,pendientes:null,envios:[],totales:{entregados:null,abiertos:null,clics:null,bajas:null},coverage:{desde,hasta,limite:LIMIT,parcial:true,motivo:'Aún no se ha consultado Brevo.'},historial:[],crecimientoNeto:null,origenAltas:{estado:'unavailable',detalle:'No hay una atribución de altas registrada.'}};
 let local;
 try {local=await read(path.join(dataDirectory,'newsletter.json'),{pendientes:{},listaId:0,numeros:[]});result.pendientes=Object.keys(local.pendientes||{}).length;}catch(e){local={};issues.push('No se pudo leer newsletter.json: '+e.message);}
 let history=[];try{const stored=await read(path.join(dataDirectory,'newsletter-stats.json'),{historial:[]});history=Array.isArray(stored.historial)?stored.historial:[];}catch(e){issues.push('No se pudo leer el histórico: '+e.message);}
 let listId=Number(local.listaId)||null, gotList=false, gotCampaigns=false;
 if(String(process.env.BREVO_API_KEY||'').trim()) {
  result.consultadoEn=consulted;
  result.estado='parcial';
  if(!listId)try{const lists=await consultarBrevoLectura('/contacts/lists?limit=50&offset=0');listId=Number((lists.lists||[]).find(l=>l.name===COUNT_NAME)?.id)||null;}catch(e){issues.push(e.message);}
  if(listId)try{const list=await consultarBrevoLectura('/contacts/lists/'+listId);gotList=true;result.suscriptores=finite(list.uniqueSubscribers);if(result.suscriptores===null)issues.push('Brevo no devolvió un contador de suscriptores únicos.');}catch(e){issues.push(e.message);}
  else issues.push('No hay una lista de newsletter existente identificada. No se ha creado ninguna.');
  try {
   const response=await consultarBrevoLectura('/emailCampaigns?status=sent&limit='+LIMIT+'&offset=0&sort=desc&statistics=globalStats');
   if(!Array.isArray(response.campaigns))throw Error('Brevo no devolvió una lista de campañas válida.');gotCampaigns=true;
   const campaigns=response.campaigns, count=finite(response.count);
   const ids=new Set((Array.isArray(local.numeros)?local.numeros:[]).map(n=>String(n.campanaId||'')).filter(Boolean));
   let unidentified=0;
   result.envios=campaigns.filter(c=>{
    const rawRecipients=c.recipients?.lists||c.recipients?.listIds;
    const recipients=Array.isArray(rawRecipients)?rawRecipients:[];
    const known=ids.has(String(c.id))||(listId&&recipients.some(id=>Number(id)===listId));
    if(!known){unidentified++;return false;}
    const date=periodDate(c.sentDate);return date&&desde&&hasta&&date>=desde&&date<=hasta;
   }).map(c=>{const s=c.statistics?.globalStats||{};return{id:c.id,asunto:String(c.subject||c.name||''),fecha:c.sentDate,entregados:finite(s.delivered),abiertos:finite(s.uniqueViews),clics:finite(s.uniqueClicks),bajas:finite(s.unsubscriptions)};});
   const limited=count===null?campaigns.length>=LIMIT:count>campaigns.length;
   const identificationUnknown=!listId&&ids.size===0;
   result.coverage={desde,hasta,limite:LIMIT,parcial:limited||identificationUnknown,motivo:limited?'Solo se han consultado los últimos 50 envíos de la cuenta.':identificationUnknown?'No hay identificadores que distingan los envíos de esta newsletter.':'Campañas identificadas de esta newsletter, filtradas por fecha de envío en Madrid. Las métricas se consultan ahora y son acumuladas por envío.'};
   if(unidentified&&(!listId||campaigns.some(c=>!c.recipients&&!ids.has(String(c.id))))){result.coverage.parcial=true;result.coverage.motivo+=' Algunas campañas no tienen identidad de newsletter verificable.';}
   for(const key of Object.keys(result.totales))result.totales[key]=result.envios.length&&result.envios.every(c=>c[key]!==null)?result.envios.reduce((sum,c)=>sum+c[key],0):null;
  }catch(e){issues.push(e.message);result.coverage.motivo='No se pudieron consultar los envíos.';}
  if(result.suscriptores!==null&&listId)try{history=await snapshot(path.join(dataDirectory,'newsletter-stats.json'),{fecha:hoyMadrid(),suscriptores:result.suscriptores,consultadoEn:consulted,listaId:listId});}catch(e){issues.push('No se pudo conservar el histórico: '+e.message);}
  result.estado=gotList&&gotCampaigns&&!issues.length&&!result.coverage.parcial?'ok':gotList||gotCampaigns?'parcial':'error';
  result.detalle=issues.join(' ')||(result.coverage.parcial?result.coverage.motivo:'Datos consultados en Brevo.');
 }
 result.historial=history.filter(p=>listId&&Number(p.listaId)===listId&&/^\d{4}-\d{2}-\d{2}$/.test(p.fecha||'')&&finite(p.suscriptores)!==null).sort((a,b)=>a.fecha.localeCompare(b.fecha)).map(({fecha,suscriptores,consultadoEn})=>({fecha,suscriptores,consultadoEn}));
 result.historialDetalle=result.historial.length<2?'El histórico comienza con las observaciones reales de esta lista; aún no hay dos días para calcular variación.':'Variación observada entre el primer y el último registro real de esta lista; no representa un mes completo.';
 const first=result.historial[0],last=result.historial.at(-1);
 if(first&&last&&first.fecha!==last.fecha)result.crecimientoNeto=last.suscriptores-first.suscriptores;
 if(issues.length&&result.estado==='sin_conectar')result.detalle+=' '+issues.join(' ');
 return result;
}
