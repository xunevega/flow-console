import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createStatisticsSnapshotStore,statisticsSnapshotHash,validStatisticsSnapshot} from '../stats-audit-snapshot.mjs';

const root=await fs.mkdtemp(path.join(os.tmpdir(),'flow-statistics-evidence-'));
const originalFetch=globalThis.fetch;let calls=0;
globalThis.fetch=async()=>{calls++;throw new Error('Snapshot must never query a provider');};
const report={periodo:{year:2026,month:12,desde:'2026-12-01',hasta:'2026-12-04'},generado:'2026-12-04T07:00:00Z',web:{visitas:0,anterior:null},
 contenido:[{id:'publication-zero',canal:'Instagram',texto:'Texto ya observado 🌿',metricas:{impresiones:0,alcance:null}}],
 fuentes:{instagram:{estado:'manual',consultadoEn:'2026-12-04T07:00:00Z'},pinterest:{estado:'error',detalle:'No disponible',consultadoEn:'2026-12-04T07:00:00Z'}}};
try{
 const firstDir=path.join(root,'first');const first=createStatisticsSnapshotStore({dataDirectory:firstDir,clock:()=>Date.parse('2026-12-04T08:00:00Z')});
 assert.deepEqual(await fs.readdir(root),[],'Constructing the store has no writes or provider calls');
 const original=structuredClone(report),receipt=await first.capture(report);assert.equal(receipt.stored,true);
 const saved=JSON.parse(await fs.readFile(first.filename,'utf8'));
 assert(validStatisticsSnapshot(saved));assert.deepEqual(saved.statistics,original);assert.deepEqual(report,original,'Do not mutate live cached results');
 assert.equal(saved.statistics.web.visitas,0);assert.equal(saved.statistics.contenido[0].metricas.alcance,null);
 assert.equal(saved.provenance.computedAt,report.generado);assert.equal(saved.observedAt,'2026-12-04T08:00:00.000Z');assert.equal(saved.provenance.providerReadsTriggeredBySnapshot,false);
 assert.equal((await fs.stat(first.filename)).mode&0o777,0o600);
 assert.equal(validStatisticsSnapshot({...saved,statistics:{...saved.statistics,web:{visitas:1}}}),false);
 assert.equal(statisticsSnapshotHash({b:2,a:1}),statisticsSnapshotHash({a:1,b:2}));
 report.contenido[0].texto='Changed after capture';assert.equal(saved.statistics.contenido[0].texto,original.contenido[0].texto);
 const tiny=createStatisticsSnapshotStore({dataDirectory:firstDir,maxBytes:20});const before=await fs.readFile(first.filename,'utf8');
 assert.equal((await tiny.capture(original)).code,'STATISTICS_SNAPSHOT_TOO_LARGE');assert.equal(await fs.readFile(first.filename,'utf8'),before,'Oversized result cannot replace the last valid snapshot');
 const badDirectory=path.join(root,'not-a-directory');await fs.writeFile(badDirectory,'fixture');
 const failed=createStatisticsSnapshotStore({dataDirectory:badDirectory});const failure=await failed.capture(original);
 assert.equal(failure.stored,false);assert.equal(failure.code,'STATISTICS_SNAPSHOT_WRITE_FAILED');
 const other=createStatisticsSnapshotStore({dataDirectory:path.join(root,'other'),clock:()=>Date.parse('2026-12-04T09:00:00Z')});
 await other.capture({...original,periodo:{year:2026,month:11},contenido:[]});
 assert.equal(JSON.parse(await fs.readFile(first.filename,'utf8')).period.month,12);assert.equal(JSON.parse(await fs.readFile(other.filename,'utf8')).period.month,11,'Stores never share a global snapshot cache');
 await Promise.all([first.capture({...original,frase:'first'}),first.capture({...original,frase:'second'})]);
 assert.equal(JSON.parse(await fs.readFile(first.filename,'utf8')).statistics.frase,'second');
 assert.deepEqual((await fs.readdir(path.dirname(first.filename))).sort(),['latest.json'],'Atomic writes leave no partial files');
 assert.equal(calls,0);console.log('Statistics evidence: exact observed JSON, zero/null, checksum, 0600, atomicity, isolated directories and non-blocking failures PASS (0 provider calls).');
}finally{globalThis.fetch=originalFetch;await fs.rm(root,{recursive:true,force:true});}
