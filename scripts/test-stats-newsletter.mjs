import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {estadisticasNewsletter} from '../stats-newsletter.mjs';
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'flow-newsletter-stats-'));
const originalFetch=globalThis.fetch,RealDate=Date,previousKey=process.env.BREVO_API_KEY;
let now=Date.parse('2026-03-15T10:00:00Z');globalThis.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}};
const calls=[];let count=25,listMissing=false,listFail=false,campaignCount=51;
globalThis.fetch=async(input,options={})=>{
 const u=new URL(String(input));assert.equal(u.origin,'https://api.brevo.com','All other network is blocked');assert.equal(options.method,'GET','Analytics must never POST/PUT to Brevo');assert.equal(options.body,undefined);calls.push(u.pathname);
 if(u.pathname==='/v3/contacts/lists')return new Response(JSON.stringify({lists:listMissing?[]:[{id:42,name:'Newsletter Æternal Flow'}]}));
 if(u.pathname==='/v3/contacts/lists/42')return new Response(JSON.stringify(listFail?{message:'Denied'}:{uniqueSubscribers:count}),{status:listFail?403:200});
 if(u.pathname==='/v3/emailCampaigns')return new Response(JSON.stringify({count:campaignCount,campaigns:[
  {id:10,subject:'Correo identificado por id local',sentDate:'2026-03-01T23:30:00Z',statistics:{globalStats:{delivered:100,uniqueViews:40,uniqueClicks:0,unsubscriptions:0}}},
  {id:12,subject:'Correo identificado por lista',sentDate:'2026-03-14T11:00:00Z',recipients:{lists:[42]},statistics:{globalStats:{delivered:50}}},
  {id:13,subject:'Otro público',sentDate:'2026-03-14T11:00:00Z',recipients:{lists:[99]},statistics:{globalStats:{delivered:999,uniqueViews:999}}},
  {id:14,subject:'Fuera del periodo',sentDate:'2026-02-14T11:00:00Z',recipients:{lists:[42]},statistics:{globalStats:{delivered:999}}},
 ]}));
 throw Error('Unexpected request: '+u.pathname);
};
const file=path.join(dir,'newsletter.json');const local={listaId:42,pendientes:{a:{fecha:'2026-03-14'},b:{fecha:'2026-03-15'}},numeros:[{id:'one',campanaId:10,estado:'enviado'}]};await fs.writeFile(file,JSON.stringify(local));const original=await fs.readFile(file,'utf8');
const get=()=>estadisticasNewsletter({dataDirectory:dir,desde:'2026-03-01',hasta:'2026-03-15'});
try{
 process.env.BREVO_API_KEY='';const disconnected=await get();assert.equal(disconnected.estado,'sin_conectar');assert.equal(disconnected.consultadoEn,null);assert.equal(disconnected.pendientes,2);assert.equal(disconnected.suscriptores,null);assert.equal(calls.length,0);assert.equal(disconnected.crecimientoNeto,null);await assert.rejects(fs.access(path.join(dir,'newsletter-stats.json')));
 process.env.BREVO_API_KEY='fixture';const first=await get();assert.equal(first.suscriptores,25);assert.equal(first.envios.length,2);assert.equal(first.envios[0].clics,0);assert.equal(first.envios[1].abiertos,null);assert.equal(first.totales.entregados,150);assert.equal(first.totales.abiertos,null);assert.equal(first.coverage.parcial,true);assert.equal(first.historial.length,1);assert.equal(first.crecimientoNeto,null);assert.equal(first.origenAltas.estado,'unavailable');
 count=27;const repeated=await get();assert.equal(repeated.historial.length,1);assert.equal(repeated.historial[0].suscriptores,27);assert.equal(repeated.crecimientoNeto,null);
 now=RealDate.parse('2026-03-16T10:00:00Z');count=31;const second=await get();assert.equal(second.historial.length,2);assert.equal(second.crecimientoNeto,4);assert.deepEqual(second.historial.map(p=>p.fecha),['2026-03-15','2026-03-16']);
 listFail=true;const denied=await get();assert.equal(denied.suscriptores,null);assert.equal(denied.estado,'parcial');assert.equal(denied.historial.length,2,'No fake snapshot on failed count');listFail=false;
 delete local.listaId;await fs.writeFile(file,JSON.stringify(local));listMissing=true;const noList=await get();assert.equal(noList.suscriptores,null);assert.equal(noList.envios.length,1,'Local campaign id is still a valid identity');assert.equal(noList.historial.length,0);assert.equal(noList.crecimientoNeto,null);
 assert.equal(calls.some(p=>/folders|sendNow|smtp/.test(p)),false);
 assert.equal(await fs.readFile(file,'utf8'),JSON.stringify(local),'Read-only statistics never mutate newsletter configuration');
 await fs.writeFile(file,original);listMissing=false;campaignCount=4;const complete=await get();assert.equal(complete.coverage.parcial,false,'A campaign known to belong to another list is safely excluded');assert.equal(complete.estado,'ok');
 console.log('PASS: newsletter statistics only GET existing Brevo resources, preserve null/zero, filter dates and identities, and store only observed daily snapshots.');
}finally{globalThis.fetch=originalFetch;globalThis.Date=RealDate;if(previousKey===undefined)delete process.env.BREVO_API_KEY;else process.env.BREVO_API_KEY=previousKey;await fs.rm(dir,{recursive:true,force:true});}
