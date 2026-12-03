import crypto from 'node:crypto';
import {AsyncLocalStorage} from 'node:async_hooks';
export const brainScope=new AsyncLocalStorage();
import path from 'node:path';
import pg from 'pg';

export const isBrain = () => process.env.FLOW_ROLE === 'brain';
export const isExecutor = () => process.env.FLOW_EXECUTOR_ONLY === 'true';
export const documents = new Set(['brain-knowledge.json','brain-settings.json','project-catalog.json','visibilidad.json','mi-voz.json','avisos-flow.json','distribucion.json','visibility-radar.json','newsletter-weekly.json','calendar-signals.json','rag-memory.json']);
export const operational = new Set(['instagram-posts.json','publication-targets.json','calendar-tasks.json','calendar-notes.json','newsletter.json','estadisticas-manual.json','estadisticas-meses.json','monthly-stats.json','campaign-urls.json']);
let pool, ready;
export async function database() {
  if (!process.env.DATABASE_URL) throw new Error('El cerebro requiere PostgreSQL.');
  pool ||= new pg.Pool({connectionString:process.env.DATABASE_URL,max:4,connectionTimeoutMillis:10000,ssl:process.env.DATABASE_URL.includes('.railway.internal')||/localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL)?false:{rejectUnauthorized:false}});
  ready ||= pool.query(`CREATE TABLE IF NOT EXISTS flow_brain_documents (name text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()); ALTER TABLE flow_brain_documents ADD COLUMN IF NOT EXISTS version bigint NOT NULL DEFAULT 1; CREATE TABLE IF NOT EXISTS flow_brain_events (id text PRIMARY KEY, kind text NOT NULL, value jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());`).catch(error=>{ready=null;throw error;});
  await ready;
  return pool;
}
export async function readVersionedDocument(name) {
  if (!documents.has(name)) throw new Error('Documento no permitido.');
  const r=await (await database()).query('SELECT value,version FROM flow_brain_documents WHERE name=$1',[name]);
  if (!r.rows.length) throw Object.assign(new Error('Documento aún no creado.'),{code:'ENOENT',status:404});
  return {value:r.rows[0].value,version:Number(r.rows[0].version)};
}
export async function readDocument(name){return (await readVersionedDocument(name)).value;}
export async function writeDocument(name,value,{onlyMissing=false,expectedVersion}={}) {
  if (!documents.has(name)) throw new Error('Documento no permitido.');
  if(expectedVersion!==undefined){
    const r=await (await database()).query('UPDATE flow_brain_documents SET value=$2::jsonb,version=version+1,updated_at=now() WHERE name=$1 AND version=$3 RETURNING version',[name,JSON.stringify(value),expectedVersion]);
    if(!r.rows.length)throw Object.assign(new Error('El documento cambió mientras lo editabas. Recarga antes de guardar.'),{status:409});
    return Number(r.rows[0].version);
  }
  const r=await (await database()).query(`INSERT INTO flow_brain_documents(name,value) VALUES($1,$2::jsonb) ON CONFLICT(name) ${onlyMissing?'DO NOTHING':'DO UPDATE SET value=excluded.value,version=flow_brain_documents.version+1,updated_at=now()'} RETURNING version`,[name,JSON.stringify(value)]);
  return r.rows.length?Number(r.rows[0].version):null;
}
export async function saveEvent(event) {
  if (!event?.kind || !event?.id) throw new Error('Evento sin identidad o tipo.');
  await (await database()).query('INSERT INTO flow_brain_events(id,kind,value) VALUES($1,$2,$3::jsonb) ON CONFLICT(id) DO NOTHING',[String(event.id).slice(0,200),String(event.kind).slice(0,100),JSON.stringify(event)]);
}
export async function recentEvents(limit=30) {return (await (await database()).query("SELECT value FROM flow_brain_events WHERE kind <> 'model_usage' ORDER BY created_at DESC LIMIT $1",[Math.min(100,limit)])).rows.map(r=>r.value);}
function failedCorrectionReceipt(value) {
  return value&&value.ok===false&&value.status==='failed'&&typeof value.stored==='boolean'
    &&(value.correctionId===null||typeof value.correctionId==='string')
    &&Array.isArray(value.lessons)&&Number.isInteger(value.lessonCount)&&value.lessonCount>=0
    &&value.lessonCount===value.lessons.length&&typeof value.retryable==='boolean';
}
export async function remote(pathname,{method='GET',body,toFlow=false}={}) {
  const base=(toFlow?process.env.FLOW_CONSOLE_URL:process.env.FLOW_BRAIN_URL)||'';
  if (!base || !process.env.FLOW_BRAIN_TOKEN) throw Object.assign(new Error('El cerebro no está conectado.'),{status:503});
  const r=await fetch(base.replace(/\/$/,'')+pathname,{method,headers:{authorization:'Bearer '+process.env.FLOW_BRAIN_TOKEN,'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(180000)});
  const value=await r.json();
  if(!r.ok)throw Object.assign(new Error(value.error||`Servicio no disponible (${r.status}).`),{status:r.status,...(r.status===404?{code:'ENOENT'}:{}),...(failedCorrectionReceipt(value)?{receipt:value,response:value}:{})});
  return value;
}
export const identity = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const fileName = file => path.basename(String(file));

export async function closeBrainDatabase(){if(pool)await pool.end();}
