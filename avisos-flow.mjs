import {brainScope,isExecutor} from "./brain/runtime.mjs";
import {noticeTextHash} from './notices-cache.mjs';
import {publicationNoticeContext} from './publication-list.mjs';
import {extractWebLinks,webNoticePresentation} from './src/web-notice.mjs';
import {hnConversation,conversationIdentity} from './conversation-identity.mjs';
// Avisos de Flow: lo que Flow ve por su cuenta y Roberto tiene que saber. Sustituye a los flujos
// de n8n (que llegaban por Telegram) y vive en la pestaña AVISOS, encima de los de n8n.
//
//   conversación   hilos en Hacker News (y Reddit, si hay app) donde alguien pregunta algo que
//                  resuelve una de sus cosas, con una respuesta ya escrita en su voz. La publica él.
//   ideas          VISIBILIDAD tiene ideas nuevas.
//   borradores     hay borradores esperando a que los revise.
//   web            un enlace roto en aeternal-flow.es o en las páginas de sus productos (semanal).
//   robot         el robot del día 1 no ha pasado.
//
// Guarda en DATA_DIRECTORY/avisos-flow.json.

import crypto from "node:crypto";
import fs from "./brain/storage.mjs";
import path from "node:path";
import { instruccionVoz } from "./mivoz.mjs";
import { FICHAS_INICIALES } from "./visibilidad.mjs";

let d = null;
let archivo = "";
let enMarcha = null;

const SITIO = "https://aeternal-flow.es/";
const CADA_MS = 2 * 60 * 60 * 1000;
const SEMANA_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_RESPUESTAS_POR_VUELTA = 3;
const texto = (v, max) => String(v ?? "").trim().slice(0, max);

// Qué buscar en Hacker News para cada ficha (en inglés: HN es en inglés). Una ficha puede traer
// su propio campo «buscar» (separado por comas) y entonces manda ese.
export const BUSQUEDAS = {
  facturae: ["facturae", "spanish e-invoicing", "spain electronic invoice", "e-invoice xml spain", "verifactu"],
  dataimporter: ["csv import", "csv importer", "spreadsheet import", "import excel to", "field mapping csv", "bulk upload csv"],
  renta: ["spanish tax return", "spain income tax"],
  "panel-cobros": ["freelancer invoicing tool", "invoice tracking freelancer", "simple invoicing app"],
  "el-mago": ["browser arcade game", "pixel art arcade"],
  "land-of-battle-kings": ["castle defense game godot", "tower defense godot"],
  "flow-console": ["post to all social networks", "hate social media creator", "social media scheduler self hosted"],
};

async function leer() {
  try {
    const v = JSON.parse(await fs.readFile(archivo, "utf8"));
    return { ...v, avisos: Array.isArray(v.avisos) ? v.avisos.filter(a => a.tipo !== "mibo") : [], estado: v.estado || {} };
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return { avisos: [], estado: {} };
  }
}

async function guardar(v) {
    await fs.mkdir(path.dirname(archivo), { recursive: true });
    v.avisos = v.avisos.filter(a => !(v.estado.borrados||[]).includes(a.clave));
    const tmp = `${archivo}.${crypto.randomUUID()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(v, null, 2), { mode: 0o600 });
    await fs.rename(tmp, archivo);
}
let escrituraAvisos=Promise.resolve();
function mutate(fn){
  const operation=escrituraAvisos.catch(()=>{}).then(async()=>{
    for(let attempt=0;attempt<3;attempt++){
      try{return await brainScope.run(new Map(),async()=>{const v=await leer();const result=await fn(v);await guardar(v);return structuredClone(result);});}
      catch(error){if(error.status!==409||error.aviso||attempt===2)throw error;}
    }
  });escrituraAvisos=operation;return operation;
}
const view=a=>{const respuestaHash=noticeTextHash(a.respuesta||'');return {...a,read:Boolean(a.read),archived:Boolean(a.archived),respuestaHash,feedback:a.feedbackRespuestaHash===respuestaHash?a.feedback||null:null};};

async function noticeViews(avisos){
  let posts=[],lookupFailed=false;
  const publicationNotice=a=>a.tipo==='atasco'&&String(a.operation||'').startsWith('publication.');
  if(avisos.some(a=>publicationNotice(a)&&(a.publication?.postId||a.resourceId))&&typeof d.readPublicationPosts==='function'){
    try{posts=await d.readPublicationPosts();}catch{lookupFailed=true;}
  }
  return avisos.map(a=>{
    const result=view(a);if(!publicationNotice(a))return result;
    const id=a.publication?.postId||a.resourceId,post=id?posts.find(p=>p.id===id):null;
    return{...result,publication:post?{...publicationNoticeContext(post),available:true}:a.publication?{...publicationNoticeContext(a.publication),available:false}:null,...(lookupFailed?{publicationLookupFailed:true}:{})};
  });
}

// Un aviso por «clave»: si ya existe no se repite; si está nuevo y es de los que cambian, se actualiza.
function poner(v, aviso, { actualizar = false } = {}) {
  if ((v.estado.borrados || []).includes(aviso.clave)) return false;
  if(aviso.tipo==='conversacion'){
    const identity=conversationIdentity(aviso);
    if(identity&&(v.estado.borrados||[]).includes(`conversacion-hilo:${identity}`))return false;
    if(identity&&v.avisos.some(a=>a.tipo==='conversacion'&&conversationIdentity(a)===identity))return false;
  }
  const i = v.avisos.findIndex((a) => a.clave === aviso.clave);
  if (i >= 0) {
    if (actualizar && v.avisos[i].estado === "nuevo") v.avisos[i] = { ...v.avisos[i], ...aviso, fecha: v.avisos[i].fecha, actualizado: new Date().toISOString() };
    return false;
  }
  v.avisos.unshift({ id: crypto.randomUUID(), estado: "nuevo", fecha: new Date().toISOString(), ...aviso, ...(typeof aviso.respuesta==='string'?{originalRespuesta:aviso.respuesta,originalRespuestaSource:'generated'}:{}) });
  return true;
}

function cerrar(v, clave, motivo = "") {
  for (const a of v.avisos) {
    if (a.clave !== clave || a.estado !== "nuevo") continue;
    a.estado = "hecho";
    a.cerradoPor = "sistema";
    a.cerradoMotivo = motivo;
    a.cerradoEn = new Date().toISOString();
  }
}

const jsonDelModelo = (t) => JSON.parse(String(t || "").replace(/^```(?:json)?\s*|\s*```$/g, ""));
const sinHtml = (t) => String(t || "").replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

// ───────────────────────── conversaciones ─────────────────────────

async function buscarHn(consulta, desde) {
  const url = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(consulta)}&tags=(story,comment)&numericFilters=created_at_i>${desde}&hitsPerPage=10`;
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) return [];
  const j = await r.json().catch(() => ({}));
  return (j.hits || []).map((h) => ({
    id: `hn-${h.objectID}`,
    ...hnConversation(h),
    sitio: "Hacker News",
    titulo: sinHtml(h.title || h.story_title || ""),
    texto: sinHtml(h.story_text || h.comment_text || "").slice(0, 1500),
    url: `https://news.ycombinator.com/item?id=${h.objectID}`,
    fecha: h.created_at,
    idioma: "en",
  })).filter((x) => x.sourceItemId && (x.titulo || x.texto.length > 60));
}

let tokenReddit = { valor: "", hasta: 0 };
async function buscarReddit(consulta) {
  const id = String(process.env.REDDIT_CLIENT_ID || "").trim();
  const secreto = String(process.env.REDDIT_CLIENT_SECRET || "").trim();
  if (!id || !secreto) return [];
  if (Date.now() > tokenReddit.hasta) {
    const r = await fetch("https://www.reddit.com/api/v1/access_token", {
      method: "POST",
      headers: { Authorization: `Basic ${Buffer.from(`${id}:${secreto}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "FlowConsole/1.0" },
      body: "grant_type=client_credentials",
      signal: AbortSignal.timeout(20000),
    });
    const j = await r.json().catch(() => ({}));
    if (!j.access_token) return [];
    tokenReddit = { valor: j.access_token, hasta: Date.now() + (Number(j.expires_in) || 3600) * 900 };
  }
  const r = await fetch(`https://oauth.reddit.com/search?q=${encodeURIComponent(consulta)}&sort=new&t=week&limit=10`, {
    headers: { Authorization: `Bearer ${tokenReddit.valor}`, "User-Agent": "FlowConsole/1.0" },
    signal: AbortSignal.timeout(20000),
  });
  const j = await r.json().catch(() => ({}));
  return (j.data?.children || []).map(({ data: p }) => ({
    id: `reddit-${p.id}`,
    sitio: `Reddit · r/${p.subreddit}`,
    titulo: texto(p.title, 300),
    texto: texto(p.selftext, 1500),
    url: `https://www.reddit.com${p.permalink}`,
    fecha: new Date((p.created_utc || 0) * 1000).toISOString(),
    idioma: /spain|espana|es$/i.test(p.subreddit || "") ? "es" : "en",
  }));
}

async function fichas() {
  try {
    const v = JSON.parse(await fs.readFile(path.join(d.dataDirectory, "visibilidad.json"), "utf8"));
    if (Array.isArray(v.fichas) && v.fichas.length) return v.fichas;
  } catch { /* sin fichas guardadas: las de serie */ }
  return FICHAS_INICIALES;
}

export async function buscarConversaciones(v) {
  const lista = await fichas();
  const desde = Math.floor(Date.now() / 1000) - 48 * 3600;
  const vistos = new Set(v.estado.vistosConversaciones || []);
  const represented=new Set((v.avisos||[]).filter(a=>a.tipo==='conversacion').map(conversationIdentity).filter(Boolean));
  const candidatos = new Map();
  const candidateThreads=new Set();
  for (const f of lista) {
    const consultas = f.buscar ? String(f.buscar).split(",").map((x) => x.trim()).filter(Boolean) : (BUSQUEDAS[f.id] || []);
    for (const q of consultas.slice(0, 6)) {
      const hallados = [...await buscarHn(q, desde).catch(() => []), ...await buscarReddit(q).catch(() => [])];
      for (const h of hallados) {
        const identity=conversationIdentity(h);
        if(vistos.has(h.id)||(identity&&(vistos.has(identity)||represented.has(identity)||candidateThreads.has(identity)||(v.estado.borrados||[]).includes(`conversacion-hilo:${identity}`)))||candidatos.has(h.id)||(v.estado.borrados||[]).includes(`conversacion:${h.id}`))continue;
        candidatos.set(h.id,{...h,ficha:f.id});if(identity)candidateThreads.add(identity);
      }
    }
  }
  const todos = [...candidatos.values()].slice(0, 30);
  v.estado.vistosConversaciones = [...new Set([...vistos,...todos.flatMap(c=>[c.id,conversationIdentity(c)].filter(Boolean))])].slice(-3000);
  if (!todos.length || !d.openaiChat) return 0;
  const porFicha = Object.fromEntries(lista.map((f) => [f.id, { nombre: f.nombre, para: f.para, hechos: f.hechos }]));
  const puntuado = await d.openaiChat({
    model: d.openaiTextModel,
    json: true,
    temperature: 0.2,
    maxTokens: 1500,
    messages: [
      {
        role: "system",
        content: "Valoras conversaciones de foros para Roberto Díaz (Æternal Flow). Puntúa de 0 a 10 si merece la pena que Roberto conteste: 9-10 alguien pregunta justo lo que resuelve su producto; 7-8 puede aportar algo útil de verdad desde su experiencia; menos de 7 ruido, noticias, temas viejos o donde mencionar nada sería spam. «modo»: «mencion_suave» si su producto resuelve lo que se pregunta; «ayuda» si solo puede aportar conocimiento sin mencionar nada. Responde solo JSON: {\"valoraciones\": [{\"id\": \"...\", \"puntuacion\": 0, \"modo\": \"ayuda|mencion_suave\", \"titulo_es\": \"el título traducido al español de España, natural, sin comillas\", \"porque\": \"una frase en español\"}]}.",
      },
      { role: "user", content: JSON.stringify({ productos: porFicha, conversaciones: todos.map(({ id, sitio, titulo, texto: t, ficha }) => ({ id, sitio, titulo, texto: t.slice(0, 700), producto_buscado: ficha })) }) },
    ],
  });
  let valoraciones = [];
  try {
    valoraciones = jsonDelModelo(puntuado.text).valoraciones || [];
  } catch {
    return 0;
  }
  const buenas = valoraciones
    .filter((x) => Number(x.puntuacion) >= 7 && candidatos.has(x.id))
    .filter((x,index,rows)=>rows.findIndex(y=>y.id===x.id)===index)
    .sort((a, b) => b.puntuacion - a.puntuacion)
    .slice(0, MAX_RESPUESTAS_POR_VUELTA);
  const voz = await instruccionVoz({ maxEjemplos: 2 });
  let nuevos = 0;
  for (const b of buenas) {
    const c = candidatos.get(b.id);
    const f = lista.find((x) => x.id === c.ficha);
    const respuesta = await d.openaiChat({
      model: d.openaiTextModel,
      json: true,
      temperature: 0.5,
      maxTokens: 900,
      messages: [
        {
          role: "system",
          content: [
            `Escribes la respuesta que Roberto Díaz publicaría él mismo en ${c.sitio}. Idioma: ${c.idioma === "es" ? "español de España" : "inglés natural, el del foro"}.`,
            "Primero ayuda de verdad a quien pregunta, con algo concreto. Corta: de 60 a 180 palabras. Sin saludos de plantilla ni frases de marketing.",
            b.modo === "mencion_suave" && f
              ? `Al final, y solo si encaja, menciona ${f.nombre} en una frase diciendo que lo hizo él (sé transparente: «I built…» / «Lo hice yo…»), con su enlace ${f.demo || f.url}. Solo puedes afirmar esto del producto: ${f.hechos}`
              : "No menciones ningún producto ni enlace tuyo.",
            voz ? `\nSu manera de escribir (adáptala al idioma del foro):\n${voz}` : "",
            'Responde solo JSON: {"respuesta": "la respuesta que publicaría en el foro, en su idioma", "respuesta_es": "esa misma respuesta traducida al español", "cita_es": "traducción al español de las primeras 80 palabras de la cita original"}.',
          ].join("\n"),
        },
        { role: "user", content: JSON.stringify({ titulo: c.titulo, texto: c.texto }) },
      ],
    });
    let escrita = "";
    let escritaEs = "";
    let citaEs = "";
    try {
      const salida = jsonDelModelo(respuesta.text);
      escrita = texto(salida.respuesta, 3000);
      escritaEs = texto(salida.respuesta_es, 3000);
      citaEs = texto(salida.cita_es, 700);
    } catch {
      escrita = texto(respuesta.text, 3000);
    }
    if (poner(v, {
      clave: `conversacion:${c.id}`,
      tipo: "conversacion",
      ...Object.fromEntries(['conversationId','conversationUrl','sourceItemId'].filter(key=>c[key]).map(key=>[key,c[key]])),
      titulo: texto(b.titulo_es, 300) || c.titulo || "Conversación sin título",
      titulo_original: c.titulo,
      texto: `${c.sitio} · ${b.porque || ""}`.trim(),
      url: c.url,
      cita: citaEs || c.texto.slice(0, 500),
      cita_original: c.texto.slice(0, 500),
      respuesta: escrita,
      respuesta_es: escritaEs,
      producto: f?.nombre || "",
      modo: b.modo === "mencion_suave" ? "mencion_suave" : "ayuda",
      puntuacion: Number(b.puntuacion) || 0,
    })) nuevos += 1;
  }
  return nuevos;
}

// ───────────────────────── web rota ─────────────────────────

async function estadoDe(url) {
  try {
    const r = await fetch(url, { redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 (Flow Console; revisión de enlaces)" }, signal: AbortSignal.timeout(15000) });
    return r.status;
  } catch {
    return 0;
  }
}

function enlacesDe(html, base) {
  return [...new Set(extractWebLinks(html,base).map(link=>link.url))];
}

async function readOriginPage(url){
  const response=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0 (Flow Console; origen del enlace)'},signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Error(`La página de origen respondió ${response.status}.`);
  const limit=1024*1024;if(Number(response.headers.get('content-length'))>limit){await response.body?.cancel();throw Error('La página de origen supera el límite de lectura.');}
  let html='',bytes=0;
  if(response.body?.getReader){const reader=response.body.getReader(),decoder=new TextDecoder();for(;;){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>limit){await reader.cancel();throw Error('La página de origen supera el límite de lectura.');}html+=decoder.decode(part.value,{stream:true});}html+=decoder.decode();}
  else{html=await response.text();if(Buffer.byteLength(html)>limit)throw Error('La página de origen supera el límite de lectura.');}
  return{html,url:response.url||url};
}

// Las redes sociales y algunos sitios contestan 403/429/999 a cualquier robot: eso no es un enlace roto.
const SE_NIEGAN_A_ROBOTS = /(linkedin|instagram|facebook|tiktok|twitter|x)\.com|pinterest\./i;

export async function revisarWeb(v) {
  const paginas = new Set([SITIO]);
  try {
    const sm = await fetch(`${SITIO}sitemap.php`, { signal: AbortSignal.timeout(20000) }).then((r) => r.text());
    for (const m of sm.matchAll(/<loc>([^<]+)<\/loc>/g)) paginas.add(m[1].replace(/&amp;/g, "&"));
  } catch { /* sin sitemap: al menos la portada */ }
  for (const f of await fichas()) {
    if (f.url) paginas.add(f.url);
    if (f.demo) paginas.add(f.demo);
  }
  const dondeSale = new Map();
  for (const p of [...paginas].slice(0, 60)) {
    const r = await fetch(p, { headers: { "User-Agent": "Mozilla/5.0 (Flow Console)" }, signal: AbortSignal.timeout(20000) }).catch(() => null);
    if (!r || !r.ok) {
      dondeSale.set(p,[...(dondeSale.get(p)||[]),{sourceUrl:p,kind:'page'}]);
      continue;
    }
    for (const link of extractWebLinks(await r.text(),r.url||p)) {
      const e=link.url;
      if (/\.(css|js|woff2?|png|jpe?g|webp|svg|ico)(\?|$)/i.test(e) || /^mailto:/.test(e)) continue;
      if (!dondeSale.has(e)) dondeSale.set(e, []);
      if(dondeSale.get(e).length<30)dondeSale.get(e).push(link);
    }
  }
  const rotos = [];
  const comprobadas = new Map();
  const lista = [...dondeSale.keys()].slice(0, 250);
  for (let i = 0; i < lista.length; i += 8) {
    const lote = lista.slice(i, i + 8);
    const estados = await Promise.all(lote.map(estadoDe));
    lote.forEach((u, j) => {
      const s = estados[j];
      comprobadas.set(u, s);
      if ((s === 0 || s >= 400) && !(SE_NIEGAN_A_ROBOTS.test(u) && [0, 400, 403, 429, 999].includes(s))) rotos.push({ url: u, estado: s, en: [...dondeSale.get(u)] });
    });
  }
  let nuevos = 0;
  for (const r of rotos) {
    if (poner(v, {
      clave: `web:${r.url}`,
      tipo: "web",
      titulo: `Enlace roto (${r.estado || "no responde"})`,
      texto: `Sale en: ${[...new Set(r.en.map(source=>source.kind==='page'?'(la propia página)':source.sourceUrl))].slice(0,3).join(', ')}`,
      url: r.url,
      webLink:{targetUrl:r.url,status:r.estado,sourcesCheckedAt:new Date().toISOString(),occurrences:r.en,directPage:r.en.some(source=>source.kind==='page')},
    },{actualizar:true})) nuevos += 1;
  }
  // Solo se cierra un aviso cuyo enlace se ha comprobado en esta ronda y
  // responde bien. Si la revisión no llegó a comprobarlo, sigue abierto.
  const sanasAhora = new Set(
    [...comprobadas].filter(([, estado]) => estado >= 200 && estado < 400).map(([url]) => `web:${url}`),
  );
  for (const a of v.avisos) {
    if (a.tipo !== "web" || a.estado !== "nuevo" || !sanasAhora.has(a.clave)) continue;
    a.estado = "hecho";
    a.cerradoPor = "sistema";
    a.cerradoMotivo = "El enlace ya responde";
    a.cerradoEn = new Date().toISOString();
  }
  v.estado.ultimaWeb = new Date().toISOString();
  return { revisados: lista.length, rotos: rotos.length, nuevos };
}

// ───────────────────────── ideas, borradores y robot ─────────────────────────

export async function revisarEstado(v) {
  let vis = { ideas: {}, borradores: [] };
  try {
    vis = JSON.parse(await fs.readFile(path.join(d.dataDirectory, "visibilidad.json"), "utf8"));
  } catch { /* sin visibilidad todavía */ }
  const fechaIdeas = vis.ideas?.fecha || "";
  if (fechaIdeas && fechaIdeas !== v.estado.ultimasIdeas) {
    v.estado.ultimasIdeas = fechaIdeas;
    const n = vis.ideas?.lista?.length || 0;
    const previas = v.avisos.filter((a) => a.tipo === "ideas");
    if (n) {
      // Una sola entrada de ideas que se actualiza en cada ronda. Antes se
      // creaba una por semana y el historial se llenaba de «3 ideas», «6 ideas»…
      const titulo = `${n} ideas nuevas en VISIBILIDAD`;
      const texto = (vis.ideas.lista || []).slice(0, 3).map((i) => `· ${i.titulo}`).join("\n");
      const vigente = previas.find((a) => !a.archived && a.estado !== "descartado") || previas.find((a) => a.estado !== "descartado");
      // Las copias antiguas de la misma lista no se acumulan: quedan archivadas.
      for (const a of previas) {
        if (a === vigente || a.archived || a.estado === "descartado") continue;
        a.archived = true;
        a.archivadoPor = "sistema";
        a.archivadoMotivo = "Sustituido por la lista de ideas más reciente";
      }
      if (vigente) {
        Object.assign(vigente, {
          titulo, texto, ir: "visibilidad",
          estado: "nuevo", archived: false, read: false,
          fecha: new Date().toISOString(), actualizado: new Date().toISOString(),
        });
        delete vigente.cerradoPor;
        delete vigente.cerradoMotivo;
        delete vigente.cerradoEn;
        delete vigente.archivadoPor;
        delete vigente.archivadoMotivo;
      } else {
        poner(v, { clave: `ideas:${fechaIdeas}`, tipo: "ideas", titulo, texto, ir: "visibilidad" });
      }
    } else {
      for (const a of previas) {
        if (a.archived || a.estado === "descartado") continue;
        cerrar(v, a.clave, "La última búsqueda no encontró ideas");
        a.archived = true;
        a.archivadoPor = "sistema";
        a.archivadoMotivo = "La última búsqueda no encontró ideas";
      }
    }
  }
  const dosDias = Date.now() - 2 * 24 * 3600 * 1000;
  const esperando = (vis.borradores || []).filter((b) => b.estado === "borrador" && new Date(b.actualizado || b.creado).getTime() < dosDias);
  if (esperando.length) {
    poner(v, { clave: "borradores", tipo: "borradores", titulo: `${esperando.length} borrador${esperando.length > 1 ? "es" : ""} esperando tu repaso`, texto: esperando.slice(0, 4).map((b) => `· ${b.titulo}`).join("\n"), ir: "visibilidad" }, { actualizar: true });
  } else {
    cerrar(v, "borradores", "Los borradores ya se habían revisado");
  }
  const hoy = new Date();
  const mes = hoy.toISOString().slice(0, 7);
  if (hoy.getUTCDate() >= 3) {
    let manual = [];
    try {
      manual = JSON.parse(await fs.readFile(path.join(d.dataDirectory, "estadisticas-manual.json"), "utf8"));
    } catch { /* sin entradas */ }
    const paso = (Array.isArray(manual) ? manual : manual.entradas || []).some((e) => e.origen === "robot" && String(e.actualizado || e.fecha || "").startsWith(mes));
    if (paso) cerrar(v, `robot:${mes}`, "El robot terminó su ronda");
    else poner(v, { clave: `robot:${mes}`, tipo: "robot", titulo: "El robot de LinkedIn e Instagram no ha pasado este mes", texto: "Se lanza el día 1 a las 10:00 en el Mac. Puedes lanzarlo a mano con doble clic en robot-redes/estadisticas-redes.command.", ir: "stats" });
  }
}

// ───────────────────────── vuelta completa ─────────────────────────

export async function revisarTodo({ web = false } = {}) {
  if(!brainScope.getStore())return brainScope.run(new Map(),()=>revisarTodo({web}));
  if (enMarcha) return enMarcha;
  enMarcha = (async () => {
    const v = await leer();
    const baseline=structuredClone(v);
    const resumen = {};
    resumen.conversaciones = await buscarConversaciones(v).catch((e) => `error: ${e.message}`);
    await revisarEstado(v).catch((e) => { resumen.estado = `error: ${e.message}`; });
    const tocaWeb = web || !v.estado.ultimaWeb || Date.now() - new Date(v.estado.ultimaWeb).getTime() > SEMANA_MS;
    if (tocaWeb) resumen.web = await revisarWeb(v).catch((e) => `error: ${e.message}`);
    v.estado.ultimaVuelta = new Date().toISOString();
    await mutate(latest=>{
      let addedConversations=0;
      const beforeByKey=new Map(baseline.avisos.map(a=>[a.clave,a]));
      for(const proposal of v.avisos){
        if((latest.estado.borrados||[]).includes(proposal.clave))continue;
        const index=latest.avisos.findIndex(a=>a.clave===proposal.clave),before=beforeByKey.get(proposal.clave);
        if(index<0){if(!before&&poner(latest,proposal)&&proposal.tipo==='conversacion')addedConversations++;continue;}
        const current=latest.avisos[index],next={...current};
        for(const [key,value]of Object.entries(proposal)){
          if(['id','respuesta','originalRespuesta','originalRespuestaSource','feedback','read','archived','estado'].includes(key))continue;
          if(JSON.stringify(value)!==JSON.stringify(before?.[key]))next[key]=value;
        }
        if(before&&proposal.estado!==before.estado&&current.estado===before.estado)next.estado=proposal.estado;
        latest.avisos[index]=next;
      }
      for(const [key,value]of Object.entries(v.estado))if(key!=='borrados'){
        if(key==='vistosConversaciones')latest.estado[key]=[...new Set([...(latest.estado[key]||[]),...value])].slice(-3000);
        else if(JSON.stringify(value)!==JSON.stringify(baseline.estado[key]))latest.estado[key]=value;
      }
      if(Number.isInteger(resumen.conversaciones))resumen.conversaciones=addedConversations;
      return resumen;
    });
    return resumen;
  })();
  try {
    return await enMarcha;
  } finally {
    enMarcha = null;
  }
}

// Para que otros módulos (la newsletter) dejen un aviso sin esperar a la vuelta de cada 2 horas.
export async function avisoExterno(aviso) {
  if (!archivo) return false;
  return mutate(v=>poner(v,aviso));
}

// Registrar un bloqueo informa; nunca reanuda trabajos ni concede permisos de salida.
export async function registrarAtasco(incident = {}) {
  if (!archivo) throw new Error('La bandeja de atascos aún no está disponible.');
  const operation = texto(incident.operation || 'proceso', 120);
  const resourceId = texto(incident.resourceId, 200);
  const code = texto(incident.code || 'PROCESS_BLOCKED', 100);
  const key = texto(incident.key, 256) || crypto.createHash('sha256').update(JSON.stringify({operation, resourceId, code})).digest('hex');
  const clave = 'atasco:' + key;
  return mutate(v => {
    if ((v.estado.borrados || []).includes(clave)) return {stored:false, suppressed:true};
    const now = new Date().toISOString();
    let aviso = v.avisos.find(a => a.clave === clave);
    const first = !aviso;
    if (first) {
      aviso = {id:crypto.randomUUID(), clave, tipo:'atasco', folder:'stalled', estado:'nuevo', fecha:now, firstSeenAt:now, attempts:0};
      v.avisos.unshift(aviso);
    }
    aviso.operation = operation; aviso.resourceId = resourceId; aviso.code = code;
    aviso.lastSeenAt = now; aviso.actualizado = now;
    aviso.attempts += incident.observation===true ? 0 : Math.max(1, Math.min(1000, Number.isInteger(incident.attempts) ? incident.attempts : 1));
    if(!first&&incident.observation!==true)Object.assign(aviso,{estado:'nuevo',archived:false,read:false});
    aviso.source = texto(incident.source || 'Flow', 80);
    aviso.reason = texto(incident.reason || 'El proceso está bloqueado.', 3000);
    aviso.actionRequired = texto(incident.actionRequired || 'Revisa la causa. Resolver el aviso no ejecuta ni autoriza la acción.', 2000);
    if(operation==='publication.publish'&&incident.publication)aviso.publication=publicationNoticeContext(incident.publication);
    aviso.titulo = `Bloqueado · ${operation}`;
    aviso.texto = [`Proceso: ${operation}${resourceId ? ' · ' + resourceId : ''}`, `Desde: ${aviso.firstSeenAt}`, `Motivo: ${aviso.reason}`, `Intentos observados: ${aviso.attempts}`, `Qué falta: ${aviso.actionRequired}`].join('\n');
    if (incident.evidence && JSON.stringify(incident.evidence).length <= 500000) aviso.evidence = incident.evidence;
    // Los informes de pruebas no tienen ninguna acción de autorización.
    aviso.informationalOnly = true;
    return {stored:true, created:first, id:aviso.id, attempts:aviso.attempts};
  });
}

export function montarAvisosFlow(app, dependencias) {
  d = dependencias;
  archivo = path.join(d.dataDirectory, "avisos-flow.json");
  const { requireAuth } = d;

  app.get("/api/avisos-flow", requireAuth, async (_, res) => {
    const v = await leer();
    res.json({ avisos: await noticeViews(v.avisos), ultimaVuelta: v.estado.ultimaVuelta || "", ultimaWeb: v.estado.ultimaWeb || "", reddit: Boolean(process.env.REDDIT_CLIENT_ID) });
  });

  app.delete("/api/avisos-flow/:id", requireAuth, async (req, res) => {
    try {
      await mutate(v=>{
        const aviso=v.avisos.find(a=>a.id===req.params.id);if(!aviso)throw Object.assign(new Error('Aviso no encontrado'),{status:404});
        if(aviso.tipo==='conversacion'){
          const identity=conversationIdentity(aviso);
          if(identity)v.estado.borrados=[...new Set([...(v.estado.borrados||[]),`conversacion-hilo:${identity}`])];
        }
        if(aviso.clave)v.estado.borrados=[...new Set([...(v.estado.borrados||[]),aviso.clave])];v.avisos=v.avisos.filter(a=>a.id!==req.params.id);return true;
      });
      res.json({ ok: true });
    } catch (error) { res.status(error.status||500).json({ error: error.message }); }
  });

  app.patch("/api/avisos-flow/:id", requireAuth, async (req, res) => {
    try{
      const body=req.body||{},saved=await mutate(v=>{
        const a=v.avisos.find(x=>x.id===req.params.id);if(!a)throw Object.assign(new Error('Aviso no encontrado'),{status:404});
        let correction=null;
        if(Object.hasOwn(body,'respuesta')){
          if(typeof body.respuesta!=='string'||body.respuesta.length>50000)throw Object.assign(new Error('La respuesta debe ser texto de hasta 50.000 caracteres.'),{status:400});
          if(body.baseRespuestaHash!==noticeTextHash(a.respuesta||''))throw Object.assign(new Error('La respuesta cambió. Recupera la versión actual antes de sustituirla.'),{status:409,aviso:view(a)});
          if(typeof a.originalRespuesta!=='string'){a.originalRespuesta=a.respuesta||'';a.originalRespuestaSource='previous_saved';}
          if(body.respuesta!==a.respuesta){delete a.feedback;delete a.feedbackRespuestaHash;}
          a.respuesta=body.respuesta;a.respuestaActualizada=new Date().toISOString();
          if(a.originalRespuesta.trim()&&a.respuesta.trim()&&a.originalRespuesta.trim()!==a.respuesta.trim())correction={antes:a.originalRespuesta,despues:a.respuesta,donde:'Aviso Flow · '+a.tipo,context:{noticeId:a.id,conversationUrl:a.url||null,origen:'editor-aviso-flow'}};
        }
        if(['nuevo','hecho','descartado'].includes(body.estado)){
          a.estado=body.estado;a.estadoPor='usuario';a.estadoEn=new Date().toISOString();
          delete a.cerradoPor;delete a.cerradoMotivo;delete a.cerradoEn;
          if(body.estado==='descartado')a.descartadoEn=new Date().toISOString();
          else delete a.descartadoEn;
        }
        for(const key of ['archived','read'])if(typeof body[key]==='boolean')a[key]=body[key];
        return {...view(a),correction};
      });
      const correction=saved.correction;delete saved.correction;
      if(correction){
        try {saved.feedback=d.registrarCorreccion?await d.registrarCorreccion(correction):{ok:false,stored:false,status:'failed',correctionId:null,lessons:[],lessonCount:0,retryable:true,message:'El texto está guardado; el servicio de correcciones no está disponible.'};}
        catch(error){saved.feedback=error.receipt||error.response||{ok:false,stored:false,status:'failed',correctionId:null,lessons:[],lessonCount:0,retryable:true,error:error.message,message:'El texto está guardado, pero Cerebro no pudo registrar su corrección.'};}
        await mutate(v=>{const a=v.avisos.find(x=>x.id===saved.id);if(a&&noticeTextHash(a.respuesta)===saved.respuestaHash){a.feedback=saved.feedback;a.feedbackRespuestaHash=saved.respuestaHash;}return true;}).catch(error=>{saved.feedbackPersistenceError=error.message;});
      }
      const current=(await leer()).avisos.find(a=>a.id===saved.id);
      if(!current)return res.json({id:saved.id,deleted:true});
      const response=(await noticeViews([current]))[0];
      if(saved.feedback&&response.respuestaHash===saved.respuestaHash){response.feedback=saved.feedback;if(saved.feedbackPersistenceError)response.feedbackPersistenceError=saved.feedbackPersistenceError;}
      res.json(response);
    }catch(error){res.status(error.status||500).json({error:error.message,...(error.aviso?{aviso:error.aviso}:{})});}
  });

  app.post('/api/avisos-flow/:id/localizar-enlace',requireAuth,async(req,res)=>{
    try{
      const notice=(await leer()).avisos.find(a=>a.id===req.params.id);
      if(!notice)throw Object.assign(Error('Aviso no encontrado'),{status:404});
      const context=webNoticePresentation(notice);
      if(!context?.targetUrl||!context.sources.length)throw Object.assign(Error('Este aviso no conserva una página donde localizar el enlace.'),{status:400});
      const sources=[...new Set(context.sources.map(source=>source.sourceUrl))].slice(0,3);
      const observations=await Promise.all(sources.map(async sourceUrl=>{
        try{
          const page=await readOriginPage(sourceUrl),links=extractWebLinks(page.html,page.url),matches=links.filter(link=>link.url===context.targetUrl);
          return{ok:true,rows:matches.length?matches:[{sourceUrl:page.url,sourceTitle:links[0]?.sourceTitle||'',found:false}]};
        }catch(error){return{ok:false,rows:context.sources.filter(source=>source.sourceUrl===sourceUrl).map(source=>({...source,found:null,error:error.message}))};}
      }));
      if(!observations.some(value=>value.ok))throw Object.assign(Error(observations[0]?.rows[0]?.error||'No se pudo leer la página de origen.'),{status:502});
      const occurrences=[...observations.flatMap(value=>value.rows),...context.sources.filter(source=>!sources.includes(source.sourceUrl))].slice(0,30);
      const saved=await mutate(v=>{
        const current=v.avisos.find(a=>a.id===notice.id);
        if(!current)throw Object.assign(Error('El aviso se borró durante la consulta.'),{status:404});
        if(current.tipo!=='web'||current.url!==notice.url)throw Object.assign(Error('El enlace del aviso cambió durante la consulta.'),{status:409});
        current.webLink={...current.webLink,targetUrl:context.targetUrl,occurrences,directPage:context.directPage,sourcesCheckedAt:new Date().toISOString()};
        return current;
      });
      res.json({aviso:(await noticeViews([saved]))[0],found:occurrences.filter(source=>source.found===true).length,sourceCount:sources.length});
    }catch(error){res.status(error.status||500).json({error:error.message});}
  });

  app.post("/api/avisos-flow/revisar", requireAuth, async (req, res) => {
    try {
      res.json(await revisarTodo({ web: Boolean(req.body?.web) }));
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  if (!isExecutor() && !process.env.FLOW_SIN_TEMPORIZADORES) {
    setTimeout(() => revisarTodo().catch(() => {}), 4 * 60 * 1000).unref?.();
    setInterval(() => revisarTodo().catch(() => {}), CADA_MS).unref?.();
  }
}

export const _interno = { leer, guardar, enlacesDe, poner };
