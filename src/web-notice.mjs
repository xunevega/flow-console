const plain=value=>String(value??'').replace(/<[^>]*>/g,' ').replace(/&(?:amp|lt|gt|quot|apos|nbsp);/gi,value=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&nbsp;':' '})[value.toLowerCase()]).replace(/&#(x[0-9a-f]+|\d+);/gi,(_,value)=>{const point=value[0].toLowerCase()==='x'?parseInt(value.slice(1),16):Number(value);return point>0&&point<=0x10ffff?String.fromCodePoint(point):'';}).replace(/\s+/g,' ').trim();
const attribute=(html,name)=>{const match=String(html).match(new RegExp('(?:^|\\s)'+name+'\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))','i'));return match?plain(match[1]??match[2]??match[3]):'';};
const httpUrl=(value,base)=>{try{const url=new URL(String(value),base);return /^https?:$/.test(url.protocol)&&!url.username&&!url.password?url.href:'';}catch{return '';}};

// HTML servido: no ejecuta scripts ni atribuye ubicaciones que no se observaron.
export function extractWebLinks(input,sourceUrl){
  const html=String(input).replace(/<!--[\s\S]*?-->|<(script|style|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,''),lower=html.toLowerCase();
  const sourceTitle=plain(html.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1]).slice(0,200);
  function enclosing(tag,index){
    const start=lower.lastIndexOf('<'+tag,index);return start>=0&&start>lower.lastIndexOf('</'+tag,index)?start:-1;
  }
  function location(index){
    if(enclosing('footer',index)>=0)return 'Pie de página';
    if(enclosing('nav',index)>=0)return 'Menú de navegación';
    if(enclosing('header',index)>=0)return 'Cabecera';
    const start=enclosing('section',index);
    if(start>=0){const section=html.slice(start,index),label=attribute(section.slice(0,section.indexOf('>')+1),'aria-label'),headings=[...section.matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]\s*>/gi)];const title=label||plain(headings.at(-1)?.[1]);if(title)return 'Sección: '+title.slice(0,160);}
    return 'Contenido de la página';
  }
  const links=[];
  for(const match of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)){
    const href=attribute(match[1],'href');if(!href||href.startsWith('#')||/\$\{|%7B/i.test(href))continue;
    const url=httpUrl(href,sourceUrl);if(!url)continue;
    const text=plain(match[2])||attribute(match[1],'aria-label')||attribute(match[1],'title')||attribute(match[2].match(/<img\b[^>]*>/i)?.[0],'alt');
    links.push({url,sourceUrl:httpUrl(sourceUrl),sourceTitle,text:text.slice(0,200),location:location(match.index),found:true});
  }
  return links;
}

export function webNoticePresentation(notice={}){
  if(notice.tipo!=='web')return null;
  const context=notice.webLink||{},targetUrl=httpUrl(context.targetUrl||notice.url),directPage=Boolean(context.directPage)||/\(la propia página\)/.test(notice.texto||'');
  const legacy=String(notice.texto||'').replace(/^Sale en:\s*/i,'').split(/,\s+(?=https?:\/\/|\(la propia página\))/).map(value=>({sourceUrl:httpUrl(value.trim())}));
  const stored=Array.isArray(context.occurrences)?context.occurrences:legacy;
  const seen=new Set(),sources=stored.filter(value=>value&&typeof value==='object'&&value.kind!=='page').map(value=>({...value,sourceUrl:httpUrl(value.sourceUrl)})).filter(value=>{if(!value.sourceUrl)return false;const key=JSON.stringify([value.sourceUrl,value.text||'',value.location||'']);if(seen.has(key))return false;seen.add(key);return true;});
  const pages=[];for(const source of sources){let page=pages.find(page=>page.sourceUrl===source.sourceUrl);if(!page){page={sourceUrl:source.sourceUrl,sourceTitle:source.sourceTitle||'',occurrences:[]};pages.push(page);}page.occurrences.push(source);}
  const named=sources.find(source=>source.text&&source.found!==false),label=named?.text||targetUrl.replace(/^https?:\/\//,'').slice(0,160),title=label?`${notice.titulo||'Enlace roto'} · ${label}`:notice.titulo||'Enlace roto';
  return{targetUrl,sources,pages,directPage,title,preview:sources.length?`Origen: ${sources[0].sourceTitle||sources[0].sourceUrl}${named?` · «${named.text}»`:''}`:directPage?'Se comprobó esta página directamente.':'El aviso no conserva la página de origen.',sourcesCheckedAt:context.sourcesCheckedAt||null};
}
