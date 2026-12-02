const types=new Set(['texto','titulo','imagen','boton','destacado','columnas','separador','recomendacion']);
const colors=new Set(['#315e4d','#426b9b','#8b703d','#75658e','#333333','#f1f4f2']);
const t=(v,n=6000)=>String(v??'').slice(0,n);
const url=v=>{try{const u=new URL(v);return ['https:','http:'].includes(u.protocol)?u.href:'';}catch{return '';}};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function normalizarBloques(value){
 if(!Array.isArray(value)||value.length>80)throw new Error('El diseño debe contener como máximo 80 bloques.');
 return value.map((b,i)=>({id:t(b?.id||'bloque-'+i,80),tamano:[14,16,18,20].includes(Number(b?.tamano))?Number(b.tamano):16,espacio:[12,20,28].includes(Number(b?.espacio))?Number(b.espacio):20,tipo:types.has(b?.tipo)?b.tipo:'texto',texto:t(b?.texto),derecha:t(b?.derecha),titulo:t(b?.titulo,300),url:url(b?.url),alt:t(b?.alt,500),pie:t(b?.pie,1000),color:colors.has(b?.color)?b.color:'#315e4d',alineacion:['left','center','right'].includes(b?.alineacion)?b.alineacion:'left'}));
}
export function bloquesATexto(value){return normalizarBloques(value).map(b=>[b.titulo,b.texto,b.derecha,b.url,b.pie].filter(Boolean).join('\n')).join('\n\n');}
export function renderBloques(value,markdown){return normalizarBloques(value).map(b=>{
 const content=markdown(b.texto);const align=`text-align:${b.alineacion};font-size:${b.tamano}px;line-height:1.65`;
 if(b.tipo==='separador')return '<hr style="border:0;border-top:1px solid #d8dedb;margin:24px 0">';
 if(b.tipo==='titulo')return `<h2 style="font:700 ${b.tamano+10}px/1.3 Arial,sans-serif;color:${b.color};${align};margin:24px 0 12px">${esc(b.titulo||b.texto)}</h2>`;
 if(b.tipo==='imagen')return b.url?`<div style="${align};margin:20px 0"><img src="${esc(b.url)}" alt="${esc(b.alt)}" width="548" style="display:block;width:100%;max-width:548px;height:auto;border:0"><p style="font:${b.tamano-3}px/1.5 Arial,sans-serif;color:#706f68">${esc(b.pie)}</p></div>`:'';
 if(b.tipo==='boton')return b.url?`<table role="presentation" style="margin:${b.espacio}px ${b.alineacion==='right'?'0':'auto'} ${b.espacio}px ${b.alineacion==='left'?'0':'auto'}"><tr><td bgcolor="${b.color}" style="padding:14px 22px;border-radius:6px"><a href="${esc(b.url)}" style="color:white!important;text-decoration:none;font:bold ${b.tamano}px Arial,sans-serif">${esc(b.titulo||b.texto||'Abrir')}</a></td></tr></table>`:'';
 if(b.tipo==='columnas')return `<table role="presentation" width="100%" style="border-collapse:collapse"><tr><td width="50%" valign="top" style="${align};padding:10px 12px 10px 0">${content}</td><td width="50%" valign="top" style="${align};padding:10px 0 10px 12px">${markdown(b.derecha)}</td></tr></table>`;
 if(b.tipo==='destacado'||b.tipo==='recomendacion')return `<table role="presentation" width="100%" style="margin:20px 0"><tr><td bgcolor="#f1f4f2" style="padding:${b.espacio}px;border-left:4px solid ${b.color};${align}">${b.titulo?`<strong>${esc(b.titulo)}</strong>`:''}${content}${b.url?`<p><a href="${esc(b.url)}">${esc(b.tipo==='recomendacion'?'Ver recomendación':'Más información')}</a></p>`:''}</td></tr></table>`;
 return `<div style="${align};margin:${b.espacio}px 0">${content}</div>`;
 }).join('\n');}
