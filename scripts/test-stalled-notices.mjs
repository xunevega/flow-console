import assert from 'node:assert/strict';
import {isStalledNotice, stalledNoticeCounts, filterStalledNotices, noticeInFolder,stalledPublicationPresentation,readStalledPublication} from '../src/stalled-notices.mjs';
import {publicationNoticeContext} from '../publication-list.mjs';

const context=publicationNoticeContext({id:'piece-exact',targetId:'linkedin',caption:'El Loco Iván\n\nAplicarlo a programación.',options:{title:'Una prueba concreta',privateToken:'never-export'},captionHtml:'<p>contenido completo</p>'});
assert.equal(context.title,'Una prueba concreta');assert.equal(context.targetName,'LinkedIn');assert(!Object.hasOwn(context,'options'));assert(!Object.hasOwn(context,'captionHtml'));assert(!JSON.stringify(context).includes('never-export'));
const linked={tipo:'atasco',operation:'publication.waiting-for-owner',resourceId:'piece-exact',publication:{...context,available:true},reason:'La fecha no autoriza el envío.'};
const presentation=stalledPublicationPresentation(linked);assert.match(presentation.title,/Una prueba concreta/);assert.match(presentation.title,/LinkedIn/);assert.match(presentation.todo,/Abrir/);assert.equal(presentation.postId,'piece-exact');
assert.match(stalledPublicationPresentation({...linked,publication:{...context,available:true,publishedAt:'2026-12-05T10:00:00Z',status:'published'}}).todo,/ya figura publicada/);
const inFlight=stalledPublicationPresentation({...linked,publication:{...context,available:true,status:'publishing'}});assert.equal(inFlight.canOpen,false);assert.match(inFlight.todo,/en curso/);
assert.match(stalledPublicationPresentation({...linked,code:'PUBLICATION_UNCERTAIN'}).todo,/Comprueba primero/);
const probe=stalledPublicationPresentation({...linked,code:'PROBE_CANNOT_REQUEST_APPROVAL'});assert.equal(probe.canOpen,false);assert.match(probe.todo,/Nada/);
assert.match(stalledPublicationPresentation({...linked,publication:null,resourceId:''}).title,/no identificada/);
assert.equal(stalledPublicationPresentation({tipo:'atasco',operation:'newsletter.signup'}),null);
const calls=[],loaded=await readStalledPublication(async(route,options)=>{calls.push({route,options});return{post:{id:'piece-exact',caption:'Texto íntegro'}};},linked);
assert.equal(loaded.id,'piece-exact');assert.deepEqual(calls,[{route:'/publications/posts/piece-exact',options:undefined}]);
await assert.rejects(readStalledPublication(async()=>({post:{id:'another'}}),linked),/no corresponde/);

const pending = {id:'p', tipo:'atasco', folder:'stalled', estado:'nuevo', read:false};
const resolved = {id:'r', flow:{tipo:'atasco', estado:'hecho', read:true}, status:'managed'};
const archived = {id:'a', tipo:'atasco', estado:'nuevo', archived:true};
const trash = {id:'t', flow:{tipo:'atasco', estado:'descartado'}, trashed:true};
const normal = {id:'n', tipo:'ideas', estado:'nuevo'};
const notices = [pending, resolved, archived, trash, normal];
assert.equal(isStalledNotice(resolved), true);
assert.equal(isStalledNotice(normal), false);
assert.deepEqual(stalledNoticeCounts(notices), {pending:1, resolved:1, archived:1, trash:1, unread:1, total:4});
assert.deepEqual(filterStalledNotices(notices).map(n=>n.id), ['p']);
assert.deepEqual(filterStalledNotices(notices,'resolved').map(n=>n.id), ['r']);
assert.equal(filterStalledNotices(notices,'all').length, 4);
for (const notice of notices.slice(0,4)) {
  for (const folder of ['inbox','executed','archive','trash']) assert.equal(noticeInFolder(notice,folder),false);
  assert.equal(noticeInFolder(notice,'stalled'),true);
}
assert.equal(noticeInFolder(normal,'inbox'),true);
assert.equal(noticeInFolder(normal,'stalled'),false);
console.log('Atascos: exclusividad, estados y conteos PASS');
