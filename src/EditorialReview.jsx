import {useEffect,useRef,useState} from 'react';
import './editorial-review.css';

const labels={purpose:'Interés reputacional o comercial',attention:'Inicio que capta la atención',technicalReserve:'Desarrollo técnico reservado',programmingBridge:'Aplicación a programación cuando encaja'};
const states={pass:'Encaja',revise:'Revisar',not_applicable:'No aplica'};

export function EditorialObservations({report,stale=false,decision='',onKeep,onDismiss}){
  if(!report?.criteria)return null;
  return <div className="editorial-review-observations" data-stale={stale||undefined}>
    {stale&&<p className="editorial-review-stale">Observaciones de una versión anterior. Has cambiado el texto, los medios o el destino; puedes publicar tu versión actual sin pedir otra revisión.</p>}
    {decision?<p role="status" className="editorial-review-choice">{decision==='dismissed'?'Propuestas descartadas.':'Se mantiene tu texto.'} El editor no se ha modificado. Puedes seguir editando o publicar.</p>:<>
      <div className="editorial-review-actions"><button type="button" onClick={onKeep}>Mantener mi texto</button><button type="button" onClick={onDismiss}>Descartar propuestas</button></div>
      <details open={!stale}><summary>{stale?'Ver observaciones anteriores':'Ver las sugerencias de Mi voz'}</summary>
        <p>Las sugerencias no se aplican al editor. Puedes usar las que quieras o conservar tu texto completo.</p>
        <ul className="editorial-review-criteria">{Object.entries(report.criteria).map(([id,item])=><li key={id} data-state={item.status}><div><strong>{labels[id]||id}</strong><span>{states[item.status]||'Sin comprobar'}</span></div>{item.quote&&<blockquote>{item.quote}</blockquote>}<p>{item.reason}</p>{item.suggestion&&<p><strong>Propuesta:</strong> {item.suggestion}</p>}</li>)}</ul>
      </details>
    </>}
    {report.contract&&<details><summary>Criterios de esta valoración</summary><p>Mi voz v{report.contract.voiceVersion??'sin versión'} · criterios v{report.contract.settingsVersion??'sin versión'} · máximo una consulta al modelo por revisión.</p><p>Son valoraciones editoriales, no garantías de atención ni ventas. La revisión no autoriza a publicar; esa autorización es tu clic final en Publicar.</p><code>{report.revision}</code></details>}
  </div>;
}

export default function EditorialReview({api,payload,disabled=false,active=true,onState,onAction}){
  const payloadKey=JSON.stringify(payload);
  const latest=useRef(payloadKey);
  const [result,setResult]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [decision,setDecision]=useState(null);
  useEffect(()=>{latest.current=payloadKey;setError('');},[payloadKey]);
  const current=result?.payloadKey===payloadKey?result.report:null;
  const stale=Boolean(result&&result.payloadKey!==payloadKey),visible=result?.report;
  useEffect(()=>{
    if(!active)return undefined;
    const controller=new AbortController();let alive=true;
    api('/brain/editorial-review/check',{method:'POST',body:payloadKey,signal:controller.signal})
      .then(report=>{if(alive)setResult(previous=>!report.criteria&&previous?.report?.criteria?previous:{payloadKey,report});})
      .catch(e=>{if(alive&&e.name!=='AbortError')setError(e.message);});
    return()=>{alive=false;controller.abort();};
  },[active,api,payloadKey]);
  useEffect(()=>{onState?.({payloadKey,ready:current?.ready===true,status:current?.status||'pending'});},[current,onState,payloadKey]);
  async function review(){
    const submitted=payloadKey;setBusy(true);setError('');setDecision(null);onAction?.('review');
    try{
      const report=await api('/brain/editorial-review',{method:'POST',body:submitted});
      setResult({payloadKey:submitted,report});
    }catch(e){if(latest.current===submitted)setError(e.message);}finally{setBusy(false);}
  }
  function choose(action){setDecision({payloadKey:result?.payloadKey||payloadKey,action});setError('');onAction?.(action);}
  const selected=decision&&decision.payloadKey===result?.payloadKey?decision.action:'';
  return <section className="editorial-review panel" aria-label="Agente editorial de Mi voz">
    <header><div><h3>Revisión de Mi voz · opcional</h3><p>Puedes pedir sugerencias o publicar tu texto sin revisión. Ninguna propuesta cambia el editor automáticamente.</p></div><button type="button" disabled={disabled||busy||!payload.caption?.trim()} onClick={review}>{busy?'Revisando…':current?.criteria?'Consultar revisión guardada':stale?'Pedir otra revisión (opcional)':'Pedir revisión a Mi voz'}</button></header>
    <p role="status">{busy?'Has solicitado una revisión. Puedes seguir editando o publicar tu texto.':selected?'No necesitas aceptar las propuestas ni pedir otra revisión para publicar.':stale?'La valoración conservada corresponde a la versión anterior.':current?.ready?'Mi voz no propone cambios para esta versión. Puedes conservar tu texto o seguir editando.':current?.status==='processing'?'La revisión solicitada sigue en curso. No impide editar ni publicar tu texto.':current?.status==='failed'||current?.status==='unavailable'?'La revisión opcional no está disponible. Puedes continuar con tu texto.':current?.status==='revise'?'Mi voz sugiere ajustes. Tú decides cuáles usar; aceptarlos no es un requisito para publicar.':'La revisión no es un paso obligatorio. Publicar autoriza la entrega con el texto y el archivo que hayas revisado.'}</p>
    {(error||!selected&&current?.error)&&<p role="alert" className="notice error">Revisión opcional: {error||current.error}</p>}
    <EditorialObservations report={visible} stale={stale} decision={selected} onKeep={()=>choose('kept')} onDismiss={()=>choose('dismissed')}/>
  </section>;
}
