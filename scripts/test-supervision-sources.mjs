// Source projection fixtures only. No listener, provider, model or actuator.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {mountSupervision,supervisionHash} from '../supervision.mjs';

const directory=await fs.mkdtemp(path.join(os.tmpdir(),'flow-audit-sources-'));
const routes=new Map(),app={get(route,handler){routes.set(route,handler);},post(){}},calls=[];let now=Date.parse('2026-12-04T10:00:00Z'),mode='live';
const workflow={id:'fixture-workflow',name:'Controlled observation',active:true,nodes:[{id:'one',name:'Relay',type:'n8n-nodes-base.httpRequest',parameters:{method:'POST',sendBody:true,contentType:'json',specifyBody:'json',jsonBody:'private body not exported',authentication:'PRIVATE_TOKEN'}}],connections:{Webhook:{main:[[{node:'Relay',type:'main'}]]}},credentials:{token:'PRIVATE_TOKEN'}};
const flow=mountSupervision(app,{dataDirectory:directory,role:'flow',clock:()=>now,registerIncident:async()=>{},readN8n:async pathname=>{
  calls.push(pathname);assert.match(pathname,/^\/(workflows|executions)\?/);assert(!pathname.includes('/run'));
  if(mode==='error')throw Error('controlled GET unavailable');
  const u=new URL(pathname,'https://fixture.invalid');if(mode==='endless')return{data:[{...workflow,id:'page-'+(u.searchParams.get('cursor')||'0')}],nextCursor:String(Number(u.searchParams.get('cursor')||0)+1)};
  if(u.pathname==='/executions')return{data:[{id:'execution-one',workflowId:workflow.id,status:'success',startedAt:'2026-12-04T09:00:00Z',data:{secret:'PRIVATE_TOKEN'}}]};
  return u.searchParams.has('cursor')?{data:[{...workflow,id:'fixture-second'}]}:{data:[workflow],nextCursor:'second-page'};
}});
let voice={version:7,value:{ejemplos:[],reglas:'',correcciones:[],lecciones:[]}},radar={signals:[],opportunities:[],sourceStatus:[],coverage:{}},generation={items:[],complete:true,metadata:{installedAt:'2026-12-04T08:00:00Z'}};
const brain=mountSupervision(app,{dataDirectory:directory,role:'brain',clock:()=>now,registerIncident:async()=>{},readDocumentVersion:async name=>{assert(['mi-voz.json','visibility-radar.json'].includes(name));return name==='mi-voz.json'?voice:{value:radar,version:3};},readGenerationEvidence:async()=>generation});
try{
 await flow.section('summary');
 const live=await flow.section('n8n-workflows');assert.equal(live.items.length,2);assert.equal(live.complete,true);assert.equal(live.metadata.sourceMode,'live');assert.equal(live.metadata.providerPagination.pages,2);assert.equal(calls.length,2);assert(!JSON.stringify(live).includes('PRIVATE_TOKEN'));assert(!JSON.stringify(live).includes('private body not exported'));assert(live.items[0].nodes[0].http.jsonBodyHash);
 await flow.section('n8n-workflows');assert.equal(calls.length,2,'Pagination reads a stable short-lived observation instead of calling the provider again');
 const executions=await flow.section('n8n-executions');assert.equal(executions.items[0].status,'success');assert(!JSON.stringify(executions).includes('PRIVATE_TOKEN'));
 await fs.writeFile(path.join(directory,'notices.json'),JSON.stringify({__noticeCache:{lastSync:'2026-12-03T08:00:00Z',currentWorkflows:[{id:'old',active:true}],items:{notice:{id:'notice',executionId:'old-execution',workflowId:'old',status:'success',startedAt:'2026-12-03T08:00:00Z'}}}}));
 mode='error';now+=30001;const cached=await flow.section('n8n-workflows');assert.equal(cached.complete,false);assert.equal(cached.metadata.sourceMode,'cache');assert.equal(cached.metadata.sourceObservedAt,'2026-12-03T08:00:00Z');assert.equal(cached.items[0].definitionComplete,false);assert.match(cached.reason,/histórica/);
 mode='endless';now+=30001;const bounded=await flow.section('n8n-workflows');assert.equal(bounded.metadata.providerPagination.pages,4);assert.equal(bounded.metadata.providerPagination.hasMore,true);assert.equal(bounded.complete,false);
 const empty=await brain.section('corrections');assert.equal(empty.metadata.documentVersion,7);assert.equal(empty.metadata.schemaValid,true);assert.equal(empty.metadata.counts.corrections,0);
 voice={version:8,value:{ejemplos:[],lecciones:[]}};const invalid=await brain.section('corrections');assert.equal(invalid.unavailable,true);assert.equal(invalid.metadata.schemaValid,false);assert.equal(invalid.metadata.counts.corrections,null);
 voice={version:9,value:{ejemplos:[],lecciones:[{id:'lesson',texto:'Una regla',activa:true,correctionId:'correction',before:'original',after:'corregido'}],correcciones:[{id:'correction',before:'original',after:'corregido',status:'learned',lessonIds:['lesson']}]}};
 const corrections=await brain.section('corrections'),lessons=await brain.section('lessons');assert(corrections.items[0].beforeHash);assert.notEqual(corrections.items[0].beforeHash,corrections.items[0].afterHash);assert.equal(corrections.items[0].before,undefined);assert.equal(lessons.items[0].text,'Una regla');assert.equal(lessons.metadata.documentVersion,9);
 const recoveredEvidence={schemaVersion:1,kind:'observed-editor-edit',events:[{line:7,sha256:'fixture-only',raw:'{"id":1}'}],evidenceHash:'fixture-only'};
 voice={version:10,value:{ejemplos:[],lecciones:[],correcciones:[{id:'recovered-fixture',source:'historical-recovery',status:'recovered',before:'Texto anterior',after:'Texto corregido',sourceEditedAt:'2026-12-03T08:00:00Z',importedAt:'2026-12-04T08:00:00Z',analysisStatus:'not_performed',originalGeneration:'NO_COMPROBADO',recoveryEvidence:recoveredEvidence,lessonIds:[],lessons:[],privateTransportToken:'PRIVATE_TOKEN'}]}};
 const recoveredView=(await brain.section('corrections')).items[0];assert.deepEqual(recoveredView.recoveryEvidence,recoveredEvidence);assert.equal(recoveredView.status,'recovered');assert.equal(recoveredView.analysisStatus,'not_performed');assert.equal(recoveredView.originalGeneration,'NO_COMPROBADO');assert.equal(recoveredView.sourceEditedAt,'2026-12-03T08:00:00Z');assert.equal(recoveredView.importedAt,'2026-12-04T08:00:00Z');assert.equal(recoveredView.before,undefined);assert(!JSON.stringify(recoveredView).includes('PRIVATE_TOKEN'));
 radar={lastStartedAt:'2026-12-04T08:00:00Z',lastCompletedAt:'2026-12-04T08:01:00Z',coverage:{partial:true,consultedSources:1,failedSources:1},sourceStatus:[{sourceId:'rss',status:'error',error:'controlled missing',consultadoEn:'2026-12-04T08:00:00Z',url:'https://fixture.invalid/feed?token=PRIVATE_TOKEN'}],settings:{sources:[{id:'rss',enabled:true,url:'https://fixture.invalid/feed'}]},signals:[{id:'signal-one',sourceId:'rss',assessedAt:'2026-12-03T08:00:00Z',excluded:false}],opportunities:[{id:'opportunity-one',sourceIds:['signal-one'],status:'pending'}]};
 const radarView=await brain.section('radar');assert.equal(radarView.complete,true);assert.equal(radarView.items[0].lastCompletedAt,radar.lastCompletedAt);assert.equal(radarView.items[0].signals[0].id,'signal-one');assert.deepEqual(radarView.items[0].opportunities[0].sourceIds,['signal-one']);assert(!JSON.stringify(radarView).includes('PRIVATE_TOKEN'));
 await fs.mkdir(path.join(directory,'audit-statistics'));const report={schemaVersion:1,observedAt:'2026-12-04T08:00:00Z',period:{year:2026,month:12},statistics:{periodo:{year:2026,month:12},publicaciones:0,contenido:[]},provenance:{kind:'existing_statistics_read'}};const checksum=supervisionHash(report);await fs.writeFile(path.join(directory,'audit-statistics/latest.json'),JSON.stringify({...report,checksum,snapshotId:'statistics:'+checksum}));
 const beforeCalls=calls.length,metrics=await flow.section('metrics');assert.deepEqual(metrics.items[0].statistics,report.statistics);assert.equal(metrics.metadata.sourceMode,'saved-observation');assert.equal(calls.length,beforeCalls,'Metrics snapshot cannot trigger a provider read');
 assert.deepEqual((await brain.section('generation-evidence')).items,[]);
 const oldToken=process.env.AUDIT_READ_TOKEN;process.env.AUDIT_READ_TOKEN='local-read-only-fixture-token-'.padEnd(48,'x');
 try{
  generation={...generation,items:[{id:'one',requestJson:'x'.repeat(260000)},{id:'two',requestJson:'y'.repeat(260000)}]};
  const page=async cursor=>{let output,httpStatus=200;const res={set(){},status(value){httpStatus=value;return this;},json(value){output=value;}};await routes.get('/api/internal/audit/snapshot')({headers:{authorization:'Bearer '+process.env.AUDIT_READ_TOKEN},query:{section:'generation-evidence',limit:'200',cursor}},res);return{output,httpStatus};};
  const first=await page('0'),second=await page(first.output.coverage.nextCursor);assert.equal(first.httpStatus,200);assert.equal(first.output.items.length,1);assert.equal(first.output.items[0].requestJson.length,260000);assert.equal(first.output.coverage.nextCursor,'1');assert.equal(second.output.items[0].id,'two');assert.equal(second.output.coverage.nextCursor,null);assert.equal(first.output.snapshotId,second.output.snapshotId,'Byte pagination must preserve the identity of the complete retained source');
 }finally{if(oldToken===undefined)delete process.env.AUDIT_READ_TOKEN;else process.env.AUDIT_READ_TOKEN=oldToken;}
 console.log('PASS: audit source projections preserve schema/version/IDs, distinguish empty and invalid, sanitize credentials, bound GET pages and label stale cache; metrics only reads saved observations. Zero network/model/actuator calls.');
}finally{await fs.rm(directory,{recursive:true,force:true});}
