import fs from 'node:fs/promises';
import {recoverHistoricalCorrections,validateHistoricalCorrectionBundle} from '../brain/historical-corrections.mjs';
import {closeBrainDatabase} from '../brain/runtime.mjs';

// This command has no generation, feedback-event, publishing or email path.
globalThis.fetch=async()=>{throw Error('HTTP no permitido durante la recuperación histórica.');};
const args=process.argv.slice(2);
let file='',validateOnly=false;
try{
 for(let i=0;i<args.length;i++){
  if(args[i]==='--file'&&!file){file=args[++i]||'';continue;}
  if(args[i]==='--validate-only'&&!validateOnly){validateOnly=true;continue;}
  throw Object.assign(new Error('Uso: node scripts/recover-historical-corrections.mjs --file <lote.json> [--validate-only]'),{code:'INVALID_RECOVERY_EVIDENCE'});
 }
 if(!file)throw Object.assign(new Error('Falta --file con el lote JSON de evidencia.'),{code:'INVALID_RECOVERY_EVIDENCE'});
 const stat=await fs.stat(file);
 if(!stat.isFile()||stat.size>10000000)throw Object.assign(new Error('El lote debe ser un archivo JSON de hasta 10 MB.'),{code:'INVALID_RECOVERY_EVIDENCE'});
 let parsed;try{parsed=JSON.parse(await fs.readFile(file,'utf8'));}catch{throw Object.assign(new Error('No se pudo leer un lote JSON válido.'),{code:'INVALID_RECOVERY_EVIDENCE'});}
 const bundles=Array.isArray(parsed)?parsed:[parsed];
 const validated=bundles.map(validateHistoricalCorrectionBundle);
 let result;
 if(validateOnly)result={ok:true,validatedOnly:true,bundleCount:validated.length,records:validated.map(r=>({id:r.id,chainHash:r.context.chainHash,evidenceHash:r.recoveryEvidence.evidenceHash,sourceEditedAt:r.sourceEditedAt,eventCount:r.recoveryEvidence.events.length,beforeEventId:r.recoveryEvidence.beforeEventId,afterEventId:r.recoveryEvidence.afterEventId,status:'not_imported',originalGeneration:'NO_COMPROBADO',historicalRegistration:'NO_COMPROBADO',historicalLearning:'NO_COMPROBADO'}))};
 else result=await recoverHistoricalCorrections({dataDirectory:process.env.DATA_DIRECTORY,bundles});
 console.log(JSON.stringify(result));
}catch(error){
 const known=['INVALID_RECOVERY_EVIDENCE','RECOVERY_CONFLICT','RECOVERY_CAPACITY','RECOVERY_NOT_OWNER'].includes(error.code);
 console.error(JSON.stringify({ok:false,code:known?error.code:'RECOVERY_STORAGE_ERROR',error:known?error.message:'No se pudo confirmar la recuperación en el almacenamiento. No se imprime el contenido de la evidencia.'}));
 process.exitCode=1;
}finally{await closeBrainDatabase();}
