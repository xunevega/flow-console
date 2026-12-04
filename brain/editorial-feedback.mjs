import {NEWSLETTER_BODY_INVITATION,NEWSLETTER_FOOTER,LINKEDIN_NEWSLETTER_FOOTER} from '../publication-content.mjs';

const templates=[
 ['newsletterBodyInvitation',NEWSLETTER_BODY_INVITATION],
 ['newsletterFooter',NEWSLETTER_FOOTER],
 ['linkedinNewsletterFooter',LINKEDIN_NEWSLETTER_FOOTER],
];
const escape=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function removeKnown(value){
 let text=value;const excluded={};
 for(const [id,literal] of templates){
  // Only the literal phrase, allowing its original spaces/line breaks to vary.
  // A changed sentence, custom section or different URL is retained in full.
  const phrase=literal.split(/\s+/).map(escape).join('\\s+');
  text=text.replace(new RegExp('(^|\\s)'+phrase+'(?=$|\\s)','g'),(_match,prefix)=>{excluded[id]=(excluded[id]||0)+1;return prefix;});
 }
 return {text,excluded};
}

export function editorialFeedbackComparison({before,after,context}={}){
 if(context?.origen!=='editor-publicacion')return {before,after,metadata:null};
 const left=removeKnown(before),right=removeKnown(after);
 if(!Object.keys(left.excluded).length&&!Object.keys(right.excluded).length)return {before,after,metadata:null};
 return {before:left.text.trim(),after:right.text.trim(),metadata:{schemaVersion:1,mode:'exact-newsletter-phrases-excluded',before:left.excluded,after:right.excluded,detail:'Se excluyen solo frases literales de la plantilla de newsletter para analizar el cambio. Los textos originales completos se conservan. No atribuyas estas frases automáticas a una preferencia ni a una corrección del autor.'}};
}
