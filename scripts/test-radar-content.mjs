import assert from 'node:assert/strict';
import express from 'express';
import {radarPlainText,radarObservedTags,cleanRadarTags,canonicalRadarUrl,groupRadarSignals} from '../radar-content.mjs';
import {parseRadarRss,createRadarCollector} from '../brain/radar-sources.mjs';
import {createRadarService,montarRadar} from '../brain/radar.mjs';

const NOW=Date.parse('2026-12-03T10:00:00Z'),at=new Date(NOW).toISOString();
const clone=value=>structuredClone(value);
const google={id:'google-news',name:'Google News',kind:'rss',url:'https://feed.example.test/google',enabled:true,scope:'Edición España'};
const escape=value=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const markup='<a href="https://news.example.test/story?id=1#Codigo">Cultura #IA #Jueves #cafe #face</a>&nbsp;&nbsp;<font color="#6f6f6f">Medio comprobado</font>';
const rawSummary=escape(escape(markup));
const rss=(url,summary=rawSummary)=>'<rss><channel><item><title>Cultura &amp; sociedad &#x1F4DA;</title><link>'+escape(url)+'</link><pubDate>2026-12-03T08:00:00Z</pubDate><description><![CDATA['+summary+']]></description><source url="https://publisher.example.test/">Medio comprobado</source></item></channel></rss>';
const expectedTags=['#IA','#Jueves','#cafe','#face'];

assert.equal(radarPlainText(rawSummary),'Cultura #IA #Jueves #cafe #face Medio comprobado');
assert.equal(radarPlainText('2 &lt; 3 y 5 &gt; 4; Espa&ntilde;a &#225; &#x1F4DA;'),'2 < 3 y 5 > 4; España á 📚');
assert.equal(radarPlainText('A<script>let x="#Falso"</script><style>.x{color:#6f6f6f}</style><!-- #Oculto -->B'),'A B');
assert.doesNotThrow(()=>radarPlainText('&#x110000; &#55296; &#0;'));
assert.deepEqual(radarObservedTags(rawSummary).map(t=>t.tag),expectedTags);
assert.deepEqual(radarObservedTags('Texto https://example.test/x#NoTag data:text/plain,#Tampoco javascript:alert(#Codigo) #IA').map(t=>t.tag),['#IA']);
assert.deepEqual(radarObservedTags('#6f6f6f visible #cafe #face').map(t=>t.tag),['#6f6f6f','#cafe','#face'],'Visible hashtags are not rejected for looking hexadecimal');
assert.deepEqual(cleanRadarTags([{tag:'#6f6f6f',kind:'observed'},{tag:'#cafe',kind:'observed'},{tag:'#Editorial',kind:'suggested'},{tag:'#TBT',kind:'recurring'}],{text:rawSummary}).map(t=>t.tag),['#cafe','#Editorial','#TBT']);
const parsed=parseRadarRss(rss('https://news.example.test/story?id=1'),google,{now:NOW})[0];
assert.equal(parsed.title,'Cultura & sociedad 📚');assert.equal(parsed.summary,radarPlainText(rawSummary));assert.deepEqual(parsed.tags.map(t=>t.tag),expectedTags);
assert.equal(parsed.publisherName,'Medio comprobado');assert.equal(parsed.publisherUrl,'https://publisher.example.test/');assert.equal(parsed.sourceName,'Google News');
const hex=parseRadarRss(rss('https://news.example.test/hex','&#x3C;font color=&#x22;#6f6f6f&#x22;&#x3E;Solo medio&#x3C;/font&#x3E; #IA'),google,{now:NOW})[0];
assert.equal(hex.summary,'Solo medio #IA');assert.deepEqual(hex.tags.map(t=>t.tag),['#IA']);

const original='https://news.example.test/story?id=1&lang=es';
const variants=[original+'#seccion','https://news.example.test/story?lang=es&utm_source=rss&id=1','https://news.example.test/story?id=1&lang=es&fbclid=sample'];
assert(variants.every(url=>canonicalRadarUrl(url)===canonicalRadarUrl(original)));
assert.notEqual(canonicalRadarUrl(original),canonicalRadarUrl('https://news.example.test/story?id=2&lang=es'));
assert.notEqual(canonicalRadarUrl('https://example.test/#/story/1'),canonicalRadarUrl('https://example.test/#/story/2'));
assert.notEqual(canonicalRadarUrl('https://example.test/#!/story/1'),canonicalRadarUrl('https://example.test/#!/story/2'));
const signals=variants.map((url,i)=>({...parsed,id:'legacy-'+i,url,sourceId:'feed-'+i,sourceName:'Fuente '+i,summary:rawSummary,publisherName:undefined,publisherUrl:undefined,tags:[...parsed.tags,{tag:'#6f6f6f',kind:'observed'}]}));
const grouped=groupRadarSignals(signals);assert.equal(grouped.length,1);assert.deepEqual(grouped[0].aliasSignalIds,signals.map(s=>s.id));assert.equal(grouped[0].observations.length,3);assert.equal(grouped[0].observationCount,3);assert.deepEqual(grouped[0].tags.map(t=>t.tag),expectedTags);
assert.deepEqual(groupRadarSignals(grouped),grouped,'Projection is idempotent when the browser also normalizes the response');
const distinctEvidence=groupRadarSignals([{...signals[0],sourceId:'google-news',summary:'<a>Titular</a> <font color="#6f6f6f">El Medio</font>'},{...signals[1],summary:'Extracto real distinto.',publisherName:'',sourceName:'Boletín'}]);
assert.equal(distinctEvidence[0].publisherName,'El Medio');assert.equal(distinctEvidence[0].observations[1].publisherName,'');assert.deepEqual(groupRadarSignals(distinctEvidence),distinctEvidence,'Publisher and excerpt provenance must remain with their actual observation');
assert.equal(groupRadarSignals([...signals,{...signals[0],id:'another-article',url:'https://news.example.test/story?id=2&lang=es'}]).length,2,'A repeated headline does not identify a publication');
const valid=groupRadarSignals([{...signals[0],excluded:true,exclusionReason:'old'},{...signals[1],excluded:false}])[0];assert.equal(valid.id,signals[1].id);assert.equal(valid.excluded,false);assert.equal(valid.observations[0].excluded,true);
assert.equal(groupRadarSignals([{...signals[0],kind:'trend',title:'Tema uno'},{...signals[1],kind:'trend',title:'Tema dos'}]).length,2,'Trend landing URLs do not identify their topics');
const wrapper=(id,changes={})=>({...parsed,id,url:'https://news.google.com/rss/articles/'+id+'?oc=5',...changes});
const googleMatches=groupRadarSignals([wrapper('opaque-one'),wrapper('opaque-two')]);assert.equal(googleMatches.length,1);assert.equal(googleMatches[0].groupMatch,'google-news-metadata');assert.deepEqual(googleMatches[0].aliasSignalIds,['opaque-one','opaque-two']);assert.equal(googleMatches[0].observations.length,2);assert.notEqual(googleMatches[0].observations[0].url,googleMatches[0].observations[1].url);assert.deepEqual(groupRadarSignals(googleMatches),googleMatches);
for(const changes of [{title:'Un titular distinto'},{publisherName:'Otro medio'},{publishedAt:'2026-12-03T08:00:01Z'},{publishedAt:null},{publishedAt:'invalid'},{publisherName:''},{kind:'trend'},{url:'https://another.example.test/rss/articles/opaque-two'}])assert.equal(groupRadarSignals([wrapper('opaque-one'),wrapper('opaque-two',changes)]).length,2,'Different or incomplete Google News metadata cannot establish identity: '+JSON.stringify(changes));
const truncated='Un titular muy largo '.repeat(20).slice(0,240);assert.equal(groupRadarSignals([wrapper('long-one',{title:truncated}),wrapper('long-two',{title:truncated})]).length,2,'Truncated historical titles do not identify opaque articles');assert.equal(groupRadarSignals([wrapper('long-one',{title:truncated,fullTitle:truncated+' final A'}),wrapper('long-two',{title:truncated,fullTitle:truncated+' final B'})]).length,2);

const settings={themes:['Cultura'],territory:'España',enabled:true,sources:signals.map((s,i)=>({...google,id:s.sourceId,name:s.sourceName,url:'https://feed.example.test/'+i}))};
const opportunity={id:'old-opportunity',title:'Revisar esta noticia',action:'post',targetId:'linkedin',targetName:'LinkedIn',sourceIds:['legacy-1','legacy-2'],tags:[{tag:'#6f6f6f',kind:'observed'},{tag:'#IA',kind:'observed'}],materialNeeded:[],status:'accepted',expiresAt:'2026-12-10T00:00:00Z'};
let state={settings,signals:clone(signals),opportunities:[clone(opportunity)]},writes=0,modelCalls=0,captured;
const deps={clock:()=>NOW,read:async()=>clone(state),write:async next=>{writes++;state=clone(next);},readPublicationPosts:async()=>[],readPublicationTargets:async()=>[{id:'linkedin',name:'LinkedIn'}],openaiChat:async body=>{modelCalls++;captured=JSON.parse(body.messages[1].content);return{text:JSON.stringify(captured.opportunity?{caption:'Borrador para revisar.'}:{opportunities:[]})};}};
const before=JSON.stringify(state),app=express();app.use(express.json());const service=montarRadar(app,{...deps,requireAuth:(_req,_res,next)=>next()});
const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));}),base='http://127.0.0.1:'+server.address().port;
try{
 const response=await fetch(base+'/api/radar');assert.equal(response.status,200);const payload=await response.json();assert.equal(payload.signals.length,1);assert.equal(payload.signals[0].observations.length,3);assert.deepEqual(payload.opportunities[0].sourceIds,opportunity.sourceIds);assert.deepEqual(payload.opportunities[0].tags.map(t=>t.tag),['#IA']);
 assert.equal(writes,0);assert.equal(modelCalls,0);assert.equal(JSON.stringify(state),before,'Reading legacy data must not rewrite or discard it');
 const prepared=await fetch(base+'/api/radar/opportunities/'+opportunity.id+'/prepare',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'post',targetId:'linkedin'})});assert.equal(prepared.status,200);assert.equal((await prepared.json()).draft.opportunityId,opportunity.id);
 assert.equal(captured.signals.length,1);assert.deepEqual(captured.signals[0].aliasSignalIds,opportunity.sourceIds);assert(!JSON.stringify(captured).includes('#6f6f6f'));assert.deepEqual(state.opportunities[0].sourceIds,opportunity.sourceIds);
}finally{await new Promise(resolve=>server.close(resolve));}
assert(service);

// Collection keeps each observation and source count. Only the presentation and
// editorial request collapse exact canonical URLs, without another model run.
let summary=rawSummary,changedOnlySource=null;const collected=createRadarCollector({clock:()=>NOW,fetchImpl:async url=>{const index=Number(new URL(url).pathname.slice(1));return new Response(rss(variants[index%3],changedOnlySource===null||changedOnlySource===index?summary:rawSummary));}});
state={settings,signals:[],opportunities:[]};modelCalls=0;writes=0;
const editorial=createRadarService({...deps,collect:collected});
let refreshed=await editorial.refresh({force:true});assert.equal(refreshed.signals.length,1);assert.equal(state.signals.length,3);assert.equal(modelCalls,1);assert.equal(captured.signals.length,1);assert.equal(captured.signals[0].observationCount,3);assert(!JSON.stringify(captured).includes('#6f6f6f'));assert(refreshed.sourceStatus.every(s=>s.count===1));assert(state.signals.every(s=>s.assessedAt));
await editorial.refresh({force:true});assert.equal(modelCalls,1);
state.settings.sources.push({...google,id:'fourth',name:'Otra observación',url:'https://feed.example.test/3'});await editorial.refresh({force:true});assert.equal(modelCalls,1,'Another observation of the same assessed article is not another model call');
summary=escape('<p>Un dato RSS cambiado. #IA</p>');changedOnlySource=1;await editorial.refresh({force:true});assert.equal(modelCalls,2,'A changed, previously known entry can be reassessed');assert.equal(captured.signals[0].sourceId,'feed-1');assert.equal(captured.signals[0].summary,'Un dato RSS cambiado. #IA');assert.equal(captured.signals[0].url,variants[1]);assert.equal(captured.signals[0].observationCount,4,'The editorial representative changes together with its source; all aliases remain bound');

// An unavailable source must not turn a read-time cleanup into generation from
// cached, previously unassessed entries; historical bindings stay resolvable.
state={settings,signals:clone(signals),opportunities:[clone(opportunity)]};
const offline=createRadarService({...deps,collect:async()=>({signals:[],sourceStatus:[{sourceId:'feed-0',status:'error',error:'HTTP 503'}]})});
const callsBefore=modelCalls;refreshed=await offline.refresh({force:true});assert.equal(modelCalls,callsBefore);assert.equal(refreshed.signals.length,1);assert.equal(refreshed.coverage.partial,true);assert.equal(state.signals.length,3);assert.deepEqual(state.opportunities[0].sourceIds,opportunity.sourceIds);
// The existing history bound never evicts evidence referenced by an opportunity.
state.signals=Array.from({length:322},(_,i)=>({...signals[0],id:'bounded-'+i,url:'https://news.example.test/story?id='+i}));state.opportunities[0].sourceIds=['bounded-321'];await offline.refresh({force:true});assert.equal(state.signals.length,301);assert(state.signals.some(s=>s.id==='bounded-321'));assert.equal(modelCalls,callsBefore);
console.log('PASS: RSS HTML/entities and real hashtags, exact URL grouping with lossless provenance, legacy read-only HTTP projection and preparation bindings, bounded referenced history, source failures and deduplicated model requests. Models and feeds are local fixtures only.');
