import assert from 'node:assert/strict';
import {restoreAvisoEdit, syncAvisoEdit, snapshotAvisoEdit, avisoSaveBody, applyAvisoSave, avisoEditDirty, avisoRecoveryValue, loadLatestAvisoEdit, recoverAvisoBackup, avisoFeedbackMessage} from '../src/aviso-state.mjs';

const aviso = {id:'one', respuesta:'Respuesta original.', respuestaHash:'hash-original', estado:'nuevo', read:false};
let state = restoreAvisoEdit(aviso);
assert.equal(avisoEditDirty(state), false);
state = {...state, text:'Mi corrección A.'}; const sent = snapshotAvisoEdit(state);
const saved = {...aviso, respuesta:'Mi corrección A.', respuestaHash:'hash-A', estado:'hecho', read:true};
// A response saved before the latest keystroke must never clear that newer edit.
state = {...state, text:'Mi corrección B, escrita mientras se guardaba A.'};
state = applyAvisoSave(state, sent, saved);
assert.equal(state.text,'Mi corrección B, escrita mientras se guardaba A.'); assert.equal(state.baselineResponse,saved.respuesta); assert.equal(state.baselineHash,saved.respuestaHash); assert.equal(avisoEditDirty(state),true);
// Read/archive/status updates preserve a dirty response and its guard.
state = syncAvisoEdit(state,{...saved,estado:'descartado',archived:true,read:false});
assert.equal(state.text,'Mi corrección B, escrita mientras se guardaba A.'); assert.equal(state.latest,null); assert.equal(avisoEditDirty(state),true);
const stored = JSON.parse(JSON.stringify(avisoRecoveryValue(state)));
state = restoreAvisoEdit(saved,stored); assert.equal(state.recovered,true); assert.equal(avisoEditDirty(state),true);
// A later server revision is a visible conflict, not permission to overwrite it.
const external = {...saved,respuesta:'Corrección de otra sesión.',respuestaHash:'hash-external'};
state = syncAvisoEdit(state,external); assert.equal(state.text,stored.text); assert.equal(state.baselineHash,'hash-A'); assert.equal(state.latest.respuestaHash,'hash-external');
const reloaded = restoreAvisoEdit(external,stored); assert.equal(reloaded.text,stored.text); assert.equal(reloaded.latest.respuesta,external.respuesta); assert.equal(reloaded.baselineHash,'hash-A');
// Loading the server copy retains a recoverable author copy. Recovering it is explicit.
state = loadLatestAvisoEdit(state); assert.equal(state.text,external.respuesta); assert.equal(state.backup,stored.text); assert.equal(avisoEditDirty(state),false);
state = restoreAvisoEdit(external,JSON.parse(JSON.stringify(avisoRecoveryValue(state)))); assert.equal(state.backup,stored.text);
state = recoverAvisoBackup(state); assert.equal(state.text,stored.text); assert.equal(state.baselineHash,'hash-external'); assert.equal(avisoEditDirty(state),true);
// A late save cannot overwrite a different selected notice or conceal a newer server revision.
const other = restoreAvisoEdit({id:'two',respuesta:'Otro aviso.',respuestaHash:'two'});
assert.deepEqual(applyAvisoSave(other,sent,saved),other);
const withConflict = {...restoreAvisoEdit(aviso),text:'Mi corrección A.',latest:{id:'one',respuesta:external.respuesta,respuestaHash:external.respuestaHash}};
const late = applyAvisoSave(withConflict,sent,saved); assert.equal(late.latest.respuestaHash,'hash-external'); assert.equal(late.text,'Mi corrección A.');
const clean = applyAvisoSave({...restoreAvisoEdit(aviso),text:sent.text},sent,saved); assert.equal(avisoEditDirty(clean),false); assert.equal(clean.baselineHash,'hash-A');
// Read state never changes completion; a local correction is saved atomically with it.
assert.deepEqual(avisoSaveBody(snapshotAvisoEdit(clean), {read:false}), {read:false});
assert.deepEqual(avisoSaveBody(sent, {read:true}), {read:true,respuesta:sent.text,baseRespuestaHash:sent.baselineHash});
// Retrying analysis sends the identical saved version with its current hash.
assert.deepEqual(avisoSaveBody(snapshotAvisoEdit(clean), {}, true), {respuesta:saved.respuesta,baseRespuestaHash:saved.respuestaHash});
assert.throws(() => avisoSaveBody(sent, {}, true), /Guarda o revisa tus cambios/);
assert.throws(() => avisoSaveBody({...snapshotAvisoEdit(clean),latest:external}, {}, true), /Guarda o revisa tus cambios/);
// A concurrent permanent deletion cannot turn a dirty response into a false saved empty one.
assert.deepEqual(applyAvisoSave(state, snapshotAvisoEdit(state), {id:state.id,deleted:true}), state);
const recoveredWithoutHash = restoreAvisoEdit(aviso,{id:'one',text:'Copia antigua con base exacta.',baselineResponse:aviso.respuesta}); assert.equal(recoveredWithoutHash.baselineHash,'hash-original');
assert.equal(avisoEditDirty(restoreAvisoEdit({id:'empty'})),false);
assert(avisoFeedbackMessage({ok:true,stored:true,status:'learned',lessonCount:2}).includes('2 lecciones'));
assert(avisoFeedbackMessage({ok:false,stored:true,status:'failed'}).includes('análisis falló'));
assert(avisoFeedbackMessage({ok:false,stored:false,status:'failed'}).includes('No se pudo registrar'));
assert(avisoFeedbackMessage({status:'no_lessons'}).includes('sin lecciones nuevas'));
assert(avisoFeedbackMessage({status:'queued'}).includes('pendiente'));
console.log('PASS: reply snapshot races, status-only refreshes, local recovery, stale conflicts, retained author backup, cross-notice isolation, protected read-state saves, exact-version correction retries, concurrent deletions and truthful correction receipts. Pure state tests; no models, network or external actions.');
