import {radarPlainText} from '../radar-content.mjs';

const plain=value=>radarPlainText(value).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const tokens=value=>plain(value).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const has=(value,term)=>Boolean(tokens(term))&&(' '+tokens(value)+' ').includes(' '+tokens(term)+' ');
const partisan=/\b(?:pedro sanchez|tribunal de cuentas|vox|psoe|partido popular|informe de la uco|pp|partido podemos|partido sumar|junts|erc|feijoo|abascal|pugna partidista)\b/;
const practical=/\b(?:convocatorias?|concursos?|ferias?|festival(?:es)?|jornadas?|salon(?:es)?|encuentros?|librerias?|editorial(?:es)?|bibliotecas?|exposicion(?:es)?|muestras?|busca[nr]?|necesita[nr]?|solicita[nr]?|colabora\w*|patrocin\w*|presentacion|promocion|distribu\w*|contrata\w*|venta|vender|mercado|comunidad|foro|pregunta|ayuda|problema|recomenda\w*)\b/;
const hook=/\b(?:bitcoin|criptomoneda\w*|inteligencia artificial|ia|tbt|jueves)\b/;
const areas=[['comic','comics','historieta','historietas','ilustracion','ilustradores','dibujo'],['videojuego','videojuegos','godot','juego','juegos'],['software','programacion','desarrollo','aplicacion','aplicaciones','macos'],['hardware','dispositivo','dispositivos','electronica','impresion 3d'],['merchandising','artesania','diseno','regalos']];

export function cleanRadarFocus(value){
 if(value?.mode!=='local-projects')return{mode:'legacy'};
 const list=(v,max)=>[...new Set((Array.isArray(v)?v:[]).filter(s=>typeof s==='string').map(s=>s.trim().slice(0,120)).filter(Boolean))].slice(0,max);
 return{mode:'local-projects',locations:list(value.locations,12),projects:(Array.isArray(value.projects)?value.projects:[]).slice(0,30).filter(p=>p?.id&&p?.name).map(p=>({id:String(p.id).slice(0,100),name:String(p.name).slice(0,150),description:String(p.description||'').slice(0,600),keywords:list(p.keywords,20)}))};
}
export function radarFocusProjects(settings,cards=[]){
 return [...new Map([...(settings.focus?.projects||[]),...cards].map(p=>[p.id,p])).values()];
}
export function radarSignalFocus(signal,settings,cards=[]){
 if(settings.focus?.mode!=='local-projects')return{lane:'primary',reason:'Configuración temática general',projectIds:[]};
 const value=plain(signal.title+' '+(signal.summary||''));
 if(partisan.test(value))return{lane:'excluded',reason:'Política partidista fuera del ámbito solicitado',projectIds:[]};
 const local=(settings.focus.locations||[]).some(term=>has(value,term));
 if(signal.kind==='ritual'||signal.kind==='trend'&&(local||hook.test(value)||areas.some(area=>area.some(term=>has(value,term)))||(settings.focus.projects||[]).some(p=>(p.keywords||[]).some(term=>has(value,term)))))return{lane:'hook',reason:'Solo gancho o palabras clave para una pieza propia; no un artículo por sí solo',projectIds:[]};
 if(signal.kind==='trend')return{lane:'excluded',reason:'Tema popular sin vínculo mínimo con tus intereses',projectIds:[]};
 const projectIds=radarFocusProjects(settings,cards).filter(p=>{
  const name=plain(p.name).replace(/[-_]/g,' '),terms=(p.keywords||[]).map(plain);
  const exact=name.length>=4&&value.includes(name);
  const named=terms.some(term=>has(value,term));
  const description=plain(p.name+' '+p.description+' '+(p.facts||''));
  const category=areas.some(area=>area.some(term=>has(description,term))&&area.some(term=>has(value,term)));
  // Shared vocabulary is a lead only when the source contains an actionable occasion.
  return practical.test(value)&&(exact||named||category);
 }).map(p=>p.id);
 if(local||projectIds.length)return{lane:'primary',reason:local?'Gijón / Asturias':'Ocasión concreta relacionada con un proyecto',projectIds};
 if(hook.test(plain(signal.title)))return{lane:'hook',reason:'Tema general: solo gancho o palabras clave, sin artículo independiente',projectIds:[]};
 return{lane:'excluded',reason:'Sin vínculo local ni ocasión concreta para los proyectos',projectIds:[]};
}
export function radarOpportunityInFocus(opportunity,signals,settings,cards=[]){
 if(settings.focus?.mode!=='local-projects')return true;
 const related=signals.filter(s=>(opportunity.sourceIds||[]).includes(s.id));
 if(!related.length||partisan.test(plain(opportunity.title+' '+opportunity.angle)))return false;
 const classified=related.map(s=>radarSignalFocus(s,settings,cards));
 if(classified.some(s=>s.lane==='excluded'))return false;
 return classified.some(s=>s.lane==='primary'&&(s.reason==='Gijón / Asturias'||s.projectIds.some(id=>(opportunity.projectIds||[]).includes(id))));
}
