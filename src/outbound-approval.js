// This module is called only by an explicit final action handler. Reading,
// editing, previewing, loading a screen or running a timer cannot issue approval.
const intents = new WeakMap();
export function confirmOutboundIntent(event, {operation, resourceId='', message}) {
  const native = event?.nativeEvent || event;
  if(typeof window==='undefined' || native?.isTrusted!==true || (typeof navigator!=='undefined' && navigator.userActivation && !navigator.userActivation.isActive))return null;
  // Primero se acredita la procedencia en el servidor. Un artefacto de prueba
  // nunca debe provocar siquiera el diálogo de autorización del propietario.
  const intent={};intents.set(intent,{operation,resourceId:String(resourceId),message:message||'¿Autorizas expresamente esta salida con el contenido y destino que has revisado?',createdAt:Date.now(),used:false});return intent;
}
export async function withOutboundApproval(api, {operation,resourceId='',payload={},path,method='POST',headers={}}, intent) {
  const action=intents.get(intent || {});
  if(!action || action.used || action.operation!==operation || action.resourceId!==String(resourceId) || Date.now()-action.createdAt>60000)throw new Error('Vuelve a pulsar la acción y autoriza expresamente este contenido y destino.');
  action.used=true;
  const body=JSON.stringify(payload),snapshot=JSON.parse(body);
  const descriptor={operation,resourceId,payload:snapshot};
  const checked=await api('/outbound/check',{method:'POST',body:JSON.stringify(descriptor)});
  if(checked?.eligible!==true||typeof checked.scopeHash!=='string')throw new Error('Esta salida no cumple el contrato. No se ha solicitado tu autorización.');
  // El clic expreso en la acción final es la autorización del propietario.
  // No se añade otro diálogo: comprobar procedencia no es pedir un permiso.
  if(Date.now()-action.createdAt>60000)throw new Error('La comprobación tardó demasiado. Vuelve a pulsar la acción final para autorizar esta entrega.');
  const session=await api('/outbound/session');
  if(!session?.csrfToken)throw new Error('No se pudo verificar tu sesión para autorizar esta salida.');
  const authorize=scopeHash=>api('/outbound/authorize',{method:'POST',headers:{'x-flow-csrf':session.csrfToken},body:JSON.stringify({...descriptor,expectedScopeHash:scopeHash})});
  let approval;
  try{
    approval=await authorize(checked.scopeHash);
  }catch(error){
    if(error?.status!==409||(error.code||error.response?.code)!=='SCOPE_CHANGED')throw error;
    // Un conflicto transitorio admite un solo reintento para el mismo alcance.
    // El clic original nunca autoriza otro archivo, contenido, cuenta o destino.
    const refreshed=await api('/outbound/check',{method:'POST',body:JSON.stringify(descriptor)});
    if(refreshed?.eligible!==true||refreshed.scopeHash!==checked.scopeHash)throw error;
    if(Date.now()-action.createdAt>60000)throw new Error('La comprobación tardó demasiado. Vuelve a pulsar la acción final para autorizar esta entrega.');
    approval=await authorize(checked.scopeHash);
  }
  if(typeof approval?.approvalToken!=='string')throw new Error('No se recibió una autorización válida. No se ha enviado nada.');
  if(approval.scopeHash!==checked.scopeHash)throw new Error('El contenido o el destino cambió después de la revisión. No se ha enviado nada.');
  return api(path,{method,headers:{...headers,'x-flow-approval':approval.approvalToken},body});
}
