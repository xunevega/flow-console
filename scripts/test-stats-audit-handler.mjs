import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {montarEstadisticas} from '../estadisticas.mjs';
import {validStatisticsSnapshot} from '../stats-audit-snapshot.mjs';

const directory=await fs.mkdtemp(path.join(os.tmpdir(),'flow-statistics-handler-'));
const originalFetch=globalThis.fetch, savedEnv={...process.env};let providerCalls=0,postReads=0;
const originalTimeout=globalThis.setTimeout,originalInterval=globalThis.setInterval;
let server;
try{
 Object.assign(process.env,{PINTEREST_ACCESS_TOKEN:'',YOUTUBE_REFRESH_TOKEN:'',GOOGLE_REFRESH_TOKEN:'',BING_WEBMASTER_API_KEY:'',UMAMI_URL:'',BREVO_API_KEY:''});
 globalThis.fetch=async(input,options)=>{const u=new URL(String(input));if(u.hostname==='127.0.0.1')return originalFetch(input,options);providerCalls++;throw new Error('Provider access forbidden in local handler fixture');};
 await fs.writeFile(path.join(directory,'estadisticas-manual.json'),JSON.stringify({entradas:[{id:'zero',canal:'Instagram',tipo:'publicacion',fecha:'2026-11-02',titulo:'Medición cero observada',metricas:{impresiones:0},actualizado:'2026-11-03T10:00:00Z'}]}));
 const app=express();app.use(express.json());
 globalThis.setTimeout=globalThis.setInterval=()=>({unref(){return this;}});
 try{montarEstadisticas(app,{dataDirectory:directory,requireAuth:(_req,_res,next)=>next(),ga4OAuthConfig:()=>({}),searchConsoleOAuthConfig:()=>({}),youtubeOAuthConfig:()=>({}),requestAeternalBlogArticles:async()=>({articles:[]}),readPublicationPosts:async()=>{postReads++;return [];}});}
 finally{globalThis.setTimeout=originalTimeout;globalThis.setInterval=originalInterval;}
 assert.equal((await fs.readdir(directory)).includes('audit-statistics'),false,'Mounting never computes or writes a report');assert.equal(providerCalls,0);
 server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
 const response=await originalFetch(base+'/api/estadisticas?year=2026&month=11');assert.equal(response.status,200);const report=await response.json();
 const snapshot=JSON.parse(await fs.readFile(path.join(directory,'audit-statistics/latest.json'),'utf8'));
 assert(validStatisticsSnapshot(snapshot));assert.deepEqual(snapshot.statistics,report);assert.equal(snapshot.period.month,11);assert.equal(snapshot.provenance.computedAt,report.generado);assert.equal(postReads,1);assert.equal(providerCalls,0);
 const cached=await(await originalFetch(base+'/api/estadisticas?year=2026&month=11')).json();assert.deepEqual(cached,report);assert.equal(postReads,1,'Capturing a cached result never recomputes it');
 await fs.rename(path.join(directory,'audit-statistics'),path.join(directory,'saved-audit-statistics'));
 await fs.writeFile(path.join(directory,'audit-statistics'),'fixture prevents only evidence writes');
 const failure=await originalFetch(base+'/api/estadisticas?year=2026&month=11');assert.equal(failure.status,200);const warning=await failure.json();
 assert.equal(warning.auditSnapshot.stored,false);const {auditSnapshot,...unchanged}=warning;assert.deepEqual(unchanged,report);assert.equal(postReads,1);assert.equal(providerCalls,0);
 console.log('Statistics GET: existing final report cached exactly; mounting/cache-write failure cannot query providers or fail statistics PASS (localhost only).');
}finally{
 if(server)await new Promise(r=>server.close(r));globalThis.fetch=originalFetch;globalThis.setTimeout=originalTimeout;globalThis.setInterval=originalInterval;
 for(const key of Object.keys(process.env))if(!(key in savedEnv))delete process.env[key];Object.assign(process.env,savedEnv);await fs.rm(directory,{recursive:true,force:true});
}
