import {isStalledNotice,noticeInFolder,stalledNoticeState} from './stalled-notices.mjs';

// Only a real conversation identifies a group. Sharing a workflow or words does not.
function conversationKey(notice) {
  const hnIdentity = /^hn-(?:thread|item)-([1-9]\d*)$/.exec(String(notice.conversationId || ''));
  if (hnIdentity) return 'url:https://news.ycombinator.com/item?id=' + hnIdentity[1];
  const explicit = notice.conversationUrl || notice.threadUrl;
  for (const value of explicit ? [explicit] : notice.urls || []) {
    try {
      const url = new URL(value);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) continue;
      const path = url.pathname.replace(/\/$/, '');
      if (!path || /\/(?:submit|new|create|login|signup)$/i.test(path)) continue;
      const thread = explicit || (url.hostname === 'news.ycombinator.com' && path === '/item' && url.searchParams.has('id'))
        || /\/(?:comments|threads?|topics?|discussions?|questions?|hilos?|temas?|t)\//i.test(path)
        || (/\.php$/i.test(path) && ['topic','thread','t','p','id'].some(key => url.searchParams.has(key)));
      if (!thread) continue;
      for (const key of [...url.searchParams.keys()]) if (/^utm_/i.test(key) || /^(fbclid|gclid|dclid|msclkid)$/i.test(key)) url.searchParams.delete(key);
      url.searchParams.sort();
      return 'url:' + url.origin.toLowerCase() + path + url.search + (/^#!?\//.test(url.hash) ? url.hash : '');
    } catch { /* An absent or invalid source is never used to merge notices. */ }
  }
  return typeof notice.conversationId === 'string' && notice.conversationId.trim() ? 'id:' + notice.conversationId.trim() : '';
}

export function noticeMatchesId(notice, id) {
  return Boolean(id && (notice?.id === id || Array.isArray(notice?.legacyIds) && notice.legacyIds.includes(id)));
}

export function groupNoticeList(notices = []) {
  const groups = new Map();
  for (const notice of [...notices].sort((a,b) => (Date.parse(b.startedAt) || 0) - (Date.parse(a.startedAt) || 0))) {
    const conversation = conversationKey(notice);
    const folder = isStalledNotice(notice) ? 'stalled:' + stalledNoticeState(notice) : ['trash','archive','executed'].find(value => noticeInFolder(notice,value)) || 'inbox';
    const scope = JSON.stringify([notice.workflowId || '',notice.flow ? 'flow' : 'n8n',notice.tipo || notice.flow?.tipo || '',folder]);
    const key = conversation ? `${scope}:${conversation}` : `notice:${notice.id}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(notice);
  }
  return [...groups.entries()].map(([groupKey, items]) => ({
    ...items[0], groupKey, groupCount:items.length, relatedNotices:items,
    groupedNoticeIds:items.map(item => item.id), read:items.every(item => item.read),
    preview:items.length > 1 ? `${items.length} avisos de esta conversación · ${items[0].preview || ''}` : items[0].preview,
  }));
}

export function selectedNoticeFromGroups(groups, id) {
  const group = groups.find(item => noticeMatchesId(item,id) || item.relatedNotices?.some(child => noticeMatchesId(child,id)));
  if (!group) return null;
  const item = group.relatedNotices?.find(child => noticeMatchesId(child,id)) || group;
  return {...group, ...item, groupCount:group.groupCount, relatedNotices:group.relatedNotices, groupedNoticeIds:group.groupedNoticeIds};
}

export function noticeSearchMatches(notice, query) {
  const fold = value => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
  const wanted = fold(query).trim();
  const items = notice.relatedNotices?.length ? notice.relatedNotices : [notice];
  return items.some(item => fold([item.subject,item.preview,item.body,item.publicationDraft,item.workflowName,item.conversationUrl,...(item.urls || []),item.flow?.respuesta,item.flow?.respuesta_es,item.flow?.cita,item.flow?.cita_original,item.flow?.titulo_original].join('\n')).includes(wanted));
}
