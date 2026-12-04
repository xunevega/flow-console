import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { periodosComparables, limitesMadrid } from '../stats-periods.mjs';

const RealDate=Date, originalFetch=globalThis.fetch;
let fixed=RealDate.parse('2026-03-15T10:00:00Z');
globalThis.Date=class extends RealDate { constructor(...args){super(...(args.length?args:[fixed]));} static now(){return fixed;} };
const directory=await fs.mkdtemp(path.join(os.tmpdir(),'flow-stats-periods-'));
await fs.writeFile(path.join(directory,'estadisticas-meses.json'),JSON.stringify({meses:{'2026-01':{umami:{visitas:0},pinterest:{impresiones:0}}}}));
await fs.writeFile(path.join(directory,'estadisticas-manual.json'),JSON.stringify({entradas:[
 {id:'manual-a',canal:'Instagram',tipo:'publicacion',fecha:'2026-03-10',titulo:'La primera pieza',url:'https://www.instagram.com/p/exact-a/',metricas:{impresiones:20},actualizado:'2026-03-14T11:00:00Z'},
 {id:'manual-b',canal:'Instagram',tipo:'publicacion',fecha:'2026-03-10',titulo:'La segunda pieza',url:'',metricas:{impresiones:30}},
]}));
const flowPosts=[{id:'post-a',targetId:'instagram',status:'published_by_external_worker',publishedAt:'2026-03-10T12:00:00Z',publicUrl:'https://instagram.com/p/exact-a/',caption:'Texto completo y comprobado.\n\nSegundo párrafo.',imageUrl:'/media/exact-a.png',marcaFlow:'mark-a'},
 {id:'post-b',targetId:'instagram',status:'published_by_external_worker',publishedAt:'2026-03-10T12:30:00Z',caption:'Otra pieza del mismo día.',marcaFlow:'mark-b'}];
const savedEnv={...process.env};
Object.assign(process.env,{BING_WEBMASTER_API_KEY:'fixture',BING_SITE_URL:'https://example.test',UMAMI_URL:'https://umami.fixture.test',UMAMI_USERNAME:'fixture',UMAMI_PASSWORD:'fixture',UMAMI_WEBSITE_ID:'fixture',YOUTUBE_REFRESH_TOKEN:'fixture',PINTEREST_ACCESS_TOKEN:'',BREVO_API_KEY:''});
const calls=[], gaCalls=[];
let lag=false, missingPrevious=false, gaZone='Europe/Madrid';
let plan=periodosComparables(2026,3);
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
const priorDate=date=>new RealDate(RealDate.parse(date+'T00:00:00Z')-2*86400000).toISOString().slice(0,10);
const finalDate=(start,end)=>lag&&start===plan.actual.desde?priorDate(end):end;
const valueRow=(name,value)=>({dimensionValues:[{value:name}],metricValues:[value,value-1,value+4,2].map(value=>({value:String(value)}))});
globalThis.fetch=async(input,options={})=>{
 const u=new URL(String(input));if(u.hostname==='127.0.0.1')return originalFetch(input,options);
 calls.push({url:u,body:options.body?JSON.parse(String(options.body).startsWith('{')?options.body:'{}'):null});
 if(u.hostname==='umami.fixture.test') {
  if(u.pathname==='/api/auth/login')return json({token:'fixture'});
  if(u.pathname.endsWith('/sessions'))return json({data:[],count:0});
  if(u.pathname.endsWith('/stats')){
   if(missingPrevious&&Number(u.searchParams.get('startAt'))===limitesMadrid(plan.anterior).desde)return json({error:'No previous data'},503);
   return json({visits:{value:40},visitors:{value:30},pageviews:{value:80}});
  }
  if(u.pathname.endsWith('/pageviews'))return json({sessions:[{x:plan.actual.hasta,y:40}]});
  return json([]);
 }
 if(u.hostname==='www.googleapis.com'&&u.pathname.includes('/searchAnalytics/query')){
  const b=JSON.parse(options.body);if(missingPrevious&&b.startDate===plan.anterior.desde)return json({error:'No previous data'},503);
  if(b.dimensions?.[0]==='date')return json({rows:[{keys:[finalDate(b.startDate,b.endDate)],clicks:50,impressions:100}]});
  return json({rows:[{keys:b.dimensions?.[0]==='query'?['un proceso']:['https://example.test/a'],clicks:50,impressions:100,ctr:.5,position:2}]});
 }
 if(u.hostname==='ssl.bing.com'){
  if(u.pathname.includes('GetQueryStats'))return json({d:[]});
  const rows=[];for(const year of [2025,2026])for(let month=1;month<=12;month++)for(let day=1;day<=new RealDate(RealDate.UTC(year,month,0)).getUTCDate();day++){
   const date=new RealDate(RealDate.UTC(year,month-1,day)).toISOString().slice(0,10);
   if(lag&&date.startsWith(plan.actual.desde.slice(0,7))&&date>priorDate(plan.actual.hasta))continue;
   if(missingPrevious&&date.startsWith(plan.anterior.desde.slice(0,7)))continue;
   rows.push({Date:`/Date(${RealDate.parse(date+'T00:00:00Z')})/`,Clicks:1,Impressions:2});
  }return json({d:rows});
 }
 if(u.hostname==='oauth2.googleapis.com')return json({access_token:'fixture',scope:'youtube.readonly yt-analytics.readonly'});
 if(u.hostname==='www.googleapis.com'&&u.pathname==='/youtube/v3/channels')return json({items:[{snippet:{title:'Fixture'},statistics:{subscriberCount:5,viewCount:100},contentDetails:{}}]});
 if(u.hostname==='youtubeanalytics.googleapis.com'){
  const start=u.searchParams.get('startDate'),end=u.searchParams.get('endDate');if(missingPrevious&&start===plan.anterior.desde)return json({error:'No previous data'},503);
  if(u.searchParams.get('dimensions')==='day')return json({rows:[[finalDate(start,end),9,10,1,1]]});
  if(u.searchParams.get('dimensions')==='video')return json({rows:[]});
  return json({rows:[[9,10,1,1]]});
 }
 throw Error('Unexpected external request: '+u.origin+u.pathname);
};
const {montarEstadisticas}=await import('../estadisticas.mjs');
const app=express();app.use(express.json());
const realTimeout=globalThis.setTimeout,realInterval=globalThis.setInterval;
globalThis.setTimeout=globalThis.setInterval=()=>({unref(){return this;}});
try { montarEstadisticas(app,{
 dataDirectory:directory,requireAuth:(_req,_res,next)=>next(),
 ga4OAuthConfig:()=>({propertyId:'fixture',refreshToken:'fixture'}),ga4AccessToken:async()=> 'fixture',
 ga4RunReport:async({body})=>{
  gaCalls.push(body);
  if(body.dateRanges.length===2)return {metadata:{timeZone:gaZone},rows:[valueRow('actual',60),...(!missingPrevious?[valueRow('anterior',30)]:[])]};
  if(body.dimensions?.[0]?.name==='date')return {rows:[valueRow(finalDate(body.dateRanges[0].startDate,body.dateRanges[0].endDate).replaceAll('-',''),60)]};
  if(body.dimensions?.[0]?.name==='sessionCampaignName')return {rows:[{dimensionValues:[{value:'flow'},{value:'mark-a'},{value:'instagram'}],metricValues:[{value:'12'}]}]};
  return {rows:[]};
 },
 searchConsoleOAuthConfig:()=>({siteUrl:'https://example.test',refreshToken:'fixture'}),searchConsoleAccessToken:async()=> 'fixture',
 youtubeOAuthConfig:()=>({clientId:'fixture',clientSecret:'fixture'}),
 requestAeternalBlogArticles:async()=>({articles:[]}),readPublicationPosts:async()=>flowPosts,
 }); } finally {globalThis.setTimeout=realTimeout;globalThis.setInterval=realInterval;}
const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
async function report(year,month){plan=periodosComparables(year,month);calls.length=0;gaCalls.length=0;const r=await originalFetch(`http://127.0.0.1:${server.address().port}/api/estadisticas?year=${year}&month=${month}&fresco=1`);assert.equal(r.status,200);return r.json();}
try {
 const current=await report(2026,3);
 assert.deepEqual(current.anio.find(row=>row.mes===1),{mes:1,visitas:0,pinterest:0},'Preserve observed zero in saved monthly sources');
 assert.deepEqual(current.anio.find(row=>row.mes===4),{mes:4,visitas:null,pinterest:null},'A missing month is unknown, never an invented zero');
 assert.equal(current.anio.find(row=>row.mes===3).visitas,40,'Preserve the live annual measurement');assert.equal(current.anio.find(row=>row.mes===3).pinterest,null,'No connected Pinterest measurement stays unknown');
 assert.equal(current.periodo.hasta,'2026-03-15');assert.equal(current.comparacion.anterior.hasta,'2026-02-15');
 assert.equal(gaCalls.find(b=>b.dateRanges.length===2).dateRanges[1].endDate,'2026-02-15');
 const scCalls=calls.filter(c=>c.url.pathname.includes('/searchAnalytics/query'));
 assert(scCalls.every(c=>c.body.endDate=== (c.body.startDate==='2026-03-01'?'2026-03-15':'2026-02-15')));
 assert(scCalls.every(c=>c.body.dataState==='final'));
 const ytCalls=calls.filter(c=>c.url.hostname==='youtubeanalytics.googleapis.com');
 assert(ytCalls.every(c=>c.url.searchParams.get('endDate')===(c.url.searchParams.get('startDate')==='2026-03-01'?'2026-03-15':'2026-02-15')));
 const umamiStats=calls.filter(c=>c.url.pathname.endsWith('/stats'));
 assert.deepEqual(umamiStats.map(c=>[Number(c.url.searchParams.get('startAt')),Number(c.url.searchParams.get('endAt'))]),[Object.values(limitesMadrid(plan.actual)),Object.values(limitesMadrid(plan.anterior))]);
 assert.equal(current.bing.clics,15,'Bing must exclude later days in current month');
 assert.equal(current.newsletter.estado,'sin_conectar');assert.equal(current.fuentes.instagram.estado,'manual');assert.equal(current.fuentes.instagram.ultimaCarga,'2026-03-14T11:00:00Z');assert.equal(current.fuentes.ga4.consultadoEn,new RealDate(fixed).toISOString());assert.equal(current.fuentes.pinterest.consultadoEn,null);assert.equal(current.web.visitas,40);assert.equal(current.web.anterior,null);assert.equal(current.web.comparacion.comparable,false,'Do not assert a complete current day');
 assert.equal(current.google.anterior,null);assert.equal(current.redes.youtube.anterior,null);assert(!current.frase.includes('%'));
 const cachedAt=current.fuentes.ga4.consultadoEn,callsBeforeCache=calls.length;fixed+=60000;
 const cached=await originalFetch(`http://127.0.0.1:${server.address().port}/api/estadisticas?year=2026&month=3`);assert.equal((await cached.json()).fuentes.ga4.consultadoEn,cachedAt,'Cached reports preserve the actual attempt timestamp');assert.equal(calls.length,callsBeforeCache);fixed-=60000;
 const exact=current.contenido.find(row=>row.id==='manual-a'),unidentified=current.contenido.find(row=>row.id==='manual-b');
 assert.equal(exact.flowPostId,'post-a');assert.equal(exact.texto,flowPosts[0].caption);assert.equal(exact.imageUrl,'/media/exact-a.png');assert.equal(exact.visitasWeb,12);assert.equal(exact.medidoEn,'2026-03-14T11:00:00Z');
 assert.equal(unidentified.visitasWeb,undefined);assert.equal(unidentified.flowPostId,undefined,'Channel and same day never attribute a different post');
 const closed=await report(2026,2);
 for(const source of [closed.web,closed.google,closed.bing,closed.redes.youtube]){assert.equal(source.comparacion.comparable,true,JSON.stringify(source));assert(source.anterior);}
 assert.equal(closed.bing.clics,28);assert.equal(closed.bing.anterior.clics,28,'Previous Jan31 cannot be compared to Feb28');
 assert.equal(closed.google.comparacion.fechaFinalDatos,'2026-02-28');
 assert.equal(closed.fuentes.ga4.comparacion.comparable,true);
 assert.match(closed.frase,/mismos días/);
 lag=true;const incomplete=await report(2026,2);assert.equal(incomplete.google.clics,50);assert.equal(incomplete.google.anterior,null);assert.equal(incomplete.google.comparacion.fechaFinalDatos,'2026-02-26');assert.equal(incomplete.bing.anterior,null);assert.equal(incomplete.fuentes.ga4.comparacion.comparable,false);assert.equal(incomplete.redes.youtube.anterior,null);
 lag=false;missingPrevious=true;const missing=await report(2026,2);assert.equal(missing.web.visitas,40);assert.equal(missing.web.anterior,null);assert.equal(missing.google.clics,50);assert.equal(missing.google.anterior,null);assert.equal(missing.redes.youtube.visualizaciones,9);assert.equal(missing.redes.youtube.anterior,null);assert.equal(missing.fuentes.ga4.comparacion.comparable,false);
 missingPrevious=false;gaZone='America/New_York';const otherZone=await report(2026,2);assert.equal(otherZone.fuentes.ga4.comparacion.comparable,false);gaZone=null;const unknownZone=await report(2026,2);assert.equal(unknownZone.fuentes.ga4.comparacion.comparable,false);gaZone='Europe/Madrid';
 const january=await report(2026,1);assert.equal(january.comparacion.anterior.desde,'2025-12-01');assert.equal(january.comparacion.anterior.hasta,'2025-12-31');
 const future=await report(2027,1);assert.equal(future.periodo.hasta,null);assert.equal(future.web,null);assert.equal(future.comparacion.comparable,false);assert.equal(calls.length,0);
 const invalid=await originalFetch(`http://127.0.0.1:${server.address().port}/api/estadisticas?year=2026&month=1.5`);assert.equal(invalid.status,400);
 fixed=RealDate.parse('2026-03-31T22:30:00Z');plan=periodosComparables(2026,4);
 const defaults=await originalFetch(`http://127.0.0.1:${server.address().port}/api/estadisticas?fresco=1`);assert.equal(defaults.status,200);assert.equal((await defaults.json()).periodo.month,4,'Default reporting month follows Madrid, even when UTC is still March');
 console.log('Statistics source-range and coverage API tests passed');
} finally {await new Promise(r=>server.close(r));globalThis.fetch=originalFetch;globalThis.Date=RealDate;for(const k of Object.keys(process.env))if(!(k in savedEnv))delete process.env[k];Object.assign(process.env,savedEnv);await fs.rm(directory,{recursive:true,force:true});}
