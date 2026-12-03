import { useEffect, useRef, useState } from 'react';
import ContentLibrary from './ContentLibrary.jsx';
import { contentPlainText as plain } from './content-library.mjs';
import useUnsavedChanges from './useUnsavedChanges.js';
const cardStyle = {background:'var(--c-surface-2)',border:'1px solid var(--c-line)',borderRadius:8,padding:20,marginBlock:18};
const empty = {tipo:'texto',titulo:'',contenido:'',mediaUrl:'',enlace:''};
const defaultChannels = ['linkedin'];
const workspaceKey = 'flow-distribution-workspace-v1';
const versionKey = (piece, target) => 'flow-distribution-version-v1:' + piece + ':' + target;
const fecha = value => value ? new Date(value).toLocaleDateString('es-ES') : 'Sin fecha';
const signature = (source, canales) => JSON.stringify({source,canales});
function readLocal(key) { try { return JSON.parse(window.localStorage.getItem(key) || 'null'); } catch { return null; } }
function saveLocal(key, value) { try { if (value) window.localStorage.setItem(key,JSON.stringify(value)); else window.localStorage.removeItem(key); return true; } catch { return false; } }
function restoredWorkspace() {
  const saved = readLocal(workspaceKey);
  return saved && saved.source && typeof saved.source.contenido === 'string' && Array.isArray(saved.canales) ? saved : null;
}
function Variante({pieza,version,targets,api,open,notify}) {
  const key = versionKey(pieza.id, version.targetId);
  const [recovery] = useState(() => { const value=readLocal(key); return value&&typeof value.texto==='string'&&typeof value.published==='string'?value:null; });
  const matchingRecovery = recovery && recovery.baseText === version.texto && (recovery.basePublished || '') === (version.publicada || '');
  const [texto,setTexto] = useState(matchingRecovery ? recovery.texto : version.texto);
  const [published,setPublished] = useState(matchingRecovery ? recovery.published : version.publicada || '');
  const [savedText,setSavedText] = useState(version.texto), [savedPublished,setSavedPublished] = useState(version.publicada || '');
  const [busy,setBusy] = useState(false), [recoveryError,setRecoveryError] = useState(false), [recoveryOffered,setRecoveryOffered] = useState(Boolean(recovery && !matchingRecovery));
  const [feedback,setFeedback]=useState(version.feedback||null);
  const lineage=Object.fromEntries(['opportunityId','sourceUrl','contextUrl'].map(k=>[k,version[k]||pieza[k]||'']));
  const feedbackLabel=value=>!value?'':value.status==='learned'?`${value.lessonCount} lecciones extraídas. Puedes revisarlas en Mi voz.`:value.status==='no_lessons'?'Corrección guardada sin lecciones nuevas.':value.status==='unchanged'?'No hay cambios de texto.':value.stored?'Texto guardado; el análisis falló. Puedes reintentarlo.':'Texto guardado; no se pudo registrar la corrección en Cerebro.';
  const targetName = targets.find(t=>t.id===version.targetId)?.name || version.name || 'este destino';
  const dirty = texto !== savedText || published !== savedPublished;
  const clearPending = useUnsavedChanges(dirty, 'la versión de '+targetName);
  useEffect(() => {
    if (recoveryOffered) return;
    const ok = saveLocal(key, dirty ? {texto,published,baseText:savedText,basePublished:savedPublished,updatedAt:new Date().toISOString()} : null);
    setRecoveryError(!ok);
  },[key,texto,published,savedText,savedPublished,dirty,recoveryOffered]);
  const guardar=async abrir=>{setBusy(true);try {
    const result=await api(`/distribucion/piezas/${pieza.id}/${encodeURIComponent(version.targetId)}`,{method:'PATCH',body:JSON.stringify({texto})});
    setFeedback(result.feedback||null);
    setSavedText(texto);
    if(abrir) {
      if (published !== savedPublished && !window.confirm('El enlace de publicación manual no está registrado. ¿Abrir el editor conservando la copia local?')) return;
      clearPending();
      open({source:'publication',targetId:version.publicationTarget||version.targetId,targetName,manual:Boolean(version.manual),communityUrl:version.communityUrl||version.url,rulesUrl:version.rulesUrl,participationType:version.participationType,...lineage,sourcePieceId:pieza.id,sourceVersionId:version.id||pieza.id+':'+version.targetId,originalCaption:result.feedback?.ok?texto:(result.version?.originalTexto??version.originalTexto??savedText),feedback:result.feedback,caption:texto,imageUrl:pieza.tipo==='video'?'':version.mediaUrl,videoUrl:pieza.tipo==='video'&&['youtube','tiktok'].includes(version.targetId)?version.mediaUrl:'',linkUrl:pieza.enlace,linkedinMode:version.linkedinMode||'post',blogArticleDraft:version.targetId==='blog'?{slug:'',title:pieza.titulo,excerpt:plain(texto).slice(0,250),lede:plain(texto).slice(0,250)}:undefined,updatedAt:Date.now()});
    } else notify('Versión de '+targetName+' guardada en Flow. '+feedbackLabel(result.feedback),result.feedback?.ok===false);
  }catch(e){notify(e.message,true);}finally{setBusy(false);}};
  return <details className="vis-text-generator"><summary>{targetName} · {dirty?'Cambios sin guardar':version.publicada?'Publicación registrada':'Versión guardada para revisar'}</summary>
    <p className={'distribution-version-state'+(dirty?' is-dirty':'')} role="status">{dirty ? recoveryError?'Cambios sin guardar. No se pudo conservar una copia local: guarda la versión antes de salir.':'Cambios sin guardar en Flow · copia recuperable en este navegador.' : 'Guardado en Flow.'}</p>
    {matchingRecovery && dirty && <p className="est-pie">Se han recuperado tus correcciones de este navegador.</p>}
    {recoveryOffered && <div className="distribution-workspace-state"><span>Hay una copia local anterior. La versión guardada en Flow ha cambiado.</span><button type="button" onClick={()=>{if(dirty&&!window.confirm('¿Sustituir el texto abierto por la copia local anterior?'))return;setTexto(recovery.texto || '');setPublished(recovery.published || '');setRecoveryOffered(false);}}>Recuperar copia local</button><button type="button" onClick={()=>{saveLocal(key,null);setRecoveryOffered(false);}}>Conservar versión de Flow</button></div>}
    <textarea aria-label={`Texto para ${targetName}`} rows={8} value={texto} maxLength={20000} onChange={e=>setTexto(e.target.value)} />
    {feedback&&<p role="status" className={feedback.ok===false?'notice error':'est-pie'}>{feedbackLabel(feedback)}{feedback.error?' '+feedback.error:''}</p>}
    {version.pendientes?.map((p,i)=><p key={i} className="est-pie">{p}</p>)}
    <div className="vis-acciones"><button type="button" className="button" disabled={busy||!texto.trim()||texto===savedText} onClick={()=>guardar(false)}>{busy?'Guardando…':'Guardar versión'}</button><button type="button" className="button" disabled={busy||!texto.trim()} onClick={()=>guardar(true)}>Revisar en Publicación →</button>
    {version.manual&&<><button type="button" className="button" onClick={async()=>{try{await navigator.clipboard.writeText(texto);notify('Artículo adaptado copiado.');}catch{notify('Selecciona el texto para copiarlo.',true);}}}>Copiar artículo adaptado</button><a className="button" href={version.url} target="_blank" rel="noreferrer">Abrir sitio para publicar ↗</a></>}</div>
    {version.manual&&<><p><strong>Formato y normas:</strong> {version.reglas}</p><label>Enlace del artículo publicado manualmente<input type="url" value={published} onChange={e=>setPublished(e.target.value)}/></label><button type="button" disabled={busy||!published||published===savedPublished} onClick={async()=>{setBusy(true);try{const saved=await api(`/distribucion/piezas/${pieza.id}/${encodeURIComponent(version.targetId)}`,{method:'PATCH',body:JSON.stringify({texto})});setSavedText(texto);setFeedback(saved.feedback||null);const delivery=await api(`/distribucion/piezas/${pieza.id}/${encodeURIComponent(version.targetId)}/entrega`,{method:'POST',body:JSON.stringify({url:published})});setSavedPublished(published);notify('Publicación manual registrada.'+(delivery.calendarError?' Calendario pendiente: '+delivery.calendarError:''),Boolean(delivery.calendarError));}catch(e){notify(e.message,true);}finally{setBusy(false);}}}>Registrar publicación manual</button></>}
    {!version.manual&&<p className="est-pie">Guarda esta versión y abre el editor con su texto y archivo. Allí revisas y publicas o programas. Abrirlo no publica.</p>}
  </details>;
}
export default function Distribucion({api,onOpenPublication,onOpenRadar}) {
  const [recovery] = useState(restoredWorkspace);
  const [data,setData] = useState(null), [source,setSource] = useState(recovery?.source || empty), [canales,setCanales] = useState(recovery?.canales || defaultChannels), [busy,setBusy] = useState(''), [msg,setMsg] = useState(null), [tab,setTab] = useState('adaptar'), [library,setLibrary] = useState([]), [site,setSite] = useState({name:'',url:'',reglas:'',rssUrl:'',rulesUrl:''});
  const [sourceOrigin,setSourceOrigin] = useState(recovery?.origin || null), [preparedSignature,setPreparedSignature] = useState(recovery?.preparedSignature || ''), [storageError,setStorageError] = useState(false);
  const [libraryOpen,setLibraryOpen] = useState(false);
  const sourceRef = useRef(null);
  const hasSource = Boolean(source.titulo || source.contenido || source.mediaUrl || source.enlace);
  const sourceDirty = hasSource && signature(source,canales) !== preparedSignature;
  const clearSourcePending = useUnsavedChanges(sourceDirty, 'el material de Distribución');
  useEffect(() => { setStorageError(!saveLocal(workspaceKey, hasSource ? {source,canales,origin:sourceOrigin,preparedSignature,updatedAt:new Date().toISOString()} : null)); },[source,canales,sourceOrigin,preparedSignature,hasSource]);
  const notify=(text,error=false)=>setMsg({text,error});
  const load=async()=>{const r=await api('/distribucion');setData(r);return r;};
  useEffect(()=>{let alive=true;api('/distribucion').then(r=>alive&&setData(r)).catch(e=>alive&&setMsg({text:e.message,error:true}));return()=>{alive=false;};},[api]);
  const run=async(key,fn)=>{setBusy(key);setMsg(null);try{await fn();}catch(e){notify(e.message,true);}finally{setBusy('');}};
  const update=(key,value)=>setSource(s=>({...s,[key]:value}));
  function canReplaceSource() { return !sourceDirty || window.confirm('¿Sustituir el material que estás editando? Todavía no has guardado sus nuevas versiones en Flow.'); }
  function replaceSource(next, origin=null, nextChannels) {
    setSource(next); setSourceOrigin(origin); setPreparedSignature('');
    if (nextChannels) setCanales(nextChannels);
    setTab('adaptar'); setLibraryOpen(false);
    requestAnimationFrame(()=>sourceRef.current?.scrollIntoView({block:'start'}));
  }
  const upload=e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;run('upload',async()=>{
    const video=f.type.startsWith('video/');if(!['image/jpeg','image/png','image/webp','video/mp4','video/webm','video/quicktime'].includes(f.type))throw new Error('Usa JPG, PNG, WebP, MP4, WebM o MOV.');
    if(f.size>(video?100:8)*1024*1024)throw new Error(video?'Máximo 100 MB.':'Máximo 8 MB.');
    const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('No se pudo leer el archivo.'));reader.readAsDataURL(f);});
    const r=await api('/publications/media',{method:'POST',body:JSON.stringify({dataUrl,name:f.name,type:f.type})});setSource(s=>({...s,tipo:video?'video':'imagen',mediaUrl:r.url,titulo:s.titulo||f.name}));setCanales(video?['youtube','tiktok']:['instagram','pinterest']);notify('Archivo cargado. Añade una descripción o transcripción antes de adaptar.');
  });};
  const useContent=item=>{
    const metadata=value=>Object.fromEntries(['opportunityId','sourceUrl','contextUrl','sourcePieceId','sourceVersionId'].filter(key=>typeof value?.[key]==='string'&&value[key].trim()).map(key=>[key,value[key]]));
    if(item.type!=='file'&&!canReplaceSource())return;
    if(item.type==='file'&&source.mediaUrl&&source.mediaUrl!==item.mediaUrl&&!window.confirm('¿Sustituir el archivo de la pieza? El título y el texto se conservan.'))return;
    run('content',async()=>{
      if(item.type==='article') {
        const r=await api('/blog/articles?slug='+encodeURIComponent(item.raw.slug));const a=r.article||r.articles?.find(a=>a.slug===item.raw.slug);if(!a)throw new Error('No se pudo cargar el artículo.');
        replaceSource({...metadata(item.raw),...metadata(a),tipo:'texto',titulo:a.title||item.title,contenido:plain(a.body||a.content||a.lede||a.excerpt),mediaUrl:a.image_url||'',enlace:a.url||item.sourceUrl}, {title:item.title,channel:item.channelName,date:item.date});
      } else if(item.type==='file') {
        setSource(s=>({...s,tipo:item.kind,mediaUrl:item.mediaUrl,titulo:s.titulo||item.title}));setLibraryOpen(false);requestAnimationFrame(()=>sourceRef.current?.scrollIntoView({block:'start'}));
      } else replaceSource({...metadata(item.raw),tipo:item.kind,titulo:item.title,contenido:item.text,mediaUrl:item.mediaUrl,enlace:item.sourceUrl},{title:item.title,channel:item.channelName,date:item.date});
      notify('Contenido cargado. Revisa el material y elige sus destinos; todavía no se ha adaptado ni publicado.');
    });
  };
  if(!data)return <p>{msg?.text || 'Cargando Distribución…'}</p>;
  const targets=data.targets||[];const diag=data.diagnostico;
  return <section className="panel est-panel">
    <div className="est-panel-cab"><h3>Distribución</h3><div className="vis-acciones"><button type="button" className="button" aria-pressed={tab==='adaptar'} onClick={()=>setTab('adaptar')}>Adaptar y distribuir</button><button type="button" className="button" aria-pressed={tab==='necesidades'} onClick={()=>setTab('necesidades')}>Consultas anteriores</button></div></div>
    {msg&&<p role="status" className={`publication-feedback ${msg.error?'error':'success'}`}>{msg.text}</p>}
    {data.errores?.map(e=><p key={e} className="est-pie">{e}</p>)}
    <div hidden={tab!=='adaptar'}>
      <div className="distribution-workspace-state"><span>{hasSource ? storageError?'No se pudo conservar una copia en este navegador. Prepara las versiones antes de salir.':sourceDirty?'Material en edición · se conserva en este navegador.':'Versiones preparadas en Flow · material conservado en este navegador.' : 'Empieza con contenido guardado o escribe una pieza nueva.'}</span><button type="button" disabled={Boolean(busy)} onClick={()=>setLibraryOpen(value=>!value)}>{libraryOpen?'Cerrar biblioteca':'Elegir contenido de Flow'}</button>{hasSource&&<button type="button" disabled={Boolean(busy)} onClick={()=>{if(!canReplaceSource())return;replaceSource({...empty},null,defaultChannels);clearSourcePending();}}>Nueva pieza</button>}</div>
      {recovery&&hasSource&&<p className="est-pie">Tu material anterior se ha recuperado de este navegador. No se ha publicado nada.</p>}
      {libraryOpen&&<ContentLibrary posts={data.posts} articles={data.articulos} drafts={data.borradores} files={library} busy={Boolean(busy)} onUse={useContent} onLoadFiles={()=>run('library',async()=>setLibrary((await api('/publications/library?target=instagram')).items||[]))}/>}
      <div ref={sourceRef} className="publication-draft-panel" style={cardStyle}><h4>1 · Pieza original</h4>{sourceOrigin&&<p className="distribution-selected-source">Contenido cargado de {sourceOrigin.channel}: <strong>{sourceOrigin.title}</strong></p>}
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
        <label>Nombre del sitio<input value={site.name} onChange={e=>setSite(s=>({...s,name:e.target.value}))}/></label><label>URL de la comunidad o su editor<input type="url" value={site.url} onChange={e=>setSite(s=>({...s,url:e.target.value}))}/></label><label>RSS público para seguir esta comunidad (opcional)<input type="url" value={site.rssUrl||''} onChange={e=>setSite({...site,rssUrl:e.target.value})} placeholder="https://…/latest.rss" /></label><label>Enlace a las normas (opcional)<input type="url" value={site.rulesUrl||''} onChange={e=>setSite({...site,rulesUrl:e.target.value})} /></label><label>Normas, temática, longitud y formato<textarea rows={4} value={site.reglas} onChange={e=>setSite(s=>({...s,reglas:e.target.value}))}/></label><button type="button" disabled={Boolean(busy)||!site.name||!site.url||!site.reglas} onClick={()=>run('site',async()=>{await api('/distribucion/sitios',{method:'POST',body:JSON.stringify(site)});await load();setSite({name:'',url:'',reglas:''});notify('Sitio añadido. Ya puedes adaptar el artículo para él.');})}>Añadir sitio de publicación</button>
      </details>
      <fieldset disabled={Boolean(busy)} className="publication-draft-panel" style={cardStyle}><legend>2 · Destinos de Publicación</legend>{targets.map(t=><label key={t.id} style={{display:'inline-flex',gap:8,margin:12}}><input type="checkbox" checked={canales.includes(t.id)} onChange={e=>setCanales(c=>e.target.checked?[...c,t.id]:c.filter(id=>id!==t.id))}/>{t.name}{t.manual?' · manual':''}</label>)}</fieldset>
      <button type="button" className="button" disabled={Boolean(busy)||!source.titulo.trim()||!source.contenido.trim()||!canales.length} onClick={()=>run('adapt',async()=>{const r=await api('/distribucion/preparar',{method:'POST',body:JSON.stringify({...source,canales})});await load();setPreparedSignature(signature(source,canales));clearSourcePending();notify(r.fallidos.length?'Versiones guardadas; faltan: '+r.fallidos.join(', '):'Versiones guardadas. Abre cada destino para revisar y publicar.',Boolean(r.fallidos.length));})}>{busy==='adapt'?'Adaptando…':'Preparar versiones para los destinos'}</button>
      <h4>3 · Piezas preparadas</h4>
      {!data.piezas.length&&<p className="est-vacio">Todavía no hay piezas distribuidas. Prepara la primera arriba.</p>}
      {data.piezas.map(p=><details className="vis-text-generator" key={p.id}><summary>{p.titulo} · {p.versiones.length} destinos · {fecha(p.fecha)}</summary>
        {p.versiones.map(v=><Variante key={p.id+v.targetId} pieza={p} version={v} targets={targets} api={api} open={onOpenPublication} notify={notify}/>)}
        <button type="button" className="button danger" disabled={Boolean(busy)} onClick={()=>{if(window.confirm('¿Borrar esta pieza y sus adaptaciones guardadas? No elimina publicaciones externas.'))run('delete',async()=>{await api('/distribucion/piezas/'+p.id,{method:'DELETE'});await load();});}}>Borrar pieza</button>
      </details>)}
    </div>
    <div hidden={tab!=='necesidades'}>
      <p>Las consultas guardadas aquí son históricas. Las nuevas oportunidades, noticias y conversaciones se buscan en Radar de hoy.</p>
      {onOpenRadar&&<button type="button" className="button" onClick={onOpenRadar}>Abrir Radar de hoy →</button>}
      {diag&&<><p className="est-pie">Consulta histórica: {fecha(diag.fecha)} · {diag.muestra.publicaciones} publicaciones, {diag.muestra.articulos} artículos y {diag.muestra.borradores} borradores. {diag.nota}</p>{diag.errorNoticias&&<p role="status">{diag.errorNoticias}</p>}
        {diag.acciones.map(a=><details className="vis-text-generator" key={a.id}><summary>{a.prioridad.toUpperCase()} · {a.tipo} · {a.titulo}</summary><p><strong>Qué preparar:</strong> {a.que}</p><p><strong>Cómo:</strong> {a.como}</p><p><strong>Por qué:</strong> {a.motivo}</p><p><strong>Destinos:</strong> {a.canales.map(id=>targets.find(t=>t.id===id)?.name||id).join(', ')}</p>
          <ul>{a.fuentes.map(f=><li key={f.id}>{f.url?<a href={f.url} target="_blank" rel="noreferrer">{f.titulo}</a>:f.titulo} · {f.tipo}{f.fuente?' · '+f.fuente:''}{f.fecha?' · '+fecha(f.fecha):''}</li>)}</ul>{!a.fuentes.length&&<p className="est-pie">Hipótesis editorial sin fuente específica.</p>}
          <button type="button" className="button" onClick={()=>{if(!canReplaceSource())return;replaceSource({...empty,titulo:a.titulo,contenido:a.semilla||a.que+'\n\n'+a.como},{title:a.titulo,channel:'Propuestas de Cerebro'},a.canales);notify(a.tipo==='imagen'||a.tipo==='video'?'Brief cargado. Prepara el archivo sugerido o usa las herramientas del editor de Publicación antes de publicar.':'Brief cargado. Añade los hechos y el contenido original antes de adaptar.');}}>Usar propuesta como brief</button>
        </details>)}
        <details className="vis-text-generator"><summary>Fuentes recientes consultadas · {diag.noticias.length}</summary><ul>{diag.noticias.map(n=><li key={n.url}><a href={n.url} target="_blank" rel="noreferrer">{n.titulo}</a> · {n.fuente} · {fecha(n.fecha)}</li>)}</ul></details>
      </>}
    </div>
  </section>;
}
