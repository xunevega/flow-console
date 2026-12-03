import assert from 'node:assert/strict';
import { enriquecerContenido } from '../stats-content.mjs';

const post = (id, extra = {}) => ({ id, targetId: 'instagram', status: 'published_by_external_worker', publishedAt: '2026-12-03T10:00:00Z', caption: 'Texto ' + id + '\n\nSegundo párrafo.', imageUrl: '/media/' + id + '.png', marcaFlow: 'mark-' + id, publicUrl: 'https://www.instagram.com/p/' + id + '/', ...extra });
const posts = [post('a'), post('b')];
const metrics = { impresiones: 21, clics: 0 };
const noIdentity = { canal: 'Instagram', fecha: '2026-12-03', titulo: 'Texto a', metricas: metrics };
assert.deepEqual(enriquecerContenido([noIdentity], posts, { 'mark-a': 12 }), [noIdentity], 'Same channel, day and title do not identify a publication.');
const row = { ...noIdentity, url: 'https://instagram.com/p/a/?utm_source=flow&igsh=share' };
const [matched] = enriquecerContenido([row], posts, { 'mark-a': 12 });
assert.equal(matched.flowPostId, 'a'); assert.equal(matched.texto, posts[0].caption); assert.equal(matched.imageUrl, '/media/a.png'); assert.equal(matched.visitasWeb, 12); assert.equal(matched.metricas, metrics);
assert.equal(matched.fuente, 'Instagram'); assert.equal(matched.fuenteContenido, 'Flow Console');
const [manual] = enriquecerContenido([{ ...row, manual: true, actualizado: '2026-12-03T10:00:00Z' }], posts);
assert.equal(manual.fuente, 'Instagram · importación o registro manual'); assert.equal(manual.medidoEn, '2026-12-03T10:00:00Z');
assert.equal(matched.medidoEn, undefined, 'Publication dates are not dates of metric collection.');
assert.equal(row.texto, undefined); assert.equal(posts[0].visitasWeb, undefined, 'Inputs are not mutated.');
assert.equal(enriquecerContenido([{ ...noIdentity, flowPostId: 'b' }], posts)[0].flowPostId, 'b');
assert.equal(enriquecerContenido([{ ...noIdentity, marcaFlow: 'mark-b' }], posts)[0].imageUrl, '/media/b.png');
assert.equal(enriquecerContenido([{ ...noIdentity, enlace: 'https://aeternal-flow.es/?utm_content=mark-b' }], posts)[0].flowPostId, 'b');
assert.equal(enriquecerContenido([row], posts)[0].visitasWeb, undefined, 'An absent tracking result is not zero.');
assert.equal(enriquecerContenido([row], posts, { 'mark-a': 0 })[0].visitasWeb, 0, 'An observed zero is retained.');
assert.equal(enriquecerContenido([row], posts, { 'mark-a': null })[0].visitasWeb, undefined);
const source = { ...row, texto: 'Texto de la plataforma', imagen: '/remote.png', videoUrl: '/remote.mp4', fuente: 'API de Instagram', visitasWeb: 0 };
const [preserved] = enriquecerContenido([source], posts, { 'mark-a': 12 });
assert.equal(preserved.texto, source.texto); assert.equal(preserved.imageUrl, source.imagen); assert.equal(preserved.videoUrl, source.videoUrl); assert.equal(preserved.fuente, source.fuente); assert.equal(preserved.visitasWeb, 0);
for (const status of ['draft', 'pending_confirmation', 'received_by_delivery_service', 'scheduled', 'publishing', 'error']) {
  assert.equal(enriquecerContenido([row], [post('a', { status })])[0].flowPostId, undefined, status + ' is not confirmed, even if a stale publishedAt remains.');
}
assert.equal(enriquecerContenido([row], [post('a'), post('duplicate', { publicUrl: posts[0].publicUrl })])[0].flowPostId, undefined, 'Duplicate attempts with the same permalink are ambiguous.');
assert.equal(enriquecerContenido([{ ...row, flowPostId: 'b' }], posts)[0].texto, undefined, 'Conflicting ID and URL are not guessed.');
assert.equal(enriquecerContenido([{ ...row, canal: 'LinkedIn' }], posts)[0].flowPostId, undefined, 'Different channels cannot share context.');
const youtube = [post('yt-a', { targetId: 'youtube', publicUrl: 'https://www.youtube.com/watch?v=aaaa', videoUrl: '/a.mp4' }), post('yt-b', { targetId: 'youtube', publicUrl: 'https://www.youtube.com/watch?v=bbbb' })];
assert.equal(enriquecerContenido([{ canal: 'YouTube', url: 'https://youtube.com/watch?v=bbbb&utm_source=share' }], youtube)[0].flowPostId, 'yt-b');
assert.equal(enriquecerContenido([{ canal: 'YouTube', url: 'https://youtube.com/watch?v=cccc' }], youtube)[0].flowPostId, undefined);
const blog = [post('blog-a', { targetId: 'blog', publicUrl: 'https://aeternal-flow.es/blog.php?post=uno' }), post('blog-b', { targetId: 'blog', publicUrl: 'https://aeternal-flow.es/blog.php?post=dos' })];
assert.equal(enriquecerContenido([{ canal: 'Blog', url: 'https://aeternal-flow.es/blog.php?post=dos' }], blog)[0].flowPostId, 'blog-b');
assert.equal(enriquecerContenido([{ flowPostId: 'newsletter-a' }], [post('newsletter-a', { targetId: 'newsletter' })]).length, 1);
assert.equal(enriquecerContenido([{ flowPostId: 'newsletter-a' }], [post('newsletter-a', { targetId: 'newsletter' })])[0].texto, undefined);
assert.equal(enriquecerContenido([], posts).length, 0, 'Local posts do not fabricate analytical rows.');
console.log('PASS: enrichment uses unique confirmed identities, preserves source metrics and media, distinguishes missing tracking from zero, and retains meaningful URL queries.');

const {contenidoManualSinMedir}=await import('../stats-content.mjs');
const communityPost={id:'manual-forum',manual:true,publishedAt:'2026-12-03T10:00:00Z',target:{name:'Foro vecinal'},caption:'Una aportación',publicUrl:'https://example.test/t/123',opportunityId:'op-1'};
const unmeasured=contenidoManualSinMedir([communityPost],[],'2026-12');
assert.equal(unmeasured.length,1);assert.equal(unmeasured[0].canal,'Foro vecinal');assert.equal(unmeasured[0].opportunityId,'op-1');assert.equal(unmeasured[0].sinDatos,true);assert.deepEqual(unmeasured[0].metricas,{});
assert.equal(contenidoManualSinMedir([communityPost],[{url:communityPost.publicUrl,metricas:{impresiones:0}}],'2026-12').length,0);
assert.equal(contenidoManualSinMedir([communityPost],[],'2026-11').length,0);
console.log('PASS: confirmed community delivery stays unmeasured until metrics exist; exact URL avoids duplicate and zero remains an observed value.');
