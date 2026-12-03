const valueOf = notice => notice?.flow || notice || {};

export function isStalledNotice(notice) {
  const value = valueOf(notice);
  return value.tipo === 'atasco' || value.folder === 'stalled';
}

export function stalledNoticeState(notice) {
  const value = valueOf(notice);
  if (value.deleted || value.estado === 'descartado' || notice?.trashed) return 'trash';
  if (value.archived || notice?.archived) return 'archived';
  if (value.estado === 'hecho' || notice?.status === 'managed') return 'resolved';
  return 'pending';
}

export function stalledNoticeCounts(notices = []) {
  const counts = {pending: 0, resolved: 0, archived: 0, trash: 0, unread: 0, total: 0};
  for (const notice of notices.filter(isStalledNotice)) {
    const state = stalledNoticeState(notice);
    counts[state] += 1;
    counts.total += 1;
    if (state === 'pending' && !valueOf(notice).read) counts.unread += 1;
  }
  return counts;
}

export function filterStalledNotices(notices = [], state = 'pending') {
  return notices.filter(notice => isStalledNotice(notice) && (state === 'all' || stalledNoticeState(notice) === state));
}

// Los atascos conservan su propia papelera y archivo: nunca se mezclan en otra carpeta.
export function noticeInFolder(notice, folder) {
  if (isStalledNotice(notice)) return folder === 'stalled';
  if (folder === 'stalled') return false;
  const value = valueOf(notice), trashed = notice?.trashed || value.estado === 'descartado';
  const archived = notice?.archived || value.archived;
  const managed = notice?.status === 'managed' || value.estado === 'hecho';
  if (folder === 'trash') return Boolean(trashed);
  if (folder === 'archive') return Boolean(archived && !trashed);
  if (folder === 'executed') return Boolean(managed && !archived && !trashed);
  return !managed && !archived && !trashed;
}
