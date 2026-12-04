import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {hnConversation,conversationIdentity} from '../conversation-identity.mjs';
import {montarAvisosFlow,buscarConversaciones,_interno} from '../avisos-flow.mjs';

assert.deepEqual(hnConversation({objectID:'101',story_id:99}),{conversationId:'hn-thread-99',conversationUrl:'https://news.ycombinator.com/item?id=99',sourceItemId:'101'});
assert.equal(hnConversation({objectID:'99',_tags:['story']}).conversationId,'hn-thread-99');
assert.equal(hnConversation({objectID:'101'}).conversationId,'hn-item-101','An unresolved comment never claims to identify a whole thread');
assert.notEqual(conversationIdentity({url:'https://news.ycombinator.com/item?id=101'}),conversationIdentity({url:'https://news.ycombinator.com/item?id=102'}));
assert.equal(conversationIdentity({conversationId:'hn-thread-99'}),conversationIdentity({conversationUrl:'https://news.ycombinator.com/item?utm_source=x&id=99'}));
assert.equal(conversationIdentity({url:'https://www.reddit.com/r/x/comments/abc/title/comment1/'}),conversationIdentity({url:'https://old.reddit.com/r/x/comments/abc/another/comment2/'}));

const directory=await fs.mkdtemp(path.join(os.tmpdir(),'flow-conversation-'));
const previousFetch=globalThis.fetch,keys=['FLOW_ROLE','FLOW_EXECUTOR_ONLY','FLOW_SIN_TEMPORIZADORES'],env=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
const original={id:'saved',clave:'conversacion:hn-301',tipo:'conversacion',conversationId:'hn-thread-300',conversationUrl:'https://news.ycombinator.com/item?id=300',url:'https://news.ycombinator.com/item?id=301',estado:'hecho',read:true,respuesta:'Mi respuesta corregida',feedback:{status:'learned',correctionId:'keep'}};
let modelCalls=0,ranked=[];
try {
  Object.assign(process.env,{FLOW_ROLE:'fixture',FLOW_EXECUTOR_ONLY:'false',FLOW_SIN_TEMPORIZADORES:'1'});
  await fs.writeFile(path.join(directory,'visibilidad.json'),JSON.stringify({fichas:[{id:'one',nombre:'Proyecto',buscar:'one,two'}]}));
  globalThis.fetch=async input=>{
    assert(String(input).startsWith('https://hn.algolia.com/'),'Only the intercepted search fixture is permitted');
    return Response.json({hits:[{objectID:'101',story_id:99,title:'Mismo tema',comment_text:'Primer contexto',_tags:['comment']},{objectID:'102',story_id:99,story_title:'Mismo tema',comment_text:'Segundo contexto',_tags:['comment']},{objectID:'200',title:'Mismo tema',_tags:['story']},{objectID:'302',story_id:300,story_title:'Representado'},{objectID:'402',story_id:400,story_title:'Borrado'}]});
  };
  montarAvisosFlow(express(),{dataDirectory:directory,requireAuth:(_req,_res,next)=>next(),openaiChat:async body=>{
    modelCalls++;
    if(body.messages[0].content.startsWith('Valoras')){ranked=JSON.parse(body.messages[1].content).conversaciones;return{text:JSON.stringify({valoraciones:[...ranked,...ranked].map(row=>({id:row.id,puntuacion:8,modo:'ayuda'}))})};}
    return{text:JSON.stringify({respuesta:'Propuesta controlada',respuesta_es:'Traducción controlada'})};
  }});
  const value={avisos:[structuredClone(original)],estado:{vistosConversaciones:[],borrados:['conversacion-hilo:hn-thread-400']}};
  assert.equal(await buscarConversaciones(value),2);assert.equal(ranked.length,2,'Rank only distinct, unseen, non-deleted threads');assert.equal(modelCalls,3,'One ranking and one draft per thread, even if the scorer repeats IDs');
  assert.deepEqual(value.avisos.find(n=>n.id==='saved'),original,'Do not overwrite a saved correction/state/receipt');
  const created=value.avisos.find(n=>n.conversationId==='hn-thread-99');assert.equal(created.url,'https://news.ycombinator.com/item?id=101');assert.equal(created.conversationUrl,'https://news.ycombinator.com/item?id=99');
  assert.equal(await buscarConversaciones(value),0);assert.equal(modelCalls,3,'A second refresh does not spend on the same thread');
  assert.equal(_interno.poner(value,{clave:'different-key',tipo:'conversacion',...hnConversation({objectID:'103',story_id:99}),respuesta:'Do not replace'}),false,'The persistence boundary also rejects a duplicate thread');
  console.log('PASS: thread identity, separate same-title discussions, deduplication before models, repeated scorer IDs, preserved corrections, deleted-thread suppression and refresh without re-generation. Fixture transports only.');
} finally {
  globalThis.fetch=previousFetch;for(const [k,v]of Object.entries(env))if(v===undefined)delete process.env[k];else process.env[k]=v;
  await fs.rm(directory,{recursive:true,force:true});
}
