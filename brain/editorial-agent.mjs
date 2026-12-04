import crypto from 'node:crypto';
import {NEWSLETTER_SIGNUP_URL} from '../publication-content.mjs';

export const DEFAULT_EDITORIAL_CONTROL=Object.freeze({enabled:true,reviewRequired:false,objective:'reputation_or_commercial',attention:'moderate',technicalDepth:'teaser',programmingBridge:'when_relevant',newsletterRequired:true,inBodyInvite:true,subscriptionSection:true,notes:''});
const invalid=message=>Object.assign(new Error(message),{status:400});
export function normalizeEditorialControl(value){
  if(value!==undefined&&(!value||typeof value!=='object'||Array.isArray(value)))throw invalid('Los criterios editoriales deben ser un objeto.');
  const control={...DEFAULT_EDITORIAL_CONTROL,...value,reviewRequired:false};
  if(!['reputation_or_commercial','reputation','commercial'].includes(control.objective)||!['moderate','strong'].includes(control.attention))throw invalid('Revisa el objetivo y la intensidad editorial.');
  for(const key of ['enabled','newsletterRequired','inBodyInvite','subscriptionSection'])if(control[key]!==true)throw invalid('Se mantienen los criterios de redacción y la suscripción solicitados por el autor.');
  if(control.technicalDepth!=='teaser'||control.programmingBridge!=='when_relevant')throw invalid('El contrato exige reservar el desarrollo técnico y conectar con programación cuando proceda.');
  if(typeof control.notes!=='string'||control.notes.length>3000)throw invalid('Los matices editoriales admiten hasta 3.000 caracteres.');
  return Object.fromEntries(Object.keys(DEFAULT_EDITORIAL_CONTROL).map(key=>[key,key==='notes'?control[key].trim():control[key]]));
}
export function editorialPolicyInstruction(value,{targetId='',newsletter=false}={}){
  const control=normalizeEditorialControl(value);
  return [
    'Criterios editoriales explícitos de Roberto (Mi voz) para preparar los textos. La revisión adicional del agente es opcional; Roberto decide qué propuestas acepta. Pulsar Publicar es su autorización expresa para enviar la versión que ha leído.',
    'Conserva el esquema de respuesta solicitado. En respuestas mixtas, avance y suscripción se aplican solo al texto publicable de redes/blog/comunidades; el desarrollo de newsletter puede ser completo. No añadas un cierre a etiquetas aisladas, análisis, fichas, evidencias ni instrucciones internas.',
    `Objetivo: ${control.objective==='reputation'?'reforzar reputación y criterio propio':control.objective==='commercial'?'despertar interés comercial por una oferta real':'reforzar reputación o despertar interés comercial por una oferta real, según la pieza'}. Cada pieza debe aportar un motivo reconocible para prestar atención.`,
    `Inicio ${control.attention==='strong'?'llamativo':'con curiosidad moderada'}: se permiten preguntas, contraste, tensión y clickbait moderado si el contenido cumple lo prometido. Nunca inventar resultados, autoridad, urgencia, recursos o beneficios. Nada de engaño ni promesas de felicidad o éxito.`,
    newsletter?'Esta es la newsletter: amplía lo publicado con explicaciones, aplicaciones, ejemplos y pasos útiles cuando existan evidencias. No escondas aquí la solución detrás de otra suscripción ni insertes una invitación a suscribirse a este mismo correo.':`Publicación pública para ${targetId||'el canal indicado'}: ofrece una idea útil y un avance, sin desarrollar toda la receta técnica ni todos los pasos/código. Explicita o insinúa su aplicación a programación o procesos cuando sea pertinente; no fuerces esa conexión en temas ajenos. Reserva el desarrollo y los ejemplos para la newsletter. Incluye una invitación natural dentro del cuerpo a ampliar estas ideas en la newsletter y un apartado final «Suscríbete a la newsletter» con ${NEWSLETTER_SIGNUP_URL}. Esta llamada está expresamente solicitada por el autor. No prometas una entrega, recurso o automatización no existente.`,
    'Respeta las normas del destino. Si prohíbe promoción o el límite no permite este contrato, señala el conflicto; no ocultes ni elimines la invitación para enviarlo igualmente.',
    control.notes?`Matices explícitos del autor: ${control.notes}`:'',
  ].filter(Boolean).join('\n');
}
// Only fields that change the reviewed publication. Scheduling, authorization and
// feedback receipts are deliberately not editorial evidence or approval tokens.
export function normalizeEditorialPayload(payload={}){
  const caption=String(payload.caption||''),captionHtml=String(payload.captionHtml||'');
  if(caption.length>30000||captionHtml.length>100000)throw invalid('Divide esta pieza antes de revisarla: el control admite 30.000 caracteres de texto y 100.000 de HTML.');
  const options=payload.options||{},blog=options.blogArticleDraft;
  return {targetId:String(payload.targetId||payload.target?.id||'instagram').toLowerCase(),caption,captionHtml,imageUrl:String(payload.imageUrl||''),videoUrl:String(payload.videoUrl||''),options:{title:String(options.title||''),linkedinMode:String(options.linkedinMode||'post'),linkUrl:String(options.linkUrl||''),blogArticleDraft:blog?{slug:String(blog.slug||''),title:String(blog.title||''),category:String(blog.category||''),cat_class:String(blog.cat_class||''),excerpt:String(blog.excerpt||''),lede:String(blog.lede||''),minutes:Number(blog.minutes)||5,published:blog.published===0?0:1}:null}};
}
export const editorialRevision=payload=>crypto.createHash('sha256').update(JSON.stringify(normalizeEditorialPayload(payload))).digest('hex');
