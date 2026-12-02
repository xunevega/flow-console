import fs from 'node:fs/promises';
import path from 'node:path';
import {documents,isExecutor,remote,identity} from './runtime.mjs';
const canonical=value=>value&&typeof value==='object'?Array.isArray(value)?value.map(canonical):Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
// Railway detiene la instancia anterior antes de montar su volumen en la nueva.
// Esta última copia incorpora ediciones posteriores al respaldo previo al despliegue.
export async function finishCutover(directory){
 if(!isExecutor()||process.env.FLOW_BRAIN_MIGRATE_FROM_LOCAL!=='true')return;
 const marker=path.join(directory,'brain-cutover-v1.json');
 try{await fs.access(marker);return;}catch(e){if(e.code!=='ENOENT')throw e;}
 const copied=[];
 for(const name of documents){
  let value;try{value=JSON.parse(await fs.readFile(path.join(directory,name),'utf8'));}catch(e){if(e.code==='ENOENT')continue;throw e;}
  const central=await remote('/api/brain/documents/'+name);
  if(identity(canonical(value))===identity(canonical(central.value)))continue;
  if(central.version!==1)throw new Error('Migración detenida para conservar cambios centrales: '+name);
  await remote('/api/brain/documents/'+name,{method:'PUT',body:{value,expectedVersion:central.version}});copied.push(name);
 }
 await fs.mkdir(directory,{recursive:true});await fs.writeFile(marker,JSON.stringify({completedAt:new Date().toISOString(),copied}),{mode:0o600});
}
