import assert from 'node:assert/strict';
import { hoyMadrid, rangoMes, periodosComparables, comparacionFuente, limitesMadrid } from '../stats-periods.mjs';

// UTC day and host timezone must not move the Madrid reporting day.
assert.equal(hoyMadrid(new Date('2026-02-28T23:30:00Z')), '2026-03-01');
assert.equal(hoyMadrid(new Date('2026-03-31T22:30:00Z')), '2026-04-01');
assert.equal(hoyMadrid(new Date('2026-10-25T00:30:00Z')), '2026-10-25');
const current = periodosComparables(2026, 3, new Date('2026-03-14T23:30:00Z'));
assert.equal(current.actual.hasta, '2026-03-15');
assert.equal(current.anterior.hasta, '2026-02-15');
assert.equal(current.comparacion.actual.dias, 15);
assert.equal(current.comparacion.anterior.dias, 15);
assert.equal(current.comparacion.mesEnCurso, true);
assert.equal(comparacionFuente(current, {baseDisponible:true,fechaFinalDatos:'2026-03-15',fechaFinalAnterior:'2026-02-15'}).comparable, false, 'An open day cannot be called a closed equivalent');
const january = periodosComparables(2026, 1, new Date('2026-04-02T10:00:00Z'));
assert.deepEqual(january.comparacion.anterior, {desde:'2025-12-01',hasta:'2025-12-31',dias:31});
assert.equal(january.comparacion.comparable, true);
const leap = periodosComparables(2024, 2, new Date('2026-04-02T10:00:00Z'));
assert.equal(leap.actual.hasta, '2024-02-29');
assert.equal(leap.anterior.hasta, '2024-01-29');
const february = periodosComparables(2025, 2, new Date('2026-04-02T10:00:00Z'));
assert.equal(february.actual.hasta, '2025-02-28');
assert.equal(february.anterior.hasta, '2025-01-28');
const shortPrior = periodosComparables(2026, 3, new Date('2026-04-02T10:00:00Z'));
assert.equal(shortPrior.actual.hasta, '2026-03-31');
assert.equal(shortPrior.anterior.hasta, '2026-02-28');
assert.equal(shortPrior.comparacion.comparable, false);
assert.match(shortPrior.comparacion.motivo, /mismo número de días/);
const future = rangoMes(2027, 1, new Date('2026-04-02T10:00:00Z'));
assert.equal(future.hasta, null);
assert.equal(future.fin, null);
assert.equal(periodosComparables(2027, 1, new Date('2026-04-02T10:00:00Z')).comparacion.comparable, false);
const closed = periodosComparables(2026, 2, new Date('2026-04-02T10:00:00Z'));
assert.equal(comparacionFuente(closed,{baseDisponible:true,fechaFinalDatos:'2026-02-28',fechaFinalAnterior:'2026-01-28'}).comparable,true);
assert.equal(comparacionFuente(closed,{baseDisponible:true,fechaFinalDatos:'2026-02-26',fechaFinalAnterior:'2026-01-28'}).comparable,false);
assert.equal(comparacionFuente(closed,{baseDisponible:false,fechaFinalDatos:'2026-02-28',fechaFinalAnterior:'2026-01-28'}).comparable,false);
for (const [date,hours] of [['2026-03-29',23],['2026-10-25',25],['2026-02-28',24]]) {
 const r=limitesMadrid({desde:date,hasta:date});assert.equal(r.hasta-r.desde+1,hours*3600000,date);
}
assert.equal(new Date(limitesMadrid({desde:'2026-03-01',hasta:'2026-03-31'}).desde).toISOString(),'2026-02-28T23:00:00.000Z');
assert.equal(new Date(limitesMadrid({desde:'2026-03-01',hasta:'2026-03-31'}).hasta).toISOString(),'2026-03-31T21:59:59.999Z');
assert.throws(()=>rangoMes(2026,1.5),/Mes inválido/);
console.log('Statistics calendar comparison tests passed');
