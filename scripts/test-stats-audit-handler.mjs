import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {montarEstadisticas} from '../estadisticas.mjs';
import {validStatisticsSnapshot} from '../stats-audit-snapshot.mjs';
import {hoyMadrid} from '../stats-periods.mjs';

const directory=await fs.mkdtemp(path.join(os.tmpdir(),'flow-statistics-handler-'));
const originalFetch=globalThis.fetch, savedEnv={...process.env};let providerCalls=0,postReads=0,failNextPostRead=false;
const originalTimeout=globalThis.setTimeout,originalInterval=globalThis.setInterval;
const timers=[];
let server;
try{
 Object.assign(process.env,{PINTEREST_ACCESS_TOKEN:'',YOUTUBE_REFRESH_TOKEN:'',GOOGLE_REFRESH_TOKEN:'',BING_WEBMASTER_API_KEY:'',UMAMI_URL:'',BREVO_API_KEY:''});
 globalThis.fetch=async(input,options)=>{const u=new URL(String(input));if(u.hostname==='127.0.0.1')return originalFetch(input,options);providerCalls++;throw new Error('Provider access forbidden in local handler fixture');};
 await fs.writeFile(path.join(directory,'estadisticas-manual.json'),JSON.stringify({entradas:[{id:'zero',canal:'Instagram',tipo:'publicacion',fecha:'2026-11-02',titulo:'Medición cero observada',metricas:{impresiones:0},actualizado:'2026-11-03T10:00:00Z'}]}));
 const app=express();app.use(express.json());
 globalThis.setTimeout=globalThis.setInterval=(callback,delay)=>{timers.push({callback,delay});return{unref(){return this;}};};
 try{montarEstadisticas(app,{dataDirectory:directory,requireAuth:(_req,_res,next)=>next(),ga4OAuthConfig:()=>({}),searchConsoleOAuthConfig:()=>({}),youtubeOAuthConfig:()=>({}),requestAeternalBlogArticles:async()=>({articles:[]}),readPublicationPosts:()=>{postReads++;if(failNextPostRead){failNextPostRead=false;throw Error('Controlled current-report failure');}return Promise.resolve([]);}});}
 finally{globalThis.setTimeout=originalTimeout;globalThis.setInterval=originalInterval;}
 assert.equal((await fs.readdir(directory)).includes('audit-statistics'),false,'Mounting never computes or writes a report');assert.equal(providerCalls,0);
 assert.deepEqual(timers.map(timer=>timer.delay),[60000,12*3600*1000],'Keep the existing refresh schedule exactly');
 server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
 const response=await originalFetch(base+'/api/estadisticas?year=2026&month=11');assert.equal(response.status,200);const report=await response.json();
 const snapshot=JSON.parse(await fs.readFile(path.join(directory,'audit-statistics/latest.json'),'utf8'));
 assert(validStatisticsSnapshot(snapshot));assert.deepEqual(snapshot.statistics,report);assert.equal(snapshot.period.month,11);assert.equal(snapshot.provenance.computedAt,report.generado);assert.equal(postReads,1);assert.equal(providerCalls,0);
 const cached=await(await originalFetch(base+'/api/estadisticas?year=2026&month=11')).json();assert.deepEqual(cached,report);assert.equal(postReads,1,'Capturing a cached result never recomputes it');
 await timers[0].callback();
 assert.equal(postReads,3,'The existing background refresh computes current and previous reports exactly once');
 const background=JSON.parse(await fs.readFile(path.join(directory,'audit-statistics/latest.json'),'utf8'));
 assert(validStatisticsSnapshot(background));assert.equal(background.period.year,Number(hoyMadrid().slice(0,4)));assert.equal(background.period.month,Number(hoyMadrid().slice(5,7)),'The previous-month refresh must not replace the current report evidence');
 assert.equal(background.provenance.kind,'existing_background_statistics_refresh');assert.equal(background.provenance.route,null);assert.equal(background.provenance.providerReadsTriggeredBySnapshot,false);
 const current=await(await originalFetch(base+`/api/estadisticas?year=${background.period.year}&month=${background.period.month}`)).json();assert.deepEqual(background.statistics,current,'Background evidence is the same complete result as an ordinary statistics read');assert.equal(postReads,3,'Reading the background result reuses the same cache');
 const reportBeforeFailure=await(await originalFetch(base+'/api/estadisticas?year=2026&month=11')).json(),readsBeforeFailure=postReads;
 await fs.rename(path.join(directory,'audit-statistics'),path.join(directory,'saved-audit-statistics'));
 await fs.writeFile(path.join(directory,'audit-statistics'),'fixture prevents only evidence writes');
 const failure=await originalFetch(base+'/api/estadisticas?year=2026&month=11');assert.equal(failure.status,200);const warning=await failure.json();
 assert.equal(warning.auditSnapshot.stored,false);const {auditSnapshot,...unchanged}=warning;assert.deepEqual(unchanged,reportBeforeFailure);assert.equal(postReads,readsBeforeFailure);assert.equal(providerCalls,0);
 await timers[1].callback();assert.equal(postReads,readsBeforeFailure+2,'Evidence failure cannot interrupt either existing background report');assert.equal(providerCalls,0);
 await fs.rm(path.join(directory,'audit-statistics'));await fs.rename(path.join(directory,'saved-audit-statistics'),path.join(directory,'audit-statistics'));
 const beforeCurrentFailure=await fs.readFile(path.join(directory,'audit-statistics/latest.json'),'utf8');failNextPostRead=true;
 await timers[0].callback();assert.equal(postReads,readsBeforeFailure+4,'Previous report still runs after a failed current report');assert.equal(await fs.readFile(path.join(directory,'audit-statistics/latest.json'),'utf8'),beforeCurrentFailure,'A failed current report must never be replaced by the previous period');
 console.log('Statistics GET/background: exact final reports, honest provenance, unchanged schedule, no extra computation, and isolated evidence failures PASS (localhost only; 0 provider calls).');
}finally{
 if(server)await new Promise(r=>server.close(r));globalThis.fetch=originalFetch;globalThis.setTimeout=originalTimeout;globalThis.setInterval=originalInterval;
 for(const key of Object.keys(process.env))if(!(key in savedEnv))delete process.env[key];Object.assign(process.env,savedEnv);await fs.rm(directory,{recursive:true,force:true});
}
