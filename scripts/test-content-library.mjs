import assert from 'node:assert/strict';
import { buildContentSources, contentPlainText, contentStatus, filterContentSources } from '../src/content-library.mjs';

const caption = 'La alineación y los procesos.\n\nSegundo párrafo.\nUna línea más. #Datos';
const original = {
  id:'published', target:{id:'instagram',name:'Instagram'}, status:'published_by_external_worker', caption,
  imageUrl:'https://example.test/imagen.jpg', publicUrl:'https://www.instagram.com/p/mismo_post/', publishedAt:'2026-12-03T14:00:00Z',
};
const recurring = [1,2,3].map(day => ({...original,id:'scheduled-'+day,status:'scheduled',action:'schedule',publishedAt:'',scheduledAt:`2026-12-${String(10+day).padStart(2,'0')}T13:00:00Z`}));
const posts = [original,{...original,id:'duplicate',publicUrl:original.publicUrl+'?utm_source=flow',publishedAt:'2026-12-03T14:05:00Z'},...recurring,{id:'failed',targetId:'linkedin',status:'error',caption:'Algo distinto',createdAt:'not-a-date'}];
const sources=buildContentSources({posts,articles:[{slug:'ia',title:'Artículo del blog',lede:'Entradilla',image_url:'https://example.test/portada.jpg'}],drafts:[{id:'d1',titulo:'Idea',cuerpo:'Primer párrafo.\n\nSegundo.',imagen:'12345678-1234-1234-1234-123456789abc.png'}],files:[{url:'https://example.test/video.mp4',name:'Demostración',kind:'video',modifiedAt:'2026-12-02T10:00:00Z'}]});
assert.equal(sources.filter(item=>item.type==='post').length,5);
const grouped=sources.find(item=>item.status==='published');
assert.equal(grouped.id,'post:duplicate'); assert.equal(grouped.duplicates.length,1);
assert.equal(grouped.text,caption); assert.equal(grouped.mediaUrl,original.imageUrl);
assert.equal(grouped.sourceUrl,original.publicUrl+'?utm_source=flow');
assert.equal(sources.filter(item=>item.status==='scheduled').length,3);
assert.equal(new Set(sources.filter(item=>item.status==='scheduled').map(item=>item.date)).size,3);
assert.ok(sources.filter(item=>item.type==='post').every(item=>!item.statusLabel.includes('_')));
assert.equal(sources.find(item=>item.id==='post:failed').date,'');
assert.equal(contentPlainText('x < y\n\nTexto normal'), 'x < y\n\nTexto normal');
assert.equal(contentPlainText('<p>Primero</p><p>Segundo<br>Otra línea</p>'),'Primero\n\nSegundo\nOtra línea');
assert.equal(contentStatus({status:'scheduled',publishedAt:original.publishedAt}).id,'scheduled');
assert.equal(contentStatus({status:'mystery_technical_state'}).label,'Registrado');
assert.equal(sources.find(item=>item.type==='file').kind,'video');
assert.equal(sources.find(item=>item.type==='draft').mediaUrl,'/media/publications/12345678-1234-1234-1234-123456789abc.png');
assert.equal(filterContentSources(sources,{query:'alineacion procesos',type:'post',channel:'instagram',status:'scheduled'}).length,3);
assert.equal(filterContentSources(sources,{query:'no existe'}).length,0);
assert.equal(filterContentSources(sources,{type:'article'}).length,1);
assert.equal(posts.length,6); assert.equal(posts[0].caption,caption); assert.equal(posts[0].status,'published_by_external_worker');
assert.equal(buildContentSources({posts:[{...original,id:'no-link',publicUrl:''},{...original,id:'other-link',publicUrl:'https://www.instagram.com/p/otro/'}]}).length,2);
assert.equal(buildContentSources({posts:[original,{...original,id:'other-channel',target:{id:'linkedin'}}]}).length,2);
for (const [channel,links] of [
  ['youtube',['https://www.youtube.com/watch?v=uno','https://www.youtube.com/watch?v=dos']],
  ['blog',['https://aeternal-flow.es/blog.php?post=uno','https://aeternal-flow.es/blog.php?post=dos']],
  ['forum',['https://community.example.test/topic?id=11','https://community.example.test/topic?id=12']],
  ['spa',['https://community.example.test/#/posts/uno','https://community.example.test/#/posts/dos']],
  ['hashbang',['https://community.example.test/#!/posts/uno','https://community.example.test/#!/posts/dos']],
]) {
  const distinct=buildContentSources({posts:links.map((publicUrl,index)=>({...original,id:channel+'-'+index,target:{id:channel},publicUrl}))});
  assert.equal(distinct.length,2,channel+' identifiers must distinguish actual posts');
  assert.ok(distinct.every(item=>item.duplicates.length===0));
}
const queryVariants=buildContentSources({posts:[
  {...original,id:'query-original',publicUrl:'https://example.test/article?post=uno&lang=es#apartado'},
  {...original,id:'query-tracked',publicUrl:'https://example.test/article?utm_source=flow&lang=es&post=uno&fbclid=tracking&gclid=tracking&dclid=tracking&msclkid=tracking#comentarios'},
]});
assert.equal(queryVariants.length,1);assert.equal(queryVariants[0].duplicates.length,1);
assert.equal(queryVariants[0].sourceUrl,'https://example.test/article?post=uno&lang=es#apartado','Grouping never rewrites the real source URL');
const retainedUnknownParameters=buildContentSources({posts:[{...original,id:'custom-one',publicUrl:'https://example.test/article?ref=one'},{...original,id:'custom-two',publicUrl:'https://example.test/article?ref=two'}]});
assert.equal(retainedUnknownParameters.length,2,'Unknown query fields are not assumed to be trackers');
const projectedPost={id:'summary-post',targetId:'linkedin',target:{id:'linkedin',name:'LinkedIn'},caption:'Inicio del texto.\n\n'+'Contenido completo. '.repeat(60)+'Palabra final localizable.',status:'pending_confirmation',createdAt:'2026-12-03T10:00:00Z',imageUrl:'https://example.test/image.jpg',options:{title:'Título del resumen',linkUrl:'https://example.test/article'},detailAvailable:true};
const projected=buildContentSources({posts:[projectedPost]});
assert.equal(projected[0].raw,projectedPost);assert.equal(projected[0].raw.detailAvailable,true);assert.equal(projected[0].raw.id,'summary-post');
assert.equal(projected[0].text,projectedPost.caption);assert.equal(projected[0].status,'pending');assert.equal(projected[0].mediaUrl,projectedPost.imageUrl);
assert.equal(filterContentSources(projected,{query:'palabra final localizable',status:'pending',channel:'linkedin'}).length,1);
assert.equal(projected[0].html,'');assert.equal(projected[0].raw.originalCaption,undefined,'The summary must not invent missing full-detail evidence');
assert.equal(filterContentSources(sources,{status:'scheduled',from:'2026-12-11',to:'2026-12-12'}).length,2);
assert.equal(filterContentSources(sources,{status:'scheduled',from:'2026-12-12',to:'2026-12-12'}).length,1);
assert.equal(filterContentSources(sources,{status:'scheduled',from:'2026-12-13'}).length,1);
assert.equal(filterContentSources(sources,{status:'scheduled',to:'2026-12-10'}).length,0);
assert.equal(filterContentSources(sources,{from:'2026-12-13',to:'2026-12-11'}).length,0);
assert.equal(filterContentSources(sources,{from:'2026-02-31'}).length,0);
assert.ok(filterContentSources(sources,{from:'2026-01-01'}).every(item=>item.date));
const titledPosts=buildContentSources({posts:[
  {id:'pin-title',targetId:'pinterest',caption:'Descripción del pin que no es el título',options:{title:'Título propio de Pinterest'}},
  {id:'blog-title',targetId:'blog',caption:'Cuerpo del artículo',options:{blogArticleDraft:{title:'Título del artículo'}}},
  {id:'title-priority',caption:'Contenido',title:'Título antiguo',options:{title:'Título explícito',blogArticleDraft:{title:'Título del borrador'}}},
]});
assert.equal(titledPosts.find(item=>item.raw.id==='pin-title').title,'Título propio de Pinterest');
assert.equal(titledPosts.find(item=>item.raw.id==='blog-title').title,'Título del artículo');
assert.equal(titledPosts.find(item=>item.raw.id==='title-priority').title,'Título explícito');
console.log('PASS: biblioteca busca sin acentos, filtra canales/tipos/estados/fechas inclusivas, conserva medio/texto/enlace, agrupa solo un mismo permalink confirmado y mantiene cada recurrencia por fecha. Sin mutaciones, IA ni publicación.');
