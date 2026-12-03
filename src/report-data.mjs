export const numeric=value=>value===null||value===undefined||value===''||!Number.isFinite(Number(value))?null:Number(value);
export function difference(actual,previous){const a=numeric(actual),b=numeric(previous);return a===null||b===null||b===0?null:(a-b)/b*100;}
export function monthlySeries(rows,year,month){const prefix=`${year}-${String(month).padStart(2,'0')}-`;return (rows||[]).filter(r=>String(r.fecha).startsWith(prefix)&&numeric(r.visitas)!==null).map(r=>({...r,day:Number(r.fecha.slice(-2)),visitas:Number(r.visitas)})).filter(r=>r.day>=1&&r.day<=new Date(year,month,0).getDate()).sort((a,b)=>a.day-b.day);}
export function csv(rows,columns){const cell=value=>{let s=String(value??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};return '\uFEFF'+[columns.map(c=>cell(c.label)).join(';'),...rows.map(r=>columns.map(c=>cell(r[c.key])).join(';'))].join('\r\n');}
export function sortRows(rows,key,ascending){return [...rows].sort((a,b)=>{if(a[key]==null)return b[key]==null?0:1;if(b[key]==null)return -1;const d=typeof a[key]==='number'&&typeof b[key]==='number'?a[key]-b[key]:String(a[key]).localeCompare(String(b[key]),'es',{numeric:true});return ascending?d:-d;});}

export const CONTENT_METRICS = [['visualizaciones','Vistas / lecturas'],['impresiones','Impresiones'],['clics','Clics'],['comentarios','Comentarios'],['visitasWeb','Visitas a la web']];
export function reportContents(rows = []) {
  return rows.map(row => {
    const youtube=String(row.canal||'').toLowerCase()==='youtube', metrics=row.sinDatos?{}:row.metricas||{};
    return {...row,metricas:metrics,
      titulo:row.titulo||row.texto||row.url||'Sin título',
      visualizaciones:youtube?numeric(metrics.visualizacionesMes):numeric(metrics.visualizacionesMes??metrics.visualizaciones??metrics.lecturas),
      visitasWeb:numeric(row.visitasWeb),impresiones:numeric(metrics.impresiones),
      clics:numeric(metrics.clics??metrics.clicsWeb),comentarios:youtube?null:numeric(metrics.comentarios),
      ...(youtube?{visualizacionesHistoricas:numeric(metrics.visualizaciones),comentariosHistoricos:numeric(metrics.comentarios),likesHistoricos:numeric(metrics.likes)}:{}),
    };
  });
}
export function sumMetric(rows, metric) {
  const values = rows.map(row => numeric(row[metric])).filter(value => value !== null);
  return values.length ? values.reduce((total,value) => total + value, 0) : null;
}
export function comparableDifference(actual, previous, comparison) {
  return comparison?.comparable === true ? difference(actual, previous) : null;
}
