import assert from "node:assert/strict";
import express from "express";
import {createWorkerApproval} from "../robot-redes/outbound-guard.mjs";
import {montarRobotLinkedin} from "../robot-linkedin.mjs";

const jobHash = "a".repeat(64), scopeHash = "b".repeat(64);
const article = {id:"fixture-article", approvalId:"human-approval-fixture", jobHash};
const makeLease = () => ({approvalId:article.approvalId, jobHash, scopeHash, leaseToken:"fixture-only-lease", expiresAt:new Date(100000).toISOString()});
let clicks = 0, requests = [];
const guard = createWorkerApproval({clock:()=>1000, request:async (url, opts) => {
  requests.push({url, body:JSON.parse(opts.body)});
  return url.endsWith("/claim") ? makeLease() : {ok:true, approvalId:article.approvalId, jobHash};
}});
await assert.rejects(guard.claim({...article, approvalId:null}), /autorización humana/);
assert.equal(requests.length, 0);
const lease = await guard.claim(article);
await guard.commitAndClick(lease, () => {clicks++;});
await assert.rejects(guard.commitAndClick(lease, () => {clicks++;}), /ya se utilizó/);
assert.equal(clicks, 1);
assert.deepEqual(requests.map(r=>r.url), ["/api/outbound/jobs/fixture-article/claim", "/api/outbound/jobs/fixture-article/commit"]);
for (const response of [null, {ok:true, approvalId:"other", jobHash}, {ok:true, approvalId:article.approvalId, jobHash:"c".repeat(64)}]) {
  const denied = createWorkerApproval({clock:()=>1000, request:async url => url.endsWith("/claim") ? makeLease() : response});
  await assert.rejects(denied.commitAndClick(await denied.claim(article), () => {clicks++;}));
}
const offline = createWorkerApproval({clock:()=>1000, request:async url => {if(url.endsWith("/claim"))return makeLease(); throw new Error("offline");}});
const uncertain = await offline.claim(article);
await assert.rejects(offline.commitAndClick(uncertain, () => {clicks++;}), /offline/);
await assert.rejects(offline.commitAndClick(uncertain, () => {clicks++;}), /ya se utilizó/);
const expired = createWorkerApproval({clock:()=>100001, request:async()=>makeLease()});
await assert.rejects(expired.claim(article), /caducado/);
const changed = createWorkerApproval({clock:()=>1000, request:async()=>({...makeLease(), jobHash:"d".repeat(64)})});
await assert.rejects(changed.claim(article), /no confirmó/);
assert.equal(clicks, 1);

// API local: solo fixtures; ninguna petición a LinkedIn, Flow real u otro proveedor.
const tokenBefore = process.env.ESTADISTICAS_ROBOT_TOKEN;
process.env.ESTADISTICAS_ROBOT_TOKEN = "fixture-worker-token-123456789012345";
let posts = [{...article, targetId:"linkedin", caption:"Título\n\nCuerpo", status:"robot_queued"},
  {id:"legacy-unauthorized", targetId:"linkedin", caption:"No autorizado", status:"robot_queued"}];
let committed = false, leaseIssued = false, published = 0;
const stalls = [];
const outbound = {
  canDispatch:async p => p.approvalId === article.approvalId,
  claimJob:async (p, requested) => {if(requested !== p.jobHash) throw Object.assign(new Error("changed"), {status:409}); leaseIssued=true; return makeLease();},
  commitJob:async (_p, proof) => {if(!leaseIssued || proof.leaseToken !== "fixture-only-lease" || proof.jobHash !== jobHash || committed)throw Object.assign(new Error("invalid lease"), {status:403}); committed=true; return {ok:true, approvalId:article.approvalId, jobHash};},
  verifyJobReport:async (_p, proof) => {if(!leaseIssued || proof.leaseToken !== "fixture-only-lease" || proof.jobHash !== jobHash || proof.estado === "publicado" && !committed) throw Object.assign(new Error("lease required"), {status:403});},
};
const app = express(); app.use(express.json());
montarRobotLinkedin(app, {outbound, readPublicationPosts:async()=>structuredClone(posts), writePublicationPosts:async p=>{posts=structuredClone(p);}, alPublicar:async()=>{published++;}, publicOrigin:()=>"http://fixture.invalid", onStalled:async v=>{stalls.push(v);}});
const server = app.listen(0, "127.0.0.1");
await new Promise(r=>server.once("listening",r));
const base = `http://127.0.0.1:${server.address().port}`;
const call = (path, body, auth=true, method="POST", protocol=true) => fetch(base+path,{method,headers:{"Content-Type":"application/json",...(auth?{"X-Robot-Token":process.env.ESTADISTICAS_ROBOT_TOKEN}:{}),...(protocol?{"X-Flow-Worker-Protocol":"approval-v1"}:{})},...(body?{body:JSON.stringify(body)}:{})});
const route = "/api/publications/posts-robot/linkedin";
try {
  assert.equal((await call(route, null, false, "GET")).status, 401);
  assert.equal((await call(route, null, true, "GET", false)).status, 409);
  assert.equal(stalls.length, 0, "An old polling client receives no jobs or mutation capability");
  const queue = await (await call(route,null,true,"GET")).json();
  assert.deepEqual(queue.articulos.map(a=>a.id), [article.id]);
  assert.equal(queue.articulos[0].jobHash, jobHash);
  assert.equal(stalls.length, 1);
  assert.equal(stalls[0].observation, true, "Queue polling is an observation, not a publication attempt");
  const before = structuredClone(posts);
  assert.equal((await call(route+"/"+article.id,{estado:"publicado"})).status,403);
  assert.deepEqual(posts,before);
  assert.equal((await call(`/api/outbound/jobs/${article.id}/claim`,{jobHash:"changed"})).status,409);
  assert.equal((await call(`/api/outbound/jobs/${article.id}/claim`,{jobHash})).status,200);
  const proof = {jobHash, leaseToken:"fixture-only-lease"};
  assert.equal((await call(route+"/"+article.id,{estado:"publicando",...proof})).status,200);
  assert.equal((await call(route+"/"+article.id,{estado:"publicado",...proof})).status,403);
  assert.equal((await call(`/api/outbound/jobs/${article.id}/commit`,proof)).status,200);
  assert.equal((await call(route+"/"+article.id,{estado:"publicado",url:"https://www.linkedin.com/pulse/fixture",...proof})).status,200);
  assert.equal(posts[0].status,"published_by_mac_robot");
  assert.equal(published,1);
  assert.equal((await call(route+"/"+article.id,{estado:"publicado",...proof})).status,409);
  assert.equal(published,1);
  posts[0].status="robot_queued"; committed=false; leaseIssued=true;
  assert.equal((await call(route+"/"+article.id,{estado:"fallo",error:"fixture stopped",reintentable:true,...proof})).status,200);
  assert.equal(posts[0].status,"pending_confirmation");
  assert.equal((await (await call(route,null,true,"GET")).json()).articulos.length,0);
} finally {
  await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));
  if(tokenBefore===undefined)delete process.env.ESTADISTICAS_ROBOT_TOKEN; else process.env.ESTADISTICAS_ROBOT_TOKEN=tokenBefore;
}
console.log("Worker: permiso exacto, caducidad, fallo cerrado, commit único, cola y estados HTTP PASS");
