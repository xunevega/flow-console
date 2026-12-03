const response = aviso => typeof aviso?.respuesta === 'string' ? aviso.respuesta : '';
const baseline = aviso => ({id:aviso.id, respuesta:response(aviso), respuestaHash:aviso.respuestaHash});

export function restoreAvisoEdit(aviso, recovery) {
  const saved = baseline(aviso), hasRecovery = recovery?.id === aviso.id && typeof recovery.text === 'string';
  const text = hasRecovery ? recovery.text : saved.respuesta;
  const recoveredBase = hasRecovery && typeof recovery.baselineResponse === 'string' ? recovery.baselineResponse : saved.respuesta;
  const dirty = text !== saved.respuesta;
  return {id:aviso.id, text, baselineResponse:hasRecovery && dirty ? recoveredBase : saved.respuesta, baselineHash:hasRecovery && dirty ? recovery.baselineHash || (recoveredBase === saved.respuesta ? saved.respuestaHash : undefined) : saved.respuestaHash,
    latest:hasRecovery && dirty && recoveredBase !== saved.respuesta ? saved : null, recovered:hasRecovery && dirty, backup:hasRecovery && typeof recovery.backup === 'string' ? recovery.backup : null};
}
export const avisoEditDirty = edit => edit.text !== edit.baselineResponse;
export function syncAvisoEdit(edit, aviso) {
  if (edit.id !== aviso.id) return restoreAvisoEdit(aviso);
  const saved = baseline(aviso);
  if (saved.respuesta === edit.baselineResponse) return {...edit, baselineHash:saved.respuestaHash || edit.baselineHash, latest:null};
  if (!avisoEditDirty(edit) || edit.text === saved.respuesta) return {...edit, text:saved.respuesta, baselineResponse:saved.respuesta, baselineHash:saved.respuestaHash, latest:null, recovered:false};
  return {...edit, latest:saved};
}
export const snapshotAvisoEdit = edit => ({id:edit.id, text:edit.text, baselineResponse:edit.baselineResponse, baselineHash:edit.baselineHash});
export function avisoSaveBody(snapshot, patch = {}, retryFeedback = false) {
  if (retryFeedback && (avisoEditDirty(snapshot) || snapshot.latest)) throw new Error('Guarda o revisa tus cambios antes de reintentar el análisis de la respuesta guardada.');
  return {...patch, ...(retryFeedback || avisoEditDirty(snapshot) ? {respuesta:snapshot.text, baseRespuestaHash:snapshot.baselineHash} : {})};
}
export function applyAvisoSave(edit, snapshot, aviso) {
  if (aviso.deleted || edit.id !== snapshot.id || aviso.id !== snapshot.id) return edit;
  const saved = baseline(aviso), advanced = edit.text !== snapshot.text;
  return {...edit, text:advanced ? edit.text : saved.respuesta, baselineResponse:saved.respuesta, baselineHash:saved.respuestaHash, latest:edit.latest && edit.latest.respuesta !== saved.respuesta ? edit.latest : null, recovered:advanced && edit.recovered};
}
export function loadLatestAvisoEdit(edit) {
  if (!edit.latest) return edit;
  return {...edit, text:edit.latest.respuesta, baselineResponse:edit.latest.respuesta, baselineHash:edit.latest.respuestaHash, latest:null, backup:edit.text, recovered:false};
}
export function recoverAvisoBackup(edit) {
  return typeof edit.backup === 'string' ? {...edit, text:edit.backup, backup:null, recovered:true} : edit;
}
export const avisoRecoveryValue = edit => ({id:edit.id, text:edit.text, baselineResponse:edit.baselineResponse, baselineHash:edit.baselineHash, ...(edit.backup !== null ? {backup:edit.backup} : {})});
export function avisoFeedbackMessage(receipt) {
  if (!receipt) return '';
  if (receipt.status === 'learned' && receipt.ok && receipt.stored) return `Corrección registrada en Cerebro: ${receipt.lessonCount ?? receipt.lessons?.length ?? 0} lecciones.`;
  if (receipt.status === 'no_lessons') return 'Corrección registrada y analizada, sin lecciones nuevas.';
  if (receipt.status === 'unchanged') return 'No hubo cambios de texto que analizar.';
  if (receipt.status === 'failed') return receipt.stored ? 'La respuesta está guardada. Cerebro conservó la corrección, pero el análisis falló.' : 'La respuesta está guardada. No se pudo registrar la corrección en Cerebro.';
  if (['processing','queued'].includes(receipt.status)) return 'La corrección está guardada; el análisis de Cerebro está pendiente.';
  return receipt.message || 'No se ha confirmado un aprendizaje de esta corrección.';
}
