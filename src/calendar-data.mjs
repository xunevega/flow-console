export function calendarPostConfirmed(post) {
  if (/error|fail|draft|borrador|queue|pending|schedul|cancel|review|received|publishing/i.test(post.status || '')) return false;
  const restricted=['private','unlisted','close','close_friends','closed','followers','followers_only'];
  if (post.private === true || [post.visibility,post.privacyStatus,post.result?.privacyStatus,post.result?.youtube?.privacyStatus,post.audience].some(value=>restricted.includes(String(value||'').trim().toLowerCase()))) return false;
  return Number.isFinite(Date.parse(post.publishedAt)) || /^(?:published|already_published|created_on_|uploaded_to_|posted_)/i.test(post.status || '');
}

export function calendarPublicationState(post) {
  const confirmed = calendarPostConfirmed(post);
  const scheduled = !confirmed && (post.action === 'schedule' || post.status === 'scheduled');
  return {
    confirmed, scheduled,
    date: confirmed ? post.publishedAt || post.createdAt : scheduled ? post.scheduledAt || post.createdAt : post.createdAt,
    dateBasis: confirmed && post.publishedAt ? 'published' : scheduled && post.scheduledAt ? 'planned' : 'created',
  };
}

export function calendarTaskPublicationId(task, posts = []) {
  if (task.sourcePublicationId || task.publicationPostId) return task.sourcePublicationId || task.publicationPostId;
  const prefix = task.id?.startsWith('publication-scheduled-') ? 'publication-scheduled-' : task.id?.startsWith('publication-') ? 'publication-' : '';
  const id = prefix ? task.id.slice(prefix.length) : '';
  return id && posts.some(post => post.id === id) ? id : '';
}

// Old publication receipts predate their explicit metadata. The publication
// ID and actual timestamp supply a read view while background repair runs.
export function calendarTaskView(task, posts = []) {
  const postId = calendarTaskPublicationId(task, posts);
  const post = posts.find(value => value.id === postId);
  if (!post || task.id !== 'publication-'+post.id || !calendarPublicationState(post).confirmed || !Number.isFinite(Date.parse(post.publishedAt))) return task;
  const parts = Object.fromEntries(new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(post.publishedAt)).map(part=>[part.type,part.value]));
  const day = `${parts.year}-${parts.month}-${parts.day}`;
  return {...task,status:'done',recordKind:'publication',sourcePublicationId:post.id,durationMinutes:null,dueDate:day,time:`${parts.hour}:${parts.minute}`,completion:task.completion || {source:{kind:'publication',id:post.id},completedAt:post.publishedAt,completedOn:day,sourceSnapshot:{id:post.id,title:post.title || post.caption?.split('\n')[0] || task.title,publicUrl:post.publicUrl || post.finalUrl || '',targetName:post.target?.name || post.targetId}}};
}

export function uniqueCalendarEvents(events) {
  const byId = new Map();
  for (const event of events) if (!byId.has(event.id)) byId.set(event.id, event);
  return [...byId.values()].filter(event => event.date && Number.isFinite(Date.parse(event.date)));
}
