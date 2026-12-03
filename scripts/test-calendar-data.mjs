import assert from 'node:assert/strict';
import {calendarPublicationState,calendarTaskPublicationId,calendarTaskView,uniqueCalendarEvents} from '../src/calendar-data.mjs';
import {publicationListItem} from '../publication-list.mjs';
import {calendarWorkSources} from '../src/calendar-relations.mjs';

const post={id:'published-tuesday',status:'published_by_external_worker',action:'schedule',publishedAt:'2026-12-01T10:00:00Z',scheduledAt:'2026-12-02T10:00:00Z',createdAt:'2026-11-30T10:00:00Z'};
assert.deepEqual(calendarPublicationState(post),{confirmed:true,scheduled:false,date:post.publishedAt,dateBasis:'published'},'A real delivery on Tuesday must not be shown at the former Wednesday schedule');
assert.equal(calendarPublicationState({...post,publishedAt:null,status:'scheduled'}).date,post.scheduledAt);
assert.equal(calendarPublicationState({...post,publishedAt:null,status:'pending_confirmation',action:'review'}).confirmed,false);
assert.equal(calendarPublicationState({...post,publishedAt:null,status:'published'}).dateBasis,'created','A missing delivery timestamp is labelled as a record, never inferred from the planned time');
assert.equal(calendarPublicationState({...post,status:'draft'}).confirmed,false,'A copied old timestamp cannot make a current draft confirmed');
assert.equal(calendarPublicationState({...post,privacyStatus:'private'}).confirmed,false,'A private upload does not prove a public delivery');
assert.equal(calendarPublicationState({...post,status:'publishing'}).confirmed,false,'An active delivery with a residual timestamp is not completed evidence');
for (const privacy of [{visibility:'public',privacyStatus:'private'},{private:true},{audience:'close_friends'},{result:{youtube:{privacyStatus:'unlisted'}}}]) {
  const summary=publicationListItem({...post,...privacy});
  assert.equal(calendarWorkSources(null,[],[summary]).length,0,'The light calendar projection preserves privacy evidence needed by the picker');
}
const posts=[post];
assert.equal(calendarTaskPublicationId({id:'publication-'+post.id},posts),post.id);
assert.equal(calendarTaskPublicationId({id:'publication-scheduled-'+post.id},posts),post.id);
assert.equal(calendarTaskPublicationId({id:'publication-same-title-but-not-an-id'},posts),'');
assert.equal(calendarTaskPublicationId({id:'task',sourcePublicationId:post.id},posts),post.id);
const legacy={id:'publication-'+post.id,title:'Título conservado',notes:'Notas conservadas',dueDate:'2026-12-02',time:'10:00',durationMinutes:60,updatedAt:'2026-12-01T11:00:00Z'};
const copy=JSON.stringify(legacy),view=calendarTaskView(legacy,posts);
assert.equal(JSON.stringify(legacy),copy);assert.equal(view.id,legacy.id);assert.equal(view.updatedAt,legacy.updatedAt);
assert.equal(view.dueDate,'2026-12-01');assert.equal(view.time,'11:00');assert.equal(view.durationMinutes,null);assert.equal(view.recordKind,'publication');
assert.equal(view.title,legacy.title);assert.equal(view.notes,legacy.notes);assert.equal(view.completion.completedAt,post.publishedAt);
assert.strictEqual(calendarTaskView({...legacy,id:'different-task'},posts).recordKind,undefined,'An ordinary task is never converted by title or channel');
assert.strictEqual(calendarTaskView(legacy,[{...post,status:'draft'}]),legacy,'A draft with a residual timestamp supplies no publication evidence');
const a={id:'publication:a',postId:'a',title:'Publicado en Instagram',date:'2026-12-01T10:00:00Z'},b={...a,id:'publication:b',postId:'b'};
assert.deepEqual(uniqueCalendarEvents([a,b,a,{id:'bad',date:'unknown'}]),[a,b],'Two real publications with equal channel/title/date stay distinct; only repeated exact event IDs collapse');
console.log('PASS: actual vs planned publication dates, explicit unknown timestamps, exact legacy/source task IDs and no deduplication by similar title. No network.');
