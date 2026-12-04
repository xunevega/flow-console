import {newsletterDraft} from "./brain/newsletter-draft.mjs";
// Newsletter de Æternal Flow, con Brevo (europeo, gratis hasta 300 correos al día).
//
//   Alta:    el formulario de la web envía el correo aquí (/newsletter/alta, sin JavaScript).
//            Flow conserva la petición local pendiente. Un alta pública no autoriza a enviar
//            correos ni a crear contactos externos: esas salidas requieren revisión expresa.
//   Números: Flow escribe el borrador con la voz de Roberto (lo publicado, las notas del autor y
//            algún tema libre); él lo repasa, se manda una prueba y lo envía. La baja la pone Brevo.
//   Cifras:  suscriptores y aperturas/clics de los últimos envíos.
//
// Variables: BREVO_API_KEY (con poner-clave.command), NEWSLETTER_REMITENTE (por defecto
// roberto@aeternal-flow.es). Guarda en DATA_DIRECTORY/newsletter.json.

import crypto from "node:crypto";
import {outboundHash} from './outbound-approval.mjs';
import {normalizarBloques, bloquesATexto, renderBloques} from "./newsletter-layout.mjs";
import {assembleWeeklyNumber,markWeeklyEdit,newsletterContent,newsletterHash,updateWeeklySources,validateNewsletterBlocks,NEWSLETTER_LIMITS} from "./newsletter-assembly.mjs";
import {brainScope} from "./brain/runtime.mjs";
import fs from "./brain/storage.mjs";
import path from "node:path";
import express from "express";
import { instruccionVoz, registrarCorreccion } from "./mivoz.mjs";
import { markdownAHtml } from "./visibilidad.mjs";

let d = null;
let archivo = "";
let mutationQueue=Promise.resolve();
const sending=new Map();

const WEB = "https://aeternal-flow.es/";
const BREVO = "https://api.brevo.com/v3";
const NOMBRE_LISTA = "Newsletter Æternal Flow";
const texto = (v, max) => String(v ?? "").trim().slice(0, max);
const RE_CORREO = /^[^\s@<>()",;:]{1,64}@[^\s@<>()",;:]{1,190}\.[a-z]{2,24}$/i;
async function stalledSignup(correo){
  const identity=crypto.createHash('sha256').update(correo).digest('hex');
  if(d?.onStalled)await d.onStalled({key:'newsletter.signup:'+identity,operation:'newsletter.signup',resourceId:identity,code:'OUTBOUND_APPROVAL_REQUIRED',reason:'Hay una solicitud de alta local pendiente de autorización expresa. No se envió un correo ni se creó un contacto externo.',source:'Newsletter',actionRequired:'Revisa las solicitudes pendientes. Este aviso no envía ni autoriza correos, contactos o listas.'});
}

const clave = () => String(process.env.BREVO_API_KEY || "").trim();
const remitente = () => ({ name: "Roberto Díaz · Æternal Flow", email: String(process.env.NEWSLETTER_REMITENTE || "roberto@aeternal-flow.es").trim() });

async function leer() {
  try {
    const v = JSON.parse(await fs.readFile(archivo, "utf8"));
    return { ...v, pendientes: v.pendientes || {}, listaId: v.listaId || 0, numeros: Array.isArray(v.numeros) ? v.numeros : [] };
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return { pendientes: {}, listaId: 0, numeros: [] };
  }
}

async function guardar(v) {
  await fs.mkdir(path.dirname(archivo), { recursive: true });
  const tmp = `${archivo}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(v, null, 2), { mode: 0o600 });
  await fs.rename(tmp, archivo);
}

// Providers run outside this queue. Merge their result into the latest state
// instead of replacing a snapshot captured before a network/model request.
function mutate(fn) {
  const operation=mutationQueue.then(async()=>{
    for(let attempt=0;attempt<3;attempt++){
      try{return await brainScope.run(new Map(),async()=>{const v=await leer();const result=await fn(v);await guardar(v);return structuredClone(result);});}
      catch(error){if(error.status!==409||error.latest||attempt===2)throw error;}
    }
  });mutationQueue=operation.catch(()=>{});return operation;
}
const findNumber=(v,id)=>{const n=v.numeros.find(number=>number.id===id);if(!n)throw Object.assign(new Error('Número no encontrado'),{status:404});return n;};
const withHash=n=>({...n,contentHash:newsletterHash(n)});
function guardNumber(n,body={},required=Boolean(n.autoWeekly)) {
  if(n.estado==='enviado')throw new Error('Ya se envió: no se puede cambiar.');
  if((required&&(typeof body.baseHash!=='string'||body.version!==n.autoWeekly?.version))||(body.baseHash!==undefined&&body.baseHash!==newsletterHash(n))){
    throw Object.assign(new Error('El borrador ha cambiado. Recupera la versión actual antes de guardar o enviar.'),{status:409,latest:withHash(n)});
  }
  if(n.envioEnCurso)throw Object.assign(new Error('Hay un envío en curso. Espera su resultado antes de cambiar este correo.'),{status:409,latest:withHash(n)});
}
function feedbackFailure(error,message){return error.receipt||error.response||{ok:false,stored:false,correctionId:null,status:'failed',lessons:[],lessonCount:0,retryable:true,error:error.message,message};}

async function syncWeekly({recreate=false}={}) {
  if(!d.weekly)return {number:null,weekly:null};
  let state;
  try {state=await d.weekly.sync();if(!state?.edition&&d.weekly.load)state=await d.weekly.load();}
  catch(error){
    const current=await leer(),number=current.numeros.find(n=>n.autoWeekly&&n.estado!=='enviado')||null;
    return {number:number?withHash(number):null,weekly:{...(current.weeklySnapshot||{}),numberId:number?.id||null,suppressed:Boolean(current.weeklySuppressed?.[current.weeklySnapshot?.edition?.id]),error:error.message}};
  }
  const result=await mutate(v=>{
    // A slower concurrent sync must not roll evidence back to an older revision.
    const known=v.weeklySnapshot?.edition,incoming=state?.edition;
    if(known&&incoming&&(known.id===incoming.id&&Number(known.revision)>Number(incoming.revision)||Date.parse(known.createdAt)>Date.parse(incoming.createdAt)))state=v.weeklySnapshot;
    const edition=state?.edition||null;v.weeklySnapshot={edition,coverage:state?.coverage||null};v.weeklySuppressed||={};
    if(recreate&&edition?.id)delete v.weeklySuppressed[edition.id];
    const suppressed=Boolean(edition&&v.weeklySuppressed[edition.id]);
    let number=edition?v.numeros.find(n=>n.autoWeekly?.editionId===edition.id):null;
    if(edition&&!suppressed){
      const next=assembleWeeklyNumber(number,edition);
      if(number)Object.assign(number,next);else {number=next;v.numeros.unshift(number);}
    }
    return {number:number?withHash(number):null,weekly:{...v.weeklySnapshot,numberId:number?.id||null,suppressed}};
  });return result;
}

async function brevo(metodo, ruta, cuerpo) {
  if (!['GET','HEAD'].includes(metodo)) {
    if (metodo!=='POST'||ruta!=='/smtp/email'||!d?.outbound) throw Object.assign(new Error('Esta escritura externa requiere una autorización expresa de Roberto. No se crean contactos, listas ni campañas automáticamente.'),{status:403});
    const approval=await d.outbound.assert('newsletter.test');
    if(outboundHash(cuerpo)!==outboundHash(approval.envelope.payload.message))throw Object.assign(new Error('El correo o sus destinatarios no coinciden con la autorización.'),{status:403});
  }
  if (!clave()) throw Object.assign(new Error("Falta la clave de Brevo: ponla con poner-clave.command."), { status: 503 });
  const r = await fetch(`${BREVO}${ruta}`, {
    method: metodo,
    headers: { "api-key": clave(), "Content-Type": "application/json", Accept: "application/json" },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  const t = await r.text();
  let j = {};
  try {
    j = t ? JSON.parse(t) : {};
  } catch {
    j = { message: t.slice(0, 200) };
  }
  if (!r.ok) throw Object.assign(new Error(`Brevo: ${j.message || r.status}`), { status: 502 });
  return j;
}

// Analytics may read existing lists and sent campaigns, never create resources.
export function consultarBrevoLectura(ruta) {
  if (!/^\/(?:contacts\/lists(?:\/\d+)?|emailCampaigns)(?:\?|$)/.test(ruta)) throw new Error("Consulta de estadísticas de Brevo no permitida.");
  return brevo("GET", ruta);
}

// Discover an existing list only. A dashboard read must never create a list.
async function listaId(v) {
  if (v.listaId) return v.listaId;
  const listas = await brevo("GET", "/contacts/lists?limit=50&offset=0");
  let lista = (listas.lists || []).find((l) => l.name === NOMBRE_LISTA);
  if (!lista) throw Object.assign(new Error('No hay una lista existente configurada. Crear una lista requiere autorización expresa; esta consulta no la crea.'),{status:403});
  v.listaId = lista.id;
  await mutate(current=>{current.listaId=lista.id;return lista.id;});
  return v.listaId;
}

function plantilla({ cuerpoHtml, pie }) {
  return `<!doctype html><html lang="es"><body style="margin:0;background:#f4f2ee;padding:24px 12px;font-family:Georgia,'Times New Roman',serif;color:#23211d">
<div style="max-width:600px;margin:0 auto;background:#fffdf9;border:1px solid #e3ded4;border-radius:10px;padding:28px 26px;font-size:17px;line-height:1.6">
<p style="margin:0 0 18px;font:600 12px/1.4 Helvetica,Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#8a8275">Æternal Flow</p>
${cuerpoHtml.replace(/<h2>/g, '<h2 style="font:700 20px/1.3 Helvetica,Arial,sans-serif;margin:26px 0 8px">').replace(/<a (?![^>]*style=)/g, '<a style="color:#3f5bd9" ')}
</div>
<p style="max-width:600px;margin:14px auto 0;font:12px/1.5 Helvetica,Arial,sans-serif;color:#8a8275;text-align:center">${pie}</p>
</body></html>`;
}

// ───────────────────────── altas ─────────────────────────

const intentos = new Map(); // ip -> [marcas de tiempo]
function demasiados(ip) {
  const ahora = Date.now();
  const lista = (intentos.get(ip) || []).filter((t) => ahora - t < 3600000);
  lista.push(ahora);
  intentos.set(ip, lista);
  return lista.length > 6;
}

export async function pedirAlta(email, origen) {
  const correo = texto(email, 254).toLowerCase();
  if (!RE_CORREO.test(correo)) throw new Error("correo no válido");
  const token = crypto.randomBytes(24).toString("base64url");
  await mutate(v=>{
    const hace3dias = Date.now() - 3 * 24 * 3600 * 1000;
    for (const [t, p] of Object.entries(v.pendientes)) if (p.confirmationSent!==false&&Date.parse(p.fecha) < hace3dias) delete v.pendientes[t];
    v.pendientes[token] = { email: correo, fecha: new Date().toISOString(), estado:'pendiente_autorizacion',origen:String(origen||'').slice(0,500),confirmationSent:false };return token;
  });
  let noticeError;try{await stalledSignup(correo);}catch(error){noticeError=error.message;}
  return {status:'pending_authorization',pendingApproval:true,confirmationSent:false,...(noticeError?{noticeError}:{})};
}

export async function confirmarAlta(token) {
  const v = await leer();
  const p = v.pendientes[String(token || "")];
  if (!p) return null;
  await mutate(current=>{if(current.pendientes[token])Object.assign(current.pendientes[token],{estado:'pendiente_autorizacion_contacto',confirmadoPorLector:true,confirmadoEn:new Date().toISOString()});return true;});
  let noticeError;try{await stalledSignup(p.email);}catch(error){noticeError=error.message;}
  return {status:'pending_authorization',pendingApproval:true,contactCreated:false,...(noticeError?{noticeError}:{})};
}

// ───────────────────────── números ─────────────────────────

async function articulosRecientes(dias) {
  try {
    const r = await d.requestAeternalBlogArticles("");
    const desde = Date.now() - dias * 24 * 3600 * 1000;
    return (r.articles || [])
      .filter((a) => !a.created_at || Date.parse(String(a.created_at).replace(" ", "T")) > desde)
      .slice(0, 6)
      .map((a) => ({ titulo: a.title, entradilla: a.excerpt, url: `${WEB}blog.php?post=${a.slug}` }));
  } catch {
    return [];
  }
}

export async function escribirNumero({ notas = "", persistir = true, opportunityId = "", currentDraft = null, materialConfirmado = [], editionId = "" } = {}) {
  if (d.redactarNumero) {
    const numero=await d.redactarNumero({notas,opportunityId,currentDraft,materialConfirmado,editionId});
    const content=normalizeDraft(numero);Object.assign(numero,content);
    if(persistir)await mutate(v=>{v.numeros.unshift(numero);return numero;});return withHash(numero);
  }
  const v = await leer();
  const ultimo = v.numeros.find((n) => n.estado === "enviado");
  const dias = ultimo ? Math.max(7, Math.ceil((Date.now() - Date.parse(ultimo.enviado)) / 86400000)) : 45;
  const [voz, articulos] = await Promise.all([instruccionVoz(), articulosRecientes(dias)]);
  const r = await d.openaiChat({
    editorialScope: 'newsletter', editorialTarget: 'newsletter',
    model: d.openaiTextModel,
    json: true,
    temperature: 0.5,
    maxTokens: 5000,
    messages: [
      {
        role: "system",
        content: [
          "Escribes la newsletter de Roberto Díaz (Æternal Flow): un correo personal a gente que se ha apuntado porque le interesa lo que hace. Primera persona, como una carta a alguien que te conoce un poco.",
          "Elige estructura y extensión según el tema, sin cuotas de palabras: una lectura editorial, un ejemplo práctico o un especial cuando esté justificado. Usa lo publicado con su enlace y las notas del autor. No fuerces un descargable ni una guía cada semana. Nada de «en esta edición» ni boletín corporativo. Puede cerrar con una pregunta concreta al lector si encaja.",
          "No inventes nada: ni avances, ni cifras, ni fechas. Si hay poco que contar, que sea corto.",
          "Si hay un borrador_actual, conserva sus decisiones y correcciones y desarrolla a partir de él, las notas del autor y el material_confirmado. El material es evidencia de publicaciones reales: no lo conviertas en nuevos hechos, resultados, recursos ni imágenes inexistentes. Usa los enlaces aportados. Devuelve una propuesta completa revisable; no envías nada.",
          "Markdown sencillo (## para algún apartado si hace falta, listas, **negritas**, [enlaces](url)). Sin título #. Termina firmando «Roberto».",
          "Responde solo JSON con asunto, preencabezado, cuerpo (Markdown completo) y bloques de maquetación. Los bloques conservan TODO el contenido, no son un resumen. Tipos: titulo (titulo), texto (texto), imagen (url, alt, pie), destacado (titulo, texto), columnas (texto, derecha), recomendacion (titulo, texto, url), boton (titulo, url), separador. Usa hasta 20 bloques con una jerarquía clara, acento sobrio y respiración; no anides objetos. Solo usa URLs aportadas. Si propones una imagen no disponible, deja url vacía y explica qué preparar en alt, nunca inventes una imagen. No anuncies recursos no terminados. Cada bloque puede tener color (#315e4d, #426b9b, #8b703d, #75658e o #333333), tamano (14,16,18,20), espacio (12,20,28) y alineacion (left,center,right).",
          voz,
        ].filter(Boolean).join("\n"),
      },
      { role: "user", content: JSON.stringify({ publicado_desde_el_ultimo_envio: materialConfirmado.length?[]:articulos, material_confirmado:materialConfirmado, borrador_actual:currentDraft, editionId, notas_de_roberto: texto(notas, 6000), dias_desde_el_ultimo: ultimo ? dias : null }) },
    ],
  });
  const j = JSON.parse(String(r.text).replace(/^```(?:json)?\s*|\s*```$/g, ""));
  const ahora = new Date().toISOString();
  const contenido=normalizeDraft(j);
  const numero = { id: crypto.randomUUID(), opportunityId:texto(opportunityId,200), ...contenido, original:contenido.cuerpo, estado: "borrador", creado: ahora, actualizado: ahora };
  if(persistir)await mutate(current=>{current.numeros.unshift(numero);return numero;});
  return withHash(numero);
}

function normalizeDraft(value) {
  if(typeof value?.cuerpo==='string'&&value.cuerpo.length>NEWSLETTER_LIMITS.body)throw new Error('La propuesta supera 20000 caracteres. Pide una versión más breve; el borrador se conserva.');
  const raw=Array.isArray(value?.bloques)?value.bloques:Array.isArray(value?.cuerpo)?value.cuerpo:null;
  if(raw)validateNewsletterBlocks(raw);
  const result=newsletterDraft(value);validateNewsletterBlocks(result.bloques);return result;
}

const htmlDeNumero = (n) => plantilla({
  cuerpoHtml: `<div style="display:none;max-height:0;overflow:hidden">${String(n.preencabezado||"").replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]))}</div>` + (Array.isArray(n.bloques) ? renderBloques(n.bloques, markdownAHtml) : markdownAHtml(n.cuerpo)),
  pie: `Recibes esto porque te apuntaste en <a href="${WEB}" style="color:#8a8275">aeternal-flow.es</a>. <a href="{{ unsubscribe }}" style="color:#8a8275">Darte de baja</a>.`,
});

async function campana(n, v) {
  if (n.campanaId) return n.campanaId;
  const c = await brevo("POST", "/emailCampaigns", {
    name: `Newsletter ${new Date().toISOString().slice(0, 10)} · ${n.asunto}`.slice(0, 120),
    subject: n.asunto,
    sender: remitente(),
    htmlContent: htmlDeNumero(n),
    recipients: { listIds: [await listaId(v)] },
  });
  n.campanaId = c.id;
  return c.id;
}

export async function enviarNumero(id, { prueba = false, ...guard } = {}, req = null) {
  if(!prueba)throw Object.assign(new Error('Envío bloqueado: una lista dinámica de Brevo no garantiza los destinatarios exactos autorizados. El borrador se conserva; se necesita un lote de destinatarios congelado antes de autorizar su envío.'),{status:403});
  if(!d?.outbound||!req)throw Object.assign(new Error('Se necesita una autorización expresa de Roberto para enviar incluso un correo de prueba.'),{status:403});
  const approval=await d.outbound.consume(req,{operation:'newsletter.test',resourceId:id,payload:req?.body||guard});
  if(approval.duplicate)return withHash(findNumber(await leer(),id));
  if(sending.has(id))throw Object.assign(new Error('Este correo ya tiene un envío en curso.'),{status:409});
  const operation=d.outbound.run(approval,async()=>{const result=await deliverNumber(id,{prueba,...guard},approval.envelope.payload);await d.outbound.finish(approval,result);return result;});sending.set(id,operation);
  try{return await operation;}finally{sending.delete(id);}
}
async function deliverNumber(id,{prueba,...guard},approved) {
  await d.outbound.assert('newsletter.test');
  if(!clave())throw Object.assign(new Error('Falta la clave de Brevo: ponla con poner-clave.command.'),{status:503});
  const token=crypto.randomUUID();
  let n=await mutate(v=>{
    const current=findNumber(v,id);guardNumber(current,guard);
    if(!approved||approved.numberHash!==newsletterHash(current))throw Object.assign(new Error('El correo cambió desde su autorización. Vuelve a revisar y autorizar el contenido exacto.'),{status:409});
    if(!current.asunto||!current.cuerpo.trim())throw new Error('Falta el asunto o el texto.');
    current.envioEnCurso={token,prueba,startedAt:new Date().toISOString(),baseHash:newsletterHash(current)};
    return current;
  });
  let deliveryAttempted=false;
  try {
    if(prueba){
      deliveryAttempted=true;
      await brevo('POST','/smtp/email',approved.message);
    }else{
      if(n.campanaId&&n.campanaActualizada!==n.actualizado)await brevo('PUT',`/emailCampaigns/${n.campanaId}`,{subject:n.asunto,htmlContent:htmlDeNumero(n)});
      const cid=await campana(n,await leer());
      await mutate(v=>{const current=findNumber(v,id);if(current.envioEnCurso?.token!==token)throw new Error('El estado del envío cambió.');current.campanaId=cid;current.campanaActualizada=n.actualizado;return current;});
      deliveryAttempted=true;
      await brevo('POST',`/emailCampaigns/${cid}/sendNow`);
    }
    // Record a completed delivery before any model or feedback event. A later
    // failure must not make a successful send look like a draft to send again.
    n=await mutate(v=>{
      const current=findNumber(v,id);if(current.envioEnCurso?.token!==token)throw new Error('El estado del envío cambió.');
      if(prueba)current.prueba=new Date().toISOString();else Object.assign(current,{estado:'enviado',enviado:new Date().toISOString()});
      current.campanaActualizada=current.actualizado;delete current.envioEnCurso;delete current.errorEnvio;return current;
    });
  }catch(error){
    await mutate(v=>{
      const current=findNumber(v,id);if(current.envioEnCurso?.token===token){
        current.errorEnvio=error.message;
        if(deliveryAttempted)current.envioEnCurso={...current.envioEnCurso,status:'uncertain',message:'Comprueba el resultado en Brevo antes de reintentar: la entrega podría haberse realizado.'};
        else delete current.envioEnCurso;
      }return current;
    }).catch(()=>{});
    throw error;
  }
  if(!prueba&&typeof n.original==='string'&&n.original.trim()&&n.original.trim()!==n.cuerpo.trim()){
    const receipt=await registrarCorreccion({antes:n.original,despues:n.cuerpo,donde:`newsletter: ${n.asunto}`,context:{numberId:n.id,editionId:n.autoWeekly?.editionId,sourceIds:n.autoWeekly?.insertedSourceIds||[]}})
      .catch(error=>feedbackFailure(error,'La newsletter se envió, pero no se pudo registrar su corrección en Cerebro.'));
    n.feedback=receipt;n.lecciones=receipt.ok?(receipt.lessons||[]).map(l=>l.texto):[];
    await mutate(v=>{Object.assign(findNumber(v,id),{feedback:n.feedback,lecciones:n.lecciones});return true;}).catch(error=>{n.feedbackPersistenceError=error.message;});
  }
  try {
    await d.feedback?.({id:`newsletter:${n.id}:${n.actualizado}:${prueba?'test':'sent'}`,kind:'newsletter_result',number:{id:n.id,subject:n.asunto,text:n.cuerpo,status:n.estado,test:prueba,sentAt:n.enviado||null,opportunityId:n.opportunityId||null,editionId:n.autoWeekly?.editionId||null,sourceIds:n.autoWeekly?.insertedSourceIds||[]}});
  }catch(error){
    n.feedbackResultado={ok:false,stored:false,status:'failed',retryable:true,error:error.message,message:`${prueba?'La prueba':'La newsletter'} se envió, pero no se pudo registrar el resultado en Cerebro.`};
    await mutate(v=>{findNumber(v,id).feedbackResultado=n.feedbackResultado;return true;}).catch(error=>{n.feedbackResultado.persistenceError=error.message;});
  }
  return withHash(n);
}

export async function cifras() {
  const v = await leer();
  if (!clave()) return { conectado: false,suscriptores:null,envios:[],pendientes:Object.keys(v.pendientes).length };
  const salida = { conectado: true, suscriptores: null, envios: [], pendientes: Object.keys(v.pendientes).length };
  const measured=(...values)=>values.map(value=>typeof value==='number'||typeof value==='string'&&value.trim()?Number(value):null).find(value=>value!==null&&Number.isFinite(value)&&value>=0)??null;
  try {
    const id = await listaId(v);
    const l = await brevo("GET", `/contacts/lists/${id}`);
    salida.suscriptores = measured(l.uniqueSubscribers,l.totalSubscribers);
  } catch (e) {
    salida.error = e.message;
  }
  try {
    const c = await brevo("GET", "/emailCampaigns?status=sent&limit=6&offset=0&sort=desc&statistics=globalStats");
    salida.envios = (c.campaigns || []).map((x) => {
      const s = x.statistics?.globalStats || {};
      return { asunto: x.subject, fecha: x.sentDate, entregados: measured(s.delivered), abiertos: measured(s.uniqueViews), clics: measured(s.uniqueClicks), bajas: measured(s.unsubscriptions) };
    });
  } catch { /* sin envíos todavía */ }
  return salida;
}

export async function numerosEnviados(desde = 0) {
  const v = await leer();
  return v.numeros.filter((n) => n.estado === "enviado" && Date.parse(n.enviado) > desde);
}

// ───────────────────────── rutas ─────────────────────────

export function montarNewsletter(app, dependencias) {
  d = dependencias;
  archivo = path.join(d.dataDirectory, "newsletter.json");
  const { requireAuth } = d;
  d.outbound?.register('newsletter.test',async({resourceId,payload})=>{
    const n=findNumber(await leer(),resourceId);guardNumber(n,payload||{});
    if(!n.asunto||!n.cuerpo.trim())throw new Error('Falta el asunto o el texto.');
    const message={sender:remitente(),to:[{email:remitente().email}],subject:`[Prueba] ${n.asunto}`,htmlContent:htmlDeNumero(n).replace('{{ unsubscribe }}','#')};
    return {operation:'newsletter.test',resourceId,target:'Brevo /smtp/email',recipients:message.to.map(value=>value.email),payload:{numberHash:newsletterHash(n),message}};
  });
  d.outbound?.register('newsletter.send',async()=>{throw Object.assign(new Error('No se puede autorizar una lista dinámica: prepara un lote de destinatarios exactos y congelado. No se envió ningún correo.'),{status:403});});
  const responder = (fn) => async (req, res) => {
    try {
      res.json(await fn(req));
    } catch (error) {
      res.status(error.status || 400).json({ error: error.message, ...(error.latest?{number:error.latest}:{} ) });
    }
  };

  // Página pública de suscripción, independiente del acceso a la consola.
  app.get("/newsletter", (_, res, next) => {
    fs.readFile(new URL("./public/newsletter.html", import.meta.url), "utf8")
      .then(html => res.type("html").send(html)).catch(next);
  });

  // El formulario y sus confirmaciones regresan a la página pública.
  app.post("/newsletter/alta", express.urlencoded({ extended: false, limit: "4kb" }), async (req, res) => {
    const volver = (estado) => res.redirect(303, `${d.publicOrigin(req)}/newsletter?suscripcion=${estado}#newsletter`);
    if (texto(req.body?.web, 200)) return volver("autorizacion"); // campo trampa: un robot lo rellena
    if (demasiados(req.ip || "")) return volver("error");
    try {
      await pedirAlta(req.body?.email, d.publicOrigin(req));
      volver("autorizacion");
    } catch (error) {
      console.error("Newsletter: alta fallida:", error.message);
      volver(/correo no válido/.test(error.message) ? "correo" : "error");
    }
  });

  app.get("/newsletter/confirmar", async (req, res) => {
    try {
      const email = await confirmarAlta(req.query.t);
      res.redirect(303, `${d.publicOrigin(req)}/newsletter?suscripcion=${email ? "autorizacion" : "caducado"}#newsletter`);
    } catch (error) {
      console.error("Newsletter: confirmación fallida:", error.message);
      res.redirect(303, `${d.publicOrigin(req)}/newsletter?suscripcion=error#newsletter`);
    }
  });

  // Renderiza el borrador actual con la misma plantilla del envío; sin persistencia.
  app.post("/api/newsletter/vista-previa", requireAuth, responder((req) => ({
    html: htmlDeNumero({ preencabezado: texto(req.body?.preencabezado,180), cuerpo: texto(req.body?.cuerpo, 20000), ...(Array.isArray(req.body?.bloques) ? {bloques: normalizarBloques(req.body.bloques)} : {}) }),
  })));
  app.get('/api/newsletter',requireAuth,responder(async()=>{
    const synced=await syncWeekly();return {...await cifras(),numeros:(await leer()).numeros.map(withHash),remitente:remitente().email,weekly:synced.weekly};
  }));
  app.post('/api/newsletter/semanal/sync',requireAuth,responder(()=>syncWeekly()));
  app.post('/api/newsletter/semanal/recrear',requireAuth,responder(()=>syncWeekly({recreate:true})));
  app.post('/api/newsletter/borrador',requireAuth,responder(async()=>{
    const ahora=new Date().toISOString(),n={id:crypto.randomUUID(),asunto:'Nuevo correo',preencabezado:'',cuerpo:'',original:'',bloques:[],estado:'borrador',creado:ahora,actualizado:ahora};
    return mutate(v=>{v.numeros.unshift(n);return withHash(n);});
  }));
  app.post('/api/newsletter/numeros',requireAuth,responder(req=>escribirNumero({notas:req.body?.notas,opportunityId:req.body?.opportunityId})));
  app.patch('/api/newsletter/numeros/:id',requireAuth,responder(async req=>{
    const body=req.body||{};
    const saved=await mutate(v=>{
      const n=findNumber(v,req.params.id);guardNumber(n,body);const previous=structuredClone(n);
      if(typeof body.preencabezado==='string')n.preencabezado=texto(body.preencabezado,180);
      if(typeof body.asunto==='string')n.asunto=texto(body.asunto,120);
      if(Array.isArray(body.bloques))Object.assign(n,validateNewsletterBlocks(body.bloques));
      else if(typeof body.cuerpo==='string'){
        if(body.cuerpo.length>NEWSLETTER_LIMITS.body)throw new Error('El correo supera 20000 caracteres. Reduce el contenido antes de guardar.');
        n.cuerpo=body.cuerpo;n.bloques=normalizarBloques((body.cuerpo.match(/[\s\S]{1,6000}/g)||[]).map((text,index)=>({id:'manual-'+index,tipo:'texto',texto:text})));
      }
      markWeeklyEdit(n,previous,{blocksSupplied:Array.isArray(body.bloques)});
      n.actualizado=new Date().toISOString();return {number:withHash(n),before:previous.cuerpo};
    });
    const n=saved.number;
    if(saved.before!==n.cuerpo&&saved.before.trim()&&n.cuerpo.trim()&&d.feedback){
      n.feedbackCorreccion=await Promise.resolve().then(()=>d.feedback({id:`newsletter-correction:${n.id}:${newsletterHash(n)}`,kind:'correction',before:saved.before,after:n.cuerpo,where:`newsletter: ${n.asunto}`,context:{numberId:n.id,editionId:n.autoWeekly?.editionId,sourceIds:n.autoWeekly?.insertedSourceIds||[]}}))
        .catch(error=>feedbackFailure(error,'El borrador está guardado, pero Cerebro no pudo registrar esta corrección.'));
      if(n.feedbackCorreccion)await mutate(v=>{const current=findNumber(v,n.id);if(newsletterHash(current)===n.contentHash)current.feedbackCorreccion=n.feedbackCorreccion;return true;}).catch(error=>{n.feedbackPersistenceError=error.message;});
    }
    return n;
  }));
  app.post('/api/newsletter/numeros/:id/fuentes',requireAuth,responder(async req=>{
    const number=await mutate(v=>{const n=findNumber(v,req.params.id);guardNumber(n,req.body);return updateWeeklySources(n,req.body);});
    const v=await leer();return {number,weekly:{...(v.weeklySnapshot||{}),numberId:number.id,suppressed:false}};
  }));
  app.post('/api/newsletter/numeros/:id/ampliar',requireAuth,responder(async req=>{
    const requestId=crypto.randomUUID();
    const base=await mutate(v=>{
      const n=findNumber(v,req.params.id);guardNumber(n,req.body);n.proposalRequest={id:requestId,baseHash:newsletterHash(n)};return withHash(n);
    });
    const sourceIds=base.autoWeekly?.insertedSourceIds||[];
    const materialConfirmado=sourceIds.map(id=>{const entry=base.autoWeekly.sourceLedger[id];return entry?.insertedSource||entry?.source;}).filter(Boolean);
    let generated;
    try {generated=await escribirNumero({notas:req.body?.notas,persistir:false,currentDraft:newsletterContent(base),materialConfirmado,editionId:base.autoWeekly?.editionId||'',opportunityId:base.opportunityId||''});}
    catch(error){await mutate(v=>{const n=findNumber(v,base.id);if(n.proposalRequest?.id===requestId)delete n.proposalRequest;return true;}).catch(()=>{});throw error;}
    const proposal={id:requestId,content:newsletterContent(generated),baseHash:base.contentHash,sourceIds,createdAt:new Date().toISOString()};
    const number=await mutate(v=>{
      const n=findNumber(v,base.id);if(n.estado==='enviado')throw Object.assign(new Error('El correo se envió mientras se preparaba la propuesta.'),{status:409,latest:withHash(n)});
      if(n.proposalRequest?.id!==requestId)throw Object.assign(new Error('Se pidió otra propuesta más reciente. El borrador está conservado.'),{status:409,latest:withHash(n)});
      n.proposal=proposal;delete n.proposalRequest;return withHash(n);
    });return {number,proposal};
  }));
  app.post('/api/newsletter/numeros/:id/propuesta/aplicar',requireAuth,responder(req=>mutate(v=>{
    const n=findNumber(v,req.params.id);guardNumber(n,req.body);const proposal=n.proposal;
    if(!proposal||proposal.id!==req.body?.proposalId||proposal.baseHash!==newsletterHash(n))throw Object.assign(new Error('La propuesta corresponde a un borrador anterior. Revisa o genera una nueva propuesta.'),{status:409,latest:withHash(n)});
    const previous=structuredClone(n);Object.assign(n,proposal.content,{original:proposal.content.cuerpo,actualizado:new Date().toISOString(),appliedProposalId:proposal.id});
    markWeeklyEdit(n,previous);delete n.proposal;return withHash(n);
  })));
  app.post('/api/newsletter/numeros/:id/prueba',requireAuth,responder(req=>enviarNumero(req.params.id,{...req.body,prueba:true},req)));
  app.post('/api/newsletter/numeros/:id/enviar',requireAuth,responder(req=>enviarNumero(req.params.id,{...req.body,prueba:false},req)));
  app.post('/api/newsletter/numeros/:id/desbloquear-envio',requireAuth,responder(req=>mutate(v=>{
    const n=findNumber(v,req.params.id),body=req.body||{},attempt=n.envioEnCurso;
    if(n.estado==='enviado'||attempt?.status!=='uncertain')throw Object.assign(new Error('Este correo no tiene un envío incierto que desbloquear.'),{status:409,latest:withHash(n)});
    if(body.confirmadoNoEnviado!==true)throw new Error('Confirma que has comprobado en Brevo que el envío no se realizó.');
    if(body.attemptToken!==attempt.token||body.baseHash!==newsletterHash(n))throw Object.assign(new Error('El intento o el borrador cambió. Recarga antes de continuar.'),{status:409,latest:withHash(n)});
    n.revisionEnvio={attemptToken:attempt.token,result:'not_sent',confirmedBy:'user',at:new Date().toISOString()};
    delete n.envioEnCurso;
    return withHash(n);
  })));
  app.delete('/api/newsletter/numeros/:id',requireAuth,responder(req=>mutate(v=>{
    const n=findNumber(v,req.params.id);guardNumber(n,req.body);
    if(n.autoWeekly){v.weeklySuppressed||={};v.weeklySuppressed[n.autoWeekly.editionId]={deletedAt:new Date().toISOString(),numberId:n.id};}
    v.numeros=v.numeros.filter(number=>number.id!==n.id);return {ok:true,suppressed:Boolean(n.autoWeekly)};
  })));

}

export const _interno = { leer, guardar, plantilla, htmlDeNumero, RE_CORREO };
