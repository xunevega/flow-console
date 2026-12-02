// Límites de consulta, no de la memoria guardada. Nunca enviar archivos binarios como texto.
const omit=new Set(['dataUrl','base64','imageBase64','imageData','videoBase64','captionHtml','htmlContent','fileData']);
const clean=value=>String(value).replace(/data:[\w.+/-]+;base64,[A-Za-z0-9+/=\r\n]+/g,'[archivo incrustado omitido; consultar referencia]');
export function compactContext(value,{text=20000,items=30,depth=8}={}){
 let limited=false;
 const walk=(v,level)=>{
  if(typeof v==='string'){const s=clean(v);if(s!==v||s.length>text)limited=true;return s.length>text?s.slice(0,text)+'\n[extracto; contenido completo guardado]':s;}
  if(v===null||typeof v==='number'||typeof v==='boolean')return v;
  if(level>depth){limited=true;return '[detalle omitido en esta consulta]';}
  if(Array.isArray(v)){if(v.length>items)limited=true;return v.slice(0,items).map(x=>walk(x,level+1));}
  if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).filter(([k])=>{if(omit.has(k)){limited=true;return false;}return true;}).map(([k,x])=>[k,walk(x,level+1)]));
  return null;
 };
 return {data:walk(value,0),coverage:{partial:limited,maxItems:items,maxText:text}};
}
export function boundedMessages(messages,budget=120000){
 // Reservar primero las instrucciones; el resto se reparte entre materiales de usuario.
 const count=Math.max(1,messages.filter(m=>m.role!=='system').length);
 const systemSize=messages.filter(m=>m.role==='system').reduce((n,m)=>n+(typeof m.content==='string'?Math.min(clean(m.content).length,40000):0),0);
 const perUser=Math.max(6000,Math.floor((budget-Math.min(systemSize,70000))/count));
 return messages.map(m=>{
  if(typeof m.content!=='string')return m; // Los adjuntos multimodales conservan su estructura.
  const max=m.role==='system'?Math.max(8000,Math.floor(70000/Math.max(1,messages.filter(x=>x.role==='system').length))):perUser;
  const source=clean(m.content);let value;try{value=JSON.parse(source);}catch{value=null;}
  let content=source;
  if(value&&typeof value==='object'){
   for(const [text,items]of [[20000,30],[8000,25],[4000,20],[2000,15],[1000,10],[500,6],[200,4]]){
    content=JSON.stringify(compactContext(value,{text,items}));if(content.length<=max)break;
   }
  }
  if(content.length>max)content=content.slice(0,max)+'\n[Muestra limitada para esta consulta. No asumir cobertura completa.]';
  return {...m,content};
 });
}
