import crypto from 'node:crypto';
import {normalizarBloques, bloquesATexto} from './newsletter-layout.mjs';
import {publicationBodyText} from './publication-content.mjs';

export const NEWSLETTER_LIMITS = {blocks:80, body:20000};
const digest = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const array = value => Array.isArray(value) ? value : [];
const string = value => typeof value === 'string' ? value : '';
const safeUrl = value => { try { const u=new URL(value); return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:''; } catch { return ''; } };
export function newsletterContent(number={}) {
  return {asunto:string(number.asunto),preencabezado:string(number.preencabezado),cuerpo:string(number.cuerpo),bloques:array(number.bloques)};
}
export const newsletterHash = number => digest(newsletterContent(number));
export const weeklyNumberId = editionId => 'weekly-'+digest(String(editionId)).slice(0,32);
export function weeklySourceHash(source={}) {
  if(string(source.sourceVersion))return 'version:'+source.sourceVersion;
  if(string(source.contentHash))return 'content:'+source.contentHash;
  const editorial=value=>({title:string(value?.title),text:string(value?.text),imageUrl:safeUrl(value?.imageUrl),videoUrl:safeUrl(value?.videoUrl),publicUrl:safeUrl(value?.publicUrl||value?.url),canonicalUrl:safeUrl(value?.canonicalUrl),channel:string(value?.channel),publishedAt:value?.publishedAt||null});
  return digest({...editorial(source),channels:[...new Set(array(source.channels).filter(v=>typeof v==='string'))].sort(),deliveries:array(source.deliveries).map(delivery=>typeof delivery==='string'?{publicUrl:safeUrl(delivery)}:editorial(delivery)).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))});
}

// Every block contains supplied material. Long supplied text is split, never
// summarized or silently cut. Invalid/private media URLs are not invented.
export function weeklySourceBlocks(source) {
  const blocks=[],prefix='ws-'+digest(source.id).slice(0,24),push=block=>blocks.push({...block,id:prefix+'-'+blocks.length});
  const addText = value => { for(let offset=0;offset<value.length;offset+=6000)push({tipo:'texto',texto:value.slice(offset,offset+6000)}); };
  if(string(source.title)) {
    if(source.title.length<=300)push({tipo:'titulo',titulo:source.title});
    else addText(source.title);
  }
  let body=publicationBodyText(string(source.text));
  // Only an exact, complete repeated title is redundant. A shortened title
  // does not authorize removing the opening words of the supplied article.
  if(body.split(/\r?\n/,1)[0]===source.title)body=body.slice(source.title.length).replace(/^\r?\n/,'');
  addText(body);
  const image=safeUrl(source.imageUrl);if(image)push({tipo:'imagen',url:image,alt:''});
  const urls=[...new Set(array(source.deliveries).map(delivery=>safeUrl(typeof delivery==='string'?delivery:delivery?.publicUrl||delivery?.url)).filter(Boolean))];
  const video=safeUrl(source.videoUrl);if(video&&!urls.includes(video))urls.push(video);
  for(const url of urls)push({tipo:'boton',titulo:'Ver publicación',url});
  return blocks.length<=NEWSLETTER_LIMITS.blocks?normalizarBloques(blocks):blocks;
}

function fit(number,blocks) {
  if(!blocks.length)return 'Esta fuente no contiene texto, imagen o enlace público utilizable.';
  if(array(number.bloques).length+blocks.length>NEWSLETTER_LIMITS.blocks)return 'No cabe: el diseño admite un máximo de 80 bloques. Reduce el contenido antes de insertarla.';
  const body=bloquesATexto([...array(number.bloques),...blocks]);
  if(body.length>NEWSLETTER_LIMITS.body)return 'No cabe: el correo admite un máximo de 20000 caracteres. Reduce el contenido antes de insertarla.';
  return '';
}
function refreshLists(auto) {
  const entries=Object.entries(auto.sourceLedger);
  auto.seenSourceIds=entries.map(([id])=>id);
  auto.insertedSourceIds=entries.filter(([,entry])=>entry.insertedHash&&entry.state!=='excluded').map(([id])=>id);
  auto.excludedSourceIds=entries.filter(([,entry])=>entry.state==='excluded').map(([id])=>id);
  auto.pendingSourceIds=entries.filter(([,entry])=>entry.state==='pending').map(([id])=>id);
}
function insert(number,id,entry) {
  const blocks=weeklySourceBlocks(entry.source),reason=fit(number,blocks);
  if(reason){entry.state='pending';entry.pendingReason=reason;return false;}
  // Updated evidence is explicit: keep the previously edited material as-is.
  // A suffix gives the additional version its own stable block identities.
  if(entry.insertedHash)for(const block of blocks)block.id+='-'+digest(entry.hash).slice(0,8);
  number.bloques=[...array(number.bloques),...normalizarBloques(blocks)];
  number.cuerpo=bloquesATexto(number.bloques);
  entry.blockIds=[...array(entry.blockIds),...blocks.map(block=>block.id)];
  entry.insertedHash=entry.hash;entry.insertedSource=structuredClone(entry.source);entry.state='inserted';delete entry.pendingReason;
  return true;
}

export function assembleWeeklyNumber(existing,edition,{now=new Date().toISOString()}={}) {
  if(!edition?.id) return existing||null;
  const number=existing?structuredClone(existing):{
    id:weeklyNumberId(edition.id),asunto:'Próximo correo',preencabezado:'',cuerpo:'',original:'',bloques:[],estado:'borrador',creado:now,actualizado:now,
    autoWeekly:{editionId:edition.id,revision:null,version:0,sourceLedger:{},baselineHash:null,manuallyEdited:false},
  };
  if(number.estado==='enviado'||number.envioEnCurso)return number;
  const auto=number.autoWeekly;auto.sourceLedger||={};
  // Provider revision tracks observations too. Editorial guards advance only
  // when the usable evidence or draft changes, not for fresh polling stamps.
  const snapshot=()=>JSON.stringify({...number,autoWeekly:{...auto,revision:undefined}});
  const before=snapshot(),intact=!auto.manuallyEdited&&(!auto.baselineHash||newsletterHash(number)===auto.baselineHash);
  // Give the next issue's newest confirmed material room first. Unknown
  // dates stay unknown and remain after dated sources; edited blocks stay put.
  const sources=array(edition.sources).map((source,index)=>({source,index})).sort((a,b)=>(Date.parse(b.source.publishedAt)||0)-(Date.parse(a.source.publishedAt)||0)||a.index-b.index);
  for(const {source} of sources) {
    if(!source?.id)continue;
    const hash=weeklySourceHash(source),old=auto.sourceLedger[source.id];
    if(old?.state==='excluded')continue;
    if(old?.hash===hash)continue;
    const entry={...old,source:structuredClone(source),hash,state:'pending',pendingReason:old?.insertedHash?'La publicación original ha cambiado. Revisa esta nueva versión antes de añadirla.':'Hay material nuevo pendiente de revisión.'};
    auto.sourceLedger[source.id]=entry;
    if(intact&&!old?.insertedHash)insert(number,source.id,entry);
  }
  auto.revision=edition.revision;refreshLists(auto);
  if(intact)auto.baselineHash=newsletterHash(number);
  if(snapshot()!==before){auto.version=(auto.version||0)+1;number.actualizado=now;}
  return {...number,contentHash:newsletterHash(number)};
}

export function markWeeklyEdit(number,previous,{blocksSupplied=false}={}) {
  if(!number.autoWeekly)return;
  const auto=number.autoWeekly;
  if(newsletterHash(number)===newsletterHash(previous))return;
  auto.manuallyEdited=true;auto.version=(auto.version||0)+1;
  if(blocksSupplied){
    const kept=new Set(array(number.bloques).map(block=>block.id)),previousIds=new Set(array(previous.bloques).map(block=>block.id));
    for(const entry of Object.values(auto.sourceLedger||{})){
      // Removing media/a link does not remove the article still in the email.
      // After a model proposal, blocks may be reorganised without a reliable
      // one-to-one mapping: do not infer deletion from already absent IDs.
      const ids=array(entry.blockIds);
      if(ids.some(id=>previousIds.has(id))&&!ids.some(id=>kept.has(id))){entry.state='excluded';entry.pendingReason='Retirada del diseño por el autor.';}
    }
  }
  refreshLists(auto);
}

export function updateWeeklySources(number,{sourceIds,action,baseHash,version}={}) {
  const auto=number.autoWeekly;
  if(!auto)throw Object.assign(new Error('Este correo no pertenece al próximo número semanal.'),{status:400});
  if(baseHash!==newsletterHash(number)||version!==auto.version)throw Object.assign(new Error('El borrador o sus fuentes han cambiado. Recarga antes de continuar.'),{status:409});
  if(!['insert','exclude'].includes(action)||!array(sourceIds).length)throw new Error('Selecciona fuentes y una acción válida.');
  const ids=[...new Set(sourceIds)];
  for(const id of ids)if(!auto.sourceLedger[id]||auto.sourceLedger[id].state!=='pending')throw Object.assign(new Error('Una fuente ya no está pendiente. Recarga antes de continuar.'),{status:409});
  for(const id of ids){
    const entry=auto.sourceLedger[id];
    if(action==='exclude'){
      if(entry.insertedHash){entry.state='inserted';entry.ignoredVersionHash=entry.hash;entry.pendingReason='Actualización descartada; se conserva la versión ya incorporada.';}
      else {entry.state='excluded';entry.pendingReason='Descartada por el autor.';}
    }else insert(number,id,entry);
  }
  auto.manuallyEdited=true;auto.version++;refreshLists(auto);
  number.actualizado=new Date().toISOString();number.contentHash=newsletterHash(number);
  return number;
}

export function validateNewsletterBlocks(blocks) {
  for(const block of array(blocks))for(const [field,limit] of Object.entries({texto:6000,derecha:6000,titulo:300,alt:500,pie:1000})){
    if(typeof block?.[field]==='string'&&block[field].length>limit)throw new Error(`El campo ${field} de un bloque supera ${limit} caracteres. Divídelo antes de guardar.`);
  }
  const normalized=normalizarBloques(blocks),body=bloquesATexto(normalized);
  if(body.length>NEWSLETTER_LIMITS.body)throw new Error('El correo supera 20000 caracteres. Reduce el contenido antes de guardar.');
  return {bloques:normalized,cuerpo:body};
}
