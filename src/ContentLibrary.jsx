import { useId, useMemo, useRef, useState } from 'react';
import { buildContentSources, contentDate, CONTENT_STATES, CONTENT_TYPES, filterContentSources } from './content-library.mjs';
import './content-library.css';

export default function ContentLibrary({ posts = [], articles = [], drafts = [], files = [], busy = false, onUse, onLoadFiles, title = 'Elegir contenido de Flow', initialType = 'all', pageSize = 8, onUseLabel = 'Usar este contenido', renderActions }) {
  const id = useId();
  const [query, setQuery] = useState(''), [type, setType] = useState(initialType), [channel, setChannel] = useState('all'), [status, setStatus] = useState('all'), [from, setFrom] = useState(''), [to, setTo] = useState(''), [page, setPage] = useState(0), [selectedId, setSelectedId] = useState('');
  const previewRef = useRef(null);
  const items = useMemo(() => buildContentSources({ posts, articles, drafts, files }), [posts, articles, drafts, files]);
  const filtered = useMemo(() => filterContentSources(items, { query, type, channel, status, from, to }), [items, query, type, channel, status, from, to]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pages - 1);
  const visible = filtered.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const selected = filtered.find(item => item.id === selectedId);
  const channelOptions = [...new Map(items.map(item => [item.channelId, item.channelName])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'es'));
  const statusOptions = [...new Set(items.map(item => item.status))].map(key => [key, CONTENT_STATES[key] || 'Registrado']);
  const dateRangeError = Boolean(from && to && from > to);
  const change = setter => event => { setter(event.target.value); setPage(0); };
  return <section className="flow-content-library" aria-labelledby={id + '-title'}>
    <header className="flow-library-heading"><div><h4 id={id + '-title'}>{title}</h4><p>Busca, comprueba la vista previa y elige qué quieres reutilizar.</p></div>{onLoadFiles && <button type="button" className="button" disabled={busy} onClick={onLoadFiles}>Cargar imágenes y vídeos</button>}</header>
    <div className="flow-library-filters">
      <label className="flow-library-search" htmlFor={id + '-query'}>Buscar contenido<input id={id + '-query'} type="search" value={query} onChange={change(setQuery)} placeholder="Título, texto o canal…" /></label>
      <label htmlFor={id + '-type'}>Tipo<select id={id + '-type'} value={type} onChange={change(setType)}><option value="all">Todo el contenido</option>{Object.entries(CONTENT_TYPES).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
      <label htmlFor={id + '-channel'}>Canal<select id={id + '-channel'} value={channel} onChange={change(setChannel)}><option value="all">Todos los canales</option>{channelOptions.map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
      <label htmlFor={id + '-status'}>Estado<select id={id + '-status'} value={status} onChange={change(setStatus)}><option value="all">Todos los estados</option>{statusOptions.map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
      <fieldset className="flow-library-date-range"><legend>Fecha del contenido</legend><label htmlFor={id + '-from'}>Desde<input id={id + '-from'} type="date" value={from} max={to || undefined} aria-invalid={dateRangeError} aria-describedby={dateRangeError ? id + '-date-error' : undefined} onChange={change(setFrom)} /></label><label htmlFor={id + '-to'}>Hasta<input id={id + '-to'} type="date" value={to} min={from || undefined} aria-invalid={dateRangeError} aria-describedby={dateRangeError ? id + '-date-error' : undefined} onChange={change(setTo)} /></label><p>Se usa la fecha que aparece en cada resultado. Sin fecha guardada, no se incluye en el rango.</p></fieldset>
    </div>
    {dateRangeError && <p id={id + '-date-error'} role="alert" className="flow-library-date-error">La fecha «Desde» debe ser anterior o igual a «Hasta».</p>}
    <div className="flow-library-count"><span role="status" aria-live="polite" aria-atomic="true">{filtered.length} {filtered.length === 1 ? 'contenido encontrado' : 'contenidos encontrados'}</span>{query || type !== 'all' || channel !== 'all' || status !== 'all' || from || to ? <button type="button" className="button" onClick={() => { setQuery(''); setType('all'); setChannel('all'); setStatus('all'); setFrom(''); setTo(''); setPage(0); }}>Limpiar filtros</button> : null}</div>
    <div className="flow-library-layout">
      <div className="flow-library-results">
        <ul aria-label="Resultados de contenido">{visible.map(item => <li key={item.id}><button type="button" className="flow-library-item" aria-controls={id + '-preview'} aria-pressed={selected?.id === item.id} onClick={() => { setSelectedId(item.id); if (window.matchMedia('(max-width: 760px)').matches) requestAnimationFrame(() => previewRef.current?.focus()); }}>
          {item.mediaUrl && item.kind !== 'video' ? <img src={item.mediaUrl} alt="" loading="lazy" onError={event => { event.currentTarget.hidden = true; }} /> : <span className="flow-library-file-icon" aria-hidden="true">{item.kind === 'video' ? '▶' : item.type === 'article' ? 'A' : 'T'}</span>}
          <span className="flow-library-item-content"><span className="flow-library-item-meta">{item.channelName} <span className={'flow-content-status status-' + item.status}>{item.statusLabel}</span></span><strong>{item.title}</strong><time dateTime={item.date || undefined}>{contentDate(item.date)}</time>{item.duplicates.length > 0 && <small>{item.duplicates.length + 1} registros de la misma publicación</small>}</span>
        </button></li>)}</ul>
        {!visible.length && <div className="flow-library-empty"><strong>No hay resultados con estos filtros.</strong><p>Prueba otra palabra o quita algún filtro.</p></div>}
        <nav className="flow-library-pagination" aria-label="Páginas de contenido"><button type="button" className="button" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Anterior</button><span aria-live="polite" aria-atomic="true">Página {currentPage + 1} de {pages}</span><button type="button" className="button" disabled={currentPage >= pages - 1} onClick={() => setPage(currentPage + 1)}>Siguiente</button></nav>
      </div>
      <section id={id + '-preview'} ref={previewRef} tabIndex={-1} className="flow-library-preview" aria-label="Vista previa del contenido seleccionado">
        {selected ? <><div className="flow-library-item-meta">{selected.channelName} · {selected.statusLabel}</div><h4>{selected.title}</h4><p className="flow-library-date">{contentDate(selected.date)}</p>{selected.mediaUrl && (selected.kind === 'video' ? <video src={selected.mediaUrl} controls preload="metadata" /> : <img src={selected.mediaUrl} alt="Imagen del contenido seleccionado" />)}{selected.text ? <div className="flow-library-preview-text" tabIndex={0} role="region" aria-label="Texto completo del contenido">{selected.text}</div> : <p>{selected.type === 'file' ? 'Este archivo se añadirá como imagen o vídeo. El texto se conserva.' : 'No hay texto de vista previa.'}</p>}{selected.type === 'article' && <p className="flow-library-note">Al usarlo se cargará el artículo completo desde el blog.</p>}{selected.sourceUrl && <a className="button" href={selected.sourceUrl} target="_blank" rel="noreferrer">Ver publicación original ↗</a>}{selected.duplicates.length > 0 && <details><summary>Registros de esta misma publicación ({selected.duplicates.length + 1})</summary><ul>{[selected, ...selected.duplicates].map(item => <li key={item.id}>{contentDate(item.date)} · {item.statusLabel}</li>)}</ul><p>Se muestran juntos porque comparten el enlace publicado. Los registros se conservan.</p></details>}<button type="button" className="button primary flow-library-use" disabled={busy} onClick={() => onUse?.(selected)}>{busy ? 'Cargando…' : typeof onUseLabel === 'function' ? onUseLabel(selected) : onUseLabel}</button>{renderActions && <div className="flow-library-extra-actions">{renderActions(selected)}</div>}<p className="flow-library-note">Carga material para editar. No modifica ni publica nada en la red.</p></> : <div className="flow-library-empty"><strong>Selecciona un contenido para verlo.</strong><p>Comprueba el texto y la imagen antes de cargarlo en tu trabajo.</p></div>}
      </section>
    </div>
  </section>;
}
