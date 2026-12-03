import {useEffect,useRef,useState} from 'react';
import {numeric} from './report-data.mjs';

const labels = {visualizaciones:'Vistas / lecturas',impresiones:'Impresiones',alcance:'Alcance',clics:'Clics',comentarios:'Comentarios',visitasWeb:'Visitas a la web',me_gusta:'Me gusta',likes:'Me gusta',interacciones:'Interacciones',compartidos:'Compartidos',guardados:'Guardados',visualizacionesHistoricas:'Vistas históricas del vídeo',comentariosHistoricos:'Comentarios históricos del vídeo',likesHistoricos:'Me gusta históricos del vídeo',minutosMes:'Minutos vistos en el periodo',seguidores:'Seguidores',visitas_perfil:'Visitas al perfil'};
const format = value => numeric(value)===null?'—':Number(value).toLocaleString('es-ES',{maximumFractionDigits:1});
function safeUrl(value) { if(typeof value!=='string'||!value.trim())return ''; try { const url=new URL(value,window.location.origin); return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password?url.href:''; } catch { return ''; } }
function day(value) { if(!value||!Number.isFinite(Date.parse(value)))return 'Sin fecha disponible'; return new Date(value.length===10?value+'T12:00:00':value).toLocaleString('es-ES',{timeZone:'Europe/Madrid',day:'numeric',month:'long',year:'numeric',...(value.length===10?{}:{hour:'2-digit',minute:'2-digit'})}); }

export default function PublicationStatsDetail({content,period,onClose}) {
  const dialogRef=useRef(null), [mediaFailed,setMediaFailed]=useState(false);
  useEffect(()=>{
    const opener=document.activeElement, dialog=dialogRef.current;
    dialog.showModal();
    return ()=>{ dialog.close(); if(opener?.isConnected)opener.focus(); };
  },[]);
  const metrics={...(content.metricas||{}),...Object.fromEntries(['visualizaciones','impresiones','clics','comentarios','visitasWeb'].map(key=>[key,content[key]]))};
  if(String(content.canal||'').toLowerCase()==='youtube'){delete metrics.likes;delete metrics.me_gusta;for(const key of ['visualizacionesHistoricas','comentariosHistoricos','likesHistoricos'])metrics[key]=content[key];}
  const shown=Object.keys(labels).filter(key=>Object.hasOwn(metrics,key)&&numeric(metrics[key])!==null);
  const image=safeUrl(content.imageUrl||content.image_url||content.imagen||''),video=safeUrl(content.videoUrl||'');
  const url=safeUrl(content.url||content.publicUrl||'');
  const text=String(content.texto||content.caption||'');
  return <dialog ref={dialogRef} className="lr-content-dialog" aria-labelledby="lr-content-detail-title" onCancel={event=>{event.preventDefault();onClose();}} onClick={event=>{const box=event.currentTarget.getBoundingClientRect();if(event.target===event.currentTarget&&(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom))onClose();}}>
    <header><div><span className="lr-detail-channel">{content.canal||'Publicación'}</span><h2 id="lr-content-detail-title">{content.titulo||'Sin título'}</h2><p>Publicada: {day(content.fecha)}</p></div><button type="button" className="button" onClick={onClose} aria-label="Cerrar ficha de publicación">Cerrar ×</button></header>
    <div className="lr-detail-layout">
      <section className="lr-detail-content" aria-label="Contenido de la publicación">
        {video&&!mediaFailed?<video src={video} controls preload="metadata" onError={()=>setMediaFailed(true)}/>:image&&!mediaFailed?<img src={image} alt={content.alt||'Imagen de la publicación'} onError={()=>setMediaFailed(true)}/>:<p className="lr-detail-missing">{mediaFailed?'No se ha podido cargar el archivo. Puedes consultarlo en la publicación original.':'La fuente no ha proporcionado la imagen.'}</p>}
        <h3>Texto de la publicación</h3>
        {text?<p className="lr-detail-text">{text}</p>:<p className="lr-detail-missing">La fuente no ha proporcionado el texto completo. Puedes consultarlo en la publicación original.</p>}
        {url&&<a className="button" href={url} target="_blank" rel="noreferrer">Abrir publicación original ↗</a>}
      </section>
      <section className="lr-detail-results" aria-label="Métricas de la publicación">
        <h3>Resultados disponibles</h3>
        <dl>{shown.map(key=><div key={key}><dt>{labels[key]}</dt><dd>{format(metrics[key])}</dd></div>)}</dl>
        {!shown.length&&<p>No hay métricas disponibles para esta publicación.</p>}
        <p>Fuente: <strong>{content.fuente||(content.manual?'Registro importado o manual':content.canal)||'Sin fuente identificada'}</strong></p>
        {(content.medidoEn||content.actualizado)&&<p>{content.manual?'Registro actualizado':'Medición'}: {day(content.medidoEn||content.actualizado)}</p>}
        {period&&<p>Periodo del informe: {period.desde?day(period.desde):`${period.month}/${period.year}`}{period.hasta?` – ${day(period.hasta)}`:''}.</p>}
        <small>Las métricas pueden usar ventanas propias de cada plataforma. Una métrica ausente no equivale a cero. No se deduce lectura completa ni audiencia única.</small>
      </section>
    </div>
  </dialog>;
}
