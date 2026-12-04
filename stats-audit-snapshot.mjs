import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export const MAX_STATISTICS_SNAPSHOT_BYTES = 4 * 1024 * 1024;
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().filter(key => value[key] !== undefined).map(key => [key, canonical(value[key])])) : value;
export const statisticsSnapshotHash = value => crypto.createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');

export function validStatisticsSnapshot(envelope) {
  if (!envelope || envelope.schemaVersion !== 1 || !envelope.statistics || !Number.isFinite(Date.parse(envelope.observedAt))
      || !Number.isInteger(envelope.period?.year) || !Number.isInteger(envelope.period?.month)
      || envelope.period.month < 1 || envelope.period.month > 12 || !/^[a-f0-9]{64}$/.test(envelope.checksum || '')) return false;
  const {snapshotId, checksum, ...body} = envelope;
  return checksum === statisticsSnapshotHash(body) && snapshotId === 'statistics:' + checksum;
}

// This store receives an existing final result. It cannot query a provider,
// recompute a report, inspect OAuth tokens or enqueue anything for Cerebro.
export function createStatisticsSnapshotStore({dataDirectory, clock = Date.now, maxBytes = MAX_STATISTICS_SNAPSHOT_BYTES}) {
  const folder = path.join(dataDirectory, 'audit-statistics');
  const latest = path.join(folder, 'latest.json');
  let serial = Promise.resolve();
  const capture = (statistics, {backgroundRefresh = false} = {}) => {
    let envelope, serialized;
    try {
      // The exact JSON representation is also what the existing endpoint sends.
      const observed = JSON.parse(JSON.stringify(statistics));
      if (!Number.isInteger(observed.periodo?.year) || !Number.isInteger(observed.periodo?.month)
          || observed.periodo.month < 1 || observed.periodo.month > 12) throw new Error('invalid_period');
      const body = {schemaVersion:1, observedAt:new Date(clock()).toISOString(), period:observed.periodo, statistics:observed,
        provenance:{kind:backgroundRefresh ? 'existing_background_statistics_refresh' : 'existing_statistics_read', route:backgroundRefresh ? null : '/api/estadisticas', computedAt:observed.generado || null, providerReadsTriggeredBySnapshot:false}};
      const checksum = statisticsSnapshotHash(body);
      envelope = {...body, snapshotId:'statistics:' + checksum, checksum};
      serialized = JSON.stringify(envelope);
      if (Buffer.byteLength(serialized, 'utf8') > maxBytes) return Promise.resolve({stored:false, code:'STATISTICS_SNAPSHOT_TOO_LARGE', warning:'El informe se muestra, pero supera el límite de la copia de auditoría.'});
    } catch { return Promise.resolve({stored:false, code:'STATISTICS_SNAPSHOT_INVALID', warning:'El informe se muestra, pero no se pudo preparar su copia de auditoría.'}); }
    const task = serial.catch(() => {}).then(async () => {
      const temporary = path.join(folder, '.' + crypto.randomUUID() + '.tmp');
      try {
        await fs.mkdir(folder, {recursive:true, mode:0o700});
        await fs.writeFile(temporary, serialized, {mode:0o600, flag:'wx'});
        await fs.rename(temporary, latest);
        return {stored:true, snapshotId:envelope.snapshotId, checksum:envelope.checksum, observedAt:envelope.observedAt};
      } catch {
        await fs.rm(temporary, {force:true}).catch(() => {});
        return {stored:false, code:'STATISTICS_SNAPSHOT_WRITE_FAILED', warning:'El informe se muestra, pero no se pudo guardar su copia de auditoría.'};
      }
    });
    serial = task;
    return task;
  };
  return {capture, filename:latest};
}
