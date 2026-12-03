import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { conectarInstagram, instagramApiConfigurada, publicarEnInstagram } from '../instagram-api.mjs';
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'flow-instagram-'));
const originalFetch=globalThis.fetch, originalToken=process.env.INSTAGRAM_ACCESS_TOKEN;
delete process.env.INSTAGRAM_ACCESS_TOKEN;
let rejectAccount=false, rejectPublish=false;
const calls=[];
globalThis.fetch=async (input, options={})=>{
  const url=new URL(input); assert.equal(url.hostname,'graph.instagram.com'); calls.push({path:url.pathname,method:options.method,body:options.body});
  let body={}; let status=200;
  if(url.pathname.endsWith('/me')){body=rejectAccount?{error:{message:'denied'}}:{user_id:'account-fixture',username:'fixture',account_type:'BUSINESS'};if(rejectAccount)status=401;}
  else if(url.pathname.endsWith('/refresh_access_token'))body={access_token:'fixture-refreshed-token-00000000',expires_in:5000000};
  else if(url.pathname.endsWith('/me/media'))body={id:'container-fixture'};
  else if(url.pathname.endsWith('/container-fixture'))body={status_code:'FINISHED'};
  else if(url.pathname.endsWith('/me/media_publish')){body=rejectPublish?{error:{message:'publish denied'}}:{id:'published-fixture'};if(rejectPublish)status=403;}
  else if(url.pathname.endsWith('/published-fixture'))body={permalink:'https://www.instagram.com/p/fixture/'};
  else throw Error('Unexpected mocked path');
  return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
};
try {
  assert.equal(instagramApiConfigurada(dir),false);
  await conectarInstagram('fixture-instagram-token-00000000',{dataDirectory:dir});
  assert.equal(instagramApiConfigurada(dir),true);
  const before=await fs.readFile(path.join(dir,'instagram-token.json'),'utf8');
  rejectAccount=true;
  await assert.rejects(conectarInstagram('fixture-rejected-token-00000000',{dataDirectory:dir}));
  assert.equal(await fs.readFile(path.join(dir,'instagram-token.json'),'utf8'),before);
  rejectAccount=false;
  const restarted=execFileSync(process.execPath,['--input-type=module','-e',`import {instagramApiConfigurada} from './instagram-api.mjs';process.stdout.write(String(instagramApiConfigurada(process.argv[1])));`,dir],{cwd:new URL('../',import.meta.url),encoding:'utf8'});
  assert.equal(restarted,'true');
  const payload={caption:'fixture',imageUrl:'https://example.test/fixture.jpg'};
  const published=await publicarEnInstagram(payload,{dataDirectory:dir});
  assert.equal(published.status,'published_to_instagram');assert.equal(published.publicUrl,'https://www.instagram.com/p/fixture/');
  assert.ok(calls.some(c=>c.path.endsWith('/me/media_publish')&&c.method==='POST'));
  rejectPublish=true;
  await assert.rejects(publicarEnInstagram(payload,{dataDirectory:dir}),/publish denied/);
  assert.equal((await fs.stat(path.join(dir,'instagram-token.json'))).mode&0o777,0o600);
  console.log('PASS: conexión validada, token persistente tras reinicio y privado, rechazo conserva la conexión previa; publicar espera confirmación de Instagram y propaga fallos. API simulada: ningún envío externo.');
} finally { globalThis.fetch=originalFetch;if(originalToken===undefined)delete process.env.INSTAGRAM_ACCESS_TOKEN;else process.env.INSTAGRAM_ACCESS_TOKEN=originalToken;await fs.rm(dir,{recursive:true,force:true}); }
