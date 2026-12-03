import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
const MaquetadorNewsletter = lazy(() => import("./MaquetadorNewsletter.jsx"));
import Visibilidad from "./Visibilidad.jsx";
import useUnsavedChanges from "./useUnsavedChanges.js";
import {confirmOutboundIntent,withOutboundApproval} from './outbound-approval.js';
import "./workspace-usability.css";
import "./newsletter-workspace.css";

// Newsletter (newsletter.mjs, con Brevo): suscriptores, números escritos con tu voz, prueba y envío.

const fecha = (iso) => (iso ? new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" }) : "");
const pct = (a, b) => (Number.isFinite(a) && Number.isFinite(b) && b > 0 ? `${Math.round((a / b) * 100)} %` : "—");

function EditorNewsletter({ asunto, cuerpo, cambiarAsunto, cambiarCuerpo, bloques, cambiarBloques, preencabezado, cambiarPreencabezado, api, disabled = false }) {
  const editor = useRef(null);
  const [html, setHtml] = useState("");
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  const [movil, setMovil] = useState(false);
  const [vista, setVista] = useState("ambas");
  useEffect(() => {
    let vivo = true;
    const timer = setTimeout(async () => {
      setCargando(true);
      setError("");
      try {
        const r = await api("/newsletter/vista-previa", { method: "POST", body: JSON.stringify({ cuerpo, bloques, preencabezado }) });
        if (vivo) setHtml(r.html);
      } catch (e) { if (vivo) { setError(e.message); setHtml(""); } }
      finally { if (vivo) setCargando(false); }
    }, 500);
    return () => { vivo = false; clearTimeout(timer); };
  }, [api, cuerpo, bloques, preencabezado]);
  function formato(antes, despues = "", ejemplo = "texto") {
    const el = editor.current;
    if (!el) return;
    const inicio = el.selectionStart;
    const fin = el.selectionEnd;
    const seleccionado = cuerpo.slice(inicio, fin) || ejemplo;
    const nuevo = cuerpo.slice(0, inicio) + antes + seleccionado + despues + cuerpo.slice(fin);
    if (nuevo.length > 20000) return;
    cambiarCuerpo(nuevo);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(inicio + antes.length, inicio + antes.length + seleccionado.length); });
  }
  const contenidoVisible = Array.isArray(bloques) ? bloques.map(b=>[b.titulo,b.texto,b.derecha,b.pie].filter(Boolean).join(" ")).join(" ") : cuerpo;
  const palabras = contenidoVisible.trim() ? contenidoVisible.trim().split(/\s+/).length : 0;
  return <section className="newsletter-composer" aria-label="Editor de newsletter" aria-busy={disabled}><fieldset disabled={disabled} style={{border:0,padding:0,margin:0,minWidth:0}}>
    <label className="newsletter-subject">Asunto del correo <small>{asunto.length}/120</small><input aria-label="Asunto del correo" value={asunto} onChange={e=>cambiarAsunto(e.target.value)} maxLength={120} placeholder="Lo que verá el lector en su bandeja de entrada" /></label>
    <label>Texto de vista previa en la bandeja de entrada<input value={preencabezado} maxLength={180} onChange={e=>cambiarPreencabezado(e.target.value)} placeholder="Un adelanto breve del correo"/></label>
    <div className="newsletter-editor-top"><strong>Contenido del correo</strong><div className="newsletter-view-switch" aria-label="Vista del editor">{[['editar','Escribir'],['ambas','Dividir'],['preview','Vista previa']].map(([id,label])=><button type="button" key={id} aria-pressed={vista===id} onClick={()=>setVista(id)}>{label}</button>)}</div></div>
    <div className={`newsletter-edit-layout view-${vista}`}>
      <div className="newsletter-write" hidden={vista==='preview'}>
        {Array.isArray(bloques) ? <Suspense fallback={<p>Cargando maquetador…</p>}><MaquetadorNewsletter bloques={bloques} cambiar={cambiarBloques} api={api}/></Suspense> : <><button type="button" className="button" onClick={()=>cambiarBloques((cuerpo.match(/[\s\S]{1,6000}/g)||[""]).map(texto=>({id:crypto.randomUUID(),tipo:"texto",texto,titulo:"",url:"",alt:"",pie:"",derecha:"",color:"#315e4d",alineacion:"left"})))}>Maquetar por bloques conservando el texto</button>
        <div className="newsletter-toolbar" role="toolbar" aria-label="Formato del correo">
          <button type="button" title="Negrita" onClick={()=>formato('**','**')}>Negrita</button>
          <button type="button" title="Cursiva" onClick={()=>formato('*','*')}>Cursiva</button>
          <button type="button" onClick={()=>formato('\n\n## ','\n\n','Título del apartado')}>Título</button>
          <button type="button" onClick={()=>formato('\n\n- ','\n\n','Primer elemento\n- Segundo elemento')}>Lista</button>
          <button type="button" onClick={()=>formato('\n\n1. ','\n\n','Primer paso\n2. Segundo paso')}>Pasos</button>
          <button type="button" onClick={()=>formato('[','](https://)','Texto del enlace')}>Enlace</button>
          <button type="button" onClick={()=>formato('\n\n---\n\n','','')}>Separador</button>
        </div>
        <textarea ref={editor} aria-label="Contenido de la newsletter" value={cuerpo} onChange={e=>cambiarCuerpo(e.target.value)} maxLength={20000} rows={22} placeholder="Empieza tu carta aquí…" /></>}

        <footer><span>{palabras} palabras · {contenidoVisible.length.toLocaleString('es-ES')} caracteres</span><span>{Array.isArray(bloques)?"Maquetación por bloques · vista previa del envío":"Formato Markdown · vista previa del envío"}</span></footer>
      </div>
      <div className="newsletter-preview" hidden={vista==='editar'}>
        <div className="newsletter-preview-top"><span>{cargando?'Actualizando…':'Vista previa del correo'}</span><button type="button" onClick={()=>setMovil(v=>!v)}>{movil?'Ver escritorio':'Ver móvil'}</button></div>
        <div className="newsletter-envelope"><small>ASUNTO</small><strong>{asunto || 'Sin asunto'}</strong></div>
        {error ? <p role="alert" className="vis-error">{error}</p> : <iframe title="Vista previa de la newsletter" sandbox="" srcDoc={html} className={movil?'mobile':''} />}
        <small>La plantilla es la del envío. Cada aplicación de correo puede mostrar pequeñas diferencias.</small>
      </div>
    </div>
  </fieldset></section>;
}

function readNumberDraft(id) { try { return JSON.parse(localStorage.getItem('flow-newsletter-draft:'+id)||'null'); } catch { return null; } }
function Enviado({ n, api }) {
  const [html,setHtml]=useState(''),[error,setError]=useState('');
  useEffect(()=>{let active=true;api('/newsletter/vista-previa',{method:'POST',body:JSON.stringify({cuerpo:n.cuerpo,bloques:n.bloques,preencabezado:n.preencabezado})}).then(r=>{if(active)setHtml(r.html);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[api,n.cuerpo,n.bloques,n.preencabezado]);
  return <section className="vis-publicado"><p>Enviado el {fecha(n.enviado)} · solo lectura</p>{error?<p role="alert">{error}</p>:html?<iframe title={'Newsletter enviada: '+n.asunto} sandbox="" srcDoc={html} className="newsletter-sent-preview"/>:<p role="status">Cargando el correo enviado…</p>}<Receipt value={n.feedbackCorreccion||n.feedback}/>{n.lecciones?.length>0&&<p className="est-pie">Lecciones devueltas por el análisis: {n.lecciones.join(' · ')}</p>}</section>;
}
const numberFields = n => ({asunto:n.asunto||'',cuerpo:n.cuerpo||'',bloques:n.bloques??null,preencabezado:n.preencabezado||''});
const equalFields = (a,b) => JSON.stringify(numberFields(a))===JSON.stringify(numberFields(b));
const numberToken = n => `${n.contentHash||JSON.stringify(numberFields(n))}:${n.autoWeekly?.version??''}`;
const guardNumber = n => ({...(n.contentHash?{baseHash:n.contentHash}:{}),...(n.autoWeekly?{version:n.autoWeekly.version}:{})});
const safeLink = value => {try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:'';}catch{return '';}};
const draftText = n => [n.asunto,n.preencabezado,Array.isArray(n.bloques)?n.bloques.map(b=>[b.titulo,b.texto,b.derecha,b.url,b.pie].filter(Boolean).join('\n')).join('\n\n'):n.cuerpo].filter(Boolean).join('\n\n');
function Receipt({value}) {
  if(!value)return null;
  const status=value.status, count=value.lessonCount??value.lessons?.length;
  let message=value.message||value.reason||'';
  if(status==='learned')message=`Corrección analizada${typeof count==='number'?`: ${count} ${count===1?'lección extraída':'lecciones extraídas'}`:''}. Puedes revisarla en Mi voz.`;
  else if(status==='no_lessons')message=value.stored===true?'Corrección guardada y analizada, sin lecciones nuevas.':'Análisis terminado, sin lecciones nuevas.';
  else if(status==='failed')message=value.stored===true?'La corrección se guardó, pero el análisis falló.':value.stored===false?'No se pudo registrar la corrección.':'No se ha confirmado el registro o análisis de la corrección.';
  else if(status==='processing')message=value.stored===true?'Corrección guardada; análisis pendiente.':'Análisis pendiente; registro sin confirmar.';
  else if(value.stored&&!message)message='Corrección guardada. No se ha confirmado un aprendizaje.';
  else if(!message)message='No se ha confirmado el análisis de la corrección.';
  return <p role={status==='failed'?'alert':'status'} className={`newsletter-receipt ${status==='failed'?'error':''}`}>{message}{value.error?` ${value.error}`:''}</p>;
}
function ProposalPreview({proposal,api}) {
  const [html,setHtml]=useState(''),[error,setError]=useState('');
  useEffect(()=>{let active=true;setHtml('');setError('');api('/newsletter/vista-previa',{method:'POST',body:JSON.stringify(proposal.content)}).then(r=>{if(active)setHtml(r.html);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[api,proposal]);
  return <div className="newsletter-proposal-preview"><strong>{proposal.content?.asunto||'Propuesta sin asunto'}</strong>{error?<p role="alert">{error}</p>:html?<iframe title="Propuesta de ampliación de Cerebro" sandbox="" srcDoc={html}/>:<p role="status">Preparando la vista previa…</p>}</div>;
}
function Sources({n,disabled,onAction}) {
  const ledger=n.autoWeekly?.sourceLedger;
  if(!ledger)return null;
  const rows=Object.entries(ledger), pending=rows.filter(([,entry])=>entry.state==='pending');
  return <details className="newsletter-sources" open={pending.length>0}><summary>Material publicado · {rows.length} fuentes{pending.length?` · ${pending.length} ${pending.length===1?'pendiente':'pendientes'} de revisar`:''}</summary><p>El estado indica si la fuente se incorporó al correo. Publicado no significa que haya conseguido audiencia o suscriptores.</p>{rows.length?<ul>{rows.map(([id,entry])=>{const source=entry.source||{},url=safeLink(source.canonicalUrl),channels=source.channels?.length?source.channels:[source.channel].filter(Boolean);return <li key={id}><div><strong>{source.title||'Publicación sin título'}</strong><small>{channels.map(v=>({linkedin:'LinkedIn',instagram:'Instagram',pinterest:'Pinterest',youtube:'YouTube',tiktok:'TikTok',blog:'Blog'})[v]||v).join(' · ')||'Canal no indicado'}{source.publishedAt?` · Publicado: ${fecha(source.publishedAt)}`:' · Sin fecha de publicación'}</small><span className={`newsletter-source-state state-${entry.state}`}>{({inserted:'Incorporada',pending:'Pendiente de revisar',excluded:'Excluida de este número'})[entry.state]||'Estado por revisar'}</span>{entry.pendingReason&&<p>{entry.pendingReason}</p>}{url&&<a href={url} target="_blank" rel="noreferrer">Ver publicación original ↗</a>}</div>{entry.state==='pending'&&entry.insertedHash&&<p>La versión anterior sigue incorporada al correo. Revisa esta actualización antes de sustituirla.</p>}{entry.state==='pending'&&<div className="newsletter-source-actions"><button type="button" className="button ghost" disabled={disabled} onClick={()=>onAction(id,'insert')}>{entry.insertedHash?'Incorporar actualización':'Incorporar al correo'}</button><button type="button" className="button ghost" disabled={disabled} onClick={()=>onAction(id,'exclude')}>{entry.insertedHash?'Descartar actualización':'Excluir de este número'}</button></div>}</li>;})}</ul>:<p>Aún no hay publicaciones incorporadas. El correo se irá preparando cuando haya publicaciones confirmadas.</p>}</details>;
}
function Numero({ n, api, recargar, avisar, onDirty, onBusy, onNumber, conectado, suscriptores=null, initialBrief='' }) {
  const [recovered]=useState(()=>n.estado==='enviado'?null:readNumberDraft(n.id));
  const incompatible=Boolean(recovered&&n.autoWeekly&&(!recovered.baseHash||recovered.baseHash!==n.contentHash||recovered.version!==n.autoWeekly.version));
  const [baseline,setBaseline]=useState(n);
  const [draft,setDraft]=useState(()=>numberFields(!incompatible&&recovered?recovered:n));
  const [backup,setBackup]=useState(()=>incompatible?recovered:readNumberDraft(n.id+':backup'));
  const [ocupado,setOcupado]=useState(''),[seguro,setSeguro]=useState(false),[proposal,setProposal]=useState(n.proposal||null),[notas,setNotas]=useState(initialBrief);
  const [receipt,setReceipt]=useState(n.feedbackCorreccion||n.feedback||null);
  const working=useRef(false),draftRef=useRef(draft),baselineRef=useRef(n);
  const cambiado=!equalFields(draft,baseline), stale=numberToken(n)!==numberToken(baseline), sent=n.estado==='enviado';
  const edit=next=>{draftRef.current=next;setDraft(next);};
  const patch=values=>edit({...draftRef.current,...values});
  const adopt=number=>{baselineRef.current=number;setBaseline(number);edit(numberFields(number));setSeguro(false);};
  useUnsavedChanges(cambiado&&!sent,'la newsletter abierta');
  useEffect(()=>{onDirty(cambiado&&!sent);return()=>onDirty(false);},[cambiado,sent,onDirty]);
  useEffect(()=>{onBusy(Boolean(ocupado));return()=>onBusy(false);},[ocupado,onBusy]);
  useEffect(()=>{
    if(numberToken(n)===numberToken(baselineRef.current)){baselineRef.current=n;return;}
    if(!equalFields(draftRef.current,baselineRef.current))return;
    baselineRef.current=n;setBaseline(n);draftRef.current=numberFields(n);setDraft(numberFields(n));
  },[n]);
  useEffect(()=>{if(sent)return;try{if(backup)localStorage.setItem('flow-newsletter-draft:'+n.id+':backup',JSON.stringify(backup));if(cambiado)localStorage.setItem('flow-newsletter-draft:'+n.id,JSON.stringify({...draft,baseHash:baseline.contentHash,version:baseline.autoWeekly?.version}));else localStorage.removeItem('flow-newsletter-draft:'+n.id);}catch{/* El servidor conserva el último guardado. */}},[draft,baseline,cambiado,backup,n.id,sent]);
  async function saveIfNeeded(){
    const base=baselineRef.current,current=draftRef.current;
    if(equalFields(current,base))return base;
    const saved=await api(`/newsletter/numeros/${n.id}`,{method:'PATCH',body:JSON.stringify({...current,...guardNumber(base)})});
    const advanced=!equalFields(draftRef.current,current);baselineRef.current=saved;setBaseline(saved);if(!advanced)edit(numberFields(saved));onNumber(saved);if(saved.feedbackCorreccion)setReceipt(saved.feedbackCorreccion);if(advanced)throw new Error('Se guardó la versión anterior. Hay cambios nuevos en el editor; guárdalos antes de continuar.');return saved;
  }
  async function run(kind,fn,message,{save=true,reload=true}={}){
    if(working.current)return;working.current=true;setOcupado(kind);avisar('');
    try{const saved=save?await saveIfNeeded():baselineRef.current;const snapshot=draftRef.current,keepUnsaved=!save&&!equalFields(snapshot,baselineRef.current);const result=await fn(saved);if(result?.id===n.id){const advanced=!equalFields(draftRef.current,snapshot);baselineRef.current=result;setBaseline(result);if(!advanced&&!keepUnsaved)edit(numberFields(result));onNumber(result);if(result.feedbackCorreccion||result.feedback)setReceipt(result.feedbackCorreccion||result.feedback);}if(reload)await recargar();if(message)avisar(message);return result;}
    catch(e){if(e.status===409&&e.response?.number)onNumber(e.response.number);avisar(e.status===409?'La edición cambió en Flow. Tus cambios siguen en el editor; revisa la versión actualizada antes de guardar.':e.message,true);return null;}
    finally{working.current=false;setOcupado('');setSeguro(false);}
  }
  async function sourceAction(id,action){const updating=Boolean(n.autoWeekly?.sourceLedger?.[id]?.insertedHash);await run('fuentes',async saved=>{const result=await api(`/newsletter/numeros/${n.id}/fuentes`,{method:'POST',body:JSON.stringify({sourceIds:[id],action,...guardNumber(saved)})});onNumber(result.number,result.weekly);return result.number;},action==='insert'?(updating?'Actualización incorporada. Revisa el correo.':'Fuente incorporada. Revisa el correo.'):(updating?'Actualización descartada. Se mantiene la versión anterior.':'Fuente excluida de esta edición.'));}
  async function ampliar(){await run('ampliar',async saved=>{const result=await api(`/newsletter/numeros/${n.id}/ampliar`,{method:'POST',body:JSON.stringify({notas,...guardNumber(saved)})});if(result.number)onNumber(result.number);if(!result.proposal?.id||!result.proposal.content)throw new Error('Cerebro no devolvió una propuesta para revisar.');setProposal(result.proposal);return result.number;},'Propuesta preparada. La edición no se ha sustituido.',{reload:false});}
  function authorizeSend(event,test){
    const operation=test?'newsletter.test':'newsletter.send';
    const intent=confirmOutboundIntent(event,{operation,resourceId:n.id,message:test?`Autorizo expresamente enviar una prueba de «${draft.asunto}» a mi correo configurado. No se enviará a los suscriptores.`:`Autorizo expresamente enviar «${draft.asunto}» a los destinatarios exactos revisados. Si la lista no está congelada, el envío quedará bloqueado.`});
    if(!intent)return;
    run(test?'prueba':'enviar',saved=>withOutboundApproval(api,{operation,resourceId:n.id,payload:guardNumber(saved),path:`/newsletter/numeros/${n.id}/${test?'prueba':'enviar'}`},intent),test?'Prueba enviada a tu correo.':'Newsletter enviada.');
  }
  const uncertain=n.envioEnCurso?.status==='uncertain';
  const noSubscribers=suscriptores===0;
  const busy=Boolean(ocupado),proposalStale=Boolean(proposal&&(proposal.baseHash!==baseline.contentHash||cambiado||stale));
  return <article className={`vis-borrador newsletter-number ${sent?'publicado':''}`}>
    <header><div><h4>{n.autoWeekly?'Próximo número · ':''}{draft.asunto||'Sin asunto'}</h4><small>{sent?`Enviado ${fecha(n.enviado)}`:`Borrador · ${fecha(n.actualizado)}${n.prueba?' · prueba enviada':''}`}</small></div><span role="status">{sent?'Solo lectura':busy?'Procesando…':cambiado?'Cambios sin guardar':'Guardado'}</span></header>
    {!sent&&<div className="vis-editor">
      {recovered&&!incompatible&&<p className="newsletter-notice" role="status">Se ha recuperado el borrador de este navegador.</p>}
      {stale&&<section className="newsletter-conflict" role="alert"><strong>Hay una versión más reciente en Flow.</strong><p>Tus cambios siguen aquí. Al cargar la versión actualizada se conservará una copia local para recuperar el texto que necesites.</p><button type="button" className="button ghost" disabled={busy} onClick={()=>{setBackup({...draftRef.current,baseHash:baseline.contentHash,version:baseline.autoWeekly?.version});adopt(n);setProposal(null);avisar('Versión actualizada cargada. Tu texto anterior se conserva en la copia local.');}}>Cargar la versión actualizada</button></section>}
      {backup&&<details className="newsletter-local-copy"><summary>Copia local pendiente de revisar</summary><p>Esta copia corresponde a otra revisión. Se conserva aparte para no reemplazar las nuevas incorporaciones de Flow. Copia las partes que necesites al correo actual.</p><textarea aria-label="Texto de la copia local" readOnly value={draftText(backup)} rows={6}/><button type="button" className="button ghost" onClick={async()=>{try{await navigator.clipboard.writeText(draftText(backup));avisar('Texto de la copia local copiado.');}catch{avisar('No se pudo copiar. Puedes seleccionar el texto de la copia.',true);}}}>Copiar texto de mi copia</button><button type="button" className="button ghost" onClick={()=>{try{localStorage.removeItem('flow-newsletter-draft:'+n.id+':backup');}catch{/* Se conserva si no se puede borrar. */}setBackup(null);}}>Ya he revisado esta copia</button></details>}
      <Sources n={n} disabled={busy||stale} onAction={sourceAction}/>
      <EditorNewsletter asunto={draft.asunto} cuerpo={draft.cuerpo} cambiarAsunto={v=>patch({asunto:v})} cambiarCuerpo={v=>patch({cuerpo:v})} bloques={draft.bloques} cambiarBloques={v=>patch({bloques:v})} preencabezado={draft.preencabezado} cambiarPreencabezado={v=>patch({preencabezado:v})} api={api} disabled={busy}/>
      <div className="newsletter-primary-actions"><button type="button" className="button" disabled={!cambiado||busy||stale} onClick={()=>run('guardar',async()=>{},'Cambios guardados.')}>{ocupado==='guardar'?'Guardando…':'Guardar cambios'}</button>{cambiado&&<small>La edición se guarda antes de pedir una ampliación, una prueba o un envío.</small>}</div>
      <details className="newsletter-expand" open={Boolean(initialBrief)}><summary>Ampliar o mejorar con Cerebro</summary><p>Se guardan tus cambios y Cerebro prepara una propuesta. Podrás verla y decidir si la aplicas; consultar o actualizar las fuentes no pide texto a la IA.</p><label>Qué quieres ampliar o mejorar<textarea aria-label="Instrucciones para ampliar la newsletter" value={notas} onChange={e=>setNotas(e.target.value)} rows={3} disabled={busy} placeholder="Añadir un ejemplo, desarrollar una idea, cambiar el enfoque…"/></label><button type="button" className="button ghost" disabled={busy||stale} onClick={ampliar}>{ocupado==='ampliar'?'Preparando propuesta…':cambiado?'Guardar y pedir propuesta':'Pedir propuesta de ampliación'}</button></details>
      {proposal&&<section className="newsletter-proposal"><h4>Propuesta de Cerebro · sin aplicar</h4><p>Aplicar sustituirá el contenido de esta edición por la propuesta revisada.</p><ProposalPreview proposal={proposal} api={api}/>{proposalStale&&<p role="alert">La edición cambió después de preparar esta propuesta. Guarda tus cambios y pide una propuesta nueva.</p>}<div className="vis-acciones"><button type="button" className="button" disabled={busy||proposalStale} onClick={()=>run('aplicar',saved=>api(`/newsletter/numeros/${n.id}/propuesta/aplicar`,{method:'POST',body:JSON.stringify({proposalId:proposal.id,baseHash:proposal.baseHash,...(saved.autoWeekly?{version:saved.autoWeekly.version}:{})})}),'Propuesta aplicada. Puedes seguir editándola.',{save:false}).then(result=>{if(result)setProposal(null);})}>Aplicar esta propuesta</button><button type="button" className="button ghost" disabled={busy} onClick={()=>setProposal(null)}>Descartar propuesta</button></div></section>}
      <Receipt value={receipt}/>
      {uncertain&&<section role="alert" className="newsletter-warning"><p>El último envío no se pudo confirmar. Comprueba en Brevo si se entregó antes de intentar otro envío.</p><button type="button" className="button ghost" disabled={busy||stale||!n.envioEnCurso?.token} onClick={()=>{if(window.confirm('He revisado Brevo y confirmo que este intento no se envió. Desbloquear permite volver a enviarlo manualmente.'))run('desbloquear',saved=>api(`/newsletter/numeros/${n.id}/desbloquear-envio`,{method:'POST',body:JSON.stringify({confirmadoNoEnviado:true,attemptToken:n.envioEnCurso.token,...guardNumber(saved)})}),'Intento desbloqueado. No se ha enviado ningún correo.',{save:false});}}>He comprobado que no se envió</button></section>}
      <div className="vis-acciones newsletter-send-actions"><button type="button" className="button ghost" disabled={busy||stale||!conectado||uncertain} onClick={event=>authorizeSend(event,true)}>{ocupado==='prueba'?'Enviando…':'Mandarme una prueba'}</button>{!seguro?<button type="button" className="button" disabled={busy||stale||!conectado||noSubscribers||uncertain} onClick={()=>setSeguro(true)}>Enviar a los suscriptores</button>:<><button type="button" className="button" disabled={busy||stale||!conectado||noSubscribers||uncertain} onClick={event=>authorizeSend(event,false)}>{ocupado==='enviar'?'Enviando…':'Sí, enviar ahora'}</button><button type="button" className="button ghost" disabled={busy} onClick={()=>setSeguro(false)}>Cancelar envío</button></>}{conectado&&noSubscribers&&<small>Todavía no hay suscriptores confirmados. Puedes mandarte una prueba.</small>}{!conectado&&<small>El envío y las pruebas estarán disponibles al conectar Brevo. Puedes guardar y maquetar la edición.</small>}<button type="button" className="button ghost newsletter-delete" disabled={busy} onClick={()=>{if(window.confirm(n.autoWeekly?'¿Borrar este número semanal? No volverá a crearse hasta que lo pidas expresamente.':'¿Borrar definitivamente este borrador de newsletter?'))run('borrar',()=>api(`/newsletter/numeros/${n.id}`,{method:'DELETE',body:JSON.stringify(guardNumber(baselineRef.current))}),'Borrador borrado.',{save:false});}}>Borrar borrador</button></div>
    </div>}
    {sent&&<Enviado n={n} api={api}/>}</article>;
}

export default function Newsletter({api,initialBrief='',initialOpportunityId=''}) {
  const [datos,setDatos]=useState(null),[notas,setNotas]=useState(initialBrief),[opportunityId,setOpportunityId]=useState(initialOpportunityId);
  const [ocupado,setOcupado]=useState(''),[mensaje,setMensaje]=useState({texto:'',error:false}),[selectedId,setSelectedId]=useState('');
  const [query,setQuery]=useState(''),[stateFilter,setStateFilter]=useState('borrador'),[editorDirty,setEditorDirty]=useState(false),[editorBusy,setEditorBusy]=useState(false),[libraryOpen,setLibraryOpen]=useState(false);
  const selectedRef=useRef('');
  const avisar=useCallback((texto,error=false)=>setMensaje({texto,error}),[]);
  function leaveEditor(){if(editorBusy)return false;if(editorDirty&&!window.confirm('Hay cambios sin guardar. ¿Cambiar de correo? Se conserva una copia en este navegador.'))return false;return true;}
  function choose(id){selectedRef.current=id||'';setSelectedId(id||'');}
  function selectNumber(id){if(id===selectedId||!leaveEditor())return;choose(id);}
  const acceptData=useCallback(r=>{setDatos(r);if(!selectedRef.current||!r.numeros?.some(n=>n.id===selectedRef.current)){const id=r.weekly?.numberId||r.numeros?.find(n=>n.autoWeekly&&n.estado!=='enviado')?.id||'';selectedRef.current=id;setSelectedId(id);}},[]);
  const recargar=useCallback(async()=>{const r=await api('/newsletter');acceptData(r);return r;},[api,acceptData]);
  const onNumber=useCallback((number,weekly)=>{if(!number?.id)return;setDatos(current=>{if(!current)return current;const exists=current.numeros?.some(n=>n.id===number.id);return {...current,...(weekly?{weekly}:{}),numeros:exists?current.numeros.map(n=>n.id===number.id?number:n):[number,...current.numeros||[]]};});},[]);
  useEffect(()=>{let active=true;api('/newsletter').then(r=>{if(active)acceptData(r);}).catch(e=>{if(active)avisar(e.message,true);});return()=>{active=false;};},[api,acceptData,avisar]);
  async function sync(recreate=false){if(editorDirty){avisar('Guarda los cambios del correo abierto antes de actualizar lo publicado.',true);return;}setOcupado('sync');avisar('');try{const result=await api(recreate?'/newsletter/semanal/recrear':'/newsletter/semanal/sync',{method:'POST'});const r=await recargar();const number=r.numeros?.find(n=>n.id===(result.number?.id||result.weekly?.numberId))||result.number;if(number)onNumber(number,r.weekly||result.weekly);if(recreate&&number)choose(number.id);avisar(result.weekly?.error||'Material publicado actualizado. La redacción no se ha ampliado con IA.',Boolean(result.weekly?.error));}catch(e){avisar(e.message,true);}finally{setOcupado('');}}
  async function create(manual){if(!leaveEditor())return;setOcupado(manual?'blank':'generate');avisar(manual?'':'Cerebro está preparando otro número…');try{const number=await api(manual?'/newsletter/borrador':'/newsletter/numeros',{method:'POST',...(manual?{}:{body:JSON.stringify({notas,opportunityId})})});choose(number.id);setStateFilter('borrador');setQuery('');if(!manual){setNotas('');setOpportunityId('');}await recargar();avisar(manual?'Correo en blanco preparado.':'Otro borrador preparado para revisar.');}catch(e){avisar(e.message,true);}finally{setOcupado('');}}
  const weekly=datos?.weekly,edition=weekly?.edition,coverage=weekly?.coverage,number=datos?.numeros?.find(n=>n.id===selectedId),busy=Boolean(ocupado)||editorBusy;
  const matches=(datos?.numeros||[]).filter(n=>(stateFilter==='todos'||n.estado===stateFilter)&&`${n.asunto||''} ${n.cuerpo||''}`.toLocaleLowerCase('es-ES').includes(query.toLocaleLowerCase('es-ES')));
  return <section className="panel est-panel newsletter-workspace">
    <div className="est-panel-cab"><h3>Newsletter · próximo número</h3>{datos?.conectado&&!datos.error&&<small>{datos.suscriptores??'—'} suscriptores{datos.pendientes?` · ${datos.pendientes} sin confirmar`:''} · envía {datos.remitente}</small>}</div>
    {datos?.error&&<p role="alert" className="newsletter-warning">No se pudo consultar Brevo: {datos.error}. Puedes seguir guardando y maquetando; el envío está bloqueado hasta comprobar la conexión.</p>}
    {mensaje.texto&&<div role={mensaje.error?'alert':'status'} className={`publication-feedback ${mensaje.error?'error':'success'}`}>{mensaje.texto}</div>}
    {!datos&&!mensaje.error&&<p role="status">Cargando la edición…</p>}
    {datos&&<>
      <section className="newsletter-weekly" aria-label="Edición en preparación"><div><h4>{weekly?.suppressed?'Edición semanal borrada':'La edición se prepara con lo que publicas'}</h4><p>{weekly?.suppressed?'La borraste y no se volverá a crear automáticamente. Puedes preparar otra cuando quieras.':'Flow reúne publicaciones confirmadas y conserva su procedencia. Revisa, amplía y maqueta el correo antes de enviarlo.'}</p>{edition&&<small>{edition.periodStart?`Material publicado desde ${fecha(edition.periodStart)}${edition.periodEnd?` hasta ${fecha(edition.periodEnd)}`:''}`:edition.sources?.length?'Material reunido sin fecha de publicación disponible.':'Todavía no hay material publicado en esta edición.'}{typeof coverage?.counts?.sources==='number'?` · ${coverage.counts.sources} fuentes`:''}</small>}{(!datos.conectado||datos.error)&&<small className="newsletter-connection">{datos.error?'No se ha podido comprobar Brevo. Puedes preparar y guardar la edición.':'Brevo no está conectado. Puedes preparar y guardar la edición; el envío estará disponible al conectarlo.'}</small>}</div><div className="newsletter-weekly-actions">{weekly?.suppressed?<button type="button" className="button" disabled={busy||editorDirty} onClick={()=>sync(true)}>Crear de nuevo la edición semanal</button>:<><button type="button" className="button ghost" disabled={busy||editorDirty} onClick={()=>sync(false)}>{ocupado==='sync'?'Actualizando…':'Actualizar lo publicado'}</button>{weekly?.numberId&&selectedId!==weekly.numberId&&<button type="button" className="button" disabled={busy} onClick={()=>selectNumber(weekly.numberId)}>Abrir próximo número</button>}</>}</div>{editorDirty&&<p className="newsletter-note">Guarda tus cambios antes de actualizar las publicaciones de la edición.</p>}{weekly?.error&&<p className="newsletter-warning" role="alert">{weekly.error}</p>}{coverage?.partial&&<p className="newsletter-warning" role="alert">Parte del material requiere revisión. Abre el estado de las fuentes para ver el motivo.</p>}{coverage&&(coverage.partial||coverage.notes?.length>0)&&<details><summary>Estado de las fuentes consultadas</summary>{coverage.checkedAt&&<small>Consulta: {fecha(coverage.checkedAt)}</small>}{coverage.notes?.map((note,i)=><p key={i}>{note}</p>)}{coverage.sources?.map((source,i)=><p key={source.name||i}><strong>{({publications:'Publicaciones de Flow',newsletters:'Ediciones enviadas',visibility:'Contenido editorial',blog:'Artículos del blog'})[source.name]||source.name}</strong> · {source.status==='ok'?'Consultada':source.status==='error'?'No disponible':'Sin estado confirmado'}{source.error?` · ${source.error}`:''}</p>)}</details>}</section>
      <div className="newsletter-current">{number?<Numero key={number.id} n={number} api={api} recargar={recargar} avisar={avisar} onDirty={setEditorDirty} onBusy={setEditorBusy} onNumber={onNumber} conectado={Boolean(datos.conectado&&!datos.error)} suscriptores={datos.suscriptores} initialBrief={initialBrief}/>:<p className="newsletter-empty">{weekly?.suppressed?'Puedes crear de nuevo la edición semanal o abrir otro correo guardado.':'Todavía no hay una edición seleccionada. Actualiza lo publicado o abre un correo guardado.'}</p>}</div>
      <details className="newsletter-secondary" open={libraryOpen} onToggle={e=>setLibraryOpen(e.currentTarget.open)}><summary>Abrir otros correos · {datos.numeros?.length||0}</summary><section className="newsletter-library" aria-label="Correos guardados"><div className="workspace-find"><label>Buscar correo<input type="search" disabled={busy} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Asunto o contenido…"/></label><label>Estado<select disabled={busy} value={stateFilter} onChange={e=>setStateFilter(e.target.value)}><option value="borrador">Borradores</option><option value="enviado">Enviados</option><option value="todos">Todos</option></select></label></div><div className="newsletter-library-list">{matches.map(n=><button type="button" key={n.id} disabled={busy} aria-pressed={selectedId===n.id} className="newsletter-library-item" onClick={()=>selectNumber(n.id)}><strong>{n.asunto||'Sin asunto'}</strong><span>{n.autoWeekly?'Edición acumulada · ':''}{n.estado==='enviado'?'Enviado':'Borrador'} · {fecha(n.enviado||n.actualizado)}{n.prueba?' · Prueba enviada':''}</span></button>)}</div>{!matches.length&&<p>No hay correos para esta búsqueda.</p>}</section></details>
      <details className="newsletter-secondary"><summary>Crear otro correo u organizar próximas ediciones</summary><p>Estas opciones crean otros números. No sustituyen la edición que reúne tus publicaciones.</p><button type="button" className="button ghost" disabled={busy} onClick={()=>create(true)}>Nuevo correo en blanco</button><div className="vis-tema"><input aria-label="Ideas para otro número" placeholder="Qué quieres contar en otro correo (opcional)" value={notas} onChange={e=>setNotas(e.target.value)} disabled={busy}/><button type="button" className="button ghost" disabled={busy} onClick={()=>create(false)}>{ocupado==='generate'?'Escribiendo…':'Crear otro número con Cerebro'}</button></div><details><summary>Planificar próximas ediciones y especiales</summary><Visibilidad api={api} modo="editorial"/></details></details>
      {datos.envios?.length>0&&<details className="newsletter-secondary"><summary>Resultados de envíos anteriores</summary><table className="est-tabla"><thead><tr><th>Envío</th><th>Entregados</th><th>Abiertos</th><th>Clics</th><th>Bajas</th></tr></thead><tbody>{datos.envios.map((e,i)=><tr key={e.id||i}><td>{e.asunto}<br/><small>{fecha(e.fecha)}</small></td><td>{e.entregados??'—'}</td><td>{e.abiertos??'—'} ({pct(e.abiertos,e.entregados)})</td><td>{e.clics??'—'}</td><td>{e.bajas??'—'}</td></tr>)}</tbody></table></details>}
    </>}
  </section>;
}
