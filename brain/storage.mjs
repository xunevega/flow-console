// El código editorial reutilizado ve documentos; PostgreSQL es su única memoria en producción.
import native from 'node:fs/promises';
import {isBrain,isExecutor,documents,operational,readVersionedDocument,writeDocument,remote,fileName,brainScope} from './runtime.mjs';
const pending=new Map();
const docKey=file=>{const n=fileName(file);return documents.has(n)?n:[...documents].find(k=>n.startsWith(k+'.')&&n.endsWith('.tmp'));};
const get=async name=>{const result=isBrain()?await readVersionedDocument(name):await remote('/api/brain/documents/'+name);const scope=brainScope.getStore();if(scope&&!scope.has(name))scope.set(name,result.version);return result.value;};
const put=async(name,value)=>{const expectedVersion=brainScope.getStore()?.get(name);const result=isBrain()?await writeDocument(name,value,{expectedVersion}):await remote('/api/brain/documents/'+name,{method:'PUT',body:{value,expectedVersion}});brainScope.getStore()?.set(name,typeof result==='number'?result:result.version);return result;};
export default {
 ...native,
 async readFile(file,...args){
  const n=fileName(file);
  if((isBrain()||isExecutor())&&documents.has(n))return JSON.stringify(await get(n));
  if(isBrain()&&operational.has(n))return JSON.stringify((await remote('/api/internal/brain/snapshot/'+n,{toFlow:true})).value);
  return native.readFile(file,...args);
 },
 async writeFile(file,value,...args){
  const n=docKey(file);
  if((isBrain()||isExecutor())&&n){const parsed=JSON.parse(String(value));if(fileName(file)!==n){pending.set(String(file),parsed);return;}await put(n,parsed);return;}
  if(isBrain()&&operational.has(fileName(file)))throw new Error('El cerebro no modifica el estado operativo de Flow.');
  return native.writeFile(file,value,...args);
 },
 async rename(from,to){
  if((isBrain()||isExecutor())&&documents.has(fileName(to))){
   if(!pending.has(String(from)))throw new Error('Escritura editorial incompleta.');
   const value=pending.get(String(from));pending.delete(String(from));await put(fileName(to),value);return;
  }
  return native.rename(from,to);
 }
};
