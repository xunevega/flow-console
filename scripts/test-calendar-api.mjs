import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {fileURLToPath} from 'node:url';
const repo=fileURLToPath(new URL('../',import.meta.url));const dir=await fs.mkdtemp(path.join(os.tmpdir(),'flow-calendar-api-'));
const linked=(id,post)=>({id,title:'Tarea existente',project:'Tarea',time:'10:00',dueDate:'2099-12-05',publicationPostId:post,status:'pending',createdAt:'2026-12-02T00:00:00Z'});
await fs.writeFile(path.join(dir,'calendar-tasks.json'),JSON.stringify({tasks:[linked('finished-task','finished'),linked('scheduled-task','scheduled')]}));
await fs.writeFile(path.join(dir,'instagram-posts.json'),JSON.stringify({posts:[{id:'finished',caption:'Ya publicado',action:'schedule',status:'published',publishedAt:'2026-12-01T10:00:00Z'},{id:'scheduled',caption:'Programado',action:'schedule',status:'scheduled',scheduledAt:'2099-12-05T09:00:00Z'}]}));
const child=spawn('node',['server.mjs'],{cwd:repo,env:{...process.env,PORT:'14406',NODE_ENV:'production',DATA_DIRECTORY:dir,CONSOLE_PASSWORD:'calendar-test',SESSION_SECRET:'calendar-test-secret',FLOW_ROLE:'test',FLOW_EXECUTOR_ONLY:'false',FLOW_BRAIN_MIGRATE_FROM_LOCAL:'false',FLOW_SIN_TEMPORIZADORES:'1',N8N_URL:'',N8N_API_KEY:'',OPENAI_API_KEY:'',DATABASE_URL:'',EDITORIAL_BRAIN_URL:'',BREVO_API_KEY:''},stdio:['ignore','pipe','pipe']});let logs='';child.stdout.on('data',b=>logs+=b);child.stderr.on('data',b=>logs+=b);
const base='http://127.0.0.1:14406';
try{
 for(let i=0;i<60;i++){try{if((await fetch(base+'/health')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));if(i===59)throw Error(logs);}
 const login=await fetch(base+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:'calendar-test'})});const headers={cookie:login.headers.getSetCookie().map(s=>s.split(';')[0]).join('; '),'content-type':'application/json'};
 const call=async(p,method,body)=>{const r=await fetch(base+p,{method,headers,body:JSON.stringify(body)});return {status:r.status,...await r.json()};};
 const created=await call('/api/calendar/tasks','POST',{title:'Bloque de trabajo',project:'Tarea',dueDate:'2099-12-05',time:'10:30',durationMinutes:90,repeat:'none'});assert.equal(created.status,201);assert.equal(created.task.durationMinutes,90);assert.equal(created.posts.length,0);
 const moved=await call('/api/calendar/tasks/'+created.task.id,'PATCH',{dueDate:'2099-12-06',time:'14:30',durationMinutes:120});assert.equal(moved.task.time,'14:30');assert.equal(moved.task.durationMinutes,120);
 await call('/api/calendar/tasks/finished-task','PATCH',{time:'11:00',durationMinutes:90});await call('/api/calendar/tasks/scheduled-task','PATCH',{time:'11:00',durationMinutes:90});
 const posts=JSON.parse(await fs.readFile(path.join(dir,'instagram-posts.json'))).posts;assert.equal(posts.find(p=>p.id==='finished').status,'published');assert.equal(posts.find(p=>p.id==='finished').scheduledAt,undefined);assert.equal(posts.find(p=>p.id==='scheduled').scheduledAt,'2099-12-05T10:00:00.000Z');
 const invalid=await call('/api/calendar/tasks/scheduled-task','PATCH',{dueDate:'2026-03-29',time:'02:30'});assert.equal(invalid.status,400);
 const tasks=JSON.parse(await fs.readFile(path.join(dir,'calendar-tasks.json'))).tasks;assert.equal(tasks.find(t=>t.id==='scheduled-task').dueDate,'2099-12-05');assert.equal(tasks.find(t=>t.id===created.task.id).durationMinutes,120);
 console.log('PASS: duration persists, day/time edits persist, Madrid scheduling, completed publication cannot be rescheduled, invalid DST hour leaves data intact. No external publications.');
}finally{child.kill('SIGTERM');await new Promise(r=>child.once('exit',r));await fs.rm(dir,{recursive:true,force:true});}
