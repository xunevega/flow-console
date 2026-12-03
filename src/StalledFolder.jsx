import {stalledNoticeCounts} from './stalled-notices.mjs';

export default function StalledFolder({notices = [], active = false, onSelect}) {
  const counts = stalledNoticeCounts(notices);
  return <button type="button" className={active ? 'active' : ''} aria-pressed={active} onClick={onSelect} title={`${counts.pending} pendientes · ${counts.unread} sin leer`}>
    <span className="folder-icon stalled" aria-hidden="true">A</span>
    <strong>Atascos</strong><b aria-label={`${counts.unread} sin leer`}>{counts.unread}</b>
  </button>;
}

export function StalledFolderFilter({value = 'pending', onChange, notices = []}) {
  const counts = stalledNoticeCounts(notices);
  return <label>Estado del atasco <select aria-label="Estado del atasco" value={value} onChange={event => onChange(event.target.value)}>
    <option value="pending">Pendientes ({counts.pending})</option>
    <option value="resolved">Resueltos ({counts.resolved})</option>
    <option value="archived">Archivados ({counts.archived})</option>
    <option value="trash">Papelera ({counts.trash})</option>
    <option value="all">Todos ({counts.total})</option>
  </select></label>;
}
