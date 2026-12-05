import { ETIQUETA } from "./notice-types.mjs";
import { useEffect, useRef, useState } from "react";
import useUnsavedChanges from "./useUnsavedChanges.js";
import {isStalledNotice,stalledPublicationPresentation,readStalledPublication} from './stalled-notices.mjs';
import ContractReport from './ContractReport.jsx';
import {reportOverview} from './contract-report.mjs';
import {webNoticePresentation} from './web-notice.mjs';
import './supervision.css';
import {restoreAvisoEdit, syncAvisoEdit, snapshotAvisoEdit, avisoSaveBody, applyAvisoSave, avisoEditDirty, avisoRecoveryValue, loadLatestAvisoEdit, recoverAvisoBackup, avisoFeedbackMessage} from "./aviso-state.mjs";

// Avisos que genera Flow por su cuenta (avisos-flow.mjs): conversaciones donde aportar, ideas,
// borradores esperando, enlaces rotos y el robot. Van encima de los avisos de n8n.

const fecha = (iso) => (iso ? new Date(iso).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "nunca");

const PESTANA = { visibilidad: "Abrir VISIBILIDAD", mivoz: "Abrir MI VOZ", stats: "Abrir ESTADÍSTICAS" };
const recoveryKey = id => 'flow-aviso-response:' + id;
function readRecovery(id) {
  try { const value = localStorage.getItem(recoveryKey(id)); return value ? JSON.parse(value) : null; }
  catch { return null; }
}

export function Aviso({ a, api, recargar, ir, onOpenPublication, reader = false }) {
  const [abierto, setAbierto] = useState(a.tipo === "conversacion" && a.estado === "nuevo");
  const [edit, setEdit] = useState(() => restoreAvisoEdit(a, readRecovery(a.id)));
  const editRef = useRef(edit); editRef.current = edit;
  const [copiado, setCopiado] = useState(false);
  const [busy, setBusy] = useState("");
  const actionRef = useRef("");
  const copyTimer = useRef(null);
  const [error, setError] = useState("");
  const [recoveryError, setRecoveryError] = useState(false);
  const [message, setMessage] = useState("");
  const [feedback, setFeedback] = useState(a.feedback || null);
  const originalResponse = useRef(a.originalRespuesta ?? a.respuesta ?? "");
  const conversation = a.tipo === 'conversacion', stalled = isStalledNotice(a), dirty = conversation && avisoEditDirty(edit);
  const conversationThreadUrl = conversation && /^https?:\/\//i.test(a.conversationUrl || '') && a.conversationUrl !== a.url ? a.conversationUrl : '';
  const conflict = Boolean(edit.latest), inTrash = a.estado === 'descartado';
  const translationStale = Boolean(a.respuesta_es && edit.text !== (a.originalRespuesta ?? originalResponse.current));
  useUnsavedChanges(dirty, 'la respuesta del aviso');
  useEffect(() => { setEdit(current => current.id === a.id ? syncAvisoEdit(current, a) : restoreAvisoEdit(a, readRecovery(a.id))); }, [a]);
  useEffect(() => { setFeedback(a.feedback || null); }, [a.id, a.feedback]);
  useEffect(() => {
    if (edit.id !== a.id || !conversation) return;
    try { if (avisoEditDirty(edit) || edit.backup !== null) localStorage.setItem(recoveryKey(a.id), JSON.stringify(avisoRecoveryValue(edit))); else localStorage.removeItem(recoveryKey(a.id)); setRecoveryError(false); }
    catch { setRecoveryError(true); }
  }, [a.id, conversation, edit]);
  useEffect(() => { setCopiado(false); }, [edit.text]);
  useEffect(() => () => clearTimeout(copyTimer.current), []);
  function start(action) {
    if (actionRef.current) return false;
    actionRef.current = action; setBusy(action); setError(''); setMessage(''); return true;
  }
  function finish() { actionRef.current = ''; setBusy(''); }
  function reload(saved) {
    try { Promise.resolve(recargar?.(saved)).catch(e => setError(`El cambio está guardado. No se pudo actualizar la bandeja: ${e.message}`)); }
    catch (e) { setError(`El cambio está guardado. No se pudo actualizar la bandeja: ${e.message}`); }
  }
  const guardar = async (patch = {}, action = 'save', retryFeedback = false) => {
    if (editRef.current.latest) { setError('La respuesta guardada cambió. Revisa la versión actual antes de guardar tu edición.'); return; }
    if (retryFeedback && avisoEditDirty(editRef.current)) { setError('Guarda tus cambios antes de reintentar el análisis de la respuesta guardada.'); return; }
    if (!start(action)) return;
    const snapshot = snapshotAvisoEdit(editRef.current);
    const body = conversation ? avisoSaveBody(snapshot, patch, retryFeedback) : {...patch};
    try {
      const saved = await api(`/avisos-flow/${encodeURIComponent(a.id)}`, {method:'PATCH', body:JSON.stringify(body)});
      if (!saved || saved.id !== a.id) throw new Error('El servidor no devolvió el aviso guardado. Actualiza la bandeja antes de continuar.');
      if (saved.deleted) {
        setFeedback(null); setMessage('Este aviso se ha borrado en otra sesión. No se ha confirmado el guardado de tu respuesta.'); reload(saved); return;
      }
      setEdit(current => applyAvisoSave(current, snapshot, saved));
      setFeedback(saved.feedback || null);
      setMessage(retryFeedback ? 'Se ha reintentado el análisis de la respuesta guardada.' : Object.hasOwn(body, 'respuesta') ? 'Respuesta guardada en Flow.' : 'Aviso actualizado.');
      reload(saved);
    } catch (e) {
      if (e.response?.aviso) setEdit(current => syncAvisoEdit(current, e.response.aviso));
      setError(e.message);
    } finally { finish(); }
  };
  const borrar = async () => {
    if (actionRef.current || !window.confirm("¿Borrar definitivamente este aviso y su respuesta guardada? El artículo o la conversación original se conserva.")) return;
    if (!start('delete')) return;
    try {
      await api(`/avisos-flow/${encodeURIComponent(a.id)}`, { method: "DELETE" });
      try { localStorage.removeItem(recoveryKey(a.id)); } catch { /* Optional local recovery. */ }
      setEdit(current => ({...current, text:current.baselineResponse, backup:null, latest:null}));
      setMessage('Aviso borrado definitivamente.'); reload({id:a.id, deleted:true});
    }
    catch (e) { setError(e.message); }
    finally { finish(); }
  };
  const copiar = async () => {
    if (!start('copy')) return;
    try {
      await navigator.clipboard.writeText(editRef.current.text);
      setCopiado(true);
      setMessage('Respuesta copiada.'); clearTimeout(copyTimer.current); copyTimer.current = setTimeout(() => setCopiado(false), 1800);
    } catch {
      setCopiado(false);
      setError('No se pudo copiar. Selecciona la respuesta y cópiala manualmente.');
    } finally { finish(); }
  };
  const reportPresentation=a.evidence?.contract&&a.evidence?.report?reportOverview(a.evidence):null;
  const publicationNotice=stalledPublicationPresentation(a);
  const webNotice=webNoticePresentation(a);
  async function locateWebLink(){
    if(!start('locate-link'))return;
    try{
      const result=await api(`/avisos-flow/${encodeURIComponent(a.id)}/localizar-enlace`,{method:'POST',body:'{}'});
      if(result.aviso?.id!==a.id)throw Error('No se recibió el aviso actualizado.');
      reload(result.aviso);setMessage(result.found?'Ubicación del enlace actualizada.':'El destino no aparece ahora en las páginas consultadas. No se ha cambiado el estado del aviso.');
    }catch(e){setError(e.message);}finally{finish();}
  }
  async function openRelatedPublication(){
    if(!start('open-publication'))return;
    try{const post=await readStalledPublication(api,a);onOpenPublication?.(post,{reviewOnly:true});}
    catch(e){setError(`No se pudo abrir esta publicación: ${e.message}`);}finally{finish();}
  }
  const heading = <><span className="avf-tipo">{reportPresentation?'Informe':ETIQUETA[a.tipo] || a.tipo}</span><div><b>{reportPresentation?.title||publicationNotice?.title||webNotice?.title||a.titulo}</b><small>{reportPresentation?.shortSummary||publicationNotice?.reason||webNotice?.preview||a.texto?.split("\n")[0]} · {fecha(a.fecha)}</small></div></>;
  return (
    <article className={`avf-aviso ${a.tipo} ${a.estado}`}>
      <header>{reader ? heading : <button type="button" className="avf-toggle" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>{heading}<span aria-hidden="true">{abierto ? "▾" : "▸"}</span></button>}</header>
      {(reader || abierto) && (
        <div className="avf-cuerpo">
          {inTrash ? <p className="avf-state">Este aviso está en la papelera{a.descartadoEn ? ` desde el ${fecha(a.descartadoEn)}` : ''}.</p> : a.archived ? <p className="avf-state">Este aviso está archivado.</p> : a.estado === 'hecho' ? <p className="avf-state">{a.cerradoPor === 'sistema' ? `Cerrado automáticamente: ${a.cerradoMotivo || 'ya no hacía falta'}.` : reportPresentation?'Informe marcado como atendido.':stalled ? 'Atasco marcado como resuelto.' : 'Marcado como atendido.'}</p> : null}
          {publicationNotice&&<section className="stalled-publication-card" aria-label="Publicación relacionada">
            <h3>Publicación relacionada</h3>{publicationNotice.excerpt&&<p className="stalled-publication-excerpt">{publicationNotice.excerpt}</p>}
            <p><strong>Qué ha pasado: </strong>{publicationNotice.reason}</p><p><strong>Qué tienes que hacer: </strong>{publicationNotice.todo}</p>
            {publicationNotice.canOpen&&onOpenPublication?<button type="button" className="button primary" disabled={Boolean(busy)} onClick={openRelatedPublication}>{busy==='open-publication'?'Abriendo…':'Abrir publicación'}</button>:publicationNotice.published&&publicationNotice.publicUrl?<a className="button" href={publicationNotice.publicUrl} target="_blank" rel="noreferrer">Ver publicación</a>:<button type="button" className="button" onClick={()=>onOpenPublication?onOpenPublication(null,{library:true}):ir?.('instagram')}>Ver publicaciones</button>}
            {a.texto&&<details className="contract-original-notice"><summary>Ver detalle técnico del intento</summary><pre>{a.texto}</pre></details>}
          </section>}
          {webNotice&&<section className="web-link-card" aria-label="Destino roto y página de origen">
            <h3>Destino que falla</h3>{webNotice.targetUrl?<><p className="web-link-url">{webNotice.targetUrl}</p><a className="button ghost" href={webNotice.targetUrl} target="_blank" rel="noreferrer">Abrir destino roto</a></>:<p>El aviso no conservó la URL del destino.</p>}
            <h3>Dónde está puesto</h3>
            {webNotice.pages.length?<ul className="web-link-origins">{webNotice.pages.map(page=><li key={page.sourceUrl}><strong>{page.sourceTitle||'Página de origen'}</strong><p className="web-link-url">{page.sourceUrl}</p><ul>{page.occurrences.map((source,index)=><li key={index}>{source.text?<>Enlace: <b>«{source.text}»</b>{source.location?` · ${source.location}`:''}</>:'El aviso antiguo no conservó el texto ni la zona del enlace.'}{source.found===false&&<p>El destino ya no aparece en la lectura actual de esta página. Su estado no se ha vuelto a comprobar.</p>}{source.error&&<p>No se pudo comprobar ahora: {source.error}</p>}</li>)}</ul><a className="button" href={page.sourceUrl} target="_blank" rel="noreferrer">Abrir página de origen</a></li>)}</ul>:<p>{webNotice.directPage?'Se comprobó esta página directamente. El aviso no identifica un enlace colocado en otra página.':'No se conservó la página donde se encontró el enlace.'}</p>}
            {webNotice.sources.length>0&&<button type="button" className="button ghost" disabled={Boolean(busy)} onClick={locateWebLink}>{busy==='locate-link'?'Localizando…':'Actualizar ubicación del enlace'}</button>}
            {webNotice.sourcesCheckedAt&&<p className="contract-muted">Ubicación consultada: {fecha(webNotice.sourcesCheckedAt)}.</p>}
          </section>}
          {stalled && !reportPresentation && !publicationNotice && <p className="avf-state">Resolver este aviso no autoriza ni reanuda la acción bloqueada.</p>}
          {a.texto && !reportPresentation && !publicationNotice && !webNotice && <pre>{a.texto}</pre>}
          {reportPresentation&&<ContractReport evidence={a.evidence}/>}
          {reportPresentation&&a.texto&&<details className="contract-original-notice"><summary>Ver aviso original de registro</summary><pre>{a.texto}</pre></details>}
          {a.cita && <blockquote>{a.cita}</blockquote>}
          {(a.titulo_original || a.cita_original) && (
            <details className="avf-original">
              <summary>Ver texto original</summary>
              {a.titulo_original && <p><b>{a.titulo_original}</b></p>}
              {a.cita_original && <blockquote>{a.cita_original}</blockquote>}
            </details>
          )}
          {conversation && (
            <div className="avf-respuesta">
              {a.respuesta_es && <details className="avf-original" open><summary>Traducción al español · referencia{translationStale ? ' anterior a tus cambios' : ''}</summary>{translationStale && <p>La traducción corresponde al texto original y puede no reflejar tus correcciones. La respuesta que se copia es la del editor.</p>}<p className="avf-traduccion">{a.respuesta_es}</p></details>}
              <label className="avf-respuesta-titulo">
                Respuesta en el idioma de la conversación {a.modo === "mencion_suave" ? `(menciona ${a.producto})` : "(sin mencionar nada tuyo)"} · la publicas tú
                <textarea aria-label="Respuesta en el idioma de la conversación" rows={7} value={edit.text} disabled={busy === 'delete' || inTrash} onChange={event => {const next={...editRef.current,text:event.target.value};editRef.current=next;setEdit(next);}} />
              </label>
              <p role="status">{busy === 'save' ? 'Guardando respuesta…' : dirty ? recoveryError ? 'Cambios sin guardar · no se pudo crear recuperación local' : 'Cambios sin guardar · recuperación local' : 'Respuesta guardada'}</p>
              {edit.recovered && <p role="status">Se ha recuperado una edición de este navegador.</p>}
              {conflict && <section className="avf-conflict" role="alert"><strong>Hay otra respuesta guardada en Flow.</strong><p>Tu edición sigue en el cuadro. Revisa la respuesta actual antes de continuar.</p><details><summary>Ver la respuesta guardada</summary><pre>{edit.latest.respuesta}</pre></details><button type="button" className="button ghost" disabled={Boolean(busy)} onClick={() => {setEdit(current => loadLatestAvisoEdit(current));setError('');setMessage('Versión guardada cargada. Tu copia anterior sigue disponible.');}}>Cargar respuesta actual y conservar mi copia</button></section>}
              {edit.backup !== null && <p><button type="button" className="button ghost" disabled={Boolean(busy)} onClick={() => setEdit(current => recoverAvisoBackup(current))}>Recuperar mi copia anterior</button></p>}
              <button type="button" className="button" disabled={Boolean(busy) || !dirty || conflict || inTrash} onClick={() => guardar()}>{busy === 'save' ? 'Guardando…' : 'Guardar respuesta'}</button>
            </div>
          )}
          {error && <p role="alert" className="vis-error">{error}</p>}
          {message && <p role="status">{message}</p>}
          {feedback && <p role="status" className={feedback.status === 'failed' ? 'vis-error' : 'avf-feedback'}>{avisoFeedbackMessage(feedback)}{feedback.error ? ` ${feedback.error}` : ''}</p>}
          {conversation && feedback?.status === 'failed' && feedback.retryable === true && <p><button type="button" className="button ghost" disabled={Boolean(busy) || dirty || conflict || inTrash} onClick={() => guardar({}, 'feedback', true)}>{busy === 'feedback' ? 'Reintentando análisis…' : 'Reintentar análisis de Cerebro'}</button>{dirty && <small> Guarda tus cambios para analizar esa versión.</small>}</p>}
          <div className="vis-acciones">
            {conversationThreadUrl && <a className="button ghost" href={conversationThreadUrl} target="_blank" rel="noreferrer">Abrir hilo</a>}
            {a.url && !webNotice && <a className="button ghost" href={a.url} target="_blank" rel="noreferrer">{conversationThreadUrl ? 'Ver comentario original' : stalled ? 'Abrir detalle' : "Abrir conversación"}</a>}
            {conversation && <button type="button" className="button ghost" disabled={Boolean(busy)} onClick={copiar}>{busy === 'copy' ? 'Copiando…' : copiado ? "Copiada" : "Copiar respuesta"}</button>}
            {a.ir && PESTANA[a.ir] && <button type="button" className="button ghost" onClick={() => ir(a.ir)}>{PESTANA[a.ir]}</button>}
            <button type="button" className="button ghost" disabled={Boolean(busy) || conflict} onClick={() => guardar({read:!a.read}, 'read')}>{busy === 'read' ? 'Guardando…' : a.read ? 'Marcar no leído' : 'Marcar leído'}</button>
            {inTrash ? <button type="button" className="button" disabled={Boolean(busy) || conflict} onClick={() => guardar({estado:'nuevo',archived:false},'restore')}>{busy === 'restore' ? 'Restaurando…' : 'Restaurar aviso'}</button> : (
              <>
                {a.estado === 'nuevo' ? <button type="button" className="button" disabled={Boolean(busy) || conflict} onClick={() => guardar({estado:'hecho'},'done')}>{busy === 'done' ? 'Guardando…' : reportPresentation?'Marcar informe atendido':stalled ? 'Marcar resuelto' : 'Marcar atendido'}</button> : <button type="button" className="button ghost" disabled={Boolean(busy) || conflict} onClick={() => guardar({estado:'nuevo',archived:false},'reopen')}>{reportPresentation?'Reabrir informe':stalled ? 'Reabrir atasco' : 'Reabrir aviso'}</button>}
                <button type="button" className="button ghost" disabled={Boolean(busy) || conflict} onClick={() => guardar({archived:!a.archived},'archive')}>{busy === 'archive' ? 'Guardando…' : a.archived ? 'Desarchivar' : 'Archivar'}</button>
                <button type="button" className="button ghost" disabled={Boolean(busy) || conflict} onClick={() => { if (window.confirm('¿Mover este aviso a la papelera? Podrás restaurarlo desde Papelera.')) guardar({estado:'descartado'},'trash'); }}>{busy === 'trash' ? 'Moviendo…' : 'Mover a la papelera'}</button>
              </>
            )}
            <button type="button" className="button danger" disabled={Boolean(busy)} onClick={borrar}>{busy === 'delete' ? "Borrando…" : "Borrar definitivamente"}</button>
          </div>
        </div>
      )}
    </article>
  );
}

export default function AvisosFlow({ api, ir }) {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");
  const [revisando, setRevisando] = useState(false);
  const [verHechos, setVerHechos] = useState(false);
  const [vez, setVez] = useState(0);
  const recargar = () => setVez((v) => v + 1);

  useEffect(() => {
    let vivo = true;
    setError("");
    api("/avisos-flow").then((r) => {if(vivo)setDatos(r);}).catch((e) => vivo && setError(e.message));
    return () => {
      vivo = false;
    };
  }, [api, vez]);

  const revisar = async () => {
    setRevisando(true);
    setError("");
    try {
      await api("/avisos-flow/revisar", { method: "POST", body: JSON.stringify({ web: true }) });
      recargar();
    } catch (e) {
      setError(e.message);
    } finally {
      setRevisando(false);
    }
  };

  const nuevos = (datos?.avisos || []).filter((a) => a.estado === "nuevo" && !a.archived);
  const viejos = (datos?.avisos || []).filter((a) => a.estado !== "nuevo" || a.archived);

  return (
    <section className="avf">
      <div className="est-panel-cab">
        <h3>De Flow {nuevos.length > 0 && <span className="avf-cuenta">{nuevos.length}</span>}</h3>
        <div className="vis-acciones">
          <small className="est-pie">
            Revisado {fecha(datos?.ultimaVuelta)} · web {fecha(datos?.ultimaWeb)}{datos && !datos.reddit ? " · Reddit sin conectar" : ""}
          </small>
          <button type="button" className="button ghost" onClick={revisar} disabled={revisando}>{revisando ? "Revisando…" : "Revisar ahora"}</button>
        </div>
      </div>
      {error && <div className="publication-feedback error">{error}</div>}
      {datos && !nuevos.length && <p className="est-vacio">No hay avisos pendientes en esta consulta.</p>}
      <div className="avf-lista">
        {nuevos.map((a) => <Aviso key={`${a.id}-${a.estado}`} a={a} api={api} recargar={recargar} ir={ir} />)}
      </div>
      {viejos.length > 0 && (
        <button type="button" className="avf-ver" onClick={() => setVerHechos(!verHechos)}>
          {verHechos ? "Ocultar" : "Ver"} los avisos atendidos, archivados y de la papelera ({viejos.length})
        </button>
      )}
      {verHechos && <div className="avf-lista">{viejos.map((a) => <Aviso key={`${a.id}-${a.estado}`} a={a} api={api} recargar={recargar} ir={ir} />)}</div>}
    </section>
  );
}
