const numeric = value => /^[1-9]\d*$/.test(String(value||'')) ? String(value) : '';

// A hit identifies one comment; its story_id identifies the actual discussion.
export function hnConversation(hit = {}) {
  const itemId=numeric(hit.objectID||hit.id);
  const storyId=numeric(hit.story_id)||((Array.isArray(hit._tags)?hit._tags:[]).includes('story')?itemId:'');
  return {
    ...(storyId?{conversationId:`hn-thread-${storyId}`,conversationUrl:`https://news.ycombinator.com/item?id=${storyId}`}:{conversationId:itemId?`hn-item-${itemId}`:''}),
    ...(itemId?{sourceItemId:itemId}:{}),
  };
}

export function conversationIdentity(value = {}) {
  if(value.tipo&&value.tipo!=='conversacion')return '';
  if(/^(?:hn-thread|hn-item)-[1-9]\d*$/.test(value.conversationId||''))return value.conversationId;
  try {
    const explicit=value.conversationUrl||value.threadUrl;
    const url=new URL(explicit||value.url);
    if(!['https:','http:'].includes(url.protocol)||url.username||url.password)return '';
    if(url.hostname==='news.ycombinator.com'&&url.pathname==='/item'&&numeric(url.searchParams.get('id')))
      return `hn-${explicit?'thread':'item'}-${url.searchParams.get('id')}`;
    const reddit=url.hostname.match(/^(?:www\.|old\.)?reddit\.com$/)&&url.pathname.match(/^\/r\/[^/]+\/comments\/([a-z0-9]+)(?:\/|$)/i);
    if(reddit)return `reddit-thread-${reddit[1].toLowerCase()}`;
    // Unknown forums retain exact, canonical URLs. Never infer identity from a title.
    for(const key of [...url.searchParams.keys()])if(/^utm_|^(?:fbclid|gclid)$/i.test(key))url.searchParams.delete(key);
    url.searchParams.sort();url.hash='';
    return 'url:'+url.href.replace(/\/$/,'');
  } catch {return '';}
}
