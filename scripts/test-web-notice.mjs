import assert from 'node:assert/strict';
import {extractWebLinks,webNoticePresentation} from '../src/web-notice.mjs';
const origin='https://origin.fixture.invalid/',target='https://target.fixture.invalid/manual?lang=es&v=1';
const html=`<title>Origen &amp; ayuda</title><nav><a href='${target.replace('&','&amp;')}'>Ver <b>el código</b></a></nav><section aria-label="Documentación"><h2>Ayuda</h2><a href="${target}">Manual de instalación</a></section><footer><a href="${target}">Abrir repositorio</a></footer><a href="#local">Local</a><script>const text='<a href="https://fake.fixture.invalid/">No es un enlace</a>';</script><a href="javascript:alert(1)">No</a><a href="mailto:a@fixture.invalid">Correo</a>`;
const links=extractWebLinks(html,origin);assert.equal(links.length,3);assert(links.every(link=>link.url===target&&link.sourceUrl===origin));assert.equal(links[0].text,'Ver el código');assert.equal(links[0].sourceTitle,'Origen & ayuda');assert.equal(links[0].location,'Menú de navegación');assert.equal(links[1].location,'Sección: Documentación');assert.equal(links[2].location,'Pie de página');
const legacy={id:'legacy',tipo:'web',titulo:'Enlace roto (404)',url:target,texto:'Sale en: '+origin};
const old=webNoticePresentation(legacy);assert.equal(old.targetUrl,target);assert.equal(old.sources[0].sourceUrl,origin);assert.equal(old.sources[0].text,undefined,'An old notice cannot invent anchor text');assert(old.title.includes('target.fixture.invalid'));
const current=webNoticePresentation({...legacy,webLink:{targetUrl:target,occurrences:links}});assert.equal(current.pages.length,1);assert.equal(current.pages[0].occurrences.length,3);assert(current.title.includes('Ver el código'));
assert.equal(webNoticePresentation({...legacy,texto:'Sale en: (la propia página)'}).sources.length,0);assert.equal(webNoticePresentation({...legacy,texto:'Sale en: (la propia página)'}).directPage,true);
assert.equal(webNoticePresentation({tipo:'conversacion'}),null);
assert.equal(webNoticePresentation({...legacy,url:'javascript:alert(1)',texto:'Sale en: javascript:alert(1)'}).targetUrl,'');

// Render the real component, without a browser, network or model calls.
const {registerHooks}=await import('node:module'),{readFileSync}=await import('node:fs'),{transformSync}=await import('esbuild');
registerHooks({load(url,context,next){if(url.endsWith('.jsx'))return{format:'module',source:transformSync(readFileSync(new URL(url),'utf8'),{loader:'jsx',jsx:'automatic',format:'esm'}).code,shortCircuit:true};if(url.endsWith('.css'))return{format:'module',source:'export default {};',shortCircuit:true};return next(url,context);}});
const {createElement}=await import('react'),{renderToStaticMarkup}=await import('react-dom/server'),{Aviso}=await import('../src/AvisosFlow.jsx');
const rendered=renderToStaticMarkup(createElement(Aviso,{a:{...legacy,webLink:{targetUrl:target,occurrences:links}},reader:true,api:()=>{throw Error('Rendering cannot request anything');}}));
assert(rendered.includes('Destino que falla'));assert(rendered.includes('Dónde está puesto'));assert(rendered.includes('Abrir destino roto'));assert(rendered.includes('Abrir página de origen'));assert(rendered.includes('Manual de instalación'));assert(rendered.includes('Pie de página'));assert.equal((rendered.match(/Abrir página de origen/g)||[]).length,1,'One source page is grouped even when it contains several occurrences');
console.log('PASS: exact source/destination separation, labels and sections from served anchors, same-page grouping, honest legacy/direct-page handling and actual React links. No network, models or sends.');
