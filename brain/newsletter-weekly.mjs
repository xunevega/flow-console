import crypto from 'node:crypto';
import path from 'node:path';
import fs from './storage.mjs';
import {contentPlainText} from '../src/content-library.mjs';
import {brainScope, isBrain, isExecutor, database, readVersionedDocument, writeDocument} from './runtime.mjs';

const FILE = 'newsletter-weekly.json';
const text = (value, limit = 50000) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const hash = value => crypto.createHash('sha256').update(value).digest('hex').slice(0, 32);
const date = value => value && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
const array = value => Array.isArray(value) ? value : [];
const publicUrl = value => {
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : ''; }
  catch { return ''; }
};
export function weeklyCanonicalUrl(value) {
  const valid = publicUrl(value);
  if (!valid) return '';
  const url = new URL(valid); url.hash = '';
  for (const key of [...url.searchParams.keys()]) if (/^utm_|^(?:fbclid|gclid)$/i.test(key)) url.searchParams.delete(key);
  // In particular, retain YouTube's v parameter: distinct videos are distinct evidence.
  return url.href.replace(/\/$/, '');
}
function mondayInMadrid(value) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone:'Europe/Madrid', year:'numeric', month:'2-digit', day:'2-digit'}).formatToParts(new Date(value)).map(p => [p.type, p.value]));
  const day = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)));
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
  return day.toISOString().slice(0, 10);
}
const sourceHash = source => hash(JSON.stringify(source.deliveries.map(({updatedAt: _updatedAt, ...delivery}) => delivery)));
const empty = () => ({schemaVersion:1, activeEditionId:null, editions:[], consumedAliases:[], processedSends:[], excluded:[], baselineInitialised:false, lastSentAt:null, lastSentNumberId:null, lastSyncedAt:null, coverage:{partial:false, sources:[], notes:[]}});

// This is an admission check, not a claim about reach or performance.
export function weeklyPublication(value) {
  const post = value?.post || value || {};
  const id = text(post.id, 500), channel = text(post.channel || post.targetId || post.target?.id, 100);
  const status = text(post.status, 120), publishedAt = date(post.publishedAt || post.publicado);
  const url = publicUrl(post.publicUrl || post.finalUrl || post.url || post.result?.publicUrl || post.result?.url);
  const canonicalUrl = weeklyCanonicalUrl(url);
  const sourcePieceId = text(post.sourcePieceId, 200);
  const aliases = [...new Set([id && 'post:' + id, canonicalUrl && 'url:' + canonicalUrl, sourcePieceId && 'piece:' + sourcePieceId].filter(Boolean))];
  const visibility = text(post.visibility || post.privacyStatus || post.result?.privacyStatus || post.audience, 80).toLowerCase() || 'unknown';
  const reject = reason => ({eligible:false, reason, key:aliases[0] || 'unidentified:' + hash(channel + ':' + status), postId:id, channel, status, publishedAt});
  if (!aliases.length) return reject('missing_identity');
  if (/error|fail|pending|draft|borrador|schedul|queue|publishing|received|cancel|review/i.test(status) ) return reject('not_confirmed');
  const confirmed = /^(?:published(?:_|$)|already_published(?:_|$)|posted(?:_|$)|uploaded_to_youtube$|created_on_pinterest$)/i.test(status)
    || /^(?:done|success)$/i.test(status) && Boolean(url);
  if (!confirmed) return reject('not_confirmed');
  if (post.error === true) return reject('ambiguous_confirmation');
  if (['private','close','close_friends','followers','followers_only','closed'].includes(visibility) || post.private === true) return reject('private');
  if ((channel === 'youtube' || status === 'uploaded_to_youtube') && !['public','unlisted'].includes(visibility)) return reject('visibility_unknown');
  if (channel === 'tiktok' && post.options?.tiktokMode === 'draft' || post.published === 0 || post.published === false || post.options?.blogArticleDraft?.published === 0) return reject('not_public');
  const rawBody = post.text ?? post.caption ?? post.cuerpo;
  const suppliedBody = typeof rawBody === 'string' ? rawBody.trim() : '';
  const originalHtml = typeof post.originalHtml === 'string' ? post.originalHtml : /<\/?(?:p|div|br|h[1-6]|ul|ol|li|span|strong|em|a|blockquote|section|figure|img|table)\b/i.test(suppliedBody) ? suppliedBody : '';
  const body = originalHtml ? contentPlainText(originalHtml.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')) : suppliedBody;
  const links = originalHtml ? [...originalHtml.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].map(match => ({url:publicUrl(contentPlainText('<p>' + match[1] + '</p>')), label:contentPlainText(match[2])})).filter(link => link.url) : [];
  const warnings = [...(!publishedAt ? ['Fecha de publicación desconocida; no se atribuye una fecha a este contenido.'] : []), ...(post.lastError ? ['El registro conserva un error anterior; su estado actual confirma publicación.'] : [])];
  const suppliedTitle = text(post.title || post.options?.title || post.options?.blogArticleDraft?.title || post.titulo, 200);
  const title = text(suppliedTitle || body.split('\n')[0], 200) || 'Publicación en ' + (channel || 'un canal');
  const provenance = Object.fromEntries(['opportunityId','sourcePieceId','sourceVersionId'].map(key => [key, text(post[key], 200)]));
  provenance.sourceUrl = publicUrl(post.sourceUrl); provenance.contextUrl = publicUrl(post.contextUrl);
  const delivery = {id:id || 'url:' + hash(canonicalUrl), postId:id, channel, targetName:text(post.targetName || post.target?.name || channel, 120), status, publicUrl:url, canonicalUrl, publishedAt, updatedAt:date(post.updatedAt || post.actualizado || value?.at) || publishedAt, visibility, confirmedBy:text(post.confirmedBy, 100) || (post.manual ? 'user' : 'publisher'), title, text:body, materialPartial:post.materialPartial===true, format:originalHtml ? 'html' : 'text', ...(originalHtml ? {originalHtml, links} : {}), warnings, imageUrl:publicUrl(post.imageUrl || post.imagenUrl), videoUrl:publicUrl(post.videoUrl), ...provenance};
  return {eligible:true, aliases, supplied:{title:Boolean(suppliedTitle), body:typeof rawBody==='string', confirmedBy:Boolean(post.confirmedBy)||typeof post.manual==='boolean'}, source:{id:'source:' + hash(sourcePieceId ? 'piece:' + sourcePieceId : aliases[0]), aliases, postIds:id ? [id] : [], channel, channels:channel ? [channel] : [], canonicalUrl, title, text:body, materialPartial:delivery.materialPartial, format:delivery.format, ...(originalHtml ? {originalHtml, links} : {}), warnings, imageUrl:delivery.imageUrl, videoUrl:delivery.videoUrl, publishedAt, visibility, confirmedBy:delivery.confirmedBy, provenance, ...provenance, deliveries:[delivery]}};
}

const sentNumber = value => {
  const event = value || {}, n = event.number || event;
  const status = n.status || n.estado;
  if (event.test === true || n.test === true || !['sent','enviado'].includes(status)) return null;
  const sentAt = date(n.sentAt || n.enviado);
  if (!sentAt || !text(n.id, 200)) return null;
  return {id:text(n.id, 200), sentAt, editionId:text(n.editionId || n.weeklyEditionId || n.autoWeekly?.editionId, 200), sourceIds:[...new Set(array(n.sourceIds || n.insertedSourceIds || n.autoWeekly?.insertedSourceIds).filter(id => typeof id === 'string'))]};
};

export function createNewsletterWeeklyService(d = {}) {
  const clock = d.clock || Date.now, file = path.join(d.dataDirectory || '.', FILE);
  let queue = Promise.resolve(), initialising;
  const read = d.read || (async () => {
    if (isBrain()) { try { const result = await readVersionedDocument(FILE); brainScope.getStore()?.set(FILE, result.version); return result.value; } catch (e) { if (e.code !== 'ENOENT') throw e; brainScope.getStore()?.set(FILE, 0); return empty(); } }
    try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return empty(); throw e; }
  });
  const write = d.write || (async value => {
    if (isBrain()) { const version = brainScope.getStore()?.get(FILE); const result = await writeDocument(FILE, value, version === 0 ? {onlyMissing:true} : {expectedVersion:version}); if (result === null) throw Object.assign(new Error('El acumulador cambió mientras se guardaba.'), {status:409}); return; }
    await fs.mkdir(path.dirname(file), {recursive:true}); const temporary = file + '.' + crypto.randomUUID() + '.tmp'; await fs.writeFile(temporary, JSON.stringify(value, null, 2), {mode:0o600}); await fs.rename(temporary, file); });
  const state = async () => ({...empty(), ...structuredClone(await read())});
  const update = fn => {
    const operation = queue.then(async () => {
      for (let attempt = 0; attempt < 4; attempt++) {
        try { return await brainScope.run(new Map(), async () => { const current = await state(); const next = await fn(current); await write(next); return next; }); }
        catch (error) { if (error.status !== 409 || attempt === 3) throw error; }
      }
    });
    queue = operation.catch(() => {}); return operation;
  };
  const readOperational = async (name, field) => {
    try { return array(JSON.parse(await fs.readFile(path.join(d.dataDirectory || '.', name), 'utf8'))[field]); }
    catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  };
  const readers = {
    publications: d.readPublicationPosts || (() => readOperational('instagram-posts.json', 'posts')),
    newsletters: d.readNewsletterNumbers || (() => readOperational('newsletter.json', 'numeros')),
    visibility: d.leerVisibilidad || (async () => { try { return JSON.parse(await fs.readFile(path.join(d.dataDirectory || '.', 'visibilidad.json'), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return {}; throw e; } }),
    ...(d.requestAeternalBlogArticles ? {blog:() => d.requestAeternalBlogArticles('')} : {}),
    ...(d.readEvents ? {events:d.readEvents} : isBrain() ? {events:async () => (await (await database()).query("SELECT value FROM flow_brain_events WHERE kind IN ('publication','newsletter_result') ORDER BY created_at ASC")).rows.map(r => r.value)} : {}),
  };
  const active = s => s.editions.find(e => e.id === s.activeEditionId && e.status === 'collecting');
  const view = (s, receipt) => {
    const edition = active(s) || null;
    return {edition, coverage:{...s.coverage, checkedAt:s.lastSyncedAt, baselineInitialised:s.baselineInitialised, sinceLastSentAt:s.lastSentAt, counts:{sources:edition?.sources.length || 0, deliveries:edition?.sources.reduce((n, item) => n + item.deliveries.length, 0) || 0, excluded:s.excluded.length, consumed:s.editions.filter(e => e.status === 'sent').reduce((n,e) => n + e.sources.length, 0), consumedAliases:s.consumedAliases.length}, excluded:s.excluded}, ...(receipt ? {receipt} : {})};
  };
  const newEdition = (s, now) => {
    const edition = {id:'weekly:' + crypto.randomUUID(), weekStart:mondayInMadrid(now), timeZone:'Europe/Madrid', periodStart:s.lastSentAt, periodEnd:null, status:'collecting', revision:1, createdAt:now, updatedAt:now, sources:[]};
    s.editions.push(edition); s.activeEditionId = edition.id; return edition;
  };
  const rememberBaseline = (s, numbers) => {
    const latest = array(numbers?.numeros || numbers).map(sentNumber).filter(Boolean).sort((a,b) => b.sentAt.localeCompare(a.sentAt))[0];
    if (latest && (!s.lastSentAt || latest.sentAt > s.lastSentAt)) { s.lastSentAt = latest.sentAt; s.lastSentNumberId = latest.id; }
    s.baselineInitialised = true;
  };
  function applyPublication(s, value, now) {
    const normalized = weeklyPublication(value);
    if (!normalized.eligible) {
      s.excluded = [...s.excluded.filter(x => x.key !== normalized.key), {...normalized, observedAt:now}].slice(-1000);
      return {accepted:false, reason:normalized.reason};
    }
    s.excluded = s.excluded.filter(x => !normalized.aliases.includes(x.key));
    const incoming = normalized.source;
    if (s.consumedAliases.some(key => incoming.aliases.includes(key))) { s.consumedAliases = [...new Set([...s.consumedAliases, ...incoming.aliases])]; return {accepted:false, duplicate:true, reason:'already_in_sent_newsletter'}; }
    let edition = active(s);
    const existing = edition?.sources.find(item => item.aliases.some(key => incoming.aliases.includes(key)));
    if (!existing && s.lastSentAt && !incoming.publishedAt) { const excluded = {eligible:false, key:incoming.aliases[0], postId:incoming.postIds[0] || '', channel:incoming.channel, status:incoming.deliveries[0].status, publishedAt:null, reason:'ambiguous_since_last_send', observedAt:now}; s.excluded = [...s.excluded.filter(x => x.key !== excluded.key), excluded].slice(-1000); return {accepted:false, reason:excluded.reason}; }
    if (!existing && s.lastSentAt && incoming.publishedAt <= s.lastSentAt) return {accepted:false, reason:'before_last_send'};
    if (!edition) edition = newEdition(s, now);
    if (existing) {
      const before = JSON.stringify(existing), deliveries = new Map(existing.deliveries.map(item => [item.id, item]));
      for (const delivery of incoming.deliveries) {
        const sameUrl = delivery.canonicalUrl && [...deliveries.values()].find(item => item.canonicalUrl === delivery.canonicalUrl);
        const key = sameUrl?.id || delivery.id, previous = deliveries.get(key);
        if (!previous || (!delivery.materialPartial || previous.materialPartial) && (delivery.updatedAt || '') >= (previous.updatedAt || '')) {
          const merged = {...delivery, id:key};
          for (const field of ['publicUrl','canonicalUrl','imageUrl','videoUrl','channel','targetName','opportunityId','sourcePieceId','sourceVersionId','sourceUrl','contextUrl']) if (!merged[field] && previous?.[field]) merged[field] = previous[field];
          if (previous && !normalized.supplied.title) merged.title = previous.title || merged.title;
          if (previous && (!normalized.supplied.body || merged.text === previous.text)) {
            for (const field of ['text','format','originalHtml','links','materialPartial']) if (previous[field] !== undefined) merged[field] = previous[field];
          }
          if (previous && merged.visibility === 'unknown') merged.visibility = previous.visibility;
          if (previous && !normalized.supplied.confirmedBy) merged.confirmedBy = previous.confirmedBy;
          deliveries.set(key, merged);
        }
      }
      existing.deliveries = [...deliveries.values()]; existing.aliases = [...new Set([...existing.aliases, ...incoming.aliases])];
      existing.postIds = [...new Set([...existing.postIds, ...incoming.postIds])]; existing.channels = [...new Set([...existing.channels, ...incoming.channels])];
      // Refresh only the matching original delivery; cross-channel adaptations retain their own real text.
      const primary = existing.deliveries[0]; const provenance = Object.fromEntries(['opportunityId','sourcePieceId','sourceVersionId','sourceUrl','contextUrl'].map(field => [field, primary[field] || existing[field] || '']));
      Object.assign(existing, {title:primary.title, text:primary.text, materialPartial:primary.materialPartial, format:primary.format, ...(primary.originalHtml ? {originalHtml:primary.originalHtml, links:primary.links} : {}), warnings:primary.warnings, imageUrl:primary.imageUrl, videoUrl:primary.videoUrl, canonicalUrl:primary.canonicalUrl || existing.canonicalUrl, visibility:primary.visibility, confirmedBy:primary.confirmedBy, provenance, ...provenance});
      existing.contentHash = sourceHash(existing); existing.sourceVersion = existing.contentHash;
      if (JSON.stringify(existing) === before) return {accepted:true, duplicate:true, sourceId:existing.id};
    } else { incoming.contentHash = sourceHash(incoming); incoming.sourceVersion = incoming.contentHash; edition.sources.push({...incoming, collectedAt:now}); }
    edition.sources.sort((a,b) => String(a.publishedAt || '9999').localeCompare(String(b.publishedAt || '9999')) || a.id.localeCompare(b.id));
    edition.periodStart = !edition.carriedFromEditionId && s.lastSentAt || edition.sources[0]?.publishedAt || null;
    edition.periodEnd = edition.sources.reduce((latest, item) => item.publishedAt && (!latest || item.publishedAt > latest) ? item.publishedAt : latest, null);
    edition.updatedAt = now; edition.revision++;
    return {accepted:true, duplicate:Boolean(existing), sourceId:existing?.id || incoming.id};
  }
  function applySent(s, value, now) {
    const sent = sentNumber(value);
    if (!sent) return {accepted:false, reason:'not_a_real_send'};
    if (s.processedSends.includes(sent.id)) return {accepted:true, duplicate:true};
    const edition = s.editions.find(e => e.id === sent.editionId && e.status === 'collecting');
    if (edition) {
      const included = edition.sources.filter(item => sent.sourceIds.includes(item.id));
      const deferred = edition.sources.filter(item => !sent.sourceIds.includes(item.id));
      s.consumedAliases = [...new Set([...s.consumedAliases, ...included.flatMap(item => item.aliases)])];
      edition.sources = included; edition.deferredSourceIds = deferred.map(item => item.id); edition.sentNumberId = sent.id; edition.sentAt = sent.sentAt; edition.status = 'sent'; edition.updatedAt = now; edition.revision++;
      if (s.activeEditionId === edition.id) s.activeEditionId = null;
      if (deferred.length) {
        const next = newEdition(s, now); next.sources = deferred; next.carriedFromEditionId = edition.id; next.periodStart = deferred.find(item => item.publishedAt)?.publishedAt || null; next.periodEnd = deferred.reduce((last, item) => item.publishedAt && (!last || item.publishedAt > last) ? item.publishedAt : last, null);
      }
    }
    if (!s.lastSentAt || sent.sentAt > s.lastSentAt) { s.lastSentAt = sent.sentAt; s.lastSentNumberId = sent.id; }
    s.baselineInitialised = true; s.processedSends.push(sent.id);
    return {accepted:true, linked:Boolean(edition), consumed:edition?.sources.length || 0};
  }
  async function ensureBaseline() {
    if ((await state()).baselineInitialised) return;
    if (!initialising) initialising = (async () => {
      const numbers = await readers.newsletters();
      await update(s => { if (!s.baselineInitialised) rememberBaseline(s, numbers); return s; });
    })().finally(() => { initialising = null; });
    return initialising;
  }
  async function ingestPublication(value) {
    if (isExecutor()) throw new Error('El acumulador editorial se mantiene en Cerebro.');
    await ensureBaseline(); let receipt;
    const result = await update(s => { receipt = applyPublication(s, value, new Date(clock()).toISOString()); return s; });
    return view(result, receipt);
  }
  async function sent(value) {
    if (isExecutor()) throw new Error('El acumulador editorial se mantiene en Cerebro.');
    let receipt; const result = await update(s => { receipt = applySent(s, value, new Date(clock()).toISOString()); return s; }); return view(result, receipt);
  }
  async function sync() {
    if (isExecutor()) throw new Error('El acumulador editorial se mantiene en Cerebro.');
    const names = Object.keys(readers), results = await Promise.allSettled(names.map(name => readers[name]()));
    const now = new Date(clock()).toISOString(), values = {}, coverage = {partial:false, sources:[], notes:[]};
    results.forEach((result, index) => {
      const name = names[index];
      if (result.status === 'fulfilled') { values[name] = result.value; coverage.sources.push({name, status:'ok', count:name === 'visibility' ? array(result.value?.borradores).length : name === 'blog' ? array(result.value?.articles).length : name === 'newsletters' ? array(result.value?.numeros || result.value).length : name === 'publications' ? array(result.value?.posts || result.value).length : array(result.value).length, consultedAt:now}); }
      else { coverage.partial = true; coverage.sources.push({name, status:'error', count:null, error:result.reason?.message || 'No disponible', consultedAt:now}); coverage.notes.push('No se pudo consultar ' + name + '; se conserva el material anterior.'); }
    });
    const blogCoverage = values.blog?.newsletterCoverage;
    if (blogCoverage) {
      if (blogCoverage.partial === true) { coverage.partial = true; const source = coverage.sources.find(item => item.name === 'blog'); if (source) source.partial = true; }
      const notes = array(blogCoverage.notes).filter(note => typeof note === 'string' && note.trim());
      coverage.notes.push(...notes.map(note => 'Blog: ' + note));
      if (blogCoverage.partial === true && !notes.length) coverage.notes.push('Blog: no se pudo recuperar el cuerpo completo de algunos artículos; se conserva el material anterior disponible.');
    }
    if (!names.includes('blog')) coverage.notes.push('No se ha consultado un feed independiente del blog; se usan las publicaciones confirmadas de Flow y Visibilidad.');
    const result = await update(s => {
      if (values.newsletters !== undefined) rememberBaseline(s, values.newsletters);
      if (!s.baselineInitialised) { coverage.partial = true; coverage.notes.push('Sin historial de envíos disponible: no se incorpora un backfill que pueda repetir un número ya enviado.'); }
      if (s.baselineInitialised) {
        const posts = [...array(values.publications?.posts || values.publications), ...array(values.visibility?.borradores).filter(b => b.estado === 'publicado').map(b => ({...b, id:'article:' + b.id, channel:'blog', title:b.titulo, text:b.cuerpo, status:'published_to_aeternal_blog', publishedAt:b.publicado, imageUrl:b.imagenUrl, publicUrl:b.url})), ...array(values.blog?.articles).map(a => ({id:'blog:' + (a.id || a.slug), channel:'blog', title:a.title, text:a.body || a.content || a.excerpt || a.lede, status:a.published === true || a.published === 1 || a.published === '1' ? 'published_to_aeternal_blog' : 'unconfirmed', publishedAt:a.publishedAt || a.published_at, publicUrl:a.url || a.publicUrl, imageUrl:a.image_url, published:a.published, materialPartial:values.blog?.newsletterCoverage?.partial === true && !a.body && !a.content}))];
        const events = array(values.events);
        // A send closes only its explicit included sources; a test never consumes content.
        for (const number of array(values.newsletters?.numeros || values.newsletters)) applySent(s, number, now);
        for (const event of events) if (event.kind === 'newsletter_result') applySent(s, event, now);
        for (const post of [...posts, ...events.filter(e => e.kind === 'publication')]) applyPublication(s, post, now);
      }
      s.coverage = coverage; s.lastSyncedAt = now;
      const excludedDates = s.excluded.filter(item => item.reason === 'ambiguous_since_last_send').length;
      if (excludedDates) { s.coverage.partial = true; s.coverage.notes.push(excludedDates + ' publicaciones confirmadas sin fecha quedan para revisión: no se sabe si son posteriores al último envío.'); }
      const unknownDates = active(s)?.sources.filter(item => !item.publishedAt).length || 0;
      if (unknownDates) { s.coverage.partial = true; s.coverage.notes.push(unknownDates + ' publicaciones confirmadas se conservan sin fecha de publicación; no se inventa una fecha para el primer número.'); }
      return s;
    });
    return view(result);
  }
  return {load:async () => view(await state()), sync, ingestPublication, sent};
}
