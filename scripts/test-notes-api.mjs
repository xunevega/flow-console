import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {fileURLToPath} from 'node:url';
const repo=fileURLToPath(new URL('../',import.meta.url));const dir=await fs.mkdtemp(path.join(os.tmpdir(),'flow-calendar-api-'));
const child=spawn('node',['server.mjs'],{cwd:repo,env:{...process.env,PORT:'14406',NODE_ENV:'production',DATA_DIRECTORY:dir,CONSOLE_PASSWORD:'calendar-test',SESSION_SECRET:'calendar-test-secret',FLOW_ROLE:'test',FLOW_EXECUTOR_ONLY:'false',FLOW_BRAIN_MIGRATE_FROM_LOCAL:'false',FLOW_SIN_TEMPORIZADORES:'1',N8N_URL:'',N8N_API_KEY:'',OPENAI_API_KEY:'',DATABASE_URL:'',EDITORIAL_BRAIN_URL:'',BREVO_API_KEY:''},stdio:['ignore','pipe','pipe']});let logs='';child.stdout.on('data',b=>logs+=b);child.stderr.on('data',b=>logs+=b);
const base='http://127.0.0.1:14406';
try{
 for(let i=0;i<60;i++){try{if((await fetch(base+'/health')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));if(i===59)throw Error(logs);}
 const login=await fetch(base+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:'calendar-test'})});const headers={cookie:login.headers.getSetCookie().map(s=>s.split(';')[0]).join('; '),'content-type':'application/json'};
 const call=async(p,method,body)=>{const r=await fetch(base+p,{method,headers,body:JSON.stringify(body)});return {status:r.status,...await r.json()};};
 const note=await call('/api/calendar/notes','POST',{title:'Ideas para LinkedIn',body:'# Idea\n\n- [ ] Preparar una demostración',notebook:'Publicaciones',tags:['ideas','ideas',' linkedin '],pinned:true});
 assert.equal(note.status,201);assert.deepEqual(note.note.tags,['ideas','linkedin']);assert.equal(note.note.notebook,'Publicaciones');
 const id=note.note.id;
 const long='Un texto largo. '.repeat(1000);
 const edited=await call('/api/calendar/notes/'+id,'PATCH',{body:long});assert.equal(edited.note.body,long);assert.equal(edited.note.title,'Ideas para LinkedIn');assert.equal(edited.note.pinned,true);
 const removed=await call('/api/calendar/notes/'+id,'PATCH',{deleted:true});assert.ok(removed.note.deletedAt);assert.equal(removed.note.body,long);
 const deleted=await call('/api/calendar/notes/'+id,'DELETE');assert.equal(deleted.notes.length,1);assert.ok(deleted.notes[0].deletedAt);
 const restored=await call('/api/calendar/notes/'+id,'PATCH',{deleted:false});assert.equal(restored.note.deletedAt,null);
 const guarded=await call('/api/calendar/notes/'+id+'?permanent=true','DELETE');assert.equal(guarded.status,409);
 await call('/api/calendar/notes/'+id,'DELETE');
 const purged=await call('/api/calendar/notes/'+id+'?permanent=true','DELETE');assert.equal(purged.status,200);assert.equal(purged.notes.length,0);
 const missing=await call('/api/calendar/notes/'+id,'PATCH',{deleted:false});assert.equal(missing.status,404);
 const old={id:'legacy',body:'Una nota antigua',images:[],createdAt:'2026-01-01T10:00:00Z'};
 const many=Array.from({length:205},(_,i)=>({...old,id:'legacy-'+i}));await fs.writeFile(path.join(dir,'calendar-notes.json'),JSON.stringify({notes:[old,...many]}));
 const all=await call('/api/calendar/notes','GET');assert.equal(all.notes.length,206);
 const legacy=await call('/api/calendar/notes/legacy','PATCH',{notebook:'Archivo',tags:['antigua']});assert.equal(legacy.note.body,old.body);assert.equal(legacy.note.createdAt,old.createdAt);assert.equal(legacy.notes.length,206);
 const added=await call('/api/calendar/notes','POST',{title:'Solo un título'});assert.equal(added.notes.length,207);
 console.log('PASS: metadata, long Markdown, reversible trash, legacy compatibility, no hidden or truncated notes. No external actions.');
}finally{child.kill('SIGTERM');await new Promise(r=>child.once('exit',r));await fs.rm(dir,{recursive:true,force:true});}
