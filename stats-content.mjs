// Add publication context only when its identity is certain. Metrics remain owned
// by their original source; a matching day or caption is not a publication ID.
function channel(value) {
  const key = String(value || '').trim().toLowerCase();
  if (/^linkedin(?:_|\s|$)/.test(key)) return 'linkedin';
  return key;
}

function confirmed(post) {
  const status = String(post.status || post.estado || '');
  if (/(?:draft|borrador|pending|queued|received|ready_for|scheduled|publishing|error|fail)/i.test(status)) return false;
  if (channel(post.targetId || post.target?.id || post.target?.name) === 'newsletter') return false;
  return /(^|_)(published|posted|uploaded|created|done|success)(_|$)/i.test(status)
    || Boolean(post.publishedAt && Number.isFinite(Date.parse(post.publishedAt)));
}

function permalink(value) {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return '';
    url.hash = '';
    if (/^(?:www\.)?(?:instagram\.com|linkedin\.com|pinterest\.com|youtube\.com|aeternal-flow\.es)$/.test(url.hostname)) url.hostname = url.hostname.replace(/^www\./, '');
    for (const key of [...url.searchParams.keys()]) {
      if (/^(?:utm_.+|fbclid|gclid|igsh|igshid)$/i.test(key)) url.searchParams.delete(key);
    }
    // Keep meaningful query parameters: YouTube's v and the blog's post identify
    // different publications even when the path is the same.
    url.searchParams.sort();
    url.pathname = url.pathname.replace(/\/+$/, '') || '/';
    return url.toString();
  } catch { return ''; }
}

const values = (item, keys) => [...new Set(keys.map(key => String(item?.[key] || '').trim()).filter(Boolean))];
const urls = item => values(item, ['url', 'publicUrl', 'finalUrl', 'permalink']).map(permalink).filter(Boolean);
function marks(item) {
  const result = values(item, ['marcaFlow', 'marca', 'utm_content']);
  for (const value of values(item, ['url', 'enlace', 'linkUrl'])) {
    try { const mark = new URL(value).searchParams.get('utm_content'); if (mark) result.push(mark); } catch { /* A missing or relative URL is not an identity. */ }
  }
  return [...new Set(result)];
}
function add(index, key, post) {
  if (!key) return;
  if (!index.has(key)) index.set(key, new Set());
  index.get(key).add(post);
}
function present(value) { return value !== undefined && value !== null && value !== ''; }

export function enriquecerContenido(contenido = [], posts = [], marcas = {}) {
  const byId = new Map(), byUrl = new Map(), byMark = new Map();
  for (const post of Array.isArray(posts) ? posts : []) {
    if (!post || !confirmed(post)) continue;
    add(byId, String(post.id || ''), post);
    for (const url of [...urls(post), ...urls(post.result || {})]) add(byUrl, url, post);
    for (const mark of marks(post)) add(byMark, mark, post);
  }
  return (Array.isArray(contenido) ? contenido : []).map(row => {
    const matches = new Set();
    const collect = (index, keys) => { for (const key of keys) for (const post of index.get(key) || []) matches.add(post); };
    collect(byId, values(row, ['flowPostId', 'publicationPostId', 'id']));
    collect(byUrl, urls(row));
    collect(byMark, marks(row));
    if (matches.size !== 1) return { ...row };
    const post = [...matches][0];
    const rowChannel = channel(row.canal || row.channel || row.targetId);
    const postChannel = channel(post.targetId || post.target?.id || post.target?.name);
    if (rowChannel && postChannel && rowChannel !== postChannel) return { ...row };
    const enriched = {
      ...row,
      flowPostId: row.flowPostId || post.id,
      fuente: row.fuente || (row.manual ? `${row.canal || 'Publicación'} · importación o registro manual` : row.canal),
      fuenteContenido: row.fuenteContenido || 'Flow Console',
    };
    if (!present(enriched.medidoEn) && present(row.actualizado)) enriched.medidoEn = row.actualizado;
    if (!present(enriched.texto)) enriched.texto = row.text || post.caption || post.text || '';
    if (!present(enriched.imageUrl)) enriched.imageUrl = row.imagen || post.imageUrl || '';
    if (!present(enriched.videoUrl)) enriched.videoUrl = row.video || post.videoUrl || '';
    const mark = post.marcaFlow;
    if (!present(row.visitasWeb) && mark && Object.hasOwn(marcas || {}, mark)) {
      const visits = marcas[mark];
      if (present(visits) && Number.isFinite(Number(visits))) enriched.visitasWeb = Number(visits);
    }
    return enriched;
  });
}

// A confirmed manual delivery is observable even when no metrics were supplied.
// Keep its metrics absent, rather than inventing zero reach or engagement.
export function contenidoManualSinMedir(posts=[],measured=[],month="") {
  const known=new Set(measured.map(row=>String(row.url||row.publicUrl||"").replace(/\/$/,"")));
  return posts.filter(post=>post.manual&&post.publishedAt&&String(post.publishedAt).startsWith(month)&&post.publicUrl&&!known.has(String(post.publicUrl).replace(/\/$/,""))).map(post=>({canal:post.target?.name||post.targetId||"Comunidad",id:post.id,flowPostId:post.id,opportunityId:post.opportunityId||"",fecha:String(post.publishedAt).slice(0,10),titulo:post.options?.title||String(post.caption||"").slice(0,160),url:post.publicUrl,metricas:{},manual:true,sinDatos:true,origen:"publicación manual confirmada, sin medición",actualizado:post.updatedAt}));
}
