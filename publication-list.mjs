import {contentPlainText} from './src/content-library.mjs';

const pick = (value, names) => Object.fromEntries(names.filter(name => value?.[name] !== undefined).map(name => [name, value[name]]));
const url = value => {
  try { const u = new URL(value); return ['http:','https:'].includes(u.protocol) && !u.username && !u.password ? u.href : ''; }
  catch { return ''; }
};
const plain = value => contentPlainText(String(value || '').replace(/data:[\w.+/-]+;base64,[A-Za-z0-9+/=\r\n]+/g, '[archivo incrustado; disponible al abrir]'));

// A read projection only. Never persist this shape or reuse it as a complete draft.
export function publicationListItem(post) {
  const options = pick(post.options, ['title','draftScheduledAt','hideLikes','noComments','shareThreads','linkedinMode','tiktokMode','mediaAspect','mediaFit','mediaPosition','manual']);
  for (const field of ['linkUrl','communityUrl','rulesUrl']) if (post.options?.[field]) options[field] = url(post.options[field]);
  if (post.options?.blogArticleDraft) options.blogArticleDraft = Object.fromEntries(Object.entries(pick(post.options.blogArticleDraft, ['title','slug','excerpt','lede','category','cat_class','minutes','published'])).map(([key,value]) => [key, typeof value === 'string' ? plain(value) : value]));
  const caption = plain(post.caption || post.text);
  const target = pick(post.target, ['id','name','handle','kind','color','webhookPath','icon','builtIn','manual','unavailable']);
  const imageUrl = url(post.imageUrl || (post.media?.kind !== 'video' ? post.media?.url : ''));
  const videoUrl = url(post.videoUrl || (post.media?.kind === 'video' ? post.media?.url : ''));
  return {
    ...pick(post, ['id','action','status','targetId','createdAt','updatedAt','publishedAt','scheduledAt','manual','deliveryMode','confirmedBy','calendarTaskId','participationType','location','tag','audience','visibility','private','opportunityId','sourcePieceId','sourceVersionId','visibilityDraftId']),
    target, caption, title:plain(post.title || options.title || options.blogArticleDraft?.title || caption.split('\n')[0]),
    ...(post.privacyStatus || post.result?.privacyStatus || post.result?.youtube?.privacyStatus ? {privacyStatus:post.privacyStatus || post.result?.privacyStatus || post.result?.youtube?.privacyStatus} : {}),
    imageUrl, videoUrl, options,
    ...Object.fromEntries(['publicUrl','finalUrl','sourceUrl','contextUrl','communityUrl','rulesUrl'].map(field => [field, url(post[field])])),
    ...(post.lastError ? {lastError:plain(post.lastError)} : {}),
    ...(post.training ? {training:{...pick(post.training, ['learned','source','at']), error:plain(post.training.error)}} : {}),
    hasImage:Boolean(post.imageUrl || post.media?.kind === 'image' || /<img\b/i.test(post.captionHtml || '')),
    hasVideo:Boolean(post.videoUrl || post.media?.kind === 'video'), hasRichText:Boolean(post.captionHtml),
    summary:true, detailAvailable:true, detailUrl:'/api/publications/posts/' + encodeURIComponent(post.id),
  };
}

// Referencia breve para un aviso; nunca sustituye al documento que se edita.
export function publicationNoticeContext(post={}){
  const item=publicationListItem({...post,caption:post.caption||post.excerpt||post.text}),channel=item.targetId||item.target.id||'';
  const names={instagram:'Instagram',linkedin:'LinkedIn',pinterest:'Pinterest',youtube:'YouTube',tiktok:'TikTok',blog:'Blog',newsletter:'Newsletter'};
  const postId=String(post.id||post.postId||''),publicUrl=item.publicUrl||item.finalUrl||'';
  return{postId:postId.length<=200?postId:'',targetId:String(channel).slice(0,100),targetName:plain(item.target.name||post.targetName||(Object.hasOwn(names,channel)?names[channel]:channel)||'Destino no guardado').slice(0,100),title:plain(item.title||'Publicación sin texto').slice(0,180),excerpt:item.caption.slice(0,320),status:String(item.status||'').slice(0,100),publishedAt:item.publishedAt||null,publicUrl:publicUrl.length<=2000?publicUrl:''};
}
