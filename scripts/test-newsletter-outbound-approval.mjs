import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createOutboundApproval} from '../outbound-approval.mjs';
import {montarNewsletter,enviarNumero} from '../newsletter.mjs';
import {montarVisibilidad,publicarBorrador,avisarBuscadores} from '../visibilidad.mjs';

const directory=await fs.mkdtemp(path.join(os.tmpdir(),'flow-outbound-modules-'));
const keys=['FLOW_ROLE','FLOW_EXECUTOR_ONLY','FLOW_SIN_TEMPORIZADORES','DATABASE_URL','BREVO_API_KEY','NEWSLETTER_REMITENTE','AETERNAL_BLOG_API_URL','AETERNAL_BLOG_API_TOKEN','INDEXNOW_KEY'];
const saved=Object.fromEntries(keys.map(key=>[key,process.env[key]])), nativeFetch=globalThis.fetch;
const writes=[],reads=[],stalled=[];let server,base='',models=0;
try{
  Object.assign(process.env,{FLOW_ROLE:'test',FLOW_EXECUTOR_ONLY:'false',FLOW_SIN_TEMPORIZADORES:'1',DATABASE_URL:'',BREVO_API_KEY:'fixture-only',NEWSLETTER_REMITENTE:'owner@example.test',AETERNAL_BLOG_API_URL:'https://blog.fixture.invalid/publish',AETERNAL_BLOG_API_TOKEN:'fixture-blog',INDEXNOW_KEY:'fixture-index'});
  const media=path.join(directory,'media');await fs.mkdir(media);
  const image='00000000-0000-0000-0000-000000000000.png';await fs.writeFile(path.join(media,image),'fixture');
  await fs.writeFile(path.join(directory,'newsletter.json'),JSON.stringify({listaId:0,pendientes:{},numeros:[{id:'letter',asunto:'Texto para revisar',preencabezado:'Referencia',cuerpo:'Contenido exacto de esta prueba.',original:'Contenido exacto de esta prueba.',estado:'borrador',creado:'2026-12-03T10:00:00Z',actualizado:'2026-12-03T10:00:00Z'}]}));
  await fs.writeFile(path.join(directory,'visibilidad.json'),JSON.stringify({fichas:[],ideas:[],borradores:[{id:'article',slug:'article',titulo:'Artículo revisado',cuerpo:'Texto exacto aprobado para el blog.',original:'Texto exacto aprobado para el blog.',descripcion:'Entradilla',imagen:image,versiones:{linkedin:'Versión ya preparada'}}]}));
  const app=express();app.use(express.json());const auth=(req,res,next)=>req.headers.cookie==='owner=fixture'?next():res.sendStatus(401);
  const outbound=createOutboundApproval({directory,secret:'isolated-test-only',humanSession:req=>req.headers.cookie==='owner=fixture',sessionToken:()=> 'isolated-owner',expectedOrigin:()=>base,isBrain:()=>false});
  app.get('/api/outbound/session',auth,(req,res)=>res.json(outbound.session(req)));
  app.post('/api/outbound/authorize',auth,async(req,res)=>{try{res.json(await outbound.authorize(req,req.body));}catch(error){res.status(error.status||500).json({error:error.message,code:error.code});}});
  const deps={dataDirectory:directory,publicationMediaDirectory:media,requireAuth:auth,publicOrigin:()=>base,outbound,onStalled:async value=>stalled.push(value),requestAeternalBlogArticles:async()=>({articles:[]}),openaiChat:async()=>{models++;throw Error('No models allowed in approval tests');}};
  montarVisibilidad(app,deps);montarNewsletter(app,deps);
  server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));base='http://127.0.0.1:'+server.address().port;
  globalThis.fetch=async(input,options={})=>{
    const url=String(input);if(url.startsWith(base))return nativeFetch(input,options);
    const method=options.method||'GET';if(['GET','HEAD'].includes(method))reads.push({url,method});else writes.push({url,method,body:JSON.parse(options.body||'{}')});
    if(url.startsWith('https://api.brevo.com/v3/')){
      if(method==='GET'&&url.includes('/contacts/lists'))return Response.json({lists:[]});
      if(method==='GET'&&url.includes('/emailCampaigns'))return Response.json({campaigns:[]});
      if(method==='POST'&&url.endsWith('/smtp/email'))return Response.json({messageId:'fixture-message'});
    }
    if(url==='https://blog.fixture.invalid/publish'&&method==='POST')return Response.json({ok:true,url:'https://blog.fixture.invalid/article',slug:'article'});
    throw Error('Blocked unexpected external request: '+method+' '+url);
  };
  const headers={cookie:'owner=fixture',origin:base,'content-type':'application/json'};
  const call=async(route,method='GET',body,extra={})=>{const response=await fetch(base+route,{method,headers:{...headers,...extra},redirect:'manual',...(body===undefined?{}:{body:JSON.stringify(body)})});let value;try{value=await response.json();}catch{}return{status:response.status,value,location:response.headers.get('location')};};
  let result=await call('/newsletter/alta','POST',{email:'reader@example.test'});assert.equal(result.status,303);assert(result.location.includes('suscripcion=autorizacion'));assert.equal(writes.length,0);
  let stored=JSON.parse(await fs.readFile(path.join(directory,'newsletter.json'),'utf8')), token=Object.keys(stored.pendientes)[0];assert.equal(stored.pendientes[token].confirmationSent,false);assert.equal(stored.pendientes[token].estado,'pendiente_autorizacion');
  result=await call('/newsletter/confirmar?t='+token);assert(result.location.includes('suscripcion=autorizacion'));stored=JSON.parse(await fs.readFile(path.join(directory,'newsletter.json'),'utf8'));assert.equal(stored.pendientes[token].confirmadoPorLector,true);assert.equal(writes.length,0);
  assert.equal(stalled.length,2);assert.equal(stalled[0].key,stalled[1].key);assert.equal(stalled[0].operation,'newsletter.signup');assert(!JSON.stringify(stalled).includes('reader@example.test'));assert(!JSON.stringify(stalled).includes(token));
  process.env.BREVO_API_KEY='';result=await call('/api/newsletter');assert.equal(result.value.pendientes,1);assert.equal(result.value.conectado,false);assert.equal(writes.length,0);process.env.BREVO_API_KEY='fixture-only';
  await call('/api/newsletter');assert(reads.length>0);assert.equal(writes.length,0,'Dashboard reads cannot create contacts, folders or lists');
  for(const route of ['/api/newsletter/numeros/letter/prueba','/api/newsletter/numeros/letter/enviar','/api/visibilidad/borradores/article/publicar']){result=await call(route,'POST',{});assert.equal(result.status,403,route);}
  await assert.rejects(enviarNumero('letter',{prueba:true}),error=>error.status===403);await assert.rejects(publicarBorrador('article',base),error=>error.status===403);await assert.rejects(avisarBuscadores(['https://blog.fixture.invalid/article']),error=>error.status===403);assert.equal(writes.length,0);
  const csrf=(await call('/api/outbound/session')).value.csrfToken;
  const approve=async(operation,resourceId,payload={})=>{const result=await call('/api/outbound/authorize','POST',{operation,resourceId,payload},{'x-flow-csrf':csrf});assert.equal(result.status,200,JSON.stringify(result.value));return result.value.approvalToken;};
  const testToken=await approve('newsletter.test','letter');
  process.env.NEWSLETTER_REMITENTE='another@example.test';result=await call('/api/newsletter/numeros/letter/prueba','POST',{}, {'x-flow-approval':testToken});assert.equal(result.status,409);assert.equal(writes.length,0);process.env.NEWSLETTER_REMITENTE='owner@example.test';
  result=await call('/api/newsletter/numeros/letter/prueba','POST',{}, {'x-flow-approval':testToken});assert.equal(result.status,200);assert.equal(result.value.id,'letter');assert.equal(writes.length,1);assert.deepEqual(writes[0].body.to,[{email:'owner@example.test'}]);assert(writes[0].body.htmlContent.includes('Contenido exacto de esta prueba.'));
  result=await call('/api/newsletter/numeros/letter/prueba','POST',{}, {'x-flow-approval':testToken});assert.equal(result.status,200);assert.equal(result.value.cuerpo,'Contenido exacto de esta prueba.');assert.equal(writes.length,1,'A consumed approval cannot send the test twice');
  result=await call('/api/outbound/authorize','POST',{operation:'newsletter.send',resourceId:'letter',payload:{}},{'x-flow-csrf':csrf});assert.equal(result.status,403);assert.equal(writes.length,1,'A dynamic list is not silently authorized as exact recipients');
  const staleToken=await approve('newsletter.test','letter');await call('/api/newsletter/numeros/letter','PATCH',{cuerpo:'Contenido corregido después de autorizar.'});result=await call('/api/newsletter/numeros/letter/prueba','POST',{}, {'x-flow-approval':staleToken});assert.equal(result.status,409);assert.equal(writes.length,1);
  const approvalsBeforeBlog=(await fs.readdir(path.join(directory,'outbound-approvals'))).sort(),blogBefore=await fs.readFile(path.join(directory,'visibilidad.json'),'utf8');
  for(let i=0;i<2;i++){result=await call('/api/outbound/authorize','POST',{operation:'blog.visibility.publish',resourceId:'article',payload:{}},{'x-flow-csrf':csrf});assert.equal(result.status,409);assert.equal(result.value.code,'PUBLICATION_EDITOR_REQUIRED');assert.equal(result.value.approvalToken,undefined);assert.equal(result.value.approvalId,undefined);assert.deepEqual((await fs.readdir(path.join(directory,'outbound-approvals'))).sort(),approvalsBeforeBlog);assert.equal(await fs.readFile(path.join(directory,'visibilidad.json'),'utf8'),blogBefore);assert.equal(writes.length,1,'The retired blog entry cannot issue a grant or reach a transport');}assert.equal(models,0);
  console.log('PASS: isolated real HTTP approval flow blocks every unapproved newsletter/blog actuator; signup/contact/list remain local/read-only; test recipient and content changes invalidate approval; approved exact SMTP writes once, retired blog grants reject409 without permission/transport, mass dynamic lists fail closed. All external fetches mocked; no real mail, publications or models.');
}finally{
  globalThis.fetch=nativeFetch;if(server)await new Promise(resolve=>server.close(resolve));for(const[key,value]of Object.entries(saved)){if(value===undefined)delete process.env[key];else process.env[key]=value;}await fs.rm(directory,{recursive:true,force:true});
}
