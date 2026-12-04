// Composition and permission-scope fixtures only. No HTTP, browser or actuator.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {ensureNewsletterContent,validatePublicationNewsletter,publicationBodyText,publicationTextFromHtml,publicationEditorContent,NEWSLETTER_BODY_INVITATION,NEWSLETTER_FOOTER,NEWSLETTER_SIGNUP_URL,LINKEDIN_NEWSLETTER_FOOTER} from '../publication-content.mjs';
import {marcarEnlaces} from '../estadisticas.mjs';
import {createOutboundApproval} from '../outbound-approval.mjs';

const text='Un proceso se entiende mejor cuando cada paso tiene un resultado y un límite comprobable. 🌿';
const prepared=ensureNewsletterContent(text);
assert.equal(publicationBodyText(prepared.text),text);
assert.deepEqual(ensureNewsletterContent(prepared.text,prepared.html),prepared,'Repeated review cannot duplicate the invitation or closing section');
for(const id of ['instagram','linkedin','pinterest','youtube','blog'])assert.equal(validatePublicationNewsletter(prepared.text,'',{id,options:{title:'Un proceso concreto'}}).ok,true,id);
for(const template of [NEWSLETTER_FOOTER,LINKEDIN_NEWSLETTER_FOOTER,NEWSLETTER_BODY_INVITATION+'\n\n'+NEWSLETTER_FOOTER,ensureNewsletterContent('').text])assert.equal(publicationBodyText(template),'','Templates never count as substantive publication content');
assert.equal(validatePublicationNewsletter(ensureNewsletterContent('').text).ok,false);
const legacy=ensureNewsletterContent(text+'\n\n—\n\n'+LINKEDIN_NEWSLETTER_FOOTER);
assert.equal(legacy.text,prepared.text);assert(!legacy.text.includes('Una carta cada semana.'));
const partial=ensureNewsletterContent(text+'\n\nSuscríbete a la newsletter\nMás contexto y ejemplos.');
assert.equal(partial.text.split('Suscríbete a la newsletter').length-1,1);assert(partial.text.endsWith(NEWSLETTER_SIGNUP_URL));assert.deepEqual(ensureNewsletterContent(partial.text),partial);
const natural=ensureNewsletterContent(text+'\n\nApúntate a la newsletter para seguir estas pruebas.');
assert(!natural.text.includes(NEWSLETTER_BODY_INVITATION),'An existing in-body invitation is preserved');
const formatted=ensureNewsletterContent(text,'<p><strong style="color:#4b7fbc">'+text+'</strong></p>');
assert(formatted.html.includes('<strong style="color:#4b7fbc">'+text+'</strong>'),'Keep the author’s body formatting');
assert(formatted.html.includes('href="'+NEWSLETTER_SIGNUP_URL+'"'),'The rich subscription action is an actual link');
assert.deepEqual(ensureNewsletterContent(formatted.text,formatted.html),formatted);
const repeatedHeading=ensureNewsletterContent('Suscríbete a la newsletter\n\n'+text+'\n\n'+prepared.text.slice(prepared.text.indexOf(NEWSLETTER_BODY_INVITATION)),'<h1>Suscríbete a la newsletter</h1><p>'+text+'</p><p>'+NEWSLETTER_BODY_INVITATION+'</p><h3>Suscríbete a la newsletter</h3><p>'+NEWSLETTER_SIGNUP_URL+'</p>');
assert(repeatedHeading.html.includes('<h1>Suscríbete a la newsletter</h1><p>'+text+'</p>'),'A matching article title cannot erase the body when the final closing is present');assert(publicationBodyText(repeatedHeading.text).includes(text));
const markdownFooter=ensureNewsletterContent(prepared.text.replace('Suscríbete a la newsletter\n','## Suscríbete a la newsletter:\n'),formatted.html.replace('<h3>Suscríbete a la newsletter</h3>','<p>## Suscríbete a la newsletter:</p>'));
assert.deepEqual(ensureNewsletterContent(markdownFooter.text,markdownFooter.html),markdownFooter,'Markdown footer headings cannot create duplicate HTML closings');assert.equal(markdownFooter.html.split('Suscríbete a la newsletter').length-1,1);
assert.equal(validatePublicationNewsletter(formatted.text,formatted.html,{id:'blog'}).ok,true);
assert.equal(validatePublicationNewsletter(formatted.text,formatted.html.replace('href="'+NEWSLETTER_SIGNUP_URL+'"',''),{id:'blog'}).ok,false,'A visible URL without a subscription link is not a working rich CTA');
const visibleHtml=formatted.html.replace('límite comprobable','resultado visible');
assert.equal(validatePublicationNewsletter('Copia antigua de la publicación',visibleHtml,{id:'blog'}).ok,true,'The visible rich document is authoritative, not a second plain copy');
for(const id of ['blog','linkedin']){
 const article=publicationEditorContent('Copia antigua',visibleHtml,{id,options:{linkedinMode:'article'}});
 assert.equal(article.html,visibleHtml);assert.equal(article.text,publicationTextFromHtml(visibleHtml));assert(article.html.includes('style="color:#4b7fbc"'));
 assert.deepEqual(publicationEditorContent(article.text,article.html,{id,options:{linkedinMode:'article'}}),article);
}
assert.equal(publicationEditorContent('Publicación editada',visibleHtml,{id:'linkedin',options:{linkedinMode:'post'}}).text,'Publicación editada','Plain mode keeps the current plain editor authoritative');
const richLegacy=ensureNewsletterContent(text+'\n\n'+LINKEDIN_NEWSLETTER_FOOTER,'<p><b>'+text+'</b></p>'+LINKEDIN_NEWSLETTER_FOOTER.split('\n').map(line=>'<div>'+line+'</div>').join(''));
assert.equal(validatePublicationNewsletter(richLegacy.text,richLegacy.html,{id:'blog'}).ok,true);assert(!publicationTextFromHtml(richLegacy.html).includes('Una carta cada semana.'));assert(richLegacy.html.includes('<b>'+text+'</b>'));
const sourceUrl='https://aeternal-flow.es/blog.php?post=prueba&modo=amplio',escapedSourceUrl=sourceUrl.replaceAll('&','&amp;');
const trackedContent=ensureNewsletterContent(text+'\n\n'+sourceUrl,'<p><b>'+text+'</b></p><p><a href="'+escapedSourceUrl+'">'+escapedSourceUrl+'</a></p>');
const tracked={caption:trackedContent.text,captionHtml:trackedContent.html,target:{id:'linkedin'},options:{linkedinMode:'article'}};
marcarEnlaces(tracked);assert(tracked.caption.includes('utm_source=linkedin'));assert(tracked.captionHtml.includes('utm_source=linkedin'));assert(tracked.captionHtml.includes('&amp;utm_'));assert.equal(validatePublicationNewsletter(tracked.caption,tracked.captionHtml,{id:'linkedin',options:{linkedinMode:'article'}}).ok,true);const trackedOnce=structuredClone(tracked);marcarEnlaces(tracked);assert.deepEqual(tracked,trackedOnce,'Tracked link href and visible URL remain coherent and idempotent');
const invalidUrl=prepared.text.replace(NEWSLETTER_SIGNUP_URL,NEWSLETTER_SIGNUP_URL+'.example.test');assert.equal(validatePublicationNewsletter(invalidUrl).checks.find(c=>c.id==='newsletter-url').level,'block');
for(const [id,max] of [['instagram',2200],['pinterest',800],['youtube',5000]]){
 const exact=ensureNewsletterContent('Idea concreta. '+'x'.repeat(max-prepared.text.length+text.length-'Idea concreta. '.length));
 assert.equal(exact.text.length,max);assert.equal(validatePublicationNewsletter(exact.text,'',{id,options:{title:'Título'}}).ok,true);
 assert.equal(validatePublicationNewsletter(exact.text+'x','',{id,options:{title:'Título'}}).checks.find(c=>c.id==='newsletter-length').level,'block','The footer is part of the final channel limit');
}
assert.equal(validatePublicationNewsletter(prepared.text,'',{id:'pinterest',options:{title:'x'.repeat(101)}}).checks.find(c=>c.id==='newsletter-title-length').level,'block');
assert.equal(validatePublicationNewsletter(prepared.text,'',{id:'community',manual:true,promotionAllowed:false}).ok,false);

const directory=await fs.mkdtemp(path.join(os.tmpdir(),'flow-newsletter-scope-'));
try{
 const policy=createOutboundApproval({directory,secret:'local-newsletter-scope',humanSession:r=>r.human,sessionToken:r=>r.session,expectedOrigin:()=> 'https://unit.example.test'});
 policy.register('unit.newsletter-content',({operation,payload})=>{const check=validatePublicationNewsletter(payload.caption,payload.captionHtml,{id:'blog'});if(!check.ok)throw Object.assign(Error('Invalid reviewed text'),{status:400});return{operation,target:'local-only',payload};});
 const payload={caption:formatted.text,captionHtml:formatted.html},original=structuredClone(payload),descriptor={operation:'unit.newsletter-content',payload};
 const request={human:true,session:'local-only',headers:{origin:'https://unit.example.test'}};request.headers['x-flow-csrf']=policy.session(request).csrfToken;
 const grant=await policy.authorize(request,descriptor);request.headers['x-flow-approval']=grant.approvalToken;
 await assert.rejects(()=>policy.consume(request,{...descriptor,payload:{...payload,caption:payload.caption+'\nTexto añadido después del permiso.'}}),e=>e.status===409);
 const accepted=await policy.consume(request,descriptor);assert.deepEqual(accepted.envelope.payload,original,'The signed scope contains exactly the reviewed text and HTML');assert.deepEqual(payload,original,'Validation never appends or rewrites a caption');
}finally{await fs.rm(directory,{recursive:true,force:true});}
console.log('PASS: newsletter composition/legacy/formatting, empty-template guards, exact limits, HTML agreement and immutable permission scope (0 HTTP/models/actuators).');
