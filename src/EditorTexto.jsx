import {useRef} from 'react';
export default function EditorTexto({value,onChange,rows=12,maxLength=20000,label='Texto',placeholder=''}) {
 const ref=useRef(null);
 function insert(before,after='',sample='texto') {
  const el=ref.current;if(!el)return;
  const start=el.selectionStart,end=el.selectionEnd,text=value.slice(start,end)||sample;
  const next=value.slice(0,start)+before+text+after+value.slice(end);if(next.length>maxLength)return;
  onChange(next);requestAnimationFrame(()=>{el.focus();el.setSelectionRange(start+before.length,start+before.length+text.length);});
 }
 return <div className="flow-text-editor"><div className="newsletter-toolbar" role="toolbar" aria-label={`Formato de ${label}`}>
  <button type="button" onClick={()=>insert('**','**')}>Negrita</button><button type="button" onClick={()=>insert('*','*')}>Cursiva</button>
  <button type="button" onClick={()=>insert('\n\n## ','\n\n','Título del apartado')}>Título</button><button type="button" onClick={()=>insert('\n\n- ','\n\n','Primer elemento\n- Segundo elemento')}>Lista</button>
  <button type="button" onClick={()=>insert('\n\n1. ','\n\n','Primer paso\n2. Segundo paso')}>Pasos</button><button type="button" onClick={()=>insert('[','](https://)','Texto del enlace')}>Enlace</button>
  <button type="button" onClick={()=>insert('\n\n---\n\n','','')}>Separador</button>
 </div><textarea ref={ref} aria-label={label} value={value} onChange={e=>onChange(e.target.value)} rows={rows} maxLength={maxLength} placeholder={placeholder}/><small>{value.trim()?value.trim().split(/\s+/).length:0} palabras · {value.length.toLocaleString('es-ES')} caracteres</small></div>;
}
