import { useState } from 'react';
import { numeric, sortRows } from './report-data.mjs';
import './newsletter-stats.css';

const metricLabels = { entregados: 'Entregados', abiertos: 'Aperturas únicas', clics: 'Clics únicos', bajas: 'Bajas' };
const states = { ok: 'Conectada', parcial: 'Datos parciales', error: 'Error al consultar', sin_conectar: 'Sin conectar' };
const number = value => numeric(value) === null ? '—' : Number(value).toLocaleString('es-ES');
function date(value, time = false) {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Sin fecha disponible';
  return new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? value + 'T12:00:00Z' : value).toLocaleString('es-ES', {
    timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', year: 'numeric', ...(time ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}
function percentage(value, delivered) {
  const numerator = numeric(value), denominator = numeric(delivered);
  return numerator !== null && numerator >= 0 && denominator !== null && denominator > 0 && numerator <= denominator
    ? (numerator / denominator * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' %'
    : '—';
}
function Score({ title, value, note }) {
  return <article className="lr-score"><span>{title}</span><strong>{number(value)}</strong><small>{note}</small></article>;
}
function historyRows(history) {
  const days = new Map();
  for (const point of Array.isArray(history) ? history : []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(point.fecha || '') || !Number.isFinite(Date.parse(point.fecha)) || new Date(point.fecha).toISOString().slice(0, 10) !== point.fecha || numeric(point.suscriptores) === null || Number(point.suscriptores) < 0) continue;
    const previous = days.get(point.fecha);
    if (!previous || String(point.consultadoEn || '') >= String(previous.consultadoEn || '')) days.set(point.fecha, point);
  }
  return [...days.values()].sort((a, b) => a.fecha.localeCompare(b.fecha));
}
function History({ rows }) {
  const [selected, setSelected] = useState(null);
  const point = rows.find(row => row.fecha === selected?.fecha && row.suscriptores === selected?.suscriptores);
  if (!rows.length) return <section className="lr-panel nls-history"><h3>Evolución de suscriptores</h3><span className="nls-badge">Sin historial</span><p className="nls-note">El historial empieza con las consultas reales de la lista. Todavía no hay observaciones guardadas; no se reconstruyen cifras anteriores.</p></section>;
  const first = rows[0], last = rows.at(-1), min = Math.min(...rows.map(row => Number(row.suscriptores))), max = Math.max(...rows.map(row => Number(row.suscriptores)));
  const padding = Math.max(1, Math.ceil((max - min) * .15)), low = Math.max(0, min - padding), high = max + padding;
  const start = Date.parse(first.fecha), duration = Date.parse(last.fecha) - start;
  const x = row => duration ? 64 + (Date.parse(row.fecha) - start) / duration * 640 : 384;
  const y = value => 190 - (Number(value) - low) / (high - low) * 145;
  const ticks = [...new Set([0, Math.floor((rows.length - 1) / 2), rows.length - 1])].map(index => rows[index]);
  return <section className="lr-panel nls-history">
    <header><div><h3>Evolución observada de suscriptores</h3><small>{date(first.fecha)} – {date(last.fecha)} · {rows.length} {rows.length === 1 ? 'observación real' : 'observaciones reales'}</small></div>{rows.length < 2 && <span className="nls-badge">Primera observación</span>}</header>
    <p className="nls-point" role="status">{point ? `${date(point.fecha)}: ${number(point.suscriptores)} suscriptores` : 'Selecciona un punto para consultar la lista en esa fecha.'}</p>
    <svg viewBox="0 0 760 242" role="img" aria-label="Observaciones reales del número de suscriptores">
      <title>Suscriptores registrados al consultar la lista. No se rellenan días sin observaciones.</title>
      {[...new Set([low, Math.round((low + high) / 2), high])].map(value => <g key={value}><line x1="64" x2="704" y1={y(value)} y2={y(value)} stroke="#e1e8f0"/><text x="52" y={y(value) + 4} textAnchor="end">{number(value)}</text></g>)}
      {rows.length > 1 && <polyline points={rows.map(row => `${x(row)},${y(row.suscriptores)}`).join(' ')} fill="none" stroke="#4285f4" strokeWidth="2.5" strokeDasharray="5 5"/>}
      {rows.map(row => <circle key={row.fecha} cx={x(row)} cy={y(row.suscriptores)} r={point?.fecha === row.fecha ? 6 : 4} fill="#4285f4" tabIndex="0" role="button" aria-label={`${date(row.fecha)}: ${number(row.suscriptores)} suscriptores`} onMouseEnter={() => setSelected(row)} onFocus={() => setSelected(row)} onClick={() => setSelected(row)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(row); } }}><title>{date(row.fecha)}: {number(row.suscriptores)} suscriptores</title></circle>)}
      {ticks.map(row => <text key={row.fecha} x={x(row)} y="226" textAnchor="middle">{date(row.fecha)}</text>)}
    </svg>
    <p className="nls-note">{rows.length < 2 ? 'Hace falta otra observación para mostrar una variación.' : 'La línea une observaciones guardadas; los días intermedios no están medidos.'} Este historial muestra la lista desde la primera consulta, independientemente del mes de los envíos.</p>
  </section>;
}

export default function NewsletterStats({ datos, year, month }) {
  const [search, setSearch] = useState(''), [sorting, setSorting] = useState({ key: 'fecha', ascending: false }), [page, setPage] = useState(0);
  const data = datos || {}, history = historyRows(data.historial), sends = Array.isArray(data.envios) ? data.envios : [];
  const available = ['ok', 'parcial'].includes(data.estado), partial = data.estado === 'parcial' || data.coverage?.parcial;
  const measured = sends.filter(row => Object.keys(metricLabels).some(key => numeric(row[key]) !== null)).length;
  const filtered = sortRows(sends.filter(row => String(row.asunto || '').toLocaleLowerCase('es-ES').includes(search.toLocaleLowerCase('es-ES'))), sorting.key, sorting.ascending);
  const pages = Math.max(1, Math.ceil(filtered.length / 10)), currentPage = Math.min(page, pages - 1);
  const period = Number.isInteger(year) && Number.isInteger(month) && month >= 1 && month <= 12 ? new Date(year, month - 1, 1).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }) : 'el periodo seleccionado';
  const growth = history.length > 1 ? numeric(data.crecimientoNeto) : null;
  const changeSort = key => { setSorting({ key, ascending: sorting.key === key ? !sorting.ascending : key === 'asunto' }); setPage(0); };
  return <section className="newsletter-stats" aria-label="Estadísticas de la newsletter">
    <section className={`lr-panel nls-source nls-source-${data.estado || 'sin_conectar'}`} aria-label="Estado de la fuente">
      <header><div><h3>Newsletter · {data.fuente || 'Brevo'}</h3><p>{data.detalle || 'Conecta la lista de newsletter existente para consultar suscriptores y resultados de los envíos.'}</p></div><span className={`lr-source-state ${data.estado === 'ok' ? 'ok' : ''}`}>{states[data.estado] || 'Sin datos disponibles'}</span></header>
      {data.consultadoEn && <small>Última consulta a la fuente: {date(data.consultadoEn, true)}.</small>}
    </section>
    <div className="lr-scores nls-scores">
      <Score title="Suscriptores · ahora" value={data.suscriptores} note="Total actual de la lista conectada; no corresponde al mes seleccionado."/>
      <Score title="Altas pendientes · ahora" value={data.pendientes} note="Solicitudes pendientes de confirmación, cuando la fuente las proporciona."/>
      <Score title="Envíos con medición" value={available || sends.length ? measured : null} note={`Enviados en ${period}${partial ? ' · cobertura parcial' : ''}.`}/>
      <Score title="Variación observada" value={growth} note={history.length > 1 ? `Entre ${date(history[0].fecha)} y ${date(history.at(-1).fecha)}. No implica crecimiento de todo el mes.` : 'Se necesitan al menos dos observaciones reales de la lista.'}/>
    </div>
    <History rows={history}/>
    <section className="lr-panel lr-table nls-sends">
      <header><div><h3>Resultados de los envíos de {period}</h3><small>Resultados acumulados de esos correos, consultados ahora. No son eventos ocurridos únicamente dentro del mes.</small></div>{partial && <span className="nls-badge">Cobertura parcial</span>}</header>
      {data.coverage?.motivo && <p className="nls-note">{data.coverage.motivo}</p>}
      <label className="lr-search">Buscar envío<input type="search" value={search} onChange={event => { setSearch(event.target.value); setPage(0); }} placeholder="Asunto del correo…"/></label>
      <div className="lr-table-scroll"><table>
        <caption className="nls-caption">Aperturas y clics únicos por correo. Los porcentajes usan los entregados del mismo envío; — indica una base o medición no disponible.</caption>
        <thead><tr>{[['asunto', 'Asunto'], ['fecha', 'Enviado'], ...Object.entries(metricLabels)].map(([key, label]) => <th key={key} scope="col" aria-sort={sorting.key === key ? sorting.ascending ? 'ascending' : 'descending' : 'none'}><button type="button" onClick={() => changeSort(key)}>{label}{sorting.key === key ? sorting.ascending ? ' ↑' : ' ↓' : ''}</button></th>)}</tr></thead>
        <tbody>{filtered.slice(currentPage * 10, currentPage * 10 + 10).map((row, index) => <tr key={row.id || `${row.fecha}:${index}`}><th scope="row">{row.asunto || 'Sin asunto'}</th><td>{date(row.fecha, true)}</td>{Object.keys(metricLabels).map(key => <td key={key} className="lr-number"><span>{number(row[key])}</span>{key !== 'entregados' && <small>{percentage(row[key], row.entregados)} de entregados</small>}</td>)}</tr>)}</tbody>
      </table></div>
      {!filtered.length && <p className="lr-empty">{search ? 'No hay envíos que coincidan con esta búsqueda.' : available ? 'No hay envíos medidos en este periodo.' : 'No se han recibido resultados de envíos para este periodo.'}</p>}
      <footer><span>{filtered.length} {filtered.length === 1 ? 'envío' : 'envíos'}</span><div><button type="button" aria-label="Página anterior de envíos" disabled={!currentPage} onClick={() => setPage(currentPage - 1)}>‹</button><span>{currentPage + 1} / {pages}</span><button type="button" aria-label="Página siguiente de envíos" disabled={currentPage >= pages - 1} onClick={() => setPage(currentPage + 1)}>›</button></div></footer>
      <p className="nls-note">Una misma persona puede aparecer en varios envíos. No se suman aperturas ni clics como si fueran una audiencia global única. Las métricas ausentes no equivalen a cero.</p>
    </section>
    <section className="lr-panel nls-origin"><h3>Origen de las altas</h3><p>{data.origenAltas?.detalle || 'La fuente no proporciona el origen de cada alta. No se puede atribuir retrospectivamente una suscripción a una publicación o canal.'}</p></section>
    <details className="lr-panel nls-data"><summary>Fuente y cobertura de los datos</summary><dl><div><dt>Fuente</dt><dd>{data.fuente || 'Brevo'} · lista ya conectada a Flow</dd></div><div><dt>Fecha de consulta</dt><dd>{date(data.consultadoEn, true)}</dd></div><div><dt>Fecha de los envíos incluidos</dt><dd>{data.coverage?.desde ? `${date(data.coverage.desde)} – ${data.coverage.hasta ? date(data.coverage.hasta) : 'Sin cierre disponible'}` : 'Sin cobertura disponible'}</dd></div>{numeric(data.coverage?.limite) !== null && <div><dt>Límite de consulta</dt><dd>Hasta {number(data.coverage.limite)} envíos</dd></div>}</dl><p>El total de suscriptores es actual. Los puntos del historial proceden de consultas guardadas, sin reconstrucción del pasado. Las tasas se calculan por envío cuando se conoce el número entregado.</p></details>
  </section>;
}
