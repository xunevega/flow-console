// El Mac no firma autorizaciones. Solo comprueba y consume el permiso emitido por Flow.
const blocked = message => Object.assign(new Error(message), {code:"OUTBOUND_APPROVAL_REQUIRED"});
const hash = value => /^[a-f0-9]{64}$/.test(String(value || ""));

export function createWorkerApproval({request, clock = Date.now}) {
  const proof = lease => ({jobHash:lease.jobHash, leaseToken:lease.leaseToken});
  const fresh = lease => {
    if (!lease || !lease.leaseToken || !hash(lease.jobHash) || Date.parse(lease.expiresAt) <= clock() || !Number.isFinite(Date.parse(lease.expiresAt))) {
      throw blocked("La autorización del artículo ha caducado o no existe. Se detiene el envío.");
    }
  };
  const claim = async article => {
    if (!article?.id || !article.approvalId || !hash(article.jobHash)) throw blocked("El artículo no tiene una autorización humana concreta de Flow.");
    const lease = await request(`/api/outbound/jobs/${encodeURIComponent(article.id)}/claim`, {
      method:"POST", body:JSON.stringify({jobHash:article.jobHash}),
    });
    if (lease?.approvalId !== article.approvalId || lease?.jobHash !== article.jobHash || !hash(lease?.scopeHash)) {
      throw blocked("Flow no confirmó la autorización de este contenido. No se abre el editor.");
    }
    fresh(lease);
    return {...lease, jobId:article.id, commitAttempted:false, committed:false};
  };
  const commitAndClick = async (lease, click) => {
    fresh(lease);
    if (lease.commitAttempted) throw blocked("Este permiso de publicación ya se utilizó. No se repite el clic.");
    // Marcar antes de la petición: si se pierde su respuesta, no hay reintento automático.
    lease.commitAttempted = true;
    const receipt = await request(`/api/outbound/jobs/${encodeURIComponent(lease.jobId)}/commit`, {
      method:"POST", body:JSON.stringify(proof(lease)),
    });
    if (receipt?.ok !== true || receipt.approvalId !== lease.approvalId || receipt.jobHash !== lease.jobHash) {
      throw blocked("No se pudo confirmar el permiso de un solo uso. No se pulsa Publicar.");
    }
    fresh(lease);
    lease.committed = true;
    return click();
  };
  return {claim, proof, fresh, commitAndClick};
}
