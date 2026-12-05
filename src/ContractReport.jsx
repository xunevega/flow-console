import {useId} from 'react';
import {REPORT_STATES,reportOverview,reportActionSummary,contractPresentation} from './contract-report.mjs';

const json=value=>JSON.stringify(value,null,2);
function Values({rows}){
  return rows.length?<dl className="contract-values">{rows.map((row,index)=><div key={index}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl>:<p className="contract-muted">No se han aportado estos datos.</p>;
}
function Finding({value}){
  return <section className={`contract-finding state-${value.status.toLowerCase()}`} aria-label={value.title}>
    <header><h4>{value.title}</h4><span className="contract-state">{value.statusLabel}</span></header>
    <p className="contract-scope">{value.scope}</p><p>{value.reason}</p>
    {value.values.length>0&&<Values rows={value.values}/>}
    {value.missing&&<p className="contract-missing"><strong>Qué falta: </strong>{value.missing}</p>}
    <p className="contract-next"><strong>Siguiente paso: </strong>{value.next}</p>
    <div className="contract-evidence"><strong>Evidencia recibida</strong>{value.evidenceCount?<><p>{value.evidenceCount} {value.evidenceCount===1?'referencia conservada':'referencias conservadas'}.</p><ul>{value.sources.map(source=><li key={source}>{source}</li>)}</ul></>:<p>No hay referencias de evidencia en este control.</p>}</div>
    <details className="contract-technical"><summary>Detalle técnico de este control</summary><pre>{json(value.original)}</pre></details>
  </section>;
}
export default function ContractReport({evidence}) {
  const id=useId();
  if(!evidence?.contract||!evidence?.report)return null;
  const {report,contract,contractHash,receivedAt}=evidence,overview=reportOverview(evidence),brief=reportActionSummary(evidence),terms=contractPresentation(contract),date=receivedAt?new Date(receivedAt):null;
  return <section className="contract-report-shell" aria-label="Informe y contrato">
    <div className={`contract-brief${brief.needsOwner?' needs-owner':''}`} aria-label="Resumen y próximos pasos">
      <h3>En pocas palabras</h3>
      <dl><div><dt>Qué se ha hecho</dt><dd>{brief.done}</dd></div><div><dt>Qué queda pendiente</dt><dd>{brief.pending}</dd></div><div className="contract-owner-action"><dt>Qué tienes que hacer</dt><dd>{brief.todo}</dd></div></dl>
    </div>
    <details className="contract-full"><summary>Ver informe completo y contrato</summary><div className="contract-report">
    <article aria-labelledby={id+'-results'}>
      <header className="contract-report-header"><div><span className="contract-kicker">RESULTADOS DE LA REVISIÓN</span><h3 id={id+'-results'}>{overview.title}</h3></div><span className={`contract-state state-${overview.status.toLowerCase()}`}>{overview.statusLabel}</span></header>
      <p className="contract-summary">{overview.summary}</p>
      <a className="contract-jump" href={'#'+id+'-terms'}>Ver el contrato aplicado</a>
      <div className="contract-totals" aria-label="Resumen de los controles">{Object.entries(REPORT_STATES).map(([status,label])=><div className={`state-${status.toLowerCase()}`} key={status}><strong>{overview.counts[status]}</strong><span>{label}</span></div>)}</div>
      {overview.inconsistent&&<p className="contract-missing">El estado general recibido decía «Comprobado», pero los controles detallados no permiten confirmarlo. Se conserva el dato original en el detalle técnico.</p>}
      <p className="contract-caution">«Sin comprobar» significa que falta evidencia suficiente; no demuestra que la función falle ni que funcione. Cada resultado se limita al alcance indicado.</p>
      {overview.findings.length?overview.findings.map((value,index)=><Finding key={value.id||index} value={value}/>):<p>No se recibieron controles detallados para mostrar.</p>}
      {date&&Number.isFinite(date.getTime())&&<p className="contract-received">Informe recibido: {date.toLocaleString('es-ES',{timeZone:'Europe/Madrid'})} (Madrid).</p>}
      <details className="contract-technical"><summary>Informe original y resumen técnico</summary><pre>{json(report)}</pre></details>
    </article>
    <aside aria-labelledby={id+'-terms'}>
      <span className="contract-kicker">REGLAS DE ESTA REVISIÓN</span><h3 id={id+'-terms'}>Contrato aplicado</h3>
      <a className="contract-jump" href={'#'+id+'-results'}>Volver a los resultados</a>
      <p><strong>{terms.name}</strong>{terms.version!==null?` · versión ${terms.version}`:''}</p><p>{terms.purpose}</p>
      <p className="contract-caution">Este contrato describe capacidades y límites. No acredita por sí solo que se hayan aplicado ni concede autorización para una salida.</p>
      <h4>Capacidades declaradas</h4><Values rows={terms.capabilities}/>
      <h4>Reglas de seguridad</h4><Values rows={terms.rules}/>
      <h4>Límites exactos</h4><Values rows={terms.limits}/>
      {terms.sharedBudget&&<p className="contract-muted">Las rondas comparten el presupuesto total indicado; sus tiempos máximos no se suman.</p>}
      {terms.schedule.length>0&&<><h4>Intervalos del contrato</h4><Values rows={terms.schedule}/><p className="contract-muted">Este intervalo no confirma que haya trabajo periódico activado.</p></>}
      {terms.pendingCases!==null&&<p>{terms.pendingCases} casos figuran como pendientes del protocolo. Ese catálogo no acredita casos ejecutados.</p>}
      {terms.workflows.map((workflow,index)=><section key={index}><h4>{workflow.title}</h4><Values rows={workflow.rows}/>{workflow.scope&&<p className="contract-muted">{workflow.scope}</p>}</section>)}
      {terms.evaluationRules.length>0&&<details className="contract-technical"><summary>Criterios de cálculo ({terms.evaluationRules.length})</summary>{terms.evaluationRules.map((criterion,index)=><section key={index}><h4>{criterion.title}</h4><strong>Variables</strong>{criterion.variables.length?<ul>{criterion.variables.map((variable,i)=><li key={i}>{variable}</li>)}</ul>:<p>No se han aportado variables.</p>}<p><strong>Regla: </strong>{criterion.rule}</p><p><strong>Alcance: </strong>{criterion.scope}</p></section>)}</details>}
      <details className="contract-technical"><summary>Contrato original y huella SHA-256</summary><p>Huella recibida: <code>{contractHash||'No aportada'}</code></p><p>La huella identifica el contrato recibido; no es una autorización del usuario ni una prueba de cumplimiento.</p><pre>{json(contract)}</pre></details>
      <p className="contract-no-action">Informe informativo: no publica, no envía y no autoriza ni reanuda acciones.</p>
    </aside></div></details>
  </section>;
}
