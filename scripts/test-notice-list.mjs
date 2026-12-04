import assert from 'node:assert/strict';
import {groupNoticeList,selectedNoticeFromGroups,noticeSearchMatches} from '../src/notice-list.mjs';
const notice = (id,url,extra={}) => ({id,workflowId:'hn',subject:'Importación y contexto',body:'Borrador original.\n\nÚltimo párrafo: retención_íntegra.',preview:'Importar',urls:url?[url]:[],startedAt:'2026-12-03T10:00:00Z',read:false,...extra});
const old = notice('old','https://news.ycombinator.com/item?id=100',{publicationDraft:'Respuesta antigua corregida',legacyIds:['12:0']});
const newer = notice('new','https://news.ycombinator.com/item?id=100&utm_source=feed',{startedAt:'2026-12-03T11:00:00Z',read:true});
const other = notice('other','https://news.ycombinator.com/item?id=200');
const groups = groupNoticeList([old,newer,other]);
assert.equal(groups.length,2,'Distinct threads from the same workflow remain distinct');
assert.equal(groups[0].id,'new'); assert.equal(groups[0].groupCount,2); assert.equal(groups[0].read,false);
const selected=selectedNoticeFromGroups(groups,'12:0');
assert.equal(selected.id,'old'); assert.equal(selected.publicationDraft,old.publicationDraft); assert.equal(selected.body,old.body);
assert.equal(selected.relatedNotices.length,2); assert.equal(selectedNoticeFromGroups(groups,'other').id,'other');
assert.equal(groupNoticeList([notice('one'),notice('two')]).length,2,'No topic inference without conversation identity');
assert.equal(groupNoticeList([notice('one','https://news.ycombinator.com/submit'),notice('two','https://news.ycombinator.com/submit')]).length,2);
assert.equal(groupNoticeList([old,{...old,id:'another-workflow',workflowId:'elsewhere'}]).length,2);
assert(noticeSearchMatches(old,'retencion_integra')); assert(noticeSearchMatches(old,'respuesta antigua'));
assert.equal(old.publicationDraft,'Respuesta antigua corregida','Grouping must not modify the source record');

const flow = (id,root,comment,extra={}) => notice('flow:'+id,comment,{
  workflowId:'flow:conversacion',conversationId:root?'hn-thread-'+root:'',conversationUrl:root?'https://news.ycombinator.com/item?id='+root:comment,
  flow:{id,tipo:'conversacion',url:comment,respuesta:'Propuesta en inglés '+id,respuesta_es:'Referencia en español '+id},...extra,
});
const first=flow('first','1000','https://news.ycombinator.com/item?id=101',{legacyIds:['flow:legacy-first']});
first.flow.respuesta='Corrección antigua que menciona bibliotecas vecinales.';
const latest=flow('latest','1000','https://news.ycombinator.com/item?id=102',{startedAt:'2026-12-03T12:00:00Z',read:true});
const otherFlow=flow('other','2000','https://news.ycombinator.com/item?id=201');
const before=JSON.stringify([first,latest,otherFlow]);
const mixed=groupNoticeList([first,latest,otherFlow,notice('n8n','https://news.ycombinator.com/item?id=1000')]);
assert.equal(mixed.length,3,'Flow proposals from one explicit root share one entry, while n8n and another thread remain separate');
const flowGroup=mixed.find(item=>item.id==='flow:latest');
assert.equal(flowGroup.groupCount,2);assert.equal(flowGroup.read,false);
assert.deepEqual(flowGroup.groupedNoticeIds,['flow:latest','flow:first']);
assert.equal(selectedNoticeFromGroups(mixed,'flow:legacy-first').flow,first.flow);
assert.equal(selectedNoticeFromGroups(mixed,'flow:first').flow.url,'https://news.ycombinator.com/item?id=101','The original comment URL is preserved when a root URL identifies the conversation');
assert.equal(selectedNoticeFromGroups(mixed,'flow:first').flow.respuesta,first.flow.respuesta);
const searched=mixed.filter(item=>noticeSearchMatches(item,'bibliotecas vecinales'));
assert.equal(searched.length,1);assert.equal(searched[0].relatedNotices.length,2,'A match in an older answer keeps the whole visible conversation history available');
assert.equal(selectedNoticeFromGroups(searched,'flow:latest').id,'flow:latest','A search hit in history does not silently replace the exact active notice');
assert(noticeSearchMatches(flowGroup,'referencia en espanol first'));
assert.equal(JSON.stringify([first,latest,otherFlow]),before,'Grouping and search do not change source IDs, texts or original links');
assert.equal(groupNoticeList([first,{...latest,archived:true},{...latest,id:'flow:trashed',trashed:true},{...latest,id:'flow:done',status:'managed'}]).length,4,'Folder and attended state remain separate views');
assert.equal(groupNoticeList([first,{...latest,id:'flow:different-type',flow:{...latest.flow,tipo:'ideas'}}]).length,2,'Different Flow notice types do not merge');
assert.equal(groupNoticeList([flow('unknown-one','',''),flow('unknown-two','','')]).length,2,'Identical titles without a thread URL or ID remain independent');
assert.equal(groupNoticeList([flow('comment-one','','https://news.ycombinator.com/item?id=301'),flow('comment-two','','https://news.ycombinator.com/item?id=302')]).length,2,'Unknown HN roots cannot be inferred from similar comment proposals');
assert.equal(groupNoticeList([flow('id-one','3000','',{conversationUrl:'',urls:[]}),flow('id-two','3000','',{conversationUrl:'',urls:[]})]).length,1,'An explicit conversation ID is sufficient when its URL is unavailable');
assert.equal(groupNoticeList([flow('id-one','3000','https://news.ycombinator.com/item?id=3001',{conversationUrl:'https://news.ycombinator.com/item?id=3001'}),flow('id-two','3000','https://news.ycombinator.com/item?id=3002',{conversationUrl:'https://news.ycombinator.com/item?id=3002'})]).length,1,'A confirmed HN root ID takes precedence over a legacy comment URL fallback');
assert.equal(groupNoticeList([flow('id-one','3000',''),notice('url-root','https://news.ycombinator.com/item?id=3000',{workflowId:'flow:conversacion',flow:{tipo:'conversacion'}})]).length,1,'The same exact HN root remains compatible with an existing URL-only notice');
assert.equal(selectedNoticeFromGroups([{...first,legacyIds:'flow:legacy-first'}],'flow:legacy'),null,'A malformed legacy field cannot match a partial identity');
console.log('PASS: explicit Flow/n8n thread grouping preserves original comments, older responses, exact and legacy selection, unread state, workflow/type/folder separation and full-history search. No I/O or external actions.');
