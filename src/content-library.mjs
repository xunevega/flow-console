const channels = { instagram: 'Instagram', linkedin: 'LinkedIn', linkedin_article: 'LinkedIn · artículo', linkedin_newsletter: 'LinkedIn · newsletter', pinterest: 'Pinterest', youtube: 'YouTube', tiktok: 'TikTok', blog: 'Blog', newsletter: 'Newsletter' };
export const CONTENT_STATES = { published: 'Publicado', scheduled: 'Programado', draft: 'Borrador', pending: 'Pendiente de confirmar', error: 'Con error', sending: 'Publicando', registered: 'Registrado', file: 'Archivo disponible' };
export const CONTENT_TYPES = { post: 'Publicaciones', article: 'Artículos del blog', draft: 'Borradores', file: 'Archivos' };

export function contentPlainText(value) {
  const text = String(value ?? '').replace(/\r\n?/g, '\n');
  if (!/<\/?(?:p|div|br|h[1-6]|ul|ol|li|span|strong|em|a|blockquote|section|figure|img|table)\b/i.test(text)) return text;
  const spaced = text.replace(/<br\s*\/?\s*>/gi, '\n').replace(/<\/(?:p|div|li|h[1-6]|blockquote|section|tr)>/gi, '\n\n');
  if (typeof DOMParser !== 'undefined') return new DOMParser().parseFromString(spaced, 'text/html').body.textContent.replace(/\n{3,}/g, '\n\n').trim();
  return spaced.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\n{3,}/g, '\n\n').trim();
}
export function contentChannelName(id, fallback) { return channels[id] || fallback || 'Otro destino'; }
export function contentStatus(item) {
  const status = String(item.status || item.estado || '');
  if (['schedule', 'scheduled'].includes(status)) return { id: 'scheduled', label: 'Programado' };
  if (status === 'error' || /fail|error/i.test(status)) return { id: 'error', label: 'Con error' };
  if (['publishing', 'robot_publishing'].includes(status)) return { id: 'sending', label: 'Publicando' };
  if (item.publishedAt || /(^|_)(published|posted|uploaded|created|done|success)(_|$)/i.test(status) || status === 'enviado') return { id: 'published', label: status === 'uploaded_to_youtube' ? 'Subido a YouTube' : 'Publicado' };
  if (item.action === 'schedule') return { id: 'scheduled', label: 'Programado' };
  if (status === 'draft' || status === 'borrador') return { id: 'draft', label: 'Borrador' };
  if (/pending|queued|received|sent_to|ready_for/i.test(status)) return { id: 'pending', label: 'Pendiente de confirmar' };
  return { id: 'registered', label: 'Registrado' };
}
function permalink(value) {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return '';
    // Video/article/thread IDs often live in the query. Only known tracking
    // parameters may be discarded when identifying an actual publication.
    for (const key of [...url.searchParams.keys()]) if (/^utm_|^(?:fbclid|gclid|dclid|msclkid)$/i.test(key)) url.searchParams.delete(key);
    url.searchParams.sort();
    const route = /^#(?:\/|!\/)/.test(url.hash) ? url.hash : '';
    return url.origin.toLowerCase() + url.pathname.replace(/\/$/, '') + url.search + route;
  } catch { return ''; }
}
function mediaKind(url, video = false) { return video || /\.(mp4|webm|mov)(?:\?|$)/i.test(url) ? 'video' : url ? 'imagen' : 'texto'; }
function title(text, fallback) { return String(text || '').split('\n').map(s => s.trim()).find(Boolean)?.replace(/^#{1,6}\s+/, '').slice(0, 130) || fallback; }
function validDate(value) { return value && Number.isFinite(Date.parse(value)) ? value : ''; }
export function buildContentSources({ posts = [], articles = [], drafts = [], files = [] } = {}) {
  const items = posts.map((raw, index) => {
    const channelId = raw.target?.id || raw.targetId || '';
    const text = contentPlainText(raw.caption || raw.text || '');
    const status = contentStatus(raw);
    const mediaUrl = raw.videoUrl || raw.imageUrl || raw.media?.url || '';
    return { id: 'post:' + (raw.id || index), type: 'post', title: title(raw.options?.title || raw.options?.blogArticleDraft?.title || raw.title || text, 'Publicación sin texto'), text, html: raw.captionHtml || '', mediaUrl, channelId, channelName: contentChannelName(channelId, raw.target?.name), status: status.id, statusLabel: status.label, date: validDate(raw.publishedAt || raw.scheduledAt || raw.updatedAt || raw.createdAt), sourceUrl: raw.publicUrl || raw.finalUrl || raw.result?.publicUrl || raw.result?.url || '', kind: mediaKind(mediaUrl, Boolean(raw.videoUrl)), raw, duplicates: [] };
  }).sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
  // Only fold confirmed attempts pointing to the same actual post. Scheduled recurrences remain independent.
  const grouped = [], seen = new Map();
  for (const item of items) {
    const url = item.status === 'published' ? permalink(item.sourceUrl) : '';
    const key = url && item.channelId + ':' + url;
    if (key && seen.has(key)) seen.get(key).duplicates.push(item);
    else { grouped.push(item); if (key) seen.set(key, item); }
  }
  for (const [index, raw] of articles.entries()) {
    const text = contentPlainText(raw.body || raw.content || raw.lede || raw.excerpt || '');
    grouped.push({ id: 'article:' + (raw.slug || raw.id || index), type: 'article', title: raw.title || raw.titulo || 'Artículo sin título', text, mediaUrl: raw.image_url || raw.imageUrl || '', channelId: 'blog', channelName: 'Blog', status: 'published', statusLabel: 'Artículo del blog', date: validDate(raw.published_at || raw.date || raw.updatedAt), sourceUrl: raw.url || '', kind: 'texto', raw, duplicates: [] });
  }
  for (const [index, raw] of drafts.entries()) {
    const text = contentPlainText(raw.cuerpo || raw.caption || raw.text || '');
    grouped.push({ id: 'draft:' + (raw.id || index), type: 'draft', title: raw.titulo || raw.title || title(text, 'Borrador sin título'), text, mediaUrl: raw.imageUrl || raw.image_url || (/^[a-f0-9-]{36}\.(?:jpg|jpeg|png|webp)$/i.test(raw.imagen || '') ? '/media/publications/' + raw.imagen : ''), channelId: 'visibilidad', channelName: 'Visibilidad', status: 'draft', statusLabel: 'Borrador', date: validDate(raw.actualizado || raw.updatedAt || raw.fecha || raw.createdAt), sourceUrl: raw.url || '', kind: 'texto', raw, duplicates: [] });
  }
  for (const [index, raw] of files.entries()) {
    const mediaUrl = raw.url || raw.imageUrl || raw.videoUrl || '';
    const kind = mediaKind(mediaUrl, raw.kind === 'video' || Boolean(raw.videoUrl));
    grouped.push({ id: 'file:' + (raw.id || mediaUrl || index), type: 'file', title: raw.name || raw.fileName || 'Archivo de la biblioteca', text: '', mediaUrl, channelId: raw.targetId || 'library', channelName: raw.targetId ? contentChannelName(raw.targetId) : 'Biblioteca', status: 'file', statusLabel: kind === 'video' ? 'Vídeo' : 'Imagen', date: validDate(raw.createdAt || raw.modifiedAt || raw.updatedAt), sourceUrl: '', kind, raw, duplicates: [] });
  }
  return grouped.sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
}
const fold = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');
function contentDay(value) {
  if (!validDate(value)) return '';
  const date = new Date(value);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}
export function filterContentSources(items, { query = '', type = 'all', channel = 'all', status = 'all', from = '', to = '' } = {}) {
  const words = fold(query).trim().split(/\s+/).filter(Boolean);
  const validDay = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && contentDay(value + 'T12:00:00') === value;
  if ((from && !validDay(from)) || (to && !validDay(to)) || (from && to && from > to)) return [];
  return items.filter(item => {
    const day = from || to ? contentDay(item.date) : '';
    return (!from || (day && day >= from)) && (!to || (day && day <= to)) && (type === 'all' || item.type === type) && (channel === 'all' || item.channelId === channel) && (status === 'all' || item.status === status) && words.every(word => fold([item.title, item.text, item.channelName, item.statusLabel].join(' ')).includes(word));
  });
}
export function contentDate(value) { return validDate(value) ? new Date(value).toLocaleString('es-ES', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Sin fecha guardada'; }
