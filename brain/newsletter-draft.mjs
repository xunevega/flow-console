import {normalizarBloques,bloquesATexto} from '../newsletter-layout.mjs';
const string=v=>typeof v==='string'?v:'';
const pick=(...values)=>values.find(v=>typeof v==='string'&&v.trim())||'';
export function newsletterDraft(value){
 if(!value||typeof value!=='object'||!string(value.asunto).trim())throw new Error('El cerebro no devolvió un asunto válido.');
 const input=Array.isArray(value.bloques)?value.bloques:Array.isArray(value.cuerpo)?value.cuerpo:null;
 let bloques;
 if(input?.length){
  bloques=normalizarBloques(input.map(b=>{
   if(!b||typeof b!=='object')throw new Error('El cerebro devolvió un bloque inválido.');
   const type=b.tipo||b.type;const tipo=({parrafo:'texto',paragraph:'texto',heading:'titulo',title:'titulo',quote:'destacado',button:'boton',image:'imagen'})[type]||type;
   return {...b,tipo,titulo:pick(b.titulo,b.title,tipo==='titulo'?b.texto:null,tipo==='titulo'?b.contenido:null),texto:pick(b.texto,b.contenido,b.content,typeof b.cuerpo==='string'?b.cuerpo:null),derecha:string(b.derecha),url:pick(b.url,b.enlace),alt:string(b.alt),pie:string(b.pie)};
  }));
 }else if(typeof value.cuerpo==='string'&&value.cuerpo.trim()){
  const sections=value.cuerpo.split(/\n{2,}/).filter(s=>s.trim());
  bloques=normalizarBloques(sections.flatMap(s=>s.trim()==='---'?[{tipo:'separador'}]:/^#{1,3} [^\n]+$/.test(s)?[{tipo:'titulo',titulo:s.replace(/^#{1,3} /,'')}]:s.match(/[\s\S]{1,6000}/g).map(texto=>({tipo:'texto',texto}))));
 }else throw new Error('El cerebro no devolvió contenido de newsletter válido.');
 const cuerpo=bloquesATexto(bloques).slice(0,20000);
 if(!cuerpo.trim()||cuerpo.includes('[object Object]'))throw new Error('El cerebro devolvió un correo incompleto; no se ha guardado.');
 return {asunto:value.asunto.slice(0,120),preencabezado:string(value.preencabezado).slice(0,180),bloques,cuerpo};
}
