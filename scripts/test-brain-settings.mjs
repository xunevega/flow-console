import assert from 'node:assert/strict';
import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';
import {scanCatalog,redact} from './sync-mac-catalog.mjs';
import {mergeCatalog,cleanRules,DEFAULT_RULES} from '../brain/settings.mjs';
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'flow-catalog-test-'));
try{await fs.mkdir(path.join(dir,'Proyecto'));await fs.writeFile(path.join(dir,'Proyecto','README.md'),'# Proyecto\nDemostración documentada\nAPI_KEY=secret-value');await fs.writeFile(path.join(dir,'Proyecto','.env'),'SHOULD_NEVER_LEAVE_MAC');await fs.writeFile(path.join(dir,'Proyecto','source.js'),'PRIVATE_SOURCE');
 const payload=await scanCatalog([{path:dir}]);assert.equal(payload.projects.length,1);const p=payload.projects[0];assert.ok(p.summary.includes('Demostración documentada'));assert.ok(!JSON.stringify(payload).includes('secret-value'));assert.ok(!JSON.stringify(payload).includes('PRIVATE_SOURCE'));assert.ok(!JSON.stringify(payload).includes('SHOULD_NEVER_LEAVE_MAC'));
 assert.ok(!redact('sk-'+ 'a'.repeat(30)).includes('a'.repeat(30)));
 const current={projects:[{...p,editorialEnabled:false}],roots:[]};assert.equal(mergeCatalog(current,payload).projects[0].editorialEnabled,false);
 assert.equal(mergeCatalog(current,{projects:[],roots:[{path:dir,ok:false}]}).projects[0].missing,undefined);
 assert.equal(mergeCatalog(current,{projects:[],roots:[{path:dir,ok:true}]}).projects[0].missing,true);
 assert.throws(()=>mergeCatalog(current,{projects:[p,p],roots:[]}));assert.throws(()=>cleanRules({}));assert.deepEqual(cleanRules(DEFAULT_RULES),DEFAULT_RULES);
 console.log('PASS: documentación acotada, fuentes y credenciales excluidas, desactivación preservada, raíz inaccesible sin falsas bajas, versiones y reglas validadas.');
}finally{await fs.rm(dir,{recursive:true,force:true});}
