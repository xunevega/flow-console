const json=value=>JSON.stringify(value,null,2);
export default function ContractReport({evidence}) {
  if(!evidence?.contract||!evidence?.report)return null;
  const {report,contract,contractHash,producer,receivedAt}=evidence;
  return <section className="contract-report" aria-label="Informe y contrato">
    <article><h3>{report.title||'Informe de supervisión'}</h3><p>{producer} · {report.status}</p>{report.summary&&<p>{report.summary}</p>}
      {(report.findings||[]).map((finding,i)=><div className="contract-finding" key={finding.id||i}><strong>{finding.title||finding.id||`Comprobación ${i+1}`} · {finding.status||'NO_COMPROBADO'}</strong>{finding.reason&&<p>{finding.reason}</p>}{finding.message&&<p>{finding.message}</p>}{finding.actual!==undefined&&<p>Observado: {typeof finding.actual==='object'?json(finding.actual):String(finding.actual)}</p>}{finding.expected!==undefined&&<p>Exigido: {typeof finding.expected==='object'?json(finding.expected):String(finding.expected)}</p>}<details><summary>Ver cálculo y evidencias</summary><pre>{json(finding)}</pre></details></div>)}
      {receivedAt&&<small>Recibido: {new Date(receivedAt).toLocaleString('es-ES')}</small>}
    </article>
    <aside><h3>Contrato aplicado</h3><p>Estas son las reglas y límites de esta ejecución.</p><pre>{json(contract)}</pre><small>SHA-256: {contractHash}</small><p>Este informe informa. No autoriza ninguna salida.</p></aside>
  </section>;
}
