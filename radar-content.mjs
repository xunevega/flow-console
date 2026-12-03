// Shared by collection, the read-only historical projection and the browser.
// Text is always returned as text; callers must never render the source markup.
const entities = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ',
  ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…',
  laquo: '«', raquo: '»', bull: '•', middot: '·', copy: '©', reg: '®', trade: '™', euro: '€',
  pound: '£', yen: '¥', cent: '¢', deg: '°', ordm: 'º', ordf: 'ª', times: '×', divide: '÷',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', uuml: 'ü',
  Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', Uuml: 'Ü',
  agrave: 'à', egrave: 'è', igrave: 'ì', ograve: 'ò', ugrave: 'ù', acirc: 'â', ecirc: 'ê',
  icirc: 'î', ocirc: 'ô', ucirc: 'û', auml: 'ä', euml: 'ë', iuml: 'ï', ouml: 'ö',
  ccedil: 'ç', Ccedil: 'Ç', atilde: 'ã', otilde: 'õ', Aring: 'Å', aring: 'å', szlig: 'ß',
  iexcl: '¡', iquest: '¿', plusmn: '±', micro: 'µ', acute: '´', shy: '', ZeroWidthSpace: '',
};

export function radarDecodeEntities(value) {
  let current = String(value ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  // RSS providers sometimes HTML-encode an already encoded description.
  for (let i = 0; i < 6; i++) {
    const next = current.replace(/&(#x[\da-f]+|#\d+|[a-z][a-z\d]+);/gi, (whole, entity) => {
      if (entity[0] !== '#') return entities[entity] ?? whole;
      const code = /^#x/i.test(entity) ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '�';
    });
    if (next === current) break;
    current = next;
  }
  return current;
}

export function radarPlainText(value) {
  return radarDecodeEntities(value)
    .replace(/<!--[\s\S]*?(?:-->|$)/g, ' ')
    .replace(/<(script|style|template|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<\/?[a-z][\w:.-]*(?=[\s/>])(?:[^>"']|"[^"]*"|'[^']*')*>/gi, ' ')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ').trim();
}

function visibleTags(value) {
  // An URL fragment, a data URL or a code payload is not an observed hashtag.
  const visible = radarPlainText(value).replace(/\b(?:(?:https?|ftp):\/\/|www\.|(?:data|javascript|mailto):)[^\s<>"']+/giu, ' ');
  return [...new Set(visible.match(/(?<![\p{L}\p{N}_/&=?])#[\p{L}\p{N}_]{2,50}(?![\p{L}\p{N}_])/gu) || [])];
}

export function cleanRadarTags(tags, { text, sourceUrl, scope } = {}) {
  const observed = text === undefined ? null : new Set(visibleTags(text).map(tag => tag.toLocaleLowerCase()));
  const seen = new Set();
  return (Array.isArray(tags) ? tags : []).flatMap(item => {
    const value = typeof item === 'string' ? { tag: item } : item;
    if (!value || !/^#[\p{L}\p{N}_]{2,50}$/u.test(value.tag || '')) return [];
    if (value.kind === 'observed' && observed && !observed.has(value.tag.toLocaleLowerCase())) return [];
    const key = value.tag.toLocaleLowerCase() + ':' + (value.kind || '');
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ ...value, ...(sourceUrl && !value.sourceUrl ? { sourceUrl } : {}), ...(scope && !value.scope ? { scope } : {}) }];
  });
}

export function radarObservedTags(value, sourceUrl, scope) {
  return visibleTags(value).slice(0, 8).map(tag => ({ tag, kind: 'observed', sourceUrl, scope: scope || 'Hashtag observado en esta fuente; popularidad no medida' }));
}

export function canonicalRadarUrl(value) {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return '';
    for (const key of [...url.searchParams.keys()]) if (/^utm_|^(?:fbclid|gclid|dclid|msclkid)$/i.test(key)) url.searchParams.delete(key);
    url.searchParams.sort();
    if (!/^#(?:\/|!\/)/.test(url.hash)) url.hash = '';
    return url.href;
  } catch { return ''; }
}

export function cleanRadarSignal(signal) {
  const title = radarPlainText(signal.title), summary = radarPlainText(signal.summary);
  let publisherName = radarPlainText(signal.publisherName || '');
  const publisherUrl = signal.publisherUrl || '';
  // Historical Google RSS entries explicitly name their publisher in a font
  // element. Do not guess it from a hyphen in the headline or a search domain.
  if (!publisherName && (/google-news/i.test(signal.sourceId || '') || /^https?:\/\/news\.google\.com\//i.test(signal.url || ''))) {
    const fonts = [...radarDecodeEntities(signal.summary).matchAll(/<font\b[^>]*>([\s\S]*?)<\/font\s*>/gi)];
    if (fonts.length === 1) publisherName = radarPlainText(fonts[0][1]);
  }
  return { ...signal, title, summary, sourceName: radarPlainText(signal.sourceName), scope: radarPlainText(signal.scope),
    ...(publisherName ? { publisherName, publisherUrl } : {}), tags: cleanRadarTags(signal.tags, { text: title + ' ' + summary }) };
}

function groupKey(signal) {
  const url = canonicalRadarUrl(signal.url);
  if (!url) return 'id:' + signal.id;
  // Trends share a landing page for unrelated topics. Dates and topics matter.
  if (signal.kind === 'trend' || signal.kind === 'ritual') return [signal.kind, url, signal.title.toLocaleLowerCase(), signal.publishedAt || signal.id].join('|');
  return (signal.kind || 'news') + '|' + url;
}

function googleNewsMetadataKey(signal) {
  if (signal.kind !== 'news' || !signal.publisherName || !signal.publishedAt) return '';
  const date = Date.parse(signal.publishedAt);
  // A truncated title is insufficient evidence for matching opaque wrappers.
  const title = radarPlainText(signal.fullTitle || signal.title);
  if (!title || !Number.isFinite(date) || (!signal.fullTitle && title.length >= 240)) return '';
  try {
    const url = new URL(signal.url);
    if (url.hostname !== 'news.google.com' || !/^\/rss\/articles\/[^/]+\/?$/.test(url.pathname)) return '';
    return JSON.stringify([title, signal.publisherName, new Date(date).toISOString()]);
  } catch { return ''; }
}

export function groupRadarSignals(signals) {
  const groups = new Map(), metadataGroups = new Map();
  for (const input of Array.isArray(signals) ? signals : []) {
    if (!input || typeof input !== 'object') continue;
    const entries = Array.isArray(input.observations) && input.observations.length ? input.observations : [input];
    for (const entry of entries) {
      // Observations are complete snapshots. Inheriting from a representative
      // would attribute its publisher/excerpt to another source on a second pass.
      const { observations: _observations, aliasSignalIds: _aliases, sourceIds: _sources, observationCount: _count, ...raw } = entry;
      const signal = cleanRadarSignal(raw), key = groupKey(signal), metadataKey = googleNewsMetadataKey(signal);
      let group = groups.get(key);
      if (!group && metadataKey && metadataGroups.has(metadataKey)) {
        group = metadataGroups.get(metadataKey);
        group.groupMatch = 'google-news-metadata';
      }
      if (!group) group = { ...signal, aliasSignalIds: [signal.id], sourceIds: [signal.sourceId].filter(Boolean), observations: [signal], observationCount: 1 };
      else if (!group.aliasSignalIds.includes(signal.id)) {
        group.aliasSignalIds.push(signal.id);
        if (signal.sourceId && !group.sourceIds.includes(signal.sourceId)) group.sourceIds.push(signal.sourceId);
        group.observations.push(signal);
        group.observationCount = group.observations.length;
        group.tags = cleanRadarTags([...group.tags, ...signal.tags]);
        // A historical exclusion must not mask a valid observation of the URL.
        if (group.excluded && !signal.excluded) {
          const { aliasSignalIds, sourceIds, observations, observationCount, tags } = group;
          Object.assign(group, signal, { aliasSignalIds, sourceIds, observations, observationCount, tags, excluded: false });
          delete group.exclusionReason;
        }
        if (!group.publisherName && signal.publisherName) Object.assign(group, { publisherName: signal.publisherName, publisherUrl: signal.publisherUrl });
      }
      groups.set(key, group);
      if (metadataKey) metadataGroups.set(metadataKey, group);
    }
  }
  return [...new Set(groups.values())];
}
