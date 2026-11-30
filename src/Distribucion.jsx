import { useEffect, useState } from 'react';
const cardStyle = {background:'#f7f9f8',border:'1px solid #d6dfda',borderRadius:12,padding:20,marginBlock:18};
const empty = {tipo:'texto',titulo:'',contenido:'',mediaUrl:'',enlace:''};
const plain = value => new DOMParser().parseFromString(String(value || '').replace(/<br\s*\/?\s*>|<\/(p|div|li|h[1-6])>/gi, '\n'),'text/html').body.textContent || '';
const fecha = value => value ? new Date(value).toLocaleDateString('es-ES') : 'Sin fecha';
function Variante({pieza,version,targets,api,open,notify}) {
  const [texto,setTexto]=useState(version.texto);const [published,setPublished]=useState(version.publicada||'');const [busy,setBusy]=useState(false);
  const guardar=async abrir=>{setBusy(true);try {await api(`/distribucion/piezas/${pieza.id}/${encodeURIComponent(version.targetId)}`,{method:'PATCH',body:JSON.stringify({texto})});
    if(abrir)open({source:'publication',targetId:version.publicationTarget||version.targetId,caption:texto,imageUrl:pieza.tipo==='video'?'':version.mediaUrl,videoUrl:pieza.tipo==='video'&&['youtube','tiktok'].includes(version.targetId)?version.mediaUrl:'',linkUrl:pieza.enlace,linkedinMode:version.linkedinMode||'post',blogArticleDraft:version.targetId==='blog'?{slug:'',title:pieza.titulo,excerpt:plain(texto).slice(0,250),lede:plain(texto).slice(0,250)}:undefined,updatedAt:Date.now()});else notify('Versión guardada.');
  }catch(e){notify(e.message,true);}finally{setBusy(false);}};
  return <details className="vis-text-generator"><summary>{targets.find(t=>t.id===version.targetId)?.name || version.targetId} · versión para revisar</summary>
    <textarea aria-label={`Texto para ${version.targetId}`} rows={8} value={texto} maxLength={20000} onChange={e=>setTexto(e.target.value)} />
    {version.pendientes?.map((p,i)=><p key={i} className="est-pie">{p}</p>)}
    <div className="vis-acciones"><button type="button" className="button" disabled={busy||!texto.trim()} onClick={()=>guardar(false)}>Guardar versión</button>{!version.manual&&<button type="button" className="button" disabled={busy||!texto.trim()} onClick={()=>guardar(true)}>Revisar y publicar en Publicación →</button>}
    {version.manual&&<><button type="button" className="button" onClick={async()=>{try{await navigator.clipboard.writeText(texto);notify('Artículo adaptado copiado.');}catch{notify('Selecciona el texto para copiarlo.',true);}}}>Copiar artículo adaptado</button><a className="button" href={version.url} target="_blank" rel="noreferrer">Abrir sitio para publicar ↗</a></>}</div>
    {version.manual&&<><p><strong>Formato y normas:</strong> {version.reglas}</p><label>Enlace del artículo publicado manualmente<input type="url" value={published} onChange={e=>setPublished(e.target.value)}/></label><button type="button" disabled={busy||!published} onClick={async()=>{setBusy(true);try{await api(`/distribucion/piezas/${pieza.id}/${encodeURIComponent(version.targetId)}/entrega`,{method:'POST',body:JSON.stringify({url:published})});notify('Publicación registrada por ti.');}catch(e){notify(e.message,true);}finally{setBusy(false);}}}>Registrar publicación manual</button></>}
    {!version.manual&&<p className="est-pie">Abre el editor existente con este texto y archivo. Allí ajustas formato, compruebas el canal y publicas o programas. Abrirlo no publica.</p>}
  </details>;
}
export default function Distribucion({api,onOpenPublication}) {
  const [data,setData]=useState(null),[source,setSource]=useState(empty),[canales,setCanales]=useState(['linkedin_article','blog']),[busy,setBusy]=useState(''),[msg,setMsg]=useState(null),[tab,setTab]=useState('adaptar'),[topic,setTopic]=useState(''),[library,setLibrary]=useState([]),[site,setSite]=useState({name:'',url:'',reglas:''});
  const notify=(text,error=false)=>setMsg({text,error});
  const load=async()=>{const r=await api('/distribucion');setData(r);return r;};
  useEffect(()=>{let alive=true;api('/distribucion').then(r=>alive&&setData(r)).catch(e=>alive&&setMsg({text:e.message,error:true}));return()=>{alive=false;};},[api]);
  const run=async(key,fn)=>{setBusy(key);setMsg(null);try{await fn();}catch(e){notify(e.message,true);}finally{setBusy('');}};
  const update=(key,value)=>setSource(s=>({...s,[key]:value}));
  const upload=e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;run('upload',async()=>{
    const video=f.type.startsWith('video/');if(!['image/jpeg','image/png','image/webp','video/mp4','video/webm','video/quicktime'].includes(f.type))throw new Error('Usa JPG, PNG, WebP, MP4, WebM o MOV.');
    if(f.size>(video?100:8)*1024*1024)throw new Error(video?'Máximo 100 MB.':'Máximo 8 MB.');
    const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('No se pudo leer el archivo.'));reader.readAsDataURL(f);});
    const r=await api('/publications/media',{method:'POST',body:JSON.stringify({dataUrl,name:f.name,type:f.type})});setSource(s=>({...s,tipo:video?'video':'imagen',mediaUrl:r.url,titulo:s.titulo||f.name}));setCanales(video?['youtube','tiktok']:['instagram','pinterest']);notify('Archivo cargado en la biblioteca de Publicación. Añade una descripción o transcripción.');
  });};
  const chooseArticle=slug=>run('article',async()=>{const r=await api('/blog/articles?slug='+encodeURIComponent(slug));const a=r.article||r.articles?.find(a=>a.slug===slug);if(!a)throw new Error('No se pudo cargar el artículo.');setSource({tipo:'texto',titulo:a.title||'',contenido:plain(a.body||a.content||a.lede||a.excerpt),mediaUrl:a.image_url||'',enlace:a.url||''});setTab('adaptar');notify('Artículo cargado. Revisa que esté completo antes de adaptar.');});
  if(!data)return <p>{msg?.text || 'Cargando Distribución…'}</p>;
  const targets=data.targets||[];const diag=data.diagnostico;
  return <section className="panel est-panel">
    <div className="est-panel-cab"><h3>Distribución</h3><div className="vis-acciones"><button type="button" className="button" aria-pressed={tab==='adaptar'} onClick={()=>setTab('adaptar')}>Adaptar y distribuir</button><button type="button" className="button" aria-pressed={tab==='necesidades'} onClick={()=>setTab('necesidades')}>Necesidades y actualidad</button></div></div>
    {msg&&<p role="status" className={`publication-feedback ${msg.error?'error':'success'}`}>{msg.text}</p>}
    {data.errores?.map(e=><p key={e} className="est-pie">{e}</p>)}
    <div hidden={tab!=='adaptar'}>
      <details className="vis-text-generator"><summary>Usar contenido que ya tengo en Flow</summary>
        <label>Artículo del blog<select value="" disabled={Boolean(busy)} onChange={e=>e.target.value&&chooseArticle(e.target.value)}><option value="">Selecciona un artículo…</option>{data.articulos.map(a=><option key={a.slug} value={a.slug}>{a.title}</option>)}</select></label>
        <label>Borrador de Visibilidad<select value="" disabled={Boolean(busy)} onChange={e=>{const b=data.borradores.find(b=>b.id===e.target.value);if(b)setSource({tipo:'texto',titulo:b.titulo,contenido:plain(b.cuerpo),mediaUrl:'',enlace:b.url||''});}}><option value="">Selecciona un borrador…</option>{data.borradores.map(b=><option key={b.id} value={b.id}>{b.titulo}</option>)}</select></label>
        <label>Publicación guardada<select value="" disabled={Boolean(busy)} onChange={e=>{const p=data.posts.find(p=>p.id===e.target.value);if(p){const video=p.videoUrl||/\.(mp4|webm|mov)(\?|$)/i.test(p.imageUrl||'');setSource({tipo:video?'video':p.imageUrl?'imagen':'texto',titulo:plain(p.caption).slice(0,100)||'Publicación',contenido:plain(p.caption),mediaUrl:p.videoUrl||p.imageUrl||'',enlace:''});}}}><option value="">Selecciona una publicación…</option>{data.posts.map(p=><option key={p.id} value={p.id}>{p.targetId} · {p.status} · {String(p.caption||'Sin texto').slice(0,85)}</option>)}</select></label>
        <button type="button" className="button" disabled={Boolean(busy)} onClick={()=>run('library',async()=>setLibrary((await api('/publications/library?target=instagram')).items||[]))}>Cargar biblioteca de imágenes y vídeos</button>
        {library.length>0&&<label>Archivo de la biblioteca<select value="" onChange={e=>{const item=library.find(i=>i.url===e.target.value);if(item){const video=item.kind==='video'||/\.(mp4|webm|mov)(\?|$)/i.test(item.url);setSource(s=>({...s,tipo:video?'video':'imagen',mediaUrl:item.url,titulo:s.titulo||item.name}));}}}><option value="">Selecciona un archivo…</option>{library.map((i,n)=><option key={i.url+n} value={i.url}>{i.name||i.url}</option>)}</select></label>}
      </details>
      <div className="publication-draft-panel" style={cardStyle}><h4>1 · Pieza original</h4>
        <label>Tipo<select value={source.tipo} onChange={e=>update('tipo',e.target.value)}><option value="texto">Artículo o texto</option><option value="imagen">Imagen</option><option value="video">Vídeo</option></select></label>
        <label>Título<input value={source.titulo} maxLength={160} onChange={e=>update('titulo',e.target.value)} /></label>
        <label>{source.tipo==='video'?'Transcripción o descripción del vídeo':source.tipo==='imagen'?'Descripción y contexto de la imagen':'Contenido completo del artículo'}<textarea rows={9} maxLength={20000} value={source.contenido} onChange={e=>update('contenido',e.target.value)} /></label>
        <label>Enlace de origen o destino (opcional)<input type="url" value={source.enlace} onChange={e=>update('enlace',e.target.value)} placeholder="https://…" /></label>
        <p className="est-pie">Para un artículo externo pega su texto y añade el enlace. No se extrae contenido de cualquier web automáticamente.</p>
        <label>Imagen o vídeo de acompañamiento<input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" disabled={Boolean(busy)} onChange={upload}/></label>
        <label>URL del archivo (opcional)<input type="url" value={source.mediaUrl} onChange={e=>update('mediaUrl',e.target.value)}/></label>
        {source.mediaUrl&&(source.tipo==='video'?<video src={source.mediaUrl} controls preload="metadata" style={{maxWidth:'100%',maxHeight:240}}/>:<img src={source.mediaUrl} alt="Pieza original" style={{maxWidth:'100%',maxHeight:240}}/>)}
        <p className="est-pie">Las imágenes y vídeos se adaptan a partir de tu descripción. No se generan cortes ni subtítulos automáticamente.</p>
      </div>
      <details className="vis-text-generator"><summary>Sitios donde publicar artículos · añadir comunidad o foro</summary><p>Son destinos para publicar un artículo propio o una versión adaptada. Las conversaciones de Hacker News y otros avisos siguen en Avisos.</p>
        {targets.filter(t=>t.manual).map(t=><article key={t.id} style={cardStyle}><strong>{t.name} · entrega manual</strong><p>{t.reglas}</p><a href={t.normas||t.url} target="_blank" rel="noreferrer">Ver sitio y comprobar normas ↗</a>{t.id.startsWith('sitio-')&&<button type="button" disabled={Boolean(busy)} onClick={()=>run('site-delete',async()=>{await api('/distribucion/sitios/'+t.id,{method:'DELETE'});await load();})}>Quitar sitio</button>}</article>)}
        <label>Nombre del sitio<input value={site.name} onChange={e=>setSite(s=>({...s,name:e.target.value}))}/></label><label>URL de la comunidad o su editor<input type="url" value={site.url} onChange={e=>setSite(s=>({...s,url:e.target.value}))}/></label><label>Normas, temática, longitud y formato<textarea rows={4} value={site.reglas} onChange={e=>setSite(s=>({...s,reglas:e.target.value}))}/></label><button type="button" disabled={Boolean(busy)||!site.name||!site.url||!site.reglas} onClick={()=>run('site',async()=>{await api('/distribucion/sitios',{method:'POST',body:JSON.stringify(site)});await load();setSite({name:'',url:'',reglas:''});notify('Sitio añadido. Ya puedes adaptar el artículo para él.');})}>Añadir sitio de publicación</button>
      </details>
      <fieldset disabled={Boolean(busy)} className="publication-draft-panel" style={cardStyle}><legend>2 · Destinos de Publicación</legend>{targets.map(t=><label key={t.id} style={{display:'inline-flex',gap:8,margin:12}}><input type="checkbox" checked={canales.includes(t.id)} onChange={e=>setCanales(c=>e.target.checked?[...c,t.id]:c.filter(id=>id!==t.id))}/>{t.name}{t.manual?' · manual':''}</label>)}</fieldset>
      <button type="button" className="button" disabled={Boolean(busy)||!source.titulo.trim()||!source.contenido.trim()||!canales.length} onClick={()=>run('adapt',async()=>{const r=await api('/distribucion/preparar',{method:'POST',body:JSON.stringify({...source,canales})});await load();notify(r.fallidos.length?'Versiones guardadas; faltan: '+r.fallidos.join(', '):'Versiones guardadas. Abre cada destino para revisar y publicar.',Boolean(r.fallidos.length));})}>{busy==='adapt'?'Adaptando…':'Preparar versiones para los destinos'}</button>
      <h4>3 · Piezas preparadas</h4>
      {!data.piezas.length&&<p className="est-vacio">Todavía no hay piezas distribuidas. Prepara la primera arriba.</p>}
      {data.piezas.map(p=><details className="vis-text-generator" key={p.id}><summary>{p.titulo} · {p.versiones.length} destinos · {fecha(p.fecha)}</summary>
        {p.versiones.map(v=><Variante key={p.id+v.targetId} pieza={p} version={v} targets={targets} api={api} open={onOpenPublication} notify={notify}/>)}
        <button type="button" className="button danger" disabled={Boolean(busy)} onClick={()=>{if(window.confirm('¿Borrar esta pieza y sus adaptaciones guardadas? No elimina publicaciones externas.'))run('delete',async()=>{await api('/distribucion/piezas/'+p.id,{method:'DELETE'});await load();});}}>Borrar pieza</button>
      </details>)}
    </div>
    <div hidden={tab!=='necesidades'}>
      <p>Revisa lo que ya has hecho, propone piezas que faltan y busca noticias relacionadas de los últimos siete días. El historial consultado es parcial y no incluye las métricas externas de alcance.</p>
      <label>Temas para consultar la actualidad<input value={topic} maxLength={160} onChange={e=>setTopic(e.target.value)} placeholder="IA, herramientas digitales, productividad…"/></label>
      <button type="button" className="button" disabled={Boolean(busy)} onClick={()=>run('needs',async()=>{await api('/distribucion/necesidades',{method:'POST',body:JSON.stringify({tema:topic})});await load();notify('Necesidades y propuestas guardadas.');})}>{busy==='needs'?'Analizando material y actualidad…':'Detectar necesidades y temas actuales'}</button>
      {diag&&<><p className="est-pie">Consulta: {fecha(diag.fecha)} · {diag.muestra.publicaciones} publicaciones, {diag.muestra.articulos} artículos y {diag.muestra.borradores} borradores. {diag.nota}</p>{diag.errorNoticias&&<p role="status">{diag.errorNoticias}</p>}
        {diag.acciones.map(a=><details className="vis-text-generator" key={a.id}><summary>{a.prioridad.toUpperCase()} · {a.tipo} · {a.titulo}</summary><p><strong>Qué preparar:</strong> {a.que}</p><p><strong>Cómo:</strong> {a.como}</p><p><strong>Por qué:</strong> {a.motivo}</p><p><strong>Destinos:</strong> {a.canales.map(id=>targets.find(t=>t.id===id)?.name||id).join(', ')}</p>
          <ul>{a.fuentes.map(f=><li key={f.id}>{f.url?<a href={f.url} target="_blank" rel="noreferrer">{f.titulo}</a>:f.titulo} · {f.tipo}{f.fuente?' · '+f.fuente:''}{f.fecha?' · '+fecha(f.fecha):''}</li>)}</ul>{!a.fuentes.length&&<p className="est-pie">Hipótesis editorial sin fuente específica.</p>}
          <button type="button" className="button" onClick={()=>{setSource({...empty,titulo:a.titulo,contenido:a.semilla||a.que+'\n\n'+a.como});setCanales(a.canales);setTab('adaptar');notify(a.tipo==='imagen'||a.tipo==='video'?'Brief cargado. Prepara el archivo sugerido o usa las herramientas del editor de Publicación antes de publicar.':'Brief cargado. Añade los hechos y el contenido original antes de adaptar.');}}>Usar propuesta como brief</button>
        </details>)}
        <details className="vis-text-generator"><summary>Fuentes recientes consultadas · {diag.noticias.length}</summary><ul>{diag.noticias.map(n=><li key={n.url}><a href={n.url} target="_blank" rel="noreferrer">{n.titulo}</a> · {n.fuente} · {fecha(n.fecha)}</li>)}</ul></details>
      </>}
    </div>
  </section>;
}
