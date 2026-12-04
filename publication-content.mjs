export const NEWSLETTER_SIGNUP_URL = 'https://flow-console-production.up.railway.app/newsletter';
export const LINKEDIN_NEWSLETTER_FOOTER = `Herramientas, pruebas y aprendizajes para trabajar con menos tareas repetitivas.
Una carta cada semana. Apúntate aquí:
${NEWSLETTER_SIGNUP_URL}`;
export const NEWSLETTER_BODY_INVITATION = 'Si quieres ampliar estas ideas y seguir las pruebas, suscríbete a la newsletter.';
export const NEWSLETTER_FOOTER = `Suscríbete a la newsletter
Herramientas, pruebas y aprendizajes para trabajar con menos tareas repetitivas.
${NEWSLETTER_SIGNUP_URL}`;

const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const phrase = value => value.split(/\s+/).map(escape).join('\\s+');
const footer = new RegExp('(?:\\s*—\\s*)?' + phrase(LINKEDIN_NEWSLETTER_FOOTER) + '\\s*$');
const invitation = new RegExp(phrase(NEWSLETTER_BODY_INVITATION), 'gi');
const heading = /(?:^|\n)\s*(?:#{1,6}\s*)?Suscr[ií]bete a la newsletter[.!:]?\s*(?:\n|$)/gi;
const signup = new RegExp(escape(NEWSLETTER_SIGNUP_URL)+'/?(?=$|[\\s?#<>"\'])');
const normalize = value => String(value || '').replace(/\r\n?/g, '\n').trim();
const normalizedSpace = value => normalize(value).replace(/\s+/g, ' ');
const htmlEscape = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const entities = {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ndash:'–',mdash:'—',hellip:'…',aacute:'á',eacute:'é',iacute:'í',oacute:'ó',uacute:'ú',ntilde:'ñ',uuml:'ü'};
export function publicationTextFromHtml(value) {
  return String(value || '').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<br\s*\/?\s*>|<\/(?:p|div|h[1-6]|li|tr|td|th|blockquote)\s*>/gi, '\n').replace(/<[^>]*>/g, '')
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, entity) => {
      if(entity[0] !== '#')return entities[entity.toLowerCase()] ?? whole;
      const code=entity[1].toLowerCase()==='x'?parseInt(entity.slice(2),16):Number(entity.slice(1));
      return code>0&&code<=0x10ffff?String.fromCodePoint(code):whole;
    }).trim();
}
const splitSection = value => { const text=normalize(value), match=[...text.matchAll(heading)].at(-1);return match?{body:text.slice(0,match.index).trim(),section:text.slice(match.index).trim()}:{body:text,section:''}; };
const hasInvitation = value => /(?:suscr[ií]bete|ap[uú]ntate|puedes suscribirte|te invito a suscribirte)[^.!?\n]{0,180}\bnewsletter\b|\bnewsletter\b[^.!?\n]{0,180}(?:suscr[ií]bete|ap[uú]ntate|puedes suscribirte)/i.test(value);
const withoutLegacy = value => normalize(value).replace(footer,'').replace(/(?:\n\s*)?—\s*$/,'').trim();
// El cierre precargado es una plantilla, no contenido listo para publicar.
export function publicationBodyText(value) {
  const {body}=splitSection(value);
  return withoutLegacy(body.replace(invitation,'')).replace(new RegExp('^\\s*'+escape(NEWSLETTER_SIGNUP_URL)+'\\s*$'),'').trim();
}
function htmlBlockStart(html, text) {
  const expected=normalizedSpace(text).replace(/^#{1,6}\s*/,'').replace(/[.!:]$/,'').toLocaleLowerCase('es-ES');
  let start=-1;
  for(const match of html.matchAll(/<(p|div|h[1-6])\b[^>]*>/gi)){
    const end=html.toLowerCase().indexOf('</'+match[1].toLowerCase(),match.index+match[0].length);
    if(end>=0&&normalizedSpace(publicationTextFromHtml(html.slice(match.index+match[0].length,end))).replace(/^#{1,6}\s*/,'').replace(/[.!:]$/,'').toLocaleLowerCase('es-ES')===expected)start=match.index;
  }
  return start;
}
function closeFragment(html) {
  const stack=[];
  for(const match of html.matchAll(/<(\/?)(([a-z][\w-]*))\b[^>]*>/gi)){
    const tag=match[2].toLowerCase();if(/^(?:br|hr|img|input|meta|link|source|wbr)$/.test(tag))continue;
    if(match[1]){const i=stack.lastIndexOf(tag);if(i>=0)stack.splice(i);}else stack.push(tag);
  }
  return html+stack.reverse().map(tag=>`</${tag}>`).join('');
}
// Compose in the editor before review. Transport adapters never call this helper.
export function ensureNewsletterContent(text, html = '') {
  const parts=splitSection(withoutLegacy(text));
  let body=parts.body;
  if(!hasInvitation(body))body=[body,NEWSLETTER_BODY_INVITATION].filter(Boolean).join('\n\n');
  let section=parts.section?parts.section.replace(/^(?:#{1,6}\s*)?Suscr[ií]bete a la newsletter[.!:]?(?=\n|$)/i,'Suscríbete a la newsletter'):NEWSLETTER_FOOTER;
  if(!signup.test(section))section+='\n'+NEWSLETTER_SIGNUP_URL;
  const result={text:body+'\n\n'+section,html:''};
  if(html){
    let bodyHtml=String(html);
    let start=htmlBlockStart(bodyHtml,'Suscríbete a la newsletter');
    if(start<0&&normalizedSpace(publicationTextFromHtml(bodyHtml)).endsWith(normalizedSpace(LINKEDIN_NEWSLETTER_FOOTER)))start=htmlBlockStart(bodyHtml,LINKEDIN_NEWSLETTER_FOOTER.split('\n')[0]);
    if(start>=0)bodyHtml=closeFragment(bodyHtml.slice(0,start).replace(/<(?:p|div)\b[^>]*>\s*—\s*<\/(?:p|div)>\s*$/i,''));
    if(!hasInvitation(publicationTextFromHtml(bodyHtml)))bodyHtml+=`<p>${htmlEscape(NEWSLETTER_BODY_INVITATION)}</p>`;
    result.html=bodyHtml+section.split('\n').filter(Boolean).map((line,i)=>i===0?`<h3>${htmlEscape(line)}</h3>`:line===NEWSLETTER_SIGNUP_URL?`<p><a href="${NEWSLETTER_SIGNUP_URL}">${NEWSLETTER_SIGNUP_URL}</a></p>`:`<p>${htmlEscape(line)}</p>`).join('');
  }
  return result;
}
// Rich publications have one authoritative document: the visible HTML. The
// plain copy is derived for captions/history, never a second approval hurdle.
export function publicationEditorContent(text,html='',target='') {
  const id=typeof target==='string'?target:target.id||target.targetId||'';
  const rich=id==='blog'||id==='linkedin'&&target?.options?.linkedinMode==='article';
  return {text:rich&&html?publicationTextFromHtml(html):String(text||''),html:String(html||'')};
}
export function validatePublicationNewsletter(text, html = '', target = '') {
  const id=typeof target==='string'?target:target.id||target.targetId||'', rich=id==='blog'||id==='linkedin'&&target?.options?.linkedinMode==='article';
  const plain=normalize(text), effective=rich&&html?publicationTextFromHtml(html):plain, parts=splitSection(effective),checks=[];
  const add=(id,valid,label,detail)=>checks.push({id,level:valid?'ok':'block',label,detail});
  add('newsletter-content',Boolean(publicationBodyText(effective)),'Contenido de la publicación',publicationBodyText(effective)?'La invitación y el cierre no se cuentan como contenido propio.':'Escribe contenido propio antes de la invitación y el cierre de newsletter.');
  add('newsletter-invitation',hasInvitation(parts.body),'Invitación dentro del texto',hasInvitation(parts.body)?'Hay una invitación antes del apartado final.':'Incluye una invitación a suscribirse dentro del texto, antes del apartado final.');
  add('newsletter-section',Boolean(parts.section),'Apartado final de newsletter',parts.section?'El apartado final está presente.':'Falta el apartado «Suscríbete a la newsletter».');
  const htmlSection=rich&&html?htmlBlockStart(html,'Suscríbete a la newsletter'):-1;
  const urlPresent=rich&&html?htmlSection>=0&&new RegExp('href=["\']'+escape(NEWSLETTER_SIGNUP_URL)+'/?(?:[?#][^"\']*)?["\']','i').test(html.slice(htmlSection)):signup.test(parts.section);
  add('newsletter-url',Boolean(urlPresent),'Enlace de suscripción',urlPresent?'Se conserva la dirección real de alta.':'Incluye la dirección real de alta en el apartado final.');
  if(rich&&html)add('newsletter-html',true,'Texto del artículo','Se publicará el documento con formato que aparece en la vista previa. La copia de texto se obtiene de ese documento.');
  const limit=({instagram:2200,pinterest:800,youtube:5000})[id];
  const length=String(text||'').trim().length;
  if(limit)add('newsletter-length',length<=limit,'Longitud final',`${length} de ${limit} caracteres, incluyendo invitación, cierre y enlace. No se recorta al enviar.`);
  if(['pinterest','youtube'].includes(id)){
    const title=String(target?.options?.title||'').trim()||plain.split('\n').map(line=>line.trim()).find(Boolean)||'';
    add('newsletter-title-length',title.length<=100,'Longitud del título',`${title.length} de 100 caracteres. Revisa el título; no se recorta al enviar.`);
  }
  if(typeof target==='object'&&target.manual&&target.promotionAllowed===false)add('newsletter-rules',false,'Normas incompatibles','Este destino no admite promoción y la política exige una invitación a la newsletter. Conserva el borrador y revisa el destino; no se habilita el envío.');
  return {ok:!checks.some(check=>check.level==='block'),checks};
}
