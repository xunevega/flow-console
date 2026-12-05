const valueOf = notice => notice?.flow || notice || {};

export function stalledPublicationPresentation(notice){
  const value=valueOf(notice);
  if(!isStalledNotice(notice)||!String(value.operation||'').startsWith('publication.'))return null;
  const publication=value.publication,postId=publication?.postId||value.resourceId||'';
  const probe=/PROBE|SYNTHETIC/.test(value.code||'');
  const published=Boolean(publication?.publishedAt)||/^(?:already_)?published(?:_|$)|^created_on_|^uploaded_to_|^posted_/i.test(publication?.status||'');
  const inFlight=/^(?:publishing|robot_publishing|robot_queued|authorized_job_ready)$/.test(publication?.status||'');
  const uncertain=/PUBLICATION_(?:UNCERTAIN|RECEIPT_PENDING|DISPATCH_FAILED)/.test(value.code||'')||publication?.status==='publication_uncertain';
  const title=publication?`${publication.targetName} · ${publication.title}`:'Publicación no identificada';
  const todo=probe?'Nada. Esta entrada de prueba está rechazada y no admite autorización.':published?'Esta pieza ya figura publicada en Flow. Comprueba el resultado y, si corresponde, marca este aviso como resuelto.':inFlight?'El envío figura en curso. Revisa su estado en Publicaciones antes de decidir otra entrega.':uncertain?'Comprueba primero si esta pieza llegó a publicarse en la red. Abre la publicación para revisar el resultado antes de decidir otro envío.':publication?.available===true?'Pulsa Abrir publicación para revisar esta pieza. Solo se enviará cuando pulses Publicar.':value.publicationLookupFailed?'No se pudo consultar la publicación. Vuelve a abrir el aviso cuando se recupere la conexión.':postId&&!publication?'La publicación de este aviso ya no está disponible. Puedes buscarla en Publicaciones o archivar el aviso.':!postId?publication?'El intento no quedó vinculado a una publicación guardada. Se conserva aquí su texto de referencia; abre Publicaciones para retomarlo.':'Este aviso antiguo no conservó la publicación. Abre Publicaciones para localizarla; no se ha elegido otra en su lugar.':'Se conserva el texto de este intento. Busca la pieza en Publicaciones para comprobar su estado actual.';
  const reason=value.operation==='publication.waiting-for-owner'&&value.code==='OUTBOUND_APPROVAL_REQUIRED'?'Esta pieza está guardada y pendiente de tu revisión. Llegar a su fecha no la envía.':value.reason||'La entrega quedó pendiente.';
  return{title,postId,excerpt:publication?.excerpt||'',reason,todo,published,publicUrl:publication?.publicUrl||'',canOpen:publication?.available===true&&!published&&!inFlight&&!probe};
}

export async function readStalledPublication(api,notice){
  const postId=stalledPublicationPresentation(notice)?.postId;
  if(!postId)throw new Error('Este aviso no identifica una publicación guardada.');
  const result=await api('/publications/posts/'+encodeURIComponent(postId));
  if(!result?.post||result.post.id!==postId)throw new Error('La publicación recibida no corresponde a este aviso.');
  return result.post;
}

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
