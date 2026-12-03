import assert from 'node:assert/strict';
import {numeric,difference,monthlySeries,csv,sortRows,reportContents,sumMetric,comparableDifference} from '../src/report-data.mjs';
assert.equal(numeric(null),null);assert.equal(numeric(undefined),null);assert.equal(numeric(''),null);assert.equal(numeric(0),0);assert.equal(numeric('12'),12);assert.equal(difference(null,10),null);assert.equal(difference(10,0),null);assert.equal(difference(15,10),50);
const days=monthlySeries([{fecha:'2026-12-03',visitas:3},{fecha:'2026-11-30',visitas:100},{fecha:'2026-12-01',visitas:0},{fecha:'2026-12-02',visitas:null},{fecha:'2026-12-32',visitas:20}],2026,12);assert.deepEqual(days.map(r=>r.day),[1,3]);assert.equal(days[0].visitas,0);
assert.deepEqual(sortRows([{v:null},{v:0},{v:12}],'v',false).map(r=>r.v),[12,0,null]);
const text=csv([{title:'=SUM(A1)',value:0},{title:'Un "texto"; dos',value:null}],[{key:'title',label:'Título'},{key:'value',label:'Valor'}]);assert.ok(text.includes("'=SUM(A1)"));assert.ok(text.includes('Un ""texto""; dos'));assert.ok(text.includes('"0"'));
console.log('PASS: valores ausentes distintos de cero, porcentajes comparables, fechas reales sin inventar días, ordenación y CSV escapado sin fórmulas.');

const contents=reportContents([{canal:'LinkedIn',metricas:{impresiones:0,lecturas:null,clics:2}},{canal:'Instagram',metricas:{visualizaciones:100,comentarios:3}},{canal:'Pinterest',metricas:{}}]);
assert.equal(contents[0].visualizaciones,null);assert.equal(contents[0].impresiones,0);
assert.equal(sumMetric(contents,'impresiones'),0);assert.equal(sumMetric(contents,'visualizaciones'),100);assert.equal(sumMetric(contents,'visitasWeb'),null);
assert.equal(comparableDifference(110,100,{comparable:true}),10);assert.equal(comparableDifference(110,100,{comparable:false}),null);assert.equal(comparableDifference(110,100,undefined),null);assert.equal(comparableDifference(100,0,{comparable:true}),null);
console.log('PASS: totales conservan ausencia y cero; porcentajes exigen comparación explícita equivalente.');

const youtube=reportContents([{canal:'YouTube',metricas:{visualizaciones:1000,visualizacionesMes:0,comentarios:80,likes:200}},{canal:'YouTube',metricas:{visualizaciones:9000,comentarios:90}}]);
assert.equal(youtube[0].visualizaciones,0);assert.equal(youtube[0].visualizacionesHistoricas,1000);assert.equal(youtube[0].comentarios,null);assert.equal(youtube[0].comentariosHistoricos,80);assert.equal(youtube[1].visualizaciones,null);assert.equal(youtube[1].comentarios,null);
console.log('PASS: YouTube usa vistas del periodo, conserva ceros observados y separa acumulados históricos.');

const notMeasured=reportContents([{canal:'Pinterest',sinDatos:true,metricas:{impresiones:0,clics:0,guardados:0}}])[0];
assert.equal(notMeasured.impresiones,null);assert.equal(notMeasured.clics,null);assert.deepEqual(notMeasured.metricas,{});
assert.equal(reportContents([{canal:'Pinterest',sinDatos:false,metricas:{impresiones:0}}])[0].impresiones,0);
console.log('PASS: la marca sinDatos impide presentar ceros de relleno como mediciones de Pinterest.');
