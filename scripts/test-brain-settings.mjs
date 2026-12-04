import assert from 'node:assert/strict';
import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';
import {scanCatalog,redact} from './sync-mac-catalog.mjs';
import {mergeCatalog,cleanRules,DEFAULT_RULES} from '../brain/settings.mjs';
import {readSettings,editorialSettingsContext,mountBrainSettings} from '../brain/settings.mjs';
import {DEFAULT_EDITORIAL_CONTROL} from '../brain/editorial-agent.mjs';
import {closeBrainDatabase} from '../brain/runtime.mjs';
import pg from 'pg';
import express from 'express';
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'flow-catalog-test-'));
try{await fs.mkdir(path.join(dir,'Proyecto'));await fs.writeFile(path.join(dir,'Proyecto','README.md'),'# Proyecto\nDemostración documentada\nAPI_KEY=secret-value');await fs.writeFile(path.join(dir,'Proyecto','.env'),'SHOULD_NEVER_LEAVE_MAC');await fs.writeFile(path.join(dir,'Proyecto','source.js'),'PRIVATE_SOURCE');
 const payload=await scanCatalog([{path:dir}]);assert.equal(payload.projects.length,1);const p=payload.projects[0];assert.ok(p.summary.includes('Demostración documentada'));assert.ok(!JSON.stringify(payload).includes('secret-value'));assert.ok(!JSON.stringify(payload).includes('PRIVATE_SOURCE'));assert.ok(!JSON.stringify(payload).includes('SHOULD_NEVER_LEAVE_MAC'));
 assert.ok(!redact('sk-'+ 'a'.repeat(30)).includes('a'.repeat(30)));
 const current={projects:[{...p,editorialEnabled:false}],roots:[]};assert.equal(mergeCatalog(current,payload).projects[0].editorialEnabled,false);
 assert.equal(mergeCatalog(current,{projects:[],roots:[{path:dir,ok:false}]}).projects[0].missing,undefined);
 assert.equal(mergeCatalog(current,{projects:[],roots:[{path:dir,ok:true}]}).projects[0].missing,true);
 assert.throws(()=>mergeCatalog(current,{projects:[p,p],roots:[]}));assert.throws(()=>cleanRules({}));assert.deepEqual(cleanRules(DEFAULT_RULES),DEFAULT_RULES);
 // Real HTTP handlers and the production storage adapter, with PostgreSQL SQL
 // controlled in memory. All model/external HTTP requests remain blocked.
 const originalPool=pg.Pool,originalFetch=globalThis.fetch,originalDatabase=process.env.DATABASE_URL;
 const documents=new Map(),statements=[];let writes=0,server;
 pg.Pool=class {
  async query(sql,params=[]){
   statements.push({sql,name:params[0]});
   if(sql.startsWith('CREATE TABLE'))return {rows:[]};
   if(sql.startsWith('SELECT value,version')){const found=documents.get(params[0]);return {rows:found?[structuredClone(found)]:[]};}
   if(sql.startsWith('UPDATE flow_brain_documents')){const found=documents.get(params[0]);if(!found||found.version!==params[2])return {rows:[]};const row={value:JSON.parse(params[1]),version:found.version+1};documents.set(params[0],row);writes++;return {rows:[{version:row.version}]};}
   if(sql.startsWith('INSERT INTO flow_brain_documents')){if(documents.has(params[0])&&sql.includes('DO NOTHING'))return {rows:[]};const row={value:JSON.parse(params[1]),version:(documents.get(params[0])?.version||0)+1};documents.set(params[0],row);writes++;return {rows:[{version:row.version}]};}
   throw Error('Unexpected SQL in settings test');
  }
  async end(){}
 };
 process.env.DATABASE_URL='postgresql://controlled-memory-fixture';
 try{
  const fresh=await readSettings();assert.equal(fresh.version,0);assert.deepEqual(fresh.value.editorialControl,DEFAULT_EDITORIAL_CONTROL);assert.equal(documents.size,0);assert.equal(writes,0,'Reading effective defaults must never initialize persistent settings');
  documents.set('brain-settings.json',{value:{rules:{...DEFAULT_RULES},updatedAt:'2026-12-01T10:00:00Z',preservedMetadata:{owner:'fixture',version:7}},version:7});
  const app=express();app.use(express.json());mountBrainSettings(app,{requireAuth:(_req,_res,next)=>next()});server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
  const origin=`http://127.0.0.1:${server.address().port}`;
  globalThis.fetch=(url,options)=>{if(!String(url).startsWith(origin+'/api/brain/'))throw Error('External/model HTTP blocked in settings test');return originalFetch(url,options);};
  const request=async(body)=>{const response=await fetch(origin+'/api/brain/settings',body===undefined?{}:{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(body)});return {status:response.status,body:await response.json()};};
  const legacy=await request();assert.equal(legacy.status,200);assert.equal(legacy.body.version,7);assert.deepEqual(legacy.body.editorialControlDefaults,DEFAULT_EDITORIAL_CONTROL);assert.deepEqual(legacy.body.value.editorialControl,DEFAULT_EDITORIAL_CONTROL);assert.equal(documents.get('brain-settings.json').value.editorialControl,undefined);assert.equal(writes,0);
  const control={...DEFAULT_EDITORIAL_CONTROL,objective:'reputation',attention:'strong',notes:'Criterio explícito controlado que se debe conservar.'};
  const saved=await request({rules:{...DEFAULT_RULES,linkedin:'Regla concreta del snapshot editorial.'},editorialControl:control,version:7});assert.equal(saved.status,200);assert.equal(saved.body.version,8);assert.deepEqual(saved.body.value.editorialControl,control);assert.deepEqual(saved.body.value.preservedMetadata,{owner:'fixture',version:7});
  const legacySave=await request({rules:{...DEFAULT_RULES,newsletter:'Edición del cliente anterior'},version:8});assert.equal(legacySave.status,200);assert.deepEqual(legacySave.body.value.editorialControl,control);assert.deepEqual(legacySave.body.value.preservedMetadata,{owner:'fixture',version:7});
  const beforeStale=structuredClone(documents.get('brain-settings.json')),beforeWrites=writes;
  assert.equal((await request({rules:DEFAULT_RULES,editorialControl:DEFAULT_EDITORIAL_CONTROL,version:7})).status,409);assert.deepEqual(documents.get('brain-settings.json'),beforeStale);assert.equal(writes,beforeWrites);
  const version=beforeStale.version;
  const outcomes=await Promise.all([request({rules:DEFAULT_RULES,editorialControl:{...control,notes:'Primera edición concurrente'},version}),request({rules:DEFAULT_RULES,editorialControl:{...control,notes:'Segunda edición concurrente'},version})]);
  assert.deepEqual(outcomes.map(x=>x.status).sort(),[200,409]);assert.equal(writes,beforeWrites+1);assert.deepEqual(documents.get('brain-settings.json').value.preservedMetadata,{owner:'fixture',version:7});
  const snapshot=await readSettings();snapshot.value.rules.linkedin='Regla congelada para esta petición.';
  const current=documents.get('brain-settings.json');current.value.rules.linkedin='Cambio posterior que no pertenece a esta petición.';
  const settingsReadsBefore=statements.filter(s=>s.sql.startsWith('SELECT')&&s.name==='brain-settings.json').length;
  const context=await editorialSettingsContext([{role:'user',content:'Comparación editorial controlada'}],{settingsSnapshot:snapshot});
  assert(context.includes('Regla congelada para esta petición.'));assert(!context.includes('Cambio posterior que no pertenece a esta petición.'));assert(!context.includes(snapshot.value.editorialControl.notes),'The control policy must be scoped by the editorial agent, never injected into every JSON/correction request');
  assert.equal(statements.filter(s=>s.sql.startsWith('SELECT')&&s.name==='brain-settings.json').length,settingsReadsBefore);
  const invalidBefore=structuredClone(documents.get('brain-settings.json'));
  assert.equal((await request({rules:DEFAULT_RULES,editorialControl:{...control,notes:'x'.repeat(3001)},version:invalidBefore.version})).status,400);assert.deepEqual(documents.get('brain-settings.json'),invalidBefore);
 }finally{if(server)await new Promise(resolve=>server.close(resolve));await closeBrainDatabase();pg.Pool=originalPool;globalThis.fetch=originalFetch;if(originalDatabase===undefined)delete process.env.DATABASE_URL;else process.env.DATABASE_URL=originalDatabase;}
 console.log('PASS: documentación acotada, privacidad y catálogo preservados; HTTP settings con defaults sin escritura, metadatos/control legado intactos, CAS y carrera409, snapshot exacto sin reread, política fuera del contexto global y límite de notas. PostgreSQL/HTTP externo/modelos simulados o bloqueados.');
}finally{await fs.rm(dir,{recursive:true,force:true});}
