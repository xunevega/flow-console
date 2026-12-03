import {useState} from 'react';
import {monthlySeries,numeric} from './report-data.mjs';
const palette=['#4285f4','#34a895','#9274c6','#e6a637','#dc7373','#608da6'];
const fmt=v=>Number(v).toLocaleString('es-ES',{maximumFractionDigits:1});
const metrics=[['visualizaciones','Vistas / lecturas'],['impresiones','Impresiones'],['clics','Clics'],['comentarios','Comentarios'],['visitasWeb','Visitas a la web']];
function Bars({rows,label,onSelect,selectionLabel,selectedName}) {
 const max=Math.max(1,...rows.map(r=>r.value));
 return rows.length?<div className="ac-bars" role="group" aria-label={label}>{rows.map((r,i)=>{
   const content=<><span title={r.name}>{r.name}</span><div aria-hidden="true"><i style={{width:`${Math.max(0,r.value)/max*100}%`,background:palette[i%palette.length]}}/></div><b>{fmt(r.value)}</b></>;
   return onSelect&&r.selectable!==false?<button type="button" className="ac-bar ac-bar-action button" key={`${r.id||r.name}:${i}`} aria-label={`${selectionLabel}: ${r.name}, ${fmt(r.value)}`} aria-pressed={selectedName===undefined?undefined:selectedName===r.name} onClick={()=>onSelect(r)}>{content}</button>:<div className="ac-bar" key={`${r.id||r.name}:${i}`}>{content}</div>;
 })}</div>:<p className="lr-empty">No hay mediciones disponibles para esta selección.</p>;
}
export default function AnalyticsCharts({web,contents=[],allContents=contents,year,month,source,metric='visualizaciones',channel='Todos',onChannelChange,onOpenContent,showWebTrend=true}){
 const [period,setPeriod]=useState('day'),[focus,setFocus]=useState(null);
 const daily=monthlySeries(web?.diario,year,month);
 const series=period==='day'?daily.map(r=>({x:r.day,value:r.visitas,label:r.fecha})): (web?.anual||[]).filter(r=>numeric(r.visitas)!==null).map(r=>({x:Number(r.mes),value:Number(r.visitas),label:new Date(year,r.mes-1,1).toLocaleDateString('es-ES',{month:'long',year:'numeric'})})).sort((a,b)=>a.x-b.x);
 const selectedPoint=focus?series.find(r=>r.x===focus.x&&r.label===focus.label&&r.value===focus.value):null;
 const max=Math.max(1,...series.map(r=>r.value)),length=period==='day'?new Date(year,month,0).getDate():12,x=v=>48+(v-1)/Math.max(1,length-1)*680,y=v=>210-v/max*165;
 const segments=series.reduce((all,r)=>{if(!all.length||r.x!==all.at(-1).at(-1).x+1)all.push([]);all.at(-1).push(r);return all;},[]);
 const ranked=contents.filter(r=>numeric(r[metric])!==null).sort((a,b)=>b[metric]-a[metric]).slice(0,8).map(r=>({id:r.id||r.url,name:r.titulo||r.texto||'Publicación sin título',value:Number(r[metric]),content:r}));
 const groups=new Map();for(const r of allContents){if(numeric(r[metric])===null)continue;const name=r.canal||'Sin canal';groups.set(name,(groups.get(name)||0)+Number(r[metric]));}
 const grouped=[...groups].map(([name,value])=>({name,value,selectable:name!=='Sin canal'})).sort((a,b)=>b.value-a.value);
 const metricLabel=metrics.find(r=>r[0]===metric)?.[1]||'Métrica seleccionada';
 return <section className="ac-dashboard" aria-label="Gráficos de rendimiento">
  {showWebTrend&&<section className="lr-panel ac-evolution"><header><div><h3>Evolución de la audiencia</h3><small>{source} · sesiones · {series.length} {period==='day'?'días':'meses'} con registro</small></div><select aria-label="Agrupación de la evolución" value={period} onChange={e=>{setPeriod(e.target.value);setFocus(null);}}><option value="day">Días del mes</option><option value="month">Meses del año</option></select></header>
  {series.length?<><p className="ac-tooltip" role="status">{selectedPoint?`${selectedPoint.label}: ${fmt(selectedPoint.value)} sesiones`:'Pasa por un punto o selecciónalo para consultar su valor'}</p><svg viewBox="0 0 760 250" role="img" aria-label="Evolución de sesiones"><title>Sesiones registradas. Los huecos no se sustituyen por cero.</title>{[0,.25,.5,.75,1].map(t=><g key={t}><line x1="48" x2="728" y1={y(max*t)} y2={y(max*t)} stroke="#e1e8f0"/><text x="38" y={y(max*t)+4} textAnchor="end">{fmt(max*t)}</text></g>)}{segments.map((seg,i)=><g key={i}><path d={'M '+seg.map(r=>`${x(r.x)},${y(r.value)}`).join(' L ')+` L ${x(seg.at(-1).x)},210 L ${x(seg[0].x)},210 Z`} fill="#4285f4" opacity=".1"/><polyline points={seg.map(r=>`${x(r.x)},${y(r.value)}`).join(' ')} fill="none" stroke="#4285f4" strokeWidth="3"/></g>)}{series.map(r=><circle key={r.x} cx={x(r.x)} cy={y(r.value)} r={selectedPoint?.x===r.x?6:4} fill="#4285f4" tabIndex="0" role="button" aria-label={`${r.label}: ${fmt(r.value)} sesiones`} onMouseEnter={()=>setFocus(r)} onFocus={()=>setFocus(r)} onClick={()=>setFocus(r)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setFocus(r);}}}><title>{r.label}: {fmt(r.value)}</title></circle>)}{(period==='day'?[1,Math.ceil(length/2),length]:[1,3,6,9,12]).map(v=><text key={v} x={x(v)} y="240" textAnchor="middle">{period==='day'?v:new Date(year,v-1,1).toLocaleDateString('es-ES',{month:'short'})}</text>)}</svg></>:<p className="lr-empty">La fuente no ha proporcionado esta serie temporal.</p>}
  </section>}
  <p className="lr-footnote">Métrica seleccionada: {metricLabel}. Las métricas ausentes se excluyen; cada plataforma mide su propia audiencia.</p>
  <div className="ac-grid"><section className="lr-panel"><header><div><h3>Comparativa por canales</h3><small>{metricLabel} · suma de las piezas con medición</small></div></header><Bars rows={grouped} label={`${metricLabel} por canal`} onSelect={onChannelChange?r=>onChannelChange(r.name):undefined} selectionLabel="Filtrar informe por canal" selectedName={channel}/><p className="lr-footnote">{onChannelChange?'Selecciona un canal para filtrar el informe. ':''}Ventanas de medición propias de cada plataforma; no son usuarios únicos.</p></section>
  <section className="lr-panel"><header><div><h3>Qué publicaciones funcionan</h3><small>Las 8 piezas con mayor {metricLabel.toLowerCase()} · {channel==='Todos'?'todos los canales':channel}</small></div></header><Bars rows={ranked} label={`Publicaciones por ${metricLabel}`} onSelect={onOpenContent?r=>onOpenContent(r.content):undefined} selectionLabel="Ver detalle de la publicación"/>{onOpenContent&&<p className="lr-footnote">Selecciona una publicación para ver su texto, imagen y métricas.</p>}</section></div>
 </section>;
}
