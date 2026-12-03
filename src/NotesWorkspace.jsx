import {useEffect, useRef, useState} from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import './notes.css';
import useUnsavedChanges from './useUnsavedChanges.js';
const titleOf = note => note.title || note.body?.split('\n').find(line=>line.trim())?.replace(/^#+\s*/, '').slice(0,100) || 'Sin título';
const blank = notebook => ({title:'',body:'',notebook,tags:[],images:[],pinned:false});
const noteContent = note => JSON.stringify({title:note.title||'',body:note.body||'',notebook:note.notebook||'General',tags:note.tags||[],images:note.images||[],pinned:Boolean(note.pinned)});
function clearSavedNoteDraft(selected,draft) { try {const current=JSON.parse(localStorage.getItem('flow-notes-draft')||'null');if(current&&current.selected===selected&&noteContent(current.draft)===noteContent(draft))localStorage.removeItem('flow-notes-draft');} catch { /* No borrar un borrador posterior ni ilegible. */ } }
function NoteImages({images,busy,onRemove}) {
  const [opened,setOpened]=useState(null);
  const dialog=useRef(null);
  useEffect(()=>{if(opened!==null&&dialog.current&&!dialog.current.open)dialog.current.showModal();},[opened]);
  const image=opened===null?null:images[opened];
  return <section className="notes-image-gallery" aria-label="Imágenes adjuntas">
    <header><h3>Imágenes adjuntas <span>{images.length}</span></h3><small>Pulsa una imagen para verla completa</small></header>
    <div className="notes-image-grid">{images.map((item,index)=><figure key={item.id}>
      <button type="button" className="notes-image-open" aria-label={`Ampliar imagen ${index+1}`} onClick={()=>setOpened(index)}><img src={item.url} alt={`Imagen adjunta ${index+1}`} loading="lazy"/><span>Ampliar ↗</span></button>
      <figcaption><span>Imagen {index+1}</span><button type="button" disabled={busy} aria-label={`Quitar imagen ${index+1}`} onClick={()=>onRemove(item.id)}>Quitar</button></figcaption>
    </figure>)}</div>
    <dialog ref={dialog} className="notes-image-viewer" aria-label="Imagen ampliada" onClose={()=>setOpened(null)} onClick={e=>{if(e.target===e.currentTarget)dialog.current.close();}} onKeyDown={e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();setOpened(current=>(current+(e.key==='ArrowRight'?1:-1)+images.length)%images.length);}}}>
      {image&&<><header><span>Imagen {opened+1} de {images.length}</span><button type="button" aria-label="Cerrar imagen ampliada" onClick={()=>dialog.current.close()}>Cerrar ×</button></header><div className="notes-image-full"><img src={image.url} alt={`Imagen adjunta ${opened+1} ampliada`}/></div><footer><button type="button" disabled={images.length<2} onClick={()=>setOpened(current=>(current-1+images.length)%images.length)}>← Anterior</button><a href={image.url} target="_blank" rel="noreferrer">Abrir original ↗</a><button type="button" disabled={images.length<2} onClick={()=>setOpened(current=>(current+1)%images.length)}>Siguiente →</button></footer></>}
    </dialog>
  </section>;
}
export default function NotesWorkspace({api}) {
  const [notes,setNotes]=useState([]),[selected,setSelected]=useState(''),[draft,setDraft]=useState(null);
  const [filter,setFilter]=useState('all'),[query,setQuery]=useState(''),[sort,setSort]=useState('updated');
  const [mode,setMode]=useState('edit'),[dirtyFlag,setDirty]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState('Cargando…');
  const editor=useRef(null);
  const dirty=Boolean(dirtyFlag&&draft&&!draft.deletedAt&&noteContent(draft)!==noteContent(notes.find(note=>note.id===selected)||blank('General')));
  useEffect(()=>{let active=true;api('/calendar/notes').then(data=>{if(!active)return;setNotes(data.notes||[]);setStatus('');let recovered;try{recovered=JSON.parse(localStorage.getItem('flow-notes-draft')||'null');}catch{ /* Un borrador local ilegible no impide abrir las notas. */ }if(recovered?.draft&&typeof recovered.draft.body==='string'){setSelected(recovered.selected||'');setDraft({...blank('General'),...recovered.draft,title:recovered.draft.title||''});setDirty(true);setStatus('Borrador recuperado');return;}const first=(data.notes||[]).find(n=>!n.deletedAt);if(first){setSelected(first.id);setDraft({...blank('General'),...first,title:first.title||'',tags:first.tags||[],notebook:first.notebook||'General'});}}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[api]);
  useUnsavedChanges(dirty,'la nota abierta');
  useEffect(()=>{if(!draft)return;try{if(dirty)localStorage.setItem('flow-notes-draft',JSON.stringify({selected,draft}));else localStorage.removeItem('flow-notes-draft');}catch{ /* El guardado del servidor sigue disponible. */ }},[dirty,draft,selected]);
  const active=notes.filter(n=>!n.deletedAt),trash=notes.filter(n=>n.deletedAt);
  const notebooks=[...new Set(['General',...active.map(n=>n.notebook||'General')])].sort();
  const tags=[...new Set(active.flatMap(n=>n.tags||[]))].sort();
  const visible=notes.filter(n=>filter==='trash'?n.deletedAt:!n.deletedAt && (filter==='all'||filter==='pinned'&&n.pinned||filter.startsWith('book:')&&(n.notebook||'General')===filter.slice(5)||filter.startsWith('tag:')&&n.tags?.includes(filter.slice(4)))).filter(n=>[titleOf(n),n.body,...n.tags||[]].join(' ').toLocaleLowerCase().includes(query.toLocaleLowerCase())).sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||(sort==='title'?titleOf(a).localeCompare(titleOf(b),'es'):String(b.updatedAt).localeCompare(String(a.updatedAt))));
  function leave(){if(dirty&&!window.confirm('Hay cambios sin guardar. ¿Descartarlos?'))return false;localStorage.removeItem('flow-notes-draft');return true;}
  function changeFolder(next){
    if(busy||!leave())return;
    setFilter(next);setQuery('');setDirty(false);setError('');setStatus('');
    const matching=notes.filter(n=>next==='trash'?n.deletedAt:!n.deletedAt&&(next==='all'||next==='pinned'&&n.pinned||next.startsWith('book:')&&(n.notebook||'General')===next.slice(5)||next.startsWith('tag:')&&n.tags?.includes(next.slice(4))));
    const note=matching.find(n=>n.id===selected)||matching[0];
    setSelected(note?.id||'');setDraft(note?{...blank('General'),...note,title:note.title||'',tags:note.tags||[],notebook:note.notebook||'General'}:null);
  }
  async function favorite(){
    if(!draft||busy)return;
    const pinned=!draft.pinned;
    if(!selected){change({pinned});setStatus('Guarda la nota para añadirla a Favoritas.');return;}
    setBusy(true);setError('');try{const data=await api('/calendar/notes/'+encodeURIComponent(selected),{method:'PATCH',body:JSON.stringify({pinned})});setNotes(data.notes);setDraft(current=>({...current,pinned:data.note.pinned}));setStatus(data.note.pinned?'Añadida a Favoritas':'Quitada de Favoritas');}catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function moveToTrash(){
    if(!selected||!draft||busy||!leave())return;
    const deleted=!draft.deletedAt;setBusy(true);setError('');
    try{const data=await api('/calendar/notes/'+encodeURIComponent(selected),{method:'PATCH',body:JSON.stringify({deleted})});setNotes(data.notes);setDraft(data.note);setDirty(false);setFilter(deleted?'trash':'all');setQuery('');setStatus(deleted?'Nota movida a la papelera':'Nota restaurada');}catch(e){setError(e.message);}finally{setBusy(false);}
  }
  function open(note){if(busy||!leave())return;setSelected(note.id);setDraft({...blank('General'),...note,title:note.title||'',tags:note.tags||[],notebook:note.notebook||'General'});setDirty(false);setStatus('');setError('');}
  function change(patch){setDraft(n=>({...n,...patch}));setDirty(true);setStatus('');}
  function create(notebook){if(busy||!leave())return;if(notebook)setFilter('book:'+notebook);else if(filter==='trash')setFilter('all');setQuery('');setSelected('');setDraft(blank(notebook|| (filter.startsWith('book:')?filter.slice(5):'General')));setDirty(false);setStatus('Nueva nota');}
  async function save(patch={}){if(!draft||busy)return;setBusy(true);setError('');try{const data=await api('/calendar/notes'+(selected?'/'+encodeURIComponent(selected):''),{method:selected?'PATCH':'POST',body:JSON.stringify({...draft,...patch})});clearSavedNoteDraft(selected,draft);setNotes(data.notes);setSelected(data.note.id);setDraft(data.note);setDirty(false);setStatus('Guardado');}catch(e){setError(e.message);}finally{setBusy(false);}}
  async function erase(){if(!selected||!draft?.deletedAt||busy||!window.confirm('¿Borrar definitivamente «'+titleOf(draft)+'»? No podrás recuperar esta nota.'))return;setBusy(true);setError('');try{const data=await api('/calendar/notes/'+encodeURIComponent(selected)+'?permanent=true',{method:'DELETE'});clearSavedNoteDraft(selected,draft);setNotes(data.notes);setSelected('');setDraft(null);setDirty(false);setStatus('Nota borrada definitivamente');}catch(e){setError(e.message);}finally{setBusy(false);}}
  function format(before,after=''){const el=editor.current;if(!el)return;const start=el.selectionStart,end=el.selectionEnd;change({body:draft.body.slice(0,start)+before+draft.body.slice(start,end)+after+draft.body.slice(end)});requestAnimationFrame(()=>{el.focus();el.setSelectionRange(start+before.length,end+before.length);});}
  async function upload(event){const file=event.target.files?.[0];event.target.value='';if(!file)return;if(!/^image\/(jpeg|png|webp|gif)$/i.test(file.type)||file.size>8*1024*1024){setError('Elige una imagen JPG, PNG, GIF o WebP de hasta 8 MB.');return;}setBusy(true);try{const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});const data=await api('/calendar/notes/media',{method:'POST',body:JSON.stringify({dataUrl})});change({images:[...draft.images||[],data.image].slice(0,8)});}catch(e){setError(e.message||'No se pudo subir la imagen');}finally{setBusy(false);}}
  function exportNote(){const body='# '+titleOf(draft)+'\n\n'+draft.body+'\n\n'+(draft.images||[]).map(i=>'![]('+i.url+')').join('\n');const url=URL.createObjectURL(new Blob([body],{type:'text/markdown;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=titleOf(draft).replace(/[^\p{L}\p{N} _-]/gu,'').slice(0,80)+'.md';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  const heading=filter==='all'?'Todas las notas':filter==='pinned'?'Favoritas':filter==='trash'?'Papelera':filter.slice(filter.indexOf(':')+1);
  return <main className="flow-notes" onKeyDown={e=>{if((e.metaKey||e.ctrlKey)&&e.key==='s'){e.preventDefault();if(!draft?.deletedAt)save();}}}>
    <aside className="notes-sidebar"><header><span className="notes-kicker">TU ESPACIO DE TRABAJO</span><h2>Libreta</h2><button className="notes-primary" disabled={busy} onClick={()=>create()}>＋ Nueva nota</button></header>
      <nav aria-label="Organización de notas">{[['all','▤','Todas las notas',active.length],['pinned','☆','Favoritas',active.filter(n=>n.pinned).length]].map(([key,icon,label,count])=><button key={key} className={filter===key?'active':''} onClick={()=>changeFolder(key)}><span className="notes-ico" aria-hidden="true">{icon}</span>{label}<small>{count}</small></button>)}
      <div className="notes-group-title">CUADERNOS <button aria-label="Nueva nota en otro cuaderno" title="El cuaderno se crea al guardar su primera nota" onClick={()=>{const name=window.prompt('Nombre del cuaderno para la nueva nota (se crea al guardarla)');if(name?.trim())create(name.trim().slice(0,100));}}>＋</button></div>
      {notebooks.map(name=><button key={name} className={filter==='book:'+name?'active':''} onClick={()=>changeFolder('book:'+name)}><span className="notes-ico" aria-hidden="true">▱</span>{name}<small>{active.filter(n=>(n.notebook||'General')===name).length}</small></button>)}
      <div className="notes-group-title">ETIQUETAS</div>{tags.length?tags.map(tag=><button key={tag} className={filter==='tag:'+tag?'active':''} onClick={()=>changeFolder('tag:'+tag)}># {tag}</button>):<p className="notes-hint">Añade etiquetas al editar una nota.</p>}
      <button className={filter==='trash'?'active':''} onClick={()=>changeFolder('trash')}><span className="notes-ico" aria-hidden="true">♲</span>Papelera<small>{trash.length}</small></button></nav>
    </aside>
    <section className="notes-index" aria-label="Lista de notas"><header><h3>{heading}<small>{visible.length}</small></h3><input aria-label="Buscar notas" type="search" placeholder="Buscar en tus notas…" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="Ordenar notas" value={sort} onChange={e=>setSort(e.target.value)}><option value="updated">Última modificación</option><option value="title">Título A–Z</option></select></header>
      <div className="notes-index-items">{visible.map(note=><button key={note.id} className={'notes-card '+(selected===note.id?'selected':'')} onClick={()=>open(note)}><strong>{note.pinned?'★ ':''}{titleOf(note)}</strong><p>{note.body?.replace(/[#*`>]/g,'').slice(0,150)||'Sin contenido'}</p><small>{new Date(note.updatedAt||note.createdAt).toLocaleDateString('es-ES')} · {note.notebook||'General'}{note.images?.length?' · ▧ '+note.images.length:''}</small></button>)}{!visible.length&&<p className="notes-hint">{query?'Sin resultados.':'No hay notas en este apartado.'}</p>}</div>
    </section>
    <section className="notes-detail" aria-label="Editor de notas">{error&&<div role="alert" className="notice error">{error}</div>}{draft?<>
      <header className="notes-detail-actions"><span role="status">{busy?'Guardando…':dirty?'Cambios sin guardar':status}</span><div><button disabled={busy} onClick={favorite}>{draft.pinned?'★ Favorita':'☆ Favorita'}</button><button onClick={exportNote}>Exportar .md</button>{selected&&<button disabled={busy} onClick={moveToTrash}>{draft.deletedAt?'Restaurar':'Borrar'}</button>}{selected&&draft.deletedAt&&<button disabled={busy} onClick={erase}>Borrar definitivamente</button>}<button className="notes-primary" disabled={busy||Boolean(draft.deletedAt)||!dirty||(!draft.title.trim()&&!draft.body.trim()&&!draft.images?.length)} onClick={()=>save()}>Guardar</button></div></header>
      {draft.deletedAt&&<p className="notes-trash-banner">Esta nota está en la papelera. Restáurala para editarla o bórrala definitivamente.</p>}
      <input className="notes-title" aria-label="Título de la nota" disabled={busy||Boolean(draft.deletedAt)} placeholder="Sin título" maxLength={200} value={draft.title||''} onChange={e=>change({title:e.target.value})}/>
      <div className="notes-metadata"><label>Cuaderno<input list="flow-notebooks" disabled={busy||Boolean(draft.deletedAt)} value={draft.notebook||'General'} maxLength={100} onChange={e=>change({notebook:e.target.value})}/><datalist id="flow-notebooks">{notebooks.map(n=><option key={n} value={n}/>)}</datalist></label><label>Etiquetas<input placeholder="ideas, trabajo, referencias" disabled={busy||Boolean(draft.deletedAt)} value={draft.tags.join(',')} onChange={e=>change({tags:e.target.value.split(',')})}/></label></div>
      <div className="notes-formatbar"><div>{[['Negrita','B','**','**'],['Cursiva','I','*','*'],['Título','H2','\n## ',''],['Lista','≡','\n- ',''],['Lista de tareas','☑','\n- [ ] ',''],['Cita','❝','\n> ',''],['Enlace','↗','[','](https://)'],['Código','</>','`','`']].map(([label,text,before,after])=><button key={label} title={label} aria-label={label} disabled={mode==='preview'||busy||Boolean(draft.deletedAt)} onClick={()=>format(before,after)}>{text}</button>)}<label className="notes-upload"><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={busy||Boolean(draft.deletedAt)||(draft.images?.length||0)>=8} onChange={upload}/>＋ Imagen</label></div><div role="group" aria-label="Vista del editor">{[['edit','Editar'],['preview','Leer']].map(([key,text])=><button key={key} aria-pressed={mode===key} className={mode===key?'active':''} onClick={()=>setMode(key)}>{text}</button>)}</div></div>
      <div className={'notes-writing notes-mode-'+mode+(draft.images?.length?' notes-with-images':'')}>{mode!=='preview'&&<textarea ref={editor} aria-label="Contenido de la nota" disabled={busy||Boolean(draft.deletedAt)} spellCheck placeholder="Escribe aquí. Puedes usar Markdown, listas y casillas de tareas…" maxLength={100000} value={draft.body} onChange={e=>change({body:e.target.value})}/ >}{mode!=='edit'&&<article className="notes-preview" aria-label="Vista previa"><Markdown remarkPlugins={[remarkGfm]}>{draft.body||'*La vista previa de tu nota aparecerá aquí.*'}</Markdown></article>}</div>
      {!!draft.images?.length&&<NoteImages key={selected||'new'} images={draft.images} busy={busy||Boolean(draft.deletedAt)} onRemove={id=>change({images:draft.images.filter(i=>i.id!==id)})}/>}

      <footer className="notes-detail-footer"><span>{draft.body.trim()?draft.body.trim().split(/\s+/).length:0} palabras · {draft.body.length.toLocaleString('es-ES')} caracteres</span><span>Markdown · ⌘/Ctrl + S para guardar</span></footer>
    </>:<div className="notes-welcome"><span>▤</span><h2>Tus ideas, en su sitio</h2><p>Elige una nota o empieza una nueva.<br/>Organízalas en cuadernos y encuentra cada idea por sus etiquetas.</p><button className="notes-primary" onClick={()=>create()}>Crear una nota</button></div>}</section>
  </main>;
}
