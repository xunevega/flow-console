import assert from 'node:assert/strict';
import pg from 'pg';
import {createSemanticSearch} from '../brain/semantic.mjs';
if(!process.env.BRAIN_TEST_DATABASE_URL)throw Error('Indica una cuenta PostgreSQL que pueda crear una base temporal');
const base=new pg.Client({connectionString:process.env.BRAIN_TEST_DATABASE_URL,ssl:{rejectUnauthorized:false}});await base.connect();const name='flow_vectors_test_'+Date.now();await base.query('CREATE DATABASE "'+name+'"');const url=new URL(process.env.BRAIN_TEST_DATABASE_URL);url.pathname='/'+name;const pool=new pg.Pool({connectionString:url.href,ssl:{rejectUnauthorized:false}});let calls=0;
try{const tools=createSemanticSearch({db:async()=>pool,apiKey:()=> 'fake-key',fetchImpl:async(url,options)=>{calls++;const body=JSON.parse(options.body);return {ok:true,json:async()=>({data:body.input.map((text,index)=>({index,embedding:Array.from({length:1024},(_,i)=>i===0?1:0)}))})};}});
 const items=[{id:'one',title:'Fotografía astronómica',text:'Objetivos para estrellas'}];assert.equal((await tools.index(items)).indexed,1);assert.equal((await tools.index(items)).indexed,0);assert.equal(calls,1);
 assert.equal((await tools.search('capturar galaxias',items))[0].id,'one');assert.equal((await tools.search('capturar galaxias',[])).length,0);
 const changed=[{...items[0],text:'Texto actualizado'}];assert.equal((await tools.search('capturar galaxias',changed)).length,0);await tools.index(changed);assert.equal((await tools.search('capturar galaxias',changed)).length,1);
 console.log('PASS: PostgreSQL pgvector real, embeddings simulados, índice incremental, búsqueda vectorial, ausencia de registros excluidos y rechazo de vectores antiguos.');
}finally{await pool.end();await base.query('DROP DATABASE "'+name+'" WITH (FORCE)');await base.end();}
