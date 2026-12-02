import assert from 'node:assert/strict';
import {boundedMessages,compactContext} from '../brain/context.mjs';
const rows=Array.from({length:100},(_,i)=>({id:i,caption:'Texto útil '.repeat(1000),imageData:'secret-binary',imageUrl:'data:image/png;base64,'+'A'.repeat(100000)}));
const result=boundedMessages([{role:'system',content:'Propón acciones con evidencia.'},{role:'user',content:JSON.stringify({posts:rows,esquema:{acciones:[{titulo:'',porque:''}]}})}]);
assert.ok(result.reduce((n,m)=>n+m.content.length,0)<121000);assert.ok(!result[1].content.includes('secret-binary'));assert.ok(!result[1].content.includes('data:image/'));const material=JSON.parse(result[1].content);assert.equal(material.coverage.partial,true);assert.ok(material.data.esquema.acciones);
const original='Un artículo completo. '.repeat(700);const preserved=boundedMessages([{role:'user',content:JSON.stringify({cuerpo:original})}]);assert.equal(JSON.parse(preserved[0].content).data.cuerpo,original);
assert.equal(compactContext({nota:'normal'}).coverage.partial,false);
console.log('PASS: large histories and embedded media excluded from model context; valid JSON, explicit partial coverage and complete normal article retained.');
