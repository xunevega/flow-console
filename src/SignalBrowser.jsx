import {useId, useMemo, useRef, useState} from 'react';
import {radarPlainText} from '../radar-content.mjs';
import {RADAR_SIGNAL_KINDS, buildRadarSignalList, filterRadarSignals, radarSignalPage, findRadarSignal, radarSignalSources, radarSignalObservations, relatedRadarOpportunities, radarSignalExcerpt} from './radar-signals.mjs';

const safeUrl = value => { try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : ''; } catch { return ''; } };
const date = value => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('es-ES', {timeZone:'Europe/Madrid', day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit'}) : 'No disponible';
const dateOnly = value => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleDateString('es-ES', {timeZone:'Europe/Madrid', day:'numeric', month:'short', year:'numeric'}) : 'Sin fecha de publicación';
const domain = value => { try { return new URL(value).hostname.replace(/^www\./, ''); } catch { return ''; } };
const medium = signal => radarPlainText(signal.publisherName || signal.sourceName) || domain(signal.url) || 'Fuente no indicada';
const opportunityState = value => ({accepted:'Elegida', dismissed:'Descartada', postponed:'Pospuesta'})[value.status] || 'Por revisar';

export default function SignalBrowser({signals = [], opportunities = [], onOpenOpportunity, renderTags}) {
  const id = useId(), [query, setQuery] = useState(''), [kind, setKind] = useState('all'), [sourceId, setSourceId] = useState('all'), [history, setHistory] = useState('active'), [page, setPage] = useState(0), [selectedId, setSelectedId] = useState(''), [mobileDetail, setMobileDetail] = useState(false);
  const detailRef = useRef(null), listRef = useRef(null), rowRefs = useRef(new Map());
  const items = useMemo(() => buildRadarSignalList(signals), [signals]);
  const filtered = useMemo(() => filterRadarSignals(items, {query,kind,sourceId,history}), [items,query,kind,sourceId,history]);
  const pagination = radarSignalPage(filtered, page), selected = findRadarSignal(filtered, selectedId), existing = findRadarSignal(items, selectedId);
  const sources = radarSignalSources(items), observations = selected ? radarSignalObservations(selected) : [], related = selected ? relatedRadarOpportunities(selected, opportunities) : [];
  const activeCount = items.filter(value => !value.excluded).length, excludedCount = items.length - activeCount;
  const excerpt = selected ? radarSignalExcerpt(selected) : null;
  function change(setter) { return event => {setter(event.target.value); setPage(0); setMobileDetail(false);}; }
  function resetFilters() {setQuery(''); setKind('all'); setSourceId('all'); setHistory('active'); setPage(0); setMobileDetail(false);}
  function select(signal) {
    setSelectedId(signal.id); setMobileDetail(true);
    requestAnimationFrame(() => {detailRef.current?.focus(); if(window.matchMedia('(max-width: 760px)').matches) detailRef.current?.scrollIntoView({block:'start'});});
  }
  function backToList() {
    setMobileDetail(false);
    requestAnimationFrame(() => (rowRefs.current.get(selected?.id || selectedId) || listRef.current)?.focus());
  }
  return <section className={`panel radar-signals radar-signal-browser${mobileDetail ? ' radar-signal-show-detail' : ''}`} aria-labelledby={id+'-title'}>
    <header><div><h3 id={id+'-title'}>Señales encontradas</h3><p>Elige una noticia o conversación para revisar su fuente y las propuestas relacionadas.</p></div><span className="radar-signal-total">{activeCount} disponibles{excludedCount ? ` · ${excludedCount} en historial` : ''}</span></header>
    <div className="radar-filters radar-signal-filters">
      <label>Buscar señal<input type="search" value={query} onChange={change(setQuery)} placeholder="Titular, medio, tema…"/></label>
      <label>Tipo<select value={kind} onChange={change(setKind)}><option value="all">Todos</option>{Object.entries(RADAR_SIGNAL_KINDS).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label>Fuente de consulta<select value={sourceId} onChange={change(setSourceId)}><option value="all">Todas</option>{sources.map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label>Mostrar<select value={history} onChange={change(setHistory)}><option value="active">Disponibles</option><option value="excluded">Historial excluido por el filtro</option><option value="all">Todas las señales</option></select></label>
    </div>
    <div className="radar-signal-count"><span role="status" aria-live="polite" aria-atomic="true">{filtered.length} de {items.length} señales · {pagination.from}–{pagination.to} visibles</span>{(query || kind!=='all' || sourceId!=='all' || history!=='active') && <button type="button" className="button ghost" onClick={resetFilters}>Limpiar filtros</button>}</div>
    <div className="radar-signal-layout">
      <div className="radar-signal-results">
        <ul ref={listRef} tabIndex={-1} aria-label="Lista de señales" className="radar-signal-rows">{pagination.items.map(signal => <li key={signal.id}><button type="button" className="radar-signal-row" aria-controls={id+'-detail'} aria-pressed={selected?.id===signal.id} ref={node => {if(node) rowRefs.current.set(signal.id,node); else rowRefs.current.delete(signal.id);}} onClick={() => select(signal)}>
          <span className="radar-signal-row-meta"><span>{medium(signal)}</span><span>{RADAR_SIGNAL_KINDS[signal.kind] || 'Señal'}</span></span>
          <strong>{signal.title || 'Señal sin título'}</strong>
          <span className="radar-signal-row-date">{dateOnly(signal.publishedAt)}{radarSignalObservations(signal).length>1 ? ` · ${radarSignalObservations(signal).length} registros de consulta` : ''}</span>
          {signal.excluded && <small>Excluida de las propuestas</small>}
        </button></li>)}</ul>
        {!filtered.length && <div className="radar-signal-empty"><strong>No hay señales para estos filtros.</strong><p>Prueba otra palabra o consulta el historial.</p></div>}
        <nav className="radar-pagination radar-signal-pagination" aria-label="Páginas de señales"><button type="button" className="button ghost" disabled={!pagination.page} onClick={() => setPage(pagination.page-1)}>Anterior</button><span>Página {pagination.page+1} de {pagination.pages}</span><button type="button" className="button ghost" disabled={pagination.page>=pagination.pages-1} onClick={() => setPage(pagination.page+1)}>Siguiente</button></nav>
      </div>
      <section ref={detailRef} id={id+'-detail'} tabIndex={-1} className="radar-signal-detail" aria-label="Detalle de la señal seleccionada">
        {selectedId && <button type="button" className="button ghost radar-signal-back" onClick={backToList}>← Volver a la lista</button>}
        {selected ? <>
          <div className="radar-badges"><span>{RADAR_SIGNAL_KINDS[selected.kind] || 'Señal'}</span>{selected.excluded && <span>Historial excluido</span>}</div>
          <h4>{selected.title || 'Señal sin título'}</h4>
          <p className="radar-signal-medium"><strong>{medium(selected)}</strong>{selected.publisherName && selected.sourceName && selected.publisherName!==selected.sourceName ? ` · Consulta mediante ${radarPlainText(selected.sourceName)}` : ''}</p>
          {selected.exclusionReason && <p className="radar-warning">Excluida de las propuestas: {radarPlainText(selected.exclusionReason)}</p>}
          {selected.kind==='community' && <p className="radar-warning">Descubierta mediante búsqueda. Actividad, acceso y normas sin comprobar; no es un hilo activo verificado.</p>}
          <dl className="radar-signal-metadata"><div><dt>Publicación</dt><dd>{selected.publishedAt ? date(selected.publishedAt) : 'Sin fecha de publicación acreditada'}</dd></div><div><dt>Consulta</dt><dd>{date(selected.observedAt)}</dd></div><div><dt>Ámbito</dt><dd>{radarPlainText(selected.scope) || 'No indicado'}</dd></div></dl>
          {excerpt && <section className="radar-signal-excerpt"><h5>Extracto de la fuente</h5><p>{excerpt.text}</p><small>{excerpt.publisherName || excerpt.sourceName || 'Fuente de este registro'}{excerpt.publisherName && excerpt.sourceName && excerpt.publisherName!==excerpt.sourceName ? ` · Consultado mediante ${excerpt.sourceName}` : ''}</small></section>}
          <p className="radar-note">{excerpt ? 'Este extracto procede de la fuente consultada.' : 'La fuente solo aporta el titular o no ofrece un extracto distinto.'} El artículo completo no se ha leído ni verificado desde el Radar.</p>
          {safeUrl(selected.url) ? <p className="radar-signal-source-link"><a className="button" href={safeUrl(selected.url)} target="_blank" rel="noreferrer">{selected.kind==='news' ? 'Abrir noticia original' : selected.kind==='community' ? 'Abrir comunidad' : 'Abrir fuente original'} ↗</a><small>{domain(selected.url)}</small></p> : <p className="radar-note">Enlace original no disponible.</p>}
          {renderTags && selected.tags?.length>0 && <section className="radar-signal-tag-section"><h5>Etiquetas con contexto</h5>{renderTags(selected.tags)}<p className="radar-note">Una etiqueta observada o recurrente no acredita que sea tendencia.</p></section>}
          <details className="radar-signal-observations"><summary>Fuentes y registros de consulta ({observations.length})</summary><ul>{observations.map((observation,index) => {
            const ownExcerpt = radarSignalExcerpt(observation);
            return <li key={`${observation.id || selected.id}:${index}`}><strong>{medium(observation)}</strong><small>{radarPlainText(observation.sourceName || 'Fuente de consulta no indicada')}</small><small>{observation.publishedAt ? 'Publicado: '+date(observation.publishedAt) : 'Sin fecha de publicación'} · Consultado: {date(observation.observedAt)}</small>{observation.scope && <small>{radarPlainText(observation.scope)}</small>}{ownExcerpt && ownExcerpt.text!==excerpt?.text && <p>{ownExcerpt.text}</p>}{safeUrl(observation.url) && <a href={safeUrl(observation.url)} target="_blank" rel="noreferrer">Abrir registro en {domain(observation.url)}</a>}<small className="radar-signal-record-id">ID: {observation.id || selected.id}</small></li>;
          })}</ul><p className="radar-note">{selected.groupMatch==='google-news-metadata' ? 'Estas referencias de Google News coinciden en titular, medio y fecha de publicación. Todas las consultas y enlaces se conservan.' : 'Se agrupan enlaces idénticos; las consultas y sus identificadores se conservan.'}</p></details>
          <section className="radar-signal-related"><h5>Propuestas relacionadas</h5>{related.length ? <ul>{related.map(opportunity => <li key={opportunity.id}><strong>{radarPlainText(opportunity.title) || 'Propuesta sin título'}</strong><small>{opportunityState(opportunity)}</small>{onOpenOpportunity && <button type="button" className="button ghost" onClick={() => onOpenOpportunity(opportunity.id)}>Ver propuesta</button>}</li>)}</ul> : <p>No hay una propuesta vinculada a esta señal.</p>}</section>
        </> : <div className="radar-signal-empty"><strong>{selectedId ? existing ? 'La señal seleccionada queda fuera de estos filtros.' : 'La señal seleccionada ya no está disponible.' : 'Selecciona una señal para verla.'}</strong><p>{selectedId ? 'Elige otra señal en la lista. No se ha sustituido por una noticia diferente.' : 'Aquí aparecerán el extracto disponible, las fechas y el enlace a la fuente.'}</p></div>}
      </section>
    </div>
  </section>;
}
