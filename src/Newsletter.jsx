import { lazy, Suspense, useEffect, useRef, useState } from "react";
const MaquetadorNewsletter = lazy(() => import("./MaquetadorNewsletter.jsx"));
import Visibilidad from "./Visibilidad.jsx";
import useUnsavedChanges from "./useUnsavedChanges.js";
import "./workspace-usability.css";

// Newsletter (newsletter.mjs, con Brevo): suscriptores, números escritos con tu voz, prueba y envío.

const fecha = (iso) => (iso ? new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" }) : "");
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)} %` : "—");

function EditorNewsletter({ asunto, cuerpo, cambiarAsunto, cambiarCuerpo, bloques, cambiarBloques, preencabezado, cambiarPreencabezado, api, disabled = false }) {
  const editor = useRef(null);
  const [html, setHtml] = useState("");
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  const [movil, setMovil] = useState(false);
  const [vista, setVista] = useState("ambas");
  useEffect(() => {
    let vivo = true;
    const timer = setTimeout(async () => {
      setCargando(true);
      setError("");
      try {
        const r = await api("/newsletter/vista-previa", { method: "POST", body: JSON.stringify({ cuerpo, bloques, preencabezado }) });
        if (vivo) setHtml(r.html);
      } catch (e) { if (vivo) { setError(e.message); setHtml(""); } }
      finally { if (vivo) setCargando(false); }
    }, 500);
    return () => { vivo = false; clearTimeout(timer); };
  }, [api, cuerpo, bloques, preencabezado]);
  function formato(antes, despues = "", ejemplo = "texto") {
    const el = editor.current;
    if (!el) return;
    const inicio = el.selectionStart;
    const fin = el.selectionEnd;
    const seleccionado = cuerpo.slice(inicio, fin) || ejemplo;
    const nuevo = cuerpo.slice(0, inicio) + antes + seleccionado + despues + cuerpo.slice(fin);
    if (nuevo.length > 20000) return;
    cambiarCuerpo(nuevo);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(inicio + antes.length, inicio + antes.length + seleccionado.length); });
  }
  const contenidoVisible = Array.isArray(bloques) ? bloques.map(b=>[b.titulo,b.texto,b.derecha,b.pie].filter(Boolean).join(" ")).join(" ") : cuerpo;
  const palabras = contenidoVisible.trim() ? contenidoVisible.trim().split(/\s+/).length : 0;
  return <section className="newsletter-composer" aria-label="Editor de newsletter" aria-busy={disabled}><fieldset disabled={disabled} style={{border:0,padding:0,margin:0,minWidth:0}}>
    <label className="newsletter-subject">Asunto del correo <small>{asunto.length}/120</small><input aria-label="Asunto del correo" value={asunto} onChange={e=>cambiarAsunto(e.target.value)} maxLength={120} placeholder="Lo que verá el lector en su bandeja de entrada" /></label>
    <label>Texto de vista previa en la bandeja de entrada<input value={preencabezado} maxLength={180} onChange={e=>cambiarPreencabezado(e.target.value)} placeholder="Un adelanto breve del correo"/></label>
    <div className="newsletter-editor-top"><strong>Contenido del correo</strong><div className="newsletter-view-switch" aria-label="Vista del editor">{[['editar','Escribir'],['ambas','Dividir'],['preview','Vista previa']].map(([id,label])=><button type="button" key={id} aria-pressed={vista===id} onClick={()=>setVista(id)}>{label}</button>)}</div></div>
    <div className={`newsletter-edit-layout view-${vista}`}>
      <div className="newsletter-write" hidden={vista==='preview'}>
        {Array.isArray(bloques) ? <Suspense fallback={<p>Cargando maquetador…</p>}><MaquetadorNewsletter bloques={bloques} cambiar={cambiarBloques} api={api}/></Suspense> : <><button type="button" className="button" onClick={()=>cambiarBloques((cuerpo.match(/[\s\S]{1,6000}/g)||[""]).map(texto=>({id:crypto.randomUUID(),tipo:"texto",texto,titulo:"",url:"",alt:"",pie:"",derecha:"",color:"#315e4d",alineacion:"left"})))}>Maquetar por bloques conservando el texto</button>
        <div className="newsletter-toolbar" role="toolbar" aria-label="Formato del correo">
          <button type="button" title="Negrita" onClick={()=>formato('**','**')}>Negrita</button>
          <button type="button" title="Cursiva" onClick={()=>formato('*','*')}>Cursiva</button>
          <button type="button" onClick={()=>formato('\n\n## ','\n\n','Título del apartado')}>Título</button>
          <button type="button" onClick={()=>formato('\n\n- ','\n\n','Primer elemento\n- Segundo elemento')}>Lista</button>
          <button type="button" onClick={()=>formato('\n\n1. ','\n\n','Primer paso\n2. Segundo paso')}>Pasos</button>
          <button type="button" onClick={()=>formato('[','](https://)','Texto del enlace')}>Enlace</button>
          <button type="button" onClick={()=>formato('\n\n---\n\n','','')}>Separador</button>
        </div>
        <textarea ref={editor} aria-label="Contenido de la newsletter" value={cuerpo} onChange={e=>cambiarCuerpo(e.target.value)} maxLength={20000} rows={22} placeholder="Empieza tu carta aquí…" /></>}

        <footer><span>{palabras} palabras · {contenidoVisible.length.toLocaleString('es-ES')} caracteres</span><span>{Array.isArray(bloques)?"Maquetación por bloques · vista previa del envío":"Formato Markdown · vista previa del envío"}</span></footer>
      </div>
      <div className="newsletter-preview" hidden={vista==='editar'}>
        <div className="newsletter-preview-top"><span>{cargando?'Actualizando…':'Vista previa del correo'}</span><button type="button" onClick={()=>setMovil(v=>!v)}>{movil?'Ver escritorio':'Ver móvil'}</button></div>
        <div className="newsletter-envelope"><small>ASUNTO</small><strong>{asunto || 'Sin asunto'}</strong></div>
        {error ? <p role="alert" className="vis-error">{error}</p> : <iframe title="Vista previa de la newsletter" sandbox="" srcDoc={html} className={movil?'mobile':''} />}
        <small>La plantilla es la del envío. Cada aplicación de correo puede mostrar pequeñas diferencias.</small>
      </div>
    </div>
  </fieldset></section>;
}

function readNumberDraft(id) { try { return JSON.parse(localStorage.getItem('flow-newsletter-draft:'+id)||'null'); } catch { return null; } }
function clearNumberDraft(id,snapshot) { try { const key='flow-newsletter-draft:'+id;const current=localStorage.getItem(key);if(!current||current===JSON.stringify(snapshot))localStorage.removeItem(key); } catch { /* No borrar otro borrador si el almacenamiento no se puede leer. */ } }
function Enviado({ n, api }) {
  const [html,setHtml]=useState(''),[error,setError]=useState('');
  useEffect(()=>{let active=true;api('/newsletter/vista-previa',{method:'POST',body:JSON.stringify({cuerpo:n.cuerpo,bloques:n.bloques,preencabezado:n.preencabezado})}).then(r=>{if(active)setHtml(r.html);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[api,n.cuerpo,n.bloques,n.preencabezado]);
  return <section className="vis-publicado"><p>Enviado el {fecha(n.enviado)} · solo lectura</p>{error?<p role="alert">{error}</p>:html?<iframe title={'Newsletter enviada: '+n.asunto} sandbox="" srcDoc={html} className="newsletter-sent-preview"/>:<p role="status">Cargando el correo enviado…</p>}{n.lecciones?.length>0&&<p className="est-pie">Aprendido de tus cambios: {n.lecciones.join(' · ')}</p>}</section>;
}
function Numero({ n, api, recargar, avisar, onDirty, onBusy }) {
  const [recovered] = useState(()=>n.estado==='enviado'?null:readNumberDraft(n.id));
  const [asunto, setAsunto] = useState(recovered?.asunto ?? n.asunto);
  const [cuerpo, setCuerpo] = useState(recovered?.cuerpo ?? n.cuerpo);
  const [bloques,setBloques] = useState(recovered?.bloques ?? n.bloques ?? null);
  const [preencabezado,setPreencabezado] = useState(recovered?.preencabezado ?? n.preencabezado ?? "");
  const [ocupado, setOcupado] = useState("");
  const [seguro, setSeguro] = useState(false);
  const cambiado = preencabezado !== (n.preencabezado || "") || asunto !== n.asunto || cuerpo !== n.cuerpo || JSON.stringify(bloques) !== JSON.stringify(n.bloques || null);
  useUnsavedChanges(cambiado && n.estado!=='enviado','la newsletter abierta');
  useEffect(()=>{onDirty(cambiado && n.estado!=='enviado');return()=>onDirty(false);},[cambiado,n.estado,onDirty]);
  useEffect(()=>{onBusy(Boolean(ocupado));return()=>onBusy(false);},[ocupado,onBusy]);
  useEffect(()=>{if(n.estado==='enviado')return;try{if(cambiado)localStorage.setItem('flow-newsletter-draft:'+n.id,JSON.stringify({asunto,cuerpo,bloques,preencabezado}));else localStorage.removeItem('flow-newsletter-draft:'+n.id);}catch{ /* El guardado del servidor sigue disponible. */ }},[cambiado,n.id,n.estado,asunto,cuerpo,bloques,preencabezado]);
  const guardarSiHace = async () => {
    if (cambiado) { const saved=await api(`/newsletter/numeros/${n.id}`, { method: "PATCH", body: JSON.stringify({ asunto, cuerpo, bloques, preencabezado }) });setAsunto(saved.asunto);setCuerpo(saved.cuerpo);setBloques(saved.bloques||null);setPreencabezado(saved.preencabezado||''); }
  };
  const hacer = async (que, fn, ok) => {
    setOcupado(que);
    try {
      if (que !== "borrar") await guardarSiHace();
      await fn();
      clearNumberDraft(n.id,{asunto,cuerpo,bloques,preencabezado});
      await recargar();
      avisar(ok);
    } catch (e) {
      avisar(e.message, true);
    } finally {
      setOcupado("");
      setSeguro(false);
    }
  };
  return (
    <article className={`vis-borrador ${n.estado === "enviado" ? "publicado" : ""}`}>
      <header><div><h4>{n.asunto || "Sin asunto"}</h4><small>{n.estado === "enviado" ? `Enviado ${fecha(n.enviado)}` : `Borrador · ${fecha(n.actualizado)}${n.prueba ? " · prueba enviada" : ""}`}</small></div><span role="status">{n.estado === "enviado" ? "Solo lectura" : ocupado ? "Procesando…" : cambiado ? "Cambios sin guardar" : "Guardado"}</span></header>
      {n.estado !== "enviado" && (
        <div className="vis-editor">
          {recovered && <p role="status">Se ha recuperado el borrador que tenías en este navegador.</p>}
          <EditorNewsletter asunto={asunto} cuerpo={cuerpo} cambiarAsunto={setAsunto} cambiarCuerpo={setCuerpo} bloques={bloques} cambiarBloques={setBloques} preencabezado={preencabezado} cambiarPreencabezado={setPreencabezado} api={api} disabled={Boolean(ocupado)} />
          <div className="vis-acciones">
            <button type="button" className="button ghost" disabled={Boolean(ocupado)} onClick={() => hacer("prueba", () => api(`/newsletter/numeros/${n.id}/prueba`, { method: "POST" }), "Prueba enviada a tu correo.")}>
              {ocupado === "prueba" ? "Enviando…" : "Mandarme una prueba"}
            </button>
            {!seguro ? (
              <button type="button" className="button" disabled={Boolean(ocupado)} onClick={() => setSeguro(true)}>Enviar a los suscriptores</button>
            ) : (
              <>
                <button type="button" className="button" disabled={Boolean(ocupado)} onClick={() => hacer("enviar", () => api(`/newsletter/numeros/${n.id}/enviar`, { method: "POST" }), "Newsletter enviada.")}>
                  {ocupado === "enviar" ? "Enviando…" : "Sí, enviar ahora"}
                </button>
                <button type="button" className="button ghost" onClick={() => setSeguro(false)}>Cancelar</button>
              </>
            )}
            <button type="button" className="button ghost" disabled={!cambiado || Boolean(ocupado)} onClick={() => hacer("guardar", async () => {}, "Guardado.")}>Guardar</button>
            <button type="button" className="button ghost" disabled={Boolean(ocupado)} onClick={() => { if (window.confirm("¿Borrar definitivamente este borrador de newsletter?")) hacer("borrar", () => api(`/newsletter/numeros/${n.id}`, { method: "DELETE" }), "Borrador borrado."); }}>Borrar borrador</button>
          </div>
        </div>
      )}
      {n.estado === "enviado" && <Enviado n={n} api={api} />}

    </article>
  );
}

export default function Newsletter({ api,initialBrief="",initialOpportunityId="" }) {
  const [datos, setDatos] = useState(null);
  const [notas, setNotas] = useState(initialBrief);
  const [opportunityId,setOpportunityId]=useState(initialOpportunityId);
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState({ texto: "", error: false });
    const [selectedId,setSelectedId]=useState('');
  const [query,setQuery]=useState('');
  const [stateFilter,setStateFilter]=useState('borrador');
  const [editorDirty,setEditorDirty]=useState(false);
  const [editorBusy,setEditorBusy]=useState(false);
  function leaveEditor(){if(editorBusy)return false;if(editorDirty&&!window.confirm('Hay cambios sin guardar en la newsletter. ¿Cambiar de correo? El borrador se conserva en este navegador.'))return false;return true;}
  function selectNumber(id){if(id===selectedId||!leaveEditor())return;setSelectedId(id);}

  const avisar = (texto, error = false) => setMensaje({ texto, error });
  const recargar = async () => { const r=await api('/newsletter');setDatos(r);return r; };

  useEffect(() => {
    let vivo = true;
    api("/newsletter").then((r) => vivo && setDatos(r)).catch((e) => vivo && setMensaje({ texto: e.message, error: true }));
    return () => {
      vivo = false;
    };
  }, [api]);

  const escribir = async () => {
    if(!leaveEditor())return;
    setOcupado(true);
    avisar("Escribiendo el número… (tarda un minuto)");
    try {
      const number=await api("/newsletter/numeros", { method: "POST", body: JSON.stringify({ notas, opportunityId }) });
      setStateFilter('borrador');setQuery('');setSelectedId(number.id||'');
      setNotas(""); setOpportunityId("");
      await recargar();
      avisar("Borrador listo: repásalo abajo.");
    } catch (e) {
      avisar(e.message, true);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <section className="panel est-panel">
      <div className="est-panel-cab">
        <h3>Newsletter · redacción y maquetación</h3>
        {datos?.conectado && <small>{datos.suscriptores ?? "—"} suscriptores{datos.pendientes ? ` · ${datos.pendientes} sin confirmar` : ""} · envía {datos.remitente}</small>}
      </div>
      <details className="vis-text-generator"><summary>Planificar próximas ediciones y especiales</summary><Visibilidad api={api} modo="editorial" /></details>
      {mensaje.texto && <div role={mensaje.error ? "alert" : "status"} className={`publication-feedback ${mensaje.error ? "error" : "success"}`}>{mensaje.texto}</div>}
      {datos && !datos.conectado && (
        <p className="est-vacio">Falta conectar Brevo: crea la cuenta en brevo.com y pega su clave (empieza por xkeysib-) con poner-clave.command.</p>
      )}
      {datos && (
        <>
          <button type="button" className="button" disabled={ocupado||editorBusy} onClick={async()=>{if(!leaveEditor())return;setOcupado(true);try{const number=await api("/newsletter/borrador",{method:"POST"});await recargar();setStateFilter('borrador');setQuery('');setSelectedId(number.id);avisar("Borrador en blanco listo para maquetar.");}catch(e){avisar(e.message,true);}finally{setOcupado(false);}}}>Nuevo correo en blanco</button>
          <div className="vis-tema">
            <input aria-label="Ideas para el próximo número" placeholder="Algo que quieras contar en este número (opcional)" value={notas} onChange={(e) => setNotas(e.target.value)} />
            <button type="button" className="button" disabled={ocupado||editorBusy} onClick={escribir}>{ocupado ? "Escribiendo…" : "Escribir un número"}</button>
          </div>
          <p className="est-pie">Flow prepara el borrador con tus artículos recientes, las notas que escribas aquí y tu estilo de Mi voz. Lo revisas, te mandas una prueba y lo envías.</p>
          <section className="newsletter-library" aria-label="Correos guardados"><div className="workspace-find"><label>Buscar correo<input type="search" disabled={editorBusy} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Asunto o contenido…"/></label><label>Estado<select disabled={editorBusy} value={stateFilter} onChange={e=>{const next=e.target.value;const current=datos.numeros?.find(n=>n.id===selectedId);if(current&&next!=='todos'&&current.estado!==next){if(!leaveEditor())return;setSelectedId('');}setStateFilter(next);}}><option value="borrador">Borradores</option><option value="enviado">Enviados</option><option value="todos">Todos</option></select></label></div>
            <div className="newsletter-library-list">{(datos.numeros||[]).filter(n=>(stateFilter==='todos'||n.estado===stateFilter)&&(n.asunto+' '+n.cuerpo).toLocaleLowerCase().includes(query.toLocaleLowerCase())).map(n=><button type="button" key={n.id} disabled={editorBusy||ocupado} aria-pressed={selectedId===n.id} className="newsletter-library-item" onClick={()=>selectNumber(n.id)}><strong>{n.asunto||'Sin asunto'}</strong><span>{n.estado==='enviado'?'Enviado':'Borrador'} · {fecha(n.enviado||n.actualizado)}{n.prueba?' · Prueba enviada':''}</span></button>)}</div>
            {!(datos.numeros||[]).some(n=>(stateFilter==='todos'||n.estado===stateFilter)&&(n.asunto+' '+n.cuerpo).toLocaleLowerCase().includes(query.toLocaleLowerCase()))&&<p>No hay correos para esta búsqueda.</p>}
          </section>
          <div className="vis-borradores">{(datos.numeros||[]).find(n=>n.id===selectedId)?<Numero key={selectedId} n={datos.numeros.find(n=>n.id===selectedId)} api={api} recargar={recargar} avisar={avisar} onDirty={setEditorDirty} onBusy={setEditorBusy}/>:<p className="est-vacio">Elige un correo de la lista para editarlo o consultar el envío.</p>}</div>
          {datos.envios?.length > 0 && (
            <table className="est-tabla">
              <thead><tr><th>Envío</th><th>Entregados</th><th>Abiertos</th><th>Clics</th><th>Bajas</th></tr></thead>
              <tbody>
                {datos.envios.map((e, i) => (
                  <tr key={i}><td>{e.asunto}<br /><small>{fecha(e.fecha)}</small></td><td>{e.entregados}</td><td>{e.abiertos} ({pct(e.abiertos, e.entregados)})</td><td>{e.clics}</td><td>{e.bajas}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}
