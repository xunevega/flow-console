import {useEffect,useRef,useState} from 'react';
import './editorial-review.css';

const labels={purpose:'Interés reputacional o comercial',attention:'Inicio que capta la atención',technicalReserve:'Desarrollo técnico reservado',programmingBridge:'Aplicación a programación cuando encaja'};
const states={pass:'Encaja',revise:'Revisar',not_applicable:'No aplica'};

export default function EditorialReview({api,payload,disabled=false,onState}){
  const payloadKey=JSON.stringify(payload);
  const latest=useRef(payloadKey);
  useEffect(()=>{latest.current=payloadKey;},[payloadKey]);
  const [result,setResult]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const current=result?.payloadKey===payloadKey?result.report:null;
  useEffect(()=>{
    const controller=new AbortController();let alive=true;
    api('/brain/editorial-review/check',{method:'POST',body:payloadKey,signal:controller.signal})
      .then(report=>{if(alive)setResult({payloadKey,report});})
      .catch(e=>{if(alive&&e.name!=='AbortError')setError(e.message);});
    return()=>{alive=false;controller.abort();};
  },[api,payloadKey]);
  useEffect(()=>{onState?.({payloadKey,ready:current?.ready===true,status:current?.status||'pending'});},[current,onState,payloadKey]);
  async function review(){
    const submitted=payloadKey;setBusy(true);setError('');
    try{
      const report=await api('/brain/editorial-review',{method:'POST',body:submitted});
      if(latest.current===submitted)setResult({payloadKey:submitted,report});
    }catch(e){if(latest.current===submitted)setError(e.message);}finally{setBusy(false);}
  }
  return <section className="editorial-review panel" aria-label="Agente editorial de Mi voz">
    <header><div><h3>Agente editorial de Mi voz</h3><p>Comprueba el interés de esta pieza, su inicio y qué desarrollo conviene reservar para la newsletter.</p></div><button type="button" disabled={disabled||busy||!payload.caption?.trim()} onClick={review}>{busy?'Revisando esta versión…':current?.ready||current?.status==='processing'?'Consultar revisión guardada':'Revisar con Mi voz'}</button></header>
    <p role="status">{busy?'Una revisión de esta versión, sin ciclos de reescritura.':current?.ready?'Esta versión cumple los criterios de la revisión editorial.':current?.status==='processing'?'Esta versión tiene una revisión en curso.':current?.status==='failed'?'La revisión no se pudo completar. Consulta el motivo; no se ha enviado nada.':current?.status==='revise'?'El agente propone cambios. Corrige el texto y revisa la nueva versión.':'Revisión pendiente para este texto y sus medios. Cambiar la pieza requiere una revisión nueva.'}</p>
    {(error||current?.error)&&<p role="alert" className="notice error">{error||current.error}</p>}
    {current?.criteria&&<ul className="editorial-review-criteria">{Object.entries(current.criteria).map(([id,item])=><li key={id} data-state={item.status}><div><strong>{labels[id]||id}</strong><span>{states[item.status]||'Sin comprobar'}</span></div>{item.quote&&<blockquote>{item.quote}</blockquote>}<p>{item.reason}</p>{item.suggestion&&<p><strong>Propuesta:</strong> {item.suggestion}</p>}</li>)}</ul>}
    {current?.contract&&<details><summary>Criterios y versión revisada</summary><p>Mi voz v{current.contract.voiceVersion??'sin versión'} · criterios v{current.contract.settingsVersion??'sin versión'} · máximo una consulta al modelo por revisión.</p><p>El interés y el gancho son valoraciones editoriales, no una garantía de atención ni de ventas. El informe no acredita hechos ni autoriza a publicar. El envío exige tu clic en Publicar.</p><code>{current.revision}</code></details>}
  </section>;
}
