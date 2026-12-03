import {radarPlainText, cleanRadarTags, groupRadarSignals} from '../radar-content.mjs';

export const RADAR_SIGNAL_KINDS = {news:'Noticia', conversation:'Conversación', trend:'Tendencia', ritual:'Etiqueta recurrente', agenda:'Agenda', community:'Comunidad por comprobar'};
export const radarSignalIds = signal => [...new Set([signal?.id, ...(signal?.aliasSignalIds || []), ...(signal?.observations || []).map(value => value.id)].filter(Boolean))];
const fold = value => radarPlainText(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es-ES');
export function radarSignalObservations(signal) {
  return Array.isArray(signal.observations) && signal.observations.length ? signal.observations : [signal];
}
export function buildRadarSignalList(values = []) {
  return groupRadarSignals(Array.isArray(values) ? values : []).map(signal => ({...signal, title:radarPlainText(signal.title), summary:radarPlainText(signal.summary), tags:cleanRadarTags(signal.tags || [], {text:radarSignalObservations(signal).map(value => `${value.title || ''} ${value.summary || ''}`).join(' ')})}));
}
export function radarSignalSources(signals) {
  return [...new Map(signals.flatMap(signal => radarSignalObservations(signal).filter(value => value.sourceId).map(value => [value.sourceId, radarPlainText(value.sourceName) || value.sourceId]))).entries()].sort((a,b) => a[1].localeCompare(b[1], 'es'));
}
export function filterRadarSignals(signals, {query='', kind='all', sourceId='all', history='active'} = {}) {
  const words = fold(query).trim().split(/\s+/).filter(Boolean);
  return signals.filter(signal => (history === 'all' || (history === 'excluded' ? signal.excluded : !signal.excluded)) && (kind === 'all' || signal.kind === kind) && (sourceId === 'all' || radarSignalObservations(signal).some(value => value.sourceId === sourceId)) && words.every(word => fold([signal.title, signal.summary, signal.publisherName, signal.sourceName, signal.scope, ...(signal.tags || []).map(value => value.tag), ...radarSignalObservations(signal).flatMap(value => [value.sourceName, value.publisherName, value.scope])].join(' ')).includes(word)));
}
export function radarSignalPage(signals, page = 0, pageSize = 20) {
  const pages = Math.max(1, Math.ceil(signals.length / pageSize)), current = Math.max(0, Math.min(Number.isFinite(page) ? Math.floor(page) : 0, pages - 1));
  return {page:current, pages, total:signals.length, from:signals.length ? current * pageSize + 1 : 0, to:Math.min((current + 1) * pageSize, signals.length), items:signals.slice(current * pageSize, (current + 1) * pageSize)};
}
export const findRadarSignal = (signals, id) => id ? signals.find(signal => radarSignalIds(signal).includes(id)) || null : null;
export function relatedRadarOpportunities(signal, opportunities = []) {
  const ids = new Set(radarSignalIds(signal));
  return opportunities.filter(value => (value.sourceIds || []).some(id => ids.has(id)));
}
function observationExcerpt(signal) {
  const summary = radarPlainText(signal.summary), title = radarPlainText(signal.title);
  if (!summary) return '';
  const comparable = value => fold(value).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const full = comparable(summary), heading = comparable(title);
  const publisher = comparable(signal.publisherName || ''), provider = comparable(signal.sourceName || '');
  if (full === heading || full === `${heading} ${publisher}`.trim() || full === `${heading} ${provider}`.trim()) return '';
  return summary;
}
export function radarSignalExcerpt(signal) {
  for (const observation of radarSignalObservations(signal)) {
    const text = observationExcerpt(observation);
    if (text) return {text, observationId:observation.id || signal.id, publisherName:radarPlainText(observation.publisherName || ''), sourceName:radarPlainText(observation.sourceName || ''), sourceUrl:observation.url || ''};
  }
  return null;
}
