import crypto from 'node:crypto';
import {lookup} from 'node:dns/promises';

const DAY=86400000;
export const RADAR_DEFAULT_SOURCES=[
 {id:'google-news',name:'Google News · temas seguidos',kind:'google-news',enabled:true,scope:'Edición España / consulta por temas'},
 {id:'google-trends-es',name:'Google Trends · España',kind:'google-trends',url:'https://trends.google.com/trending/rss?geo=ES',enabled:true,scope:'Búsquedas en tendencia comunicadas por Google Trends; España'},
 {id:'meneame',name:'Menéame · conversaciones',kind:'rss',url:'https://www.meneame.net/rss',communityUrl:'https://www.meneame.net/',rulesUrl:'https://www.meneame.net/faq-es',participationType:'reply',enabled:true,scope:'Muestra del RSS público de Menéame; revisar normas y acceso'},
 {id:'community-search',name:'Descubrir comunidades · Bing RSS',kind:'community-search',enabled:true,scope:'Resultados de búsqueda; actividad, acceso y normas no verificados'},
 {id:'weekly-tbt',name:'#TBT · recuerdo del jueves',kind:'manual',url:'https://business.x.com/content/dam/business-twitter/en/resources/downloadables/starter-kit-tweet-brainstorm.pdf',enabled:true,scope:'Ritual semanal histórico documentado por X Business, no una tendencia actual'},
 {id:'x-manual',name:'X · buscar manualmente',kind:'manual',url:'https://x.com/search',enabled:false,scope:'Enlace de búsqueda manual; no hay conexión automática a X'},
];
const text=(v,max=1000)=>String(v??'').trim().slice(0,max);
const hash=v=>crypto.createHash('sha256').update(v).digest('hex').slice(0,32);
const privateIp=host=>{const h=String(host).replace(/^\[|\]$/g,'');if(h.includes(':'))return /^(?:::|f[cd]|fe[89ab])/i.test(h);return /^(?:localhost$|127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|22[4-9]\.|2[3-5]\d\.)/i.test(h);};
export function radarPublicUrl(value){try{const u=new URL(String(value));if(!['http:','https:'].includes(u.protocol)||u.username||u.password||privateIp(u.hostname))return '';u.hash='';return u.href;}catch{return '';}}
export function radarDate(value){if(value===null||value===undefined||value==='')return null;const t=Date.parse(value);return Number.isFinite(t)?new Date(t).toISOString():null;}
const decode=value=>String(value||'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&apos;|&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&#(\d+);/g,(_,n)=>Number(n)<=0x10ffff?String.fromCodePoint(Number(n)):'').replace(/\s+/g,' ').trim();
const tag=(body,name)=>{const escaped=name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');return body.match(new RegExp('<'+escaped+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+escaped+'>','i'))?.[1]||'';};
const canonicalUrl=value=>{const u=new URL(value);for(const k of [...u.searchParams.keys()])if(/^utm_|^(?:fbclid|gclid)$/i.test(k))u.searchParams.delete(k);return u.href.replace(/\/$/,'');};
function observedTags(value,url,scope){return [...new Set(String(value).match(/#[\p{L}\p{N}_]{2,50}/gu)||[])].slice(0,8).map(tag=>({tag,kind:'observed',sourceUrl:url,scope:scope||'Hashtag observado en esta fuente; popularidad no medida'}));}
export function radarCommunityCandidate(title,url){
 let decoded;try{decoded=decodeURIComponent(url);new URL(url);}catch{return false;}const value=title+' '+decoded;const hint=/foro(?:s)?|forum(?:s)?|comunidad(?:es)?|debate(?:s)?|vecin[oa]s|vecinal(?:es)?/i;
 if(!hint.test(value))return false;
 const host=new URL(url).hostname;const referenceHost=/(?:^|\.)(?:rae\.es|merriam-webster\.com|spanishdict\.com|wikipedia\.org|wiktionary\.org|youtube\.com|youtu\.be)$/i.test(host);const referenceTitle=/definici[oó]n|diccionario|dictionary|encyclop[ae]dia|enciclopedia|traducci[oó]n/i.test(title);
 return !(referenceHost||referenceTitle);
}
export function parseRadarRss(xml,source,{now=Date.now(),limit=24,freshnessFilter=true,diagnostics}={}){
 const raw=String(xml),bodies=[...raw.matchAll(/<(?:item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/(?:item|entry)>/gi)].map(m=>m[1]);
 return bodies.map(body=>{
  const title=decode(tag(body,'title'));const href=body.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i)?.[1];
  const url=radarPublicUrl(decode(href||tag(body,'link')||tag(body,'guid')));if(!title||!url)return null;if(source.kind==='community-search'&&!radarCommunityCandidate(title,url)){if(diagnostics)diagnostics.filteredOut=(diagnostics.filteredOut||0)+1;return null;}
  const publishedAt=source.kind==='community-search'?null:radarDate(decode(tag(body,'pubDate')||tag(body,'published')||tag(body,'updated')||tag(body,'dc:date')));
  if(freshnessFilter&&publishedAt&&(Date.parse(publishedAt)>now+3600000||now-Date.parse(publishedAt)>7*DAY))return null;
  const summary=decode(tag(body,'description')||tag(body,'summary')||tag(body,'content:encoded')||tag(body,'content')).slice(0,2500);
  const kind=source.kind==='community-search'?'community':source.kind==='google-trends'?'trend':source.contentKind==='agenda'||/agenda|eventos/i.test(source.scope||'')?'agenda':source.participationType==='reply'?'conversation':'news';
  const signal={id:'signal:'+hash(source.id+':'+canonicalUrl(url)+(source.kind==='google-trends'?':'+title.toLocaleLowerCase()+':'+(publishedAt||'unknown'):'')),title:text(title,240),url,sourceId:source.id,sourceName:source.name,kind,publishedAt,observedAt:new Date(now).toISOString(),summary,scope:source.scope||source.name,tags:observedTags(title+' '+summary,url,source.scope),communityUrl:source.communityUrl||'',rulesUrl:source.rulesUrl||'',participationType:source.participationType||'post'};
  if(source.kind==='google-trends')signal.trendInfo={provider:'Google Trends',territory:'ES',reportedTraffic:decode(tag(body,'ht:approx_traffic'))||null,scope:source.scope,asOf:signal.observedAt,sourceUrl:source.url};
  if(source.kind==='community-search')Object.assign(signal,{evidenceLevel:'discovery',activityVerified:false,rulesVerified:false,searchObservedAt:signal.observedAt,communityUrl:url,rulesUrl:'',participationType:'visit',scope:'Resultados de búsqueda; actividad, acceso y normas no verificados'});
  return signal;
 }).filter(Boolean).slice(0,limit);
}

export function createRadarCollector({fetchImpl=globalThis.fetch,clock=Date.now,resolveHosts=fetchImpl===globalThis.fetch,lookupImpl=lookup}={}){
 const cache=new Map();
 async function get(url,force){
  const cached=cache.get(url);if(!force&&cached&&clock()-cached.at<30*60000)return {...cached,cached:true};
  let current=radarPublicUrl(url);if(!current)throw Error('La fuente debe tener una URL pública HTTP o HTTPS.');
  for(let redirects=0;redirects<4;redirects++){
   if(resolveHosts){const addresses=await lookupImpl(new URL(current).hostname,{all:true});if(!addresses.length||addresses.some(a=>privateIp(a.address)))throw Error('La dirección de la fuente no es pública.');}
   const response=await fetchImpl(current,{redirect:'manual',headers:{accept:'application/rss+xml, application/atom+xml, application/xml, text/xml, application/json','user-agent':'FlowRadar/1.0'},signal:AbortSignal.timeout(12000)});
   if(response.status>=300&&response.status<400){current=radarPublicUrl(new URL(response.headers.get('location')||'',current).href);if(!current)throw Error('La fuente redirige a una dirección no permitida.');continue;}
   if(!response.ok)throw Error('HTTP '+response.status);
   let value='';const limit=2*1024*1024;if(Number(response.headers.get('content-length'))>limit)throw Error('La fuente excede 2 MB.');
   if(response.body?.getReader){const reader=response.body.getReader(),decoder=new TextDecoder();let size=0;for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>limit){await reader.cancel();throw Error('La fuente excede 2 MB.');}value+=decoder.decode(part.value,{stream:true});}value+=decoder.decode();}else value=await response.text();if(value.length>limit)throw Error('La fuente excede 2 MB.');
   const result={value,at:clock(),consultadoEn:new Date(clock()).toISOString(),cached:false};cache.set(url,result);return result;
  }
  throw Error('Demasiadas redirecciones en la fuente.');
 }
 return async function collect(settings,{force=false}={}){
  const signals=[],sourceStatus=[];
  for(const source of settings.sources||[]){
   if(!source.enabled){sourceStatus.push({sourceId:source.id,name:source.name,status:'disabled',consultadoEn:null,count:0,scope:source.scope||'',url:source.url||''});continue;}
   if(source.kind==='manual'){
    sourceStatus.push({sourceId:source.id,name:source.name,status:'manual',consultadoEn:null,count:0,scope:source.scope||'',url:source.url||''});
    const weekday=new Intl.DateTimeFormat('en-US',{weekday:'long',timeZone:'Europe/Madrid'}).format(new Date(clock()));
    if(source.id==='weekly-tbt'&&weekday==='Thursday')signals.push({id:'signal:tbt:'+new Date(clock()).toISOString().slice(0,10),title:'#TBT · un recuerdo con contexto',summary:'Ritual semanal histórico: recuperar una imagen, experiencia o proyecto anterior documentado. No indica popularidad actual ni obliga a publicar.',url:source.url,sourceId:source.id,sourceName:source.name,kind:'ritual',publishedAt:null,observedAt:new Date(clock()).toISOString(),scope:'Ritual histórico semanal; no tendencia',tags:[{tag:'#TBT',kind:'recurring',sourceUrl:source.url,scope:'Ritual de los jueves; popularidad actual no medida'}]});
    continue;
   }
   const status={sourceId:source.id,name:source.name,status:'ok',consultadoEn:null,count:0,scope:source.scope||'',url:source.url||'',cached:false,...(source.kind==='community-search'?{filteredOut:0}:{})};
   try{
    let found=[];
    if(source.kind==='google-news'||source.kind==='community-search'){
     const discovery=source.kind==='community-search';const themes=(settings.themes?.length?settings.themes:['actualidad cultural y social']).slice(0,discovery?2:4);
     for(const theme of themes){try{status.consultadoEn=new Date(clock()).toISOString();const url=new URL(discovery?'https://www.bing.com/search':'https://news.google.com/rss/search');url.search=discovery?new URLSearchParams({q:'foro comunidad '+theme+' '+(settings.territory||'España'),format:'rss'}).toString():new URLSearchParams({q:theme+(settings.territory&&settings.territory!=='España'?' '+settings.territory:'')+' when:7d',hl:'es',gl:'ES',ceid:'ES:es'}).toString();const got=await get(url.href,force);status.consultadoEn=got.consultadoEn;status.cached=got.cached;if(!/<(?:rss|feed|rdf:RDF)\b/i.test(got.value))throw Error('La búsqueda no devolvió un RSS reconocible.');found.push(...parseRadarRss(got.value,source,{now:clock(),limit:discovery?6:12,freshnessFilter:!discovery,diagnostics:discovery?status:undefined}));}catch(e){status.error=[status.error,e.message].filter(Boolean).join(' ');}}
     if(status.error)status.status=found.length?'ok':'error';
    }else if(source.kind==='mastodon-tag'){
     const root=new URL(source.url);const url=new URL('/api/v1/timelines/tag/'+encodeURIComponent(source.tag)+'?limit=20',root);const got=await get(url.href,force);status.consultadoEn=got.consultadoEn;status.cached=got.cached;
     const rows=JSON.parse(got.value);if(!Array.isArray(rows))throw Error('La instancia no devolvió un timeline público.');
     found=rows.filter(p=>p.visibility==='public'&&!p.reblog).map(p=>{const url=radarPublicUrl(p.url);if(!url)return null;return{id:'signal:'+hash(source.id+':'+url),title:decode(p.content).slice(0,180)||'#'+source.tag,url,sourceId:source.id,sourceName:source.name,kind:'conversation',publishedAt:radarDate(p.created_at),observedAt:new Date(clock()).toISOString(),summary:decode(p.content).slice(0,2500),scope:source.scope||root.hostname+' · timeline público #'+source.tag,tags:observedTags((p.tags||[]).map(t=>'#'+t.name).join(' '),url,source.scope||root.hostname),communityUrl:source.communityUrl||root.origin,rulesUrl:source.rulesUrl||'',participationType:'reply'};}).filter(p=>p&&(!p.publishedAt||clock()-Date.parse(p.publishedAt)<=7*DAY)&&(!p.publishedAt||Date.parse(p.publishedAt)<=clock()+3600000));
    }else{
     const got=await get(source.url,force);status.consultadoEn=got.consultadoEn;status.cached=got.cached;found=parseRadarRss(got.value,source,{now:clock()});
     if(!/<(?:rss|feed|rdf:RDF)\b/i.test(got.value))throw Error('La URL no devolvió un RSS o Atom reconocible.');
    }
    const unique=[...new Map(found.map(s=>[s.id,s])).values()];signals.push(...unique);status.count=unique.length;if(status.filteredOut)status.note='Se omitieron '+status.filteredOut+' entradas de búsqueda de referencia o sin indicios de foro, comunidad, debate o vecinos. Los resultados restantes siguen sin verificar su actividad, normas y pertinencia temática.';
   }catch(error){status.status='error';status.error=error.message;status.consultadoEn=new Date(clock()).toISOString();}
   sourceStatus.push(status);
  }
  return {signals:[...new Map(signals.map(s=>[s.id,s])).values()].slice(0,160),sourceStatus};
 };
}
