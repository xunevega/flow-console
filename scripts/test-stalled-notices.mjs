import assert from 'node:assert/strict';
import {isStalledNotice, stalledNoticeCounts, filterStalledNotices, noticeInFolder} from '../src/stalled-notices.mjs';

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
