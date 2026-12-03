import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import useUnsavedChanges from './useUnsavedChanges.js';
import SignalBrowser from './SignalBrowser.jsx';
import {cleanRadarTags} from '../radar-content.mjs';
import {buildRadarSignalList, radarSignalIds, radarSignalObservations} from './radar-signals.mjs';
import './radar.css';

const STORAGE = 'flow-radar-settings-v1';
const KINDS = { news: 'Noticia', conversation: 'Conversación', trend: 'Tendencia', ritual: 'Etiqueta recurrente', agenda: 'Agenda', community: 'Comunidad por comprobar' };
const DELIVERY_STATES = { draft: 'Borrador', scheduled: 'Programada', published: 'Publicada', failed: 'Fallida', cancelled: 'Cancelada', pending: 'Pendiente' };
const RELATIONS = { direct: 'Relación directa', near: 'Tema cercano', creative: 'Relación creativa' };
const ACTIONS = { visit: 'Comprobar comunidad', reply: 'Responder a una conversación', post: 'Publicación breve', image: 'Imagen', video: 'Vídeo', article: 'Artículo', newsletter: 'Newsletter', question: 'Plantear una pregunta' };
const TARGETS = { linkedin: 'LinkedIn', instagram: 'Instagram', pinterest: 'Pinterest', blog: 'Blog', youtube: 'YouTube', tiktok: 'TikTok', newsletter: 'Newsletter' };
const SOURCE_KINDS = { 'google-news': 'Noticias de Google', 'google-trends': 'Google Trends', 'community-search': 'Descubrir comunidades por búsqueda', rss: 'RSS o comunidad con RSS', 'mastodon-tag': 'Etiqueta de Mastodon', manual: 'Consulta manual' };
const SOURCE_STATES = { ok: 'Consultada', error: 'Error de consulta', manual: 'Consulta manual', disabled: 'Desactivada', running: 'Consultando' };
const TAG_KINDS = { suggested: 'Sugerida', observed: 'Uso observado', recurring: 'Recurrente', trend: 'Tendencia' };
const date = value => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'No disponible';
const safeUrl = value => { try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : ''; } catch { return ''; } };
const expired = value => Boolean(value?.expiresAt && Number.isFinite(Date.parse(value.expiresAt)) && Date.parse(value.expiresAt) < Date.now());
const signature = value => JSON.stringify(value);
function normalized(settings = {}) {
  return { themes: Array.isArray(settings.themes) ? settings.themes : [], territory: settings.territory || 'España', broadness: settings.broadness === 'focused' ? 'focused' : 'wide', enabled: settings.enabled !== false, sources: Array.isArray(settings.sources) ? settings.sources.map(source => ({ ...source })) : [] };
}
function recoverSettings() {
  try { const draft = JSON.parse(localStorage.getItem(STORAGE) || 'null'); return draft?.settings && typeof draft.base === 'string' ? draft : null; } catch { return null; }
}
function Link({ url, children }) { const href = safeUrl(url); return href ? <a href={href} target="_blank" rel="noreferrer">{children}</a> : <span className="radar-unavailable">{children}: enlace no disponible</span>; }
function Tags({ tags = [], text }) {
  return <ul className="radar-tags" aria-label="Etiquetas y su evidencia">{cleanRadarTags(tags, {text}).map((tag, index) => {
    const evidenced = tag.kind !== 'trend' || Boolean(safeUrl(tag.sourceUrl) && tag.scope);
    return <li key={`${tag.tag}:${index}`} className={`radar-tag radar-tag-${tag.kind || 'suggested'}`}><strong>{String(tag.tag || '').startsWith('#') ? tag.tag : '#' + (tag.tag || '')}</strong><span>{evidenced ? TAG_KINDS[tag.kind] || 'Sin clasificar' : 'Tendencia por comprobar'}{tag.scope ? ` · ${tag.scope}` : ''}</span>{safeUrl(tag.sourceUrl) && <Link url={tag.sourceUrl}>Ver evidencia</Link>}</li>;
  })}</ul>;
}
function Evidence({ signals = [] }) {
  return signals.length ? <ul className="radar-evidence">{signals.map(signal => <li key={signal.id}><Link url={signal.url}>{signal.title || 'Abrir señal'}</Link>{signal.exclusionReason && <p className="radar-note">Resultado descartado: {signal.exclusionReason}</p>}<small>{signal.sourceName || 'Fuente sin identificar'} · {signal.scope || 'Ámbito no indicado'}</small><small>{signal.publishedAt ? `Publicado: ${date(signal.publishedAt)}` : 'La fuente no proporciona fecha de publicación'}{signal.observedAt ? ` · Consultado: ${date(signal.observedAt)}` : ''}</small></li>)}</ul> : <p className="radar-note">No hay una señal enlazada disponible. No se acredita actualidad ni audiencia.</p>;
}
function Deliveries({ values }) {
  return <section className="radar-deliveries"><h4>Entregas en Flow</h4>{Array.isArray(values) ? values.length ? <ul>{values.map((delivery, index) => {
    const state = delivery.state, when = state === 'published' ? delivery.publishedAt : state === 'scheduled' ? delivery.scheduledAt : delivery.createdAt;
    const dateLabel = state === 'published' ? 'Publicada el' : state === 'scheduled' ? 'Programada para' : state === 'draft' ? 'Borrador creado el' : 'Registro creado el';
    return <li key={delivery.id || index}><strong>{delivery.targetName || TARGETS[delivery.targetId] || 'Destino sin identificar'} · {DELIVERY_STATES[state] || 'Estado no reconocido'}</strong><small>{when ? `${dateLabel}: ${date(when)}` : state === 'published' ? 'Fecha de publicación no disponible' : state === 'scheduled' ? 'Fecha programada no disponible' : 'Fecha del registro no disponible'}</small>{safeUrl(delivery.publicUrl) && <Link url={delivery.publicUrl}>{state === 'published' ? 'Ver publicación' : 'Abrir enlace guardado'}</Link>}</li>;
  })}</ul> : <p>No hay entregas vinculadas a esta propuesta.</p> : <p>Las entregas no se han consultado en este resultado. Pulsa «Actualizar estado» para cargarlas.</p>}<p className="radar-note">Estos estados indican la entrega. No acreditan alcance, interacción ni altas de suscriptores.</p></section>;
}
function Opportunity({ value, signals, sources, busy, onPrepare, onDecide, decision, onDecisionChange, onDecisionSave, onDecisionCancel, preparation, highlighted }) {
  const [action, setAction] = useState(value.action || 'post');
  const [targetId, setTargetId] = useState(value.targetId || 'linkedin');
  const stale = expired(value), selectedSignals = signals.filter(signal => radarSignalIds(signal).some(id => value.sourceIds?.includes(id)));
  const selectedSources = sources.filter(source => selectedSignals.some(signal => radarSignalObservations(signal).some(observation => observation.sourceId === source.id)));
  const missingSignals = (value.sourceIds || []).filter(id => !selectedSignals.some(signal => radarSignalIds(signal).includes(id)));
  const status = stale ? 'Caducada' : { accepted: 'Elegida', dismissed: 'Descartada', postponed: 'Pospuesta' }[value.status] || 'Por revisar';
  const reuse = Array.isArray(value.reuse) ? value.reuse : [], material = Array.isArray(value.materialNeeded) ? value.materialNeeded : [];
  return <article id={'radar-opportunity-'+value.id} tabIndex={-1} className={`panel radar-opportunity ${stale ? 'radar-expired' : ''} ${highlighted ? 'radar-opportunity-highlighted' : ''}`}>
    <header><div className="radar-badges"><span>{KINDS[value.kind] || 'Oportunidad'}</span><span>{RELATIONS[value.relation] || 'Relación por revisar'}</span><span className={stale ? 'radar-badge-warning' : ''}>{status}</span></div><h3>{value.title || 'Oportunidad sin título'}</h3></header>
    {value.kind === 'community' && <p className="radar-warning">Comunidad encontrada mediante búsqueda. No se han comprobado su actividad, acceso ni normas. La fecha del resultado es la de consulta; no acredita un hilo actual.</p>}
    {value.angle && <p className="radar-angle"><strong>Ángulo propuesto</strong>{value.angle}</p>}
    {value.reason && <p className="radar-why"><strong>Por qué puede encajar:</strong> {value.reason}</p>}
    <div className="radar-time"><span>{value.publishedAt ? `Fecha de referencia: ${date(value.publishedAt)}` : 'Fecha de referencia no disponible'}</span>{value.expiresAt && <span>Revisar antes de: {date(value.expiresAt)}{stale ? ' · revisión pendiente' : ''}</span>}{typeof value.effortMinutes === 'number' && <span>Esfuerzo propuesto: {value.effortMinutes} min</span>}</div>
    <details className="radar-proof"><summary>Fuentes, ámbito y etiquetas</summary><Evidence signals={selectedSignals}/>{missingSignals.length > 0 && <p className="radar-warning">{missingSignals.length} {missingSignals.length === 1 ? 'señal vinculada no está disponible' : 'señales vinculadas no están disponibles'}. No se sustituyen por otras noticias de la misma fuente.</p>}{selectedSources.filter(source => safeUrl(source.rulesUrl) || safeUrl(source.communityUrl)).map(source => <p key={source.id} className="radar-community-links">{source.name}{safeUrl(source.communityUrl) && <Link url={source.communityUrl}>Abrir comunidad</Link>}{safeUrl(source.rulesUrl) && <Link url={source.rulesUrl}>Consultar normas</Link>}</p>)}{action === 'reply' && !selectedSources.some(source => safeUrl(source.rulesUrl)) && <p className="radar-note">No hay normas enlazadas para esta conversación. Revisa las de la comunidad antes de participar.</p>}<Tags tags={Array.isArray(value.tags) ? value.tags : []} text={selectedSignals.flatMap(signal => radarSignalObservations(signal).map(value => value.title+" "+value.summary)).join(" ")}/><p className="radar-note">Una etiqueta observada o recurrente no acredita que sea tendencia. Las señales no predicen el alcance de tu publicación.</p></details>
    <div className="radar-material"><div><h4>Qué puedes reutilizar</h4>{reuse.length ? <ul>{reuse.map((item, index) => <li key={item.id || index}>{safeUrl(item.sourceUrl) ? <Link url={item.sourceUrl}>{item.title || 'Material existente'}</Link> : item.title || 'Material existente'}<small>{({ post: 'Publicación existente', article: 'Artículo existente', draft: 'Borrador existente' })[item.kind] || 'Material registrado'}</small></li>)}</ul> : <p>Reutilización no acreditada para esta propuesta.</p>}</div><div><h4>Material pendiente</h4>{material.length ? <ul>{material.map((item, index) => <li key={index}>{item}</li>)}</ul> : <p>No se han indicado materiales pendientes. Revisa el borrador antes de usarlo.</p>}</div></div>
    <Deliveries values={value.deliveries}/>
    {value.feedbackReason && <p className="radar-note"><strong>Tu decisión:</strong> {value.feedbackReason}{value.feedbackAt ? ` · ${date(value.feedbackAt)}` : ''}</p>}
    {stale && <p className="radar-warning">La ventana editorial propuesta ha pasado. Actualiza el Radar para comprobar si sigue teniendo sentido.</p>}
    <div className="radar-prepare"><label>Qué preparar<select value={action} onChange={event => setAction(event.target.value)} disabled={busy || stale}>{!ACTIONS[action] && <option value={action}>{action}</option>}{Object.entries(ACTIONS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label><label>Destino<select value={targetId} onChange={event => setTargetId(event.target.value)} disabled={busy || stale}>{value.targetId && !TARGETS[value.targetId] && <option value={value.targetId}>{value.targetName || value.targetId}</option>}{Object.entries(TARGETS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label><button type="button" className="button" disabled={busy || stale || Boolean(decision)} onClick={() => onPrepare(value, action, targetId)}>{action === 'visit' ? 'Comprobar comunidad' : value.draft ? 'Revisar borrador en Publicación' : 'Preparar en Publicación'}</button></div>
    <p className="radar-note">{action === 'visit' ? 'Se mostrará una lista para comprobar el sitio. No se abrirá el publicador ni se registrará una publicación.' : action === 'reply' ? 'La respuesta se prepara para revisarla y enviarla manualmente en la conversación original.' : 'Se abrirá el publicador existente para revisar el texto y añadir el material que falte.'}</p>
    {preparation && <section className="radar-community-check"><h4>Antes de participar</h4><Link url={preparation.communityUrl || preparation.sourceUrl}>Abrir comunidad para comprobarla</Link><ul>{(preparation.checklist || preparation.materialNeeded || []).map((item, index) => <li key={index}>{item}</li>)}</ul><p className="radar-note">Después de comprobar el acceso y las normas, puedes elegir explícitamente una respuesta o publicación breve para revisarla en el publicador. Este resultado de búsqueda no acredita permiso para publicar.</p></section>}
    <div className="radar-decisions"><button type="button" className="button ghost" disabled={busy || stale} onClick={() => onDecide(value, 'accepted')}>Elegir</button><button type="button" className="button ghost" disabled={busy} onClick={() => onDecide(value, 'postponed')}>Posponer</button><button type="button" className="button ghost" disabled={busy} onClick={() => onDecide(value, 'dismissed')}>Descartar</button></div>
    {decision && <form className="radar-decision-form" onSubmit={event => { event.preventDefault(); onDecisionSave(); }}><h4>{({ accepted: 'Elegir esta oportunidad', postponed: 'Posponer esta oportunidad', dismissed: 'Descartar esta oportunidad' })[decision.status]}</h4><label>Motivo (opcional)<textarea rows={2} maxLength={1200} value={decision.reason} onChange={event => onDecisionChange(event.target.value)} disabled={busy} placeholder="Por ejemplo: encaja con mi público, falta material o no me interesa este tema…"/></label><small>La decisión y el motivo se guardarán junto a esta oportunidad.</small><div className="radar-actions"><button type="submit" className="button" disabled={busy}>Guardar decisión</button><button type="button" className="button ghost" disabled={busy} onClick={onDecisionCancel}>Cancelar</button></div></form>}
  </article>;
}

export default function Radar({ api, onOpenPublication, onShowSections }) {
  const [data, setData] = useState(null), [settings, setSettings] = useState(null), [baseline, setBaseline] = useState(null);
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), [message, setMessage] = useState('');
  const [conflict, setConflict] = useState(null), [query, setQuery] = useState(''), [kind, setKind] = useState('all'), [relation, setRelation] = useState('all'), [status, setStatus] = useState('pending'), [page, setPage] = useState(0);
  const [decision, setDecision] = useState(null), [configOpen, setConfigOpen] = useState(false), [preparation, setPreparation] = useState(null), [focusedOpportunity, setFocusedOpportunity] = useState('');
  const currentSettings = useRef(null), savedSettings = useRef(null), initialDraft = useRef(recoverSettings()), received = useRef(false), alive = useRef(true);
  const dirty = Boolean(settings && baseline && signature(settings) !== signature(baseline));
  useUnsavedChanges(dirty, 'los temas y fuentes del Radar');
  useUnsavedChanges(Boolean(decision), 'la decisión pendiente del Radar');
  const editSettings = next => { currentSettings.current = next; setSettings(next); };
  const apply = useCallback((result, saved = false) => {
    if (!result || !Array.isArray(result.opportunities) || !result.settings) throw new Error('El Radar no devolvió un estado válido.');
    setData(result);
    const next = normalized(result.settings), changed = currentSettings.current && signature(currentSettings.current) !== signature(savedSettings.current);
    if (!received.current) {
      received.current = true;
      const local = initialDraft.current;
      if (local && local.base === signature(next)) { currentSettings.current = normalized(local.settings); setSettings(currentSettings.current); setConfigOpen(true); setMessage('Configuración sin guardar recuperada de este navegador.'); }
      else { currentSettings.current = next; setSettings(next); if (local) setConflict(local); }
    } else if (saved || !changed) { currentSettings.current = next; setSettings(next); }
    savedSettings.current = next;
    setBaseline(next);
  }, []);
  const load = useCallback(async () => {
    setBusy('load'); setError('');
    try { const result = await api('/radar'); if (alive.current) apply(result); }
    catch (failure) { if (alive.current) setError(failure.message); }
    finally { if (alive.current) setBusy(''); }
  }, [api, apply]);
  useEffect(() => { alive.current = true; load(); return () => { alive.current = false; }; }, [load]);
  useEffect(() => {
    if (!settings || !baseline || conflict) return;
    try { if (dirty) localStorage.setItem(STORAGE, JSON.stringify({ base: signature(baseline), settings })); else localStorage.removeItem(STORAGE); } catch { /* La copia local no sustituye al guardado en Flow. */ }
  }, [settings, baseline, dirty, conflict]);
  async function saveSettings(event) {
    event.preventDefault(); setBusy('settings'); setError(''); setMessage('');
    try {
      for (const source of settings.sources) {
        if (!source.name?.trim()) throw new Error('Escribe un nombre para cada fuente.');
        if (['rss', 'manual'].includes(source.kind) && !safeUrl(source.url)) throw new Error(`Indica una URL válida para «${source.name}».`);
        if (source.kind === 'mastodon-tag' && (!safeUrl(source.url) || !source.tag?.trim())) throw new Error(`Indica la instancia y la etiqueta de «${source.name}».`);
        for (const field of ['rulesUrl', 'communityUrl']) if (source[field] && !safeUrl(source[field])) throw new Error(`Revisa la URL de ${field === 'rulesUrl' ? 'normas' : 'comunidad'} de «${source.name}».`);
      }
      apply(await api('/radar/settings', { method: 'PUT', body: JSON.stringify({ settings }) }), true);
      setConflict(null); setMessage('Temas y fuentes guardados. Las próximas consultas usarán esta configuración.');
    } catch (failure) { setError(failure.message); } finally { setBusy(''); }
  }
  async function refresh() {
    setBusy('refresh'); setError(''); setMessage('');
    try { const result = await api('/radar/refresh', { method: 'POST', body: JSON.stringify({ force: true }) }); apply(result); setMessage(result.running ? 'Ya hay una consulta en curso. Pulsa «Actualizar estado» para comprobar el resultado.' : 'Consulta terminada. Revisa la cobertura y las fuentes de cada oportunidad.'); }
    catch (failure) { setError(failure.message); } finally { setBusy(''); }
  }
  async function saveDecision() {
    setBusy('decision'); setError(''); setMessage('');
    try { apply(await api(`/radar/opportunities/${encodeURIComponent(decision.id)}`, { method: 'PATCH', body: JSON.stringify({ status: decision.status, reason: decision.reason }) })); setDecision(null); setMessage('Decisión guardada con su motivo.'); }
    catch (failure) { setError(failure.message); } finally { setBusy(''); }
  }
  async function prepare(opportunity, action, targetId) {
    setBusy('prepare:' + opportunity.id); setError(''); setMessage('');
    try {
      const result = await api(`/radar/opportunities/${encodeURIComponent(opportunity.id)}/prepare`, { method: 'POST', body: JSON.stringify({ action, targetId }) });
      if (result.draft?.preparationOnly) { setPreparation({ id: opportunity.id, ...result.draft }); setMessage('Lista de comprobación preparada. Revisa la comunidad antes de participar.'); return; }
      if (!result.draft || typeof result.draft.caption !== 'string') throw new Error('No se recibió un borrador para revisar.');
      if (result.opportunity) setData(current => ({ ...current, opportunities: current.opportunities.map(item => item.id === result.opportunity.id ? result.opportunity : item) }));
      if (typeof onOpenPublication !== 'function') throw new Error('El publicador no está disponible en esta pantalla. El borrador preparado sigue en la oportunidad.');
      const { id: _id, postId: _postId, ...draft } = result.draft;
      onOpenPublication({ ...draft, source: 'publication', opportunityId: draft.opportunityId || opportunity.id, updatedAt: Date.now() });
    } catch (failure) { setError(failure.message); } finally { setBusy(''); }
  }
  function updateSource(index, patch) { editSettings({ ...settings, sources: settings.sources.map((source, i) => i === index ? { ...source, ...patch } : source) }); }
  function beginDecision(value, nextStatus) {
    if (decision && decision.reason.trim() && (decision.id !== value.id || decision.status !== nextStatus) && !window.confirm('¿Cambiar de decisión sin guardar el motivo que estabas escribiendo?')) return;
    setDecision({ id: value.id, status: nextStatus, reason: value.feedbackReason || '' });
  }
  const opportunities = (data?.opportunities || []).filter(item => (kind === 'all' || item.kind === kind) && (relation === 'all' || item.relation === relation) && (status === 'all' || status === 'expired' ? status === 'all' || expired(item) : status === 'pending' ? !expired(item) && !['accepted', 'dismissed', 'postponed'].includes(item.status) : item.status === status && !expired(item)) && `${item.title || ''} ${item.angle || ''} ${item.reason || ''}`.toLocaleLowerCase('es-ES').includes(query.toLocaleLowerCase('es-ES')));
  const pages = Math.max(1, Math.ceil(opportunities.length / 8)), currentPage = Math.min(page, pages - 1);
  const signals = useMemo(() => buildRadarSignalList(data?.signals || []), [data?.signals]);
  function openOpportunity(id) {
    if (decision && decision.id !== id) {setError('Guarda o cancela la decisión pendiente antes de abrir otra propuesta. Tu motivo sigue conservado.'); return;}
    const originalIndex = (data?.opportunities || []).findIndex(value => value.id === id);
    if (originalIndex < 0) {setError('La propuesta relacionada ya no está disponible. Actualiza el estado del Radar.'); return;}
    let index = opportunities.findIndex(value => value.id === id);
    if (index < 0) {setQuery(''); setKind('all'); setRelation('all'); setStatus('all'); index = originalIndex; setMessage('Se han ajustado los filtros para mostrar la propuesta relacionada.');}
    setPage(Math.floor(index / 8)); setFocusedOpportunity(id); setError('');
    requestAnimationFrame(() => {const element = document.getElementById('radar-opportunity-'+id); element?.focus(); element?.scrollIntoView({block:'start'});});
  }
  const disabled = Boolean(busy), coverage = data?.coverage;
  return <div className="radar-workspace">
    <section className="panel radar-overview"><header><div><h3>Conversaciones y actualidad</h3><p>Conversaciones, noticias y ocasiones para participar. Cada propuesta conserva su fuente y explica la relación con tus temas.</p></div>{onShowSections && <button type="button" className="button ghost" onClick={onShowSections}>Distribución y otros apartados</button>}</header><div className="radar-run-state"><span>{data?.running || busy === 'refresh' ? 'Consulta en curso' : data?.lastCompletedAt ? 'Última consulta terminada: ' + date(data.lastCompletedAt) : 'Todavía no hay una consulta terminada'}</span><span>{data?.settings?.enabled === false ? 'Revisión diaria desactivada' : data?.nextDueAt ? 'Próxima revisión prevista: ' + date(data.nextDueAt) : 'La próxima revisión aún no tiene fecha disponible'}</span></div><div className="radar-actions"><button type="button" className="button" disabled={disabled || dirty || data?.running} onClick={refresh}>{busy === 'refresh' ? 'Consultando fuentes…' : 'Consultar ahora'}</button><button type="button" className="button ghost" disabled={disabled} onClick={load}>{busy === 'load' ? 'Actualizando…' : 'Actualizar estado'}</button><button type="button" className="button ghost" onClick={() => setConfigOpen(value => !value)} aria-expanded={configOpen}>Temas y fuentes{dirty ? ' · sin guardar' : ''}</button></div>{dirty && <p className="radar-note">Guarda los temas y las fuentes antes de consultar o preparar una propuesta.</p>}<p className="radar-note">El Radar prepara propuestas para revisar. No publica ni envía respuestas. Las consultas automáticas dependen de que el servicio esté disponible.</p></section>
    {error && <div role="alert" className="publication-feedback error">{error}</div>}{message && <div role="status" className="publication-feedback success">{message}</div>}{data?.error && <p role="alert" className="radar-warning">Última consulta: {data.error}</p>}
    {data?.deliveryCoverage?.partial && <p role="alert" className="radar-warning">{data.deliveryCoverage.note || 'No se pudieron consultar todas las entregas vinculadas.'}{data.deliveryCoverage.error ? ` ${data.deliveryCoverage.error}` : ''}</p>}
    {conflict && <section className="panel radar-recovery"><h3>Hay una configuración local pendiente</h3><p>La configuración del servidor cambió desde que se guardó este borrador. Puedes recuperarlo para revisarlo antes de guardar.</p><div className="radar-actions"><button type="button" className="button" onClick={() => { editSettings(normalized(conflict.settings)); setConflict(null); setConfigOpen(true); }}>Recuperar ajustes locales</button><button type="button" className="button ghost" onClick={() => setConflict(null)}>Conservar configuración del servidor</button></div></section>}
    {configOpen && settings && <form className="panel radar-settings" onSubmit={saveSettings}><header><div><h3>Qué quieres descubrir</h3><p>Incluye temas generales y cercanos; los proyectos son una referencia más.</p></div><span role="status">{dirty ? 'Cambios sin guardar' : 'Configuración guardada'}</span></header><fieldset disabled={disabled}><div className="radar-settings-grid"><label>Temas (uno por línea)<textarea rows={5} value={settings.themes.join('\n')} onChange={event => editSettings({ ...settings, themes: event.target.value.split('\n') })} placeholder={'Cultura y creación\nTecnología y trabajo\nHistoria y vida local'}/></label><div className="radar-settings-side"><label>Territorio de interés<input value={settings.territory} onChange={event => editSettings({ ...settings, territory: event.target.value })} placeholder="España, Asturias, Gijón…"/></label><label>Amplitud temática<select value={settings.broadness} onChange={event => editSettings({ ...settings, broadness: event.target.value })}><option value="wide">Amplia · relaciones directas, cercanas y creativas</option><option value="focused">Centrada en los temas indicados</option></select></label><label className="radar-check"><input type="checkbox" checked={settings.enabled} onChange={event => editSettings({ ...settings, enabled: event.target.checked })}/>Activar una revisión diaria</label></div></div><h4>Fuentes y comunidades</h4><p className="radar-note">RSS, conversaciones y descubrimiento de comunidades por búsqueda. Los sitios descubiertos requieren comprobar actividad, acceso y normas. En X se abre una búsqueda con sesión; esta opción no conecta una API de pago. Añade el enlace a las normas cuando se trate de una comunidad.</p><div className="radar-source-editors">{settings.sources.map((source, index) => <details key={source.id || index}><summary>{source.name || 'Nueva fuente'} · {SOURCE_KINDS[source.kind] || source.kind}{source.enabled === false ? ' · desactivada' : ''}</summary><div className="radar-source-fields"><label>Nombre<input value={source.name || ''} onChange={event => updateSource(index, { name: event.target.value })}/></label><label>Tipo<select value={source.kind} onChange={event => updateSource(index, { kind: event.target.value })}>{!SOURCE_KINDS[source.kind] && <option value={source.kind}>{source.kind}</option>}{Object.entries(SOURCE_KINDS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label><label>URL de la fuente o búsqueda<input type="url" value={source.url || ''} onChange={event => updateSource(index, { url: event.target.value })} placeholder="https://…"/></label>{source.kind === 'mastodon-tag' && <label>Etiqueta de Mastodon<input value={source.tag || ''} onChange={event => updateSource(index, { tag: event.target.value })} placeholder="Etiqueta sin #"/></label>}<label>Ámbito de esta fuente<input value={source.scope || ''} onChange={event => updateSource(index, { scope: event.target.value })} placeholder="España, una instancia, una comunidad…"/></label><label>Comunidad original (URL, opcional)<input type="url" value={source.communityUrl || ''} onChange={event => updateSource(index, { communityUrl: event.target.value })}/></label><label>Normas de la comunidad (URL, opcional)<input type="url" value={source.rulesUrl || ''} onChange={event => updateSource(index, { rulesUrl: event.target.value })}/></label><label className="radar-check"><input type="checkbox" checked={source.enabled !== false} onChange={event => updateSource(index, { enabled: event.target.checked })}/>Usar esta fuente</label><button type="button" className="button ghost" onClick={() => editSettings({ ...settings, sources: settings.sources.filter((_, i) => i !== index) })}>Quitar fuente de la configuración</button></div></details>)}</div><div className="radar-actions"><button type="button" className="button ghost" onClick={() => editSettings({ ...settings, sources: [...settings.sources, { id: crypto.randomUUID(), name: '', kind: 'rss', url: '', enabled: true, scope: '', communityUrl: '', rulesUrl: '' }] })}>Añadir RSS o comunidad</button><button type="submit" className="button" disabled={!dirty}>Guardar temas y fuentes</button><button type="button" className="button ghost" disabled={!dirty} onClick={() => { editSettings(normalized(baseline)); setConflict(null); }}>Descartar cambios de configuración</button></div></fieldset></form>}
    {data && <>
      <section className="panel radar-coverage"><header><div><h3>Cobertura de la consulta</h3><p>{coverage?.consultedSources ?? '—'} fuentes consultadas · {coverage?.failedSources ?? '—'} con error · {coverage?.newSignals ?? '—'} señales nuevas</p></div>{coverage?.partial && <span className="radar-badge-warning">Cobertura parcial</span>}</header>{coverage?.notes?.length > 0 && <ul>{coverage.notes.map((note, index) => <li key={index}>{note}</li>)}</ul>}<details><summary>Estado y acceso de cada fuente</summary><div className="radar-source-status">{(data.sourceStatus || []).map(source => <article key={source.sourceId}><strong>{source.name}</strong><span className={`radar-source-state radar-source-state-${source.status}`}>{SOURCE_STATES[source.status] || 'Sin estado disponible'}</span><small>{source.scope || 'Ámbito no indicado'}{source.consultadoEn ? ' · Consulta: ' + date(source.consultadoEn) : ' · Sin consulta automática acreditada'}{typeof source.count === 'number' ? ' · ' + source.count + ' señales' : ''}</small>{source.error && <p className="radar-warning">{source.error}</p>}{safeUrl(source.url || data.settings.sources.find(item => item.id === source.sourceId)?.url) && <Link url={source.url || data.settings.sources.find(item => item.id === source.sourceId)?.url}>{source.status === 'manual' ? 'Abrir consulta manual' : 'Abrir fuente'}</Link>}</article>)}</div></details></section>
      <section className="radar-opportunities" aria-label="Oportunidades del Radar"><header className="radar-list-header"><div><h3>Qué puedes hacer</h3><p>Propuestas ordenadas por el Radar; ninguna cifra representa una audiencia garantizada.</p></div><span>{opportunities.length} {opportunities.length === 1 ? 'oportunidad' : 'oportunidades'}</span></header><div className="panel radar-filters"><label>Buscar oportunidad<input type="search" value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} placeholder="Tema, relación o ángulo…"/></label><label>Tipo<select value={kind} onChange={event => { setKind(event.target.value); setPage(0); }}><option value="all">Todos</option>{Object.entries(KINDS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label><label>Relación<select value={relation} onChange={event => { setRelation(event.target.value); setPage(0); }}><option value="all">Todas</option>{Object.entries(RELATIONS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label><label>Decisión<select value={status} onChange={event => { setStatus(event.target.value); setPage(0); }}><option value="pending">Por revisar</option><option value="accepted">Elegidas</option><option value="postponed">Pospuestas</option><option value="dismissed">Descartadas</option><option value="expired">Caducadas</option><option value="all">Todas</option></select></label></div><div className="radar-opportunity-list">{opportunities.slice(currentPage * 8, currentPage * 8 + 8).map(opportunity => <Opportunity key={opportunity.id} value={opportunity} signals={signals} sources={data.settings.sources || []} highlighted={focusedOpportunity===opportunity.id} busy={disabled || dirty || Boolean(decision && decision.id !== opportunity.id)} onPrepare={prepare} onDecide={beginDecision} decision={decision?.id === opportunity.id ? decision : null} onDecisionChange={reason => setDecision(current => ({ ...current, reason }))} onDecisionSave={saveDecision} onDecisionCancel={() => setDecision(null)} preparation={preparation?.id === opportunity.id ? preparation : null}/>)}</div>{!opportunities.length && <div className="panel radar-empty"><h3>{data.opportunities?.length ? 'No hay oportunidades para estos filtros' : 'Todavía no hay propuestas del Radar'}</h3><p>{data.opportunities?.length ? 'Cambia la búsqueda o el estado de la decisión para consultar el resto.' : 'Consulta las fuentes configuradas. Si faltan conexiones o señales recientes, se mostrará en la cobertura.'}</p></div>}{pages > 1 && <div className="radar-pagination"><span>Página {currentPage + 1} de {pages}</span><button type="button" className="button ghost" disabled={!currentPage} onClick={() => setPage(currentPage - 1)}>Anterior</button><button type="button" className="button ghost" disabled={currentPage >= pages - 1} onClick={() => setPage(currentPage + 1)}>Siguiente</button></div>}</section>
      <SignalBrowser signals={signals} opportunities={data.opportunities || []} onOpenOpportunity={openOpportunity} renderTags={tags => <Tags tags={tags}/>}/>
    </>}
  </div>;
}
