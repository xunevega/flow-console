import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import {mountBrainBridge,enqueueFeedback,drainFeedback,editorialRequest} from '../brain/bridge.mjs';
import storage from '../brain/storage.mjs';
import {finishCutover} from '../brain/cutover.mjs';
import {closeBrainDatabase} from '../brain/runtime.mjs';
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'flow-brain-test-'));
const app=express();app.use(express.json());let requests=[],fail=false,failedEventId='';
app.use((req,res)=>{requests.push({path:req.path,body:req.body});if(fail||req.body?.id===failedEventId)return res.status(503).json({error:'offline'});res.json(req.path.includes('/documents/')?{value:{rules:'central'},version:1}:{ok:true});});
const brain=app.listen(0,'127.0.0.1');await new Promise(r=>brain.once('listening',r));
process.env.FLOW_BRAIN_URL=`http://127.0.0.1:${brain.address().port}`;process.env.FLOW_BRAIN_TOKEN='test-token';process.env.FLOW_EXECUTOR_ONLY='true';
const blogReads=[];
const flow=express();flow.use(express.json());mountBrainBridge(flow,{dataDirectory:dir,requestAeternalBlogArticles:async(suffix,options)=>{blogReads.push({suffix,options});return {article:{slug:'artículo de prueba',body:'Detalle real controlado'}};},requireAuth:(req,res,next)=>req.headers.cookie==='session=yes'?next():res.status(401).json({error:'No autorizado'})});
flow.post('/api/publications/post',(_,res)=>res.json({executor:true}));
const server=flow.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base=`http://127.0.0.1:${server.address().port}`;
try{
 const detail=await fetch(base+'/api/internal/brain/blog?slug='+encodeURIComponent('artículo de prueba'),{headers:{authorization:'Bearer test-token'}});assert.equal(detail.status,200);assert.equal((await detail.json()).article.body,'Detalle real controlado');assert.equal(blogReads.at(-1).suffix,'?slug='+encodeURIComponent('artículo de prueba'));assert.equal(blogReads.at(-1).options,undefined);
 assert.equal((await fetch(base+'/api/visibilidad')).status,401);
 assert.equal((await fetch(base+'/api/visibilidad',{headers:{cookie:'session=yes'}})).status,200);
 process.env.FLOW_CATALOG_SYNC_TOKEN='catalog-only';
 assert.equal((await fetch(base+'/api/brain/catalog/sync',{method:'POST',headers:{authorization:'Bearer catalog-only','content-type':'application/json'},body:'{}'})).status,200);
 assert.equal((await fetch(base+'/api/brain/settings',{headers:{authorization:'Bearer catalog-only'}})).status,401);
 assert.equal((await fetch(base+'/api/brain/catalog/sync',{method:'POST',headers:{authorization:'Bearer wrong','content-type':'application/json'},body:'{}'})).status,401);
 assert.equal(editorialRequest({path:'/api/visibilidad/borradores/a/publicar',method:'POST'}),false);
 assert.equal(editorialRequest({path:'/api/calendar/tasks',method:'POST'}),false);
 assert.equal(editorialRequest({path:'/api/visibilidad/plan-semanal',method:'POST'}),true);
 assert.equal(JSON.parse(await storage.readFile(path.join(dir,'mi-voz.json'),'utf8')).rules,'central');
 const temp=path.join(dir,'mi-voz.json.test.tmp');await storage.writeFile(temp,JSON.stringify({rules:'edited'}));await storage.rename(temp,path.join(dir,'mi-voz.json'));
 assert.equal(requests.at(-1).body.value.rules,'edited');
 await enqueueFeedback(dir,{id:'stable',kind:'publication_state',post:{status:'published'}});fail=true;
 await assert.rejects(drainFeedback(dir));assert.equal((await fs.readdir(path.join(dir,'brain-outbox'))).length,1);
 assert.equal((await fetch(base+'/api/visibilidad',{headers:{cookie:'session=yes'}})).status,503);
 await assert.rejects(storage.readFile(path.join(dir,'mi-voz.json'),'utf8'));
 fail=false;await drainFeedback(dir);assert.equal((await fs.readdir(path.join(dir,'brain-outbox'))).length,0);
 await enqueueFeedback(dir,{id:'failed-correction',kind:'correction',before:'Antes',after:'Después'});
 await enqueueFeedback(dir,{id:'other-delivery',kind:'publication_state',post:{status:'published'}});
 failedEventId='failed-correction';await assert.rejects(drainFeedback(dir));
 const remaining=(await fs.readdir(path.join(dir,'brain-outbox'))).filter(name=>name.endsWith('.json'));
 assert.equal(remaining.length,1);assert.equal(JSON.parse(await fs.readFile(path.join(dir,'brain-outbox',remaining[0]),'utf8')).id,'failed-correction');
 assert.ok(requests.some(req=>req.body?.id==='other-delivery'),'A failed correction must not block other queued deliveries');
 failedEventId='';await drainFeedback(dir);assert.equal((await fs.readdir(path.join(dir,'brain-outbox'))).length,0);
 process.env.FLOW_BRAIN_MIGRATE_FROM_LOCAL='true';await fs.writeFile(path.join(dir,'mi-voz.json'),JSON.stringify({rules:'última edición local'}));await finishCutover(dir);
 assert.equal(requests.at(-1).body.value.rules,'última edición local');assert.equal(requests.at(-1).body.expectedVersion,1);
 assert.ok(JSON.parse(await fs.readFile(path.join(dir,'brain-cutover-v1.json'),'utf8')).completedAt);
 const count=requests.length;await finishCutover(dir);assert.equal(requests.length,count);

 process.env.FLOW_EXECUTOR_ONLY='false';process.env.FLOW_ROLE='brain';
 const blogReadCount=blogReads.length;assert.equal((await fetch(base+'/api/internal/brain/blog?slug=blocked',{method:'PUT',headers:{authorization:'Bearer test-token','content-type':'application/json'},body:'{}'})).status,403);assert.equal(blogReads.length,blogReadCount,'The brain never forwards a blog write');
 assert.equal((await fetch(base+'/api/publications/post',{method:'POST',headers:{authorization:'Bearer test-token','content-type':'application/json'},body:'{}'})).status,403);
 assert.equal((await fetch(base+'/api/newsletter/numeros/a/enviar',{method:'POST',headers:{authorization:'Bearer test-token'}})).status,403);
 assert.equal((await fetch(base+'/api/calendar/tasks',{method:'POST',headers:{authorization:'Bearer test-token'}})).status,403);
 assert.equal((await fetch(base+'/api/internal/brain/snapshot/.env',{headers:{authorization:'Bearer test-token'}})).status,404);
 // Real brain/events HTTP routing with a controlled SQL write adapter. This
 // proves ACK/no-inference behavior; it is not a PostgreSQL persistence test.
 const originalPool=pg.Pool,originalDatabase=process.env.DATABASE_URL;
 const savedEvents=[],inferences=[];let eventServer;
 pg.Pool=class {async query(sql,params){if(sql.startsWith('CREATE TABLE'))return {rows:[]};if(sql.startsWith('INSERT INTO flow_brain_events')){savedEvents.push(JSON.parse(params[2]));return {rows:[]};}throw Error('Unexpected SQL in boundary test');}async end(){}};
 process.env.DATABASE_URL='postgresql://controlled-adapter/feedback-test';
 try{
  const eventApp=express();eventApp.use(express.json());
  mountBrainBridge(eventApp,{dataDirectory:dir,requireAuth:(_req,_res,next)=>next(),registrarCorreccion:async input=>{inferences.push(input);return {ok:true,stored:true,status:'no_lessons',lessons:[],lessonCount:0};}});
  eventServer=eventApp.listen(0,'127.0.0.1');await new Promise(r=>eventServer.once('listening',r));
  const eventUrl=`http://127.0.0.1:${eventServer.address().port}/api/brain/events`;
  for(const body of [{id:'empty-original',kind:'correction',before:'',after:'Texto inicial',where:'newsletter',context:{note:'primera versión'}},{id:'empty-final',kind:'correction',before:'Texto previo',after:'',where:'artículo'}]){
   const response=await fetch(eventUrl,{method:'POST',headers:{authorization:'Bearer test-token','content-type':'application/json'},body:JSON.stringify(body)});assert.equal(response.status,200);const receipt=await response.json();assert.equal(receipt.stored,true);assert.equal(receipt.status,'no_lessons');
  }
  assert.equal(savedEvents.length,2);assert.equal(savedEvents[0].context.note,'primera versión');assert.equal(inferences.length,0);
  const complete={id:'complete',kind:'correction',before:'Antes válido',after:'Después válido',where:'editor',context:{channel:'linkedin'}};
  assert.equal((await fetch(eventUrl,{method:'POST',headers:{authorization:'Bearer test-token','content-type':'application/json'},body:JSON.stringify(complete)})).status,200);
  assert.equal(inferences.length,1);assert.deepEqual(inferences[0],{antes:complete.before,despues:complete.after,donde:complete.where,context:complete.context});
 }finally{if(eventServer)await new Promise(r=>eventServer.close(r));await closeBrainDatabase();pg.Pool=originalPool;if(originalDatabase===undefined)delete process.env.DATABASE_URL;else process.env.DATABASE_URL=originalDatabase;}
 console.log('PASS: authenticated storage delegation, durable/nonblocking feedback retry, empty correction evidence ACK without inference, executor-only external effects. Brain event routing uses a controlled SQL write adapter; no real PostgreSQL or model.');
}finally{await new Promise(r=>server.close(r));await new Promise(r=>brain.close(r));await fs.rm(dir,{recursive:true,force:true});}
