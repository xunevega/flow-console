import { lazy, Suspense, useEffect, useRef, useState } from "react";
const MaquetadorNewsletter = lazy(() => import("./MaquetadorNewsletter.jsx"));
import Visibilidad from "./Visibilidad.jsx";

// Newsletter (newsletter.mjs, con Brevo): suscriptores, números escritos con tu voz, prueba y envío.

const fecha = (iso) => (iso ? new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" }) : "");
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)} %` : "—");

function EditorNewsletter({ asunto, cuerpo, cambiarAsunto, cambiarCuerpo, bloques, cambiarBloques, preencabezado, cambiarPreencabezado, api }) {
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
  return <section className="newsletter-composer" aria-label="Editor de newsletter">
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
  </section>;
}

function Numero({ n, api, recargar, avisar }) {
  const [abierto, setAbierto] = useState(n.estado !== "enviado");
  const [asunto, setAsunto] = useState(n.asunto);
  const [cuerpo, setCuerpo] = useState(n.cuerpo);
  const [bloques,setBloques] = useState(n.bloques || null);
  const [preencabezado,setPreencabezado] = useState(n.preencabezado || "");
  const [ocupado, setOcupado] = useState("");
  const [seguro, setSeguro] = useState(false);
  const cambiado = preencabezado !== (n.preencabezado || "") || asunto !== n.asunto || cuerpo !== n.cuerpo || JSON.stringify(bloques) !== JSON.stringify(n.bloques || null);
  const guardarSiHace = async () => {
    if (cambiado) await api(`/newsletter/numeros/${n.id}`, { method: "PATCH", body: JSON.stringify({ asunto, cuerpo, bloques, preencabezado }) });
  };
  const hacer = async (que, fn, ok) => {
    setOcupado(que);
    try {
      await guardarSiHace();
      await fn();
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
      <header onClick={() => setAbierto(!abierto)}>
        <div>
          <b>{n.asunto || "(sin asunto)"}</b>
          <small>{n.estado === "enviado" ? `Enviado ${fecha(n.enviado)}` : `Borrador · ${fecha(n.actualizado)}${n.prueba ? " · prueba enviada" : ""}`}</small>
        </div>
        <span>{abierto ? "▾" : "▸"}</span>
      </header>
      {abierto && n.estado !== "enviado" && (
        <div className="vis-editor">
          <EditorNewsletter asunto={asunto} cuerpo={cuerpo} cambiarAsunto={setAsunto} cambiarCuerpo={setCuerpo} bloques={bloques} cambiarBloques={setBloques} preencabezado={preencabezado} cambiarPreencabezado={setPreencabezado} api={api} />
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
      {abierto && n.estado === "enviado" && (
        <div className="vis-publicado">
          <pre style={{ whiteSpace: "pre-wrap", margin: 0, font: "inherit", fontSize: 13 }}>{n.cuerpo}</pre>
          {n.lecciones?.length > 0 && <p className="est-pie">Aprendido de tus cambios: {n.lecciones.join(" · ")}</p>}
        </div>
      )}
    </article>
  );
}

export default function Newsletter({ api,initialBrief="" }) {
  const [datos, setDatos] = useState(null);
  const [notas, setNotas] = useState(initialBrief);
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState({ texto: "", error: false });
  const [vez, setVez] = useState(0);
  const avisar = (texto, error = false) => setMensaje({ texto, error });
  const recargar = async () => setVez((v) => v + 1);

  useEffect(() => {
    let vivo = true;
    api("/newsletter").then((r) => vivo && setDatos(r)).catch((e) => vivo && setMensaje({ texto: e.message, error: true }));
    return () => {
      vivo = false;
    };
  }, [api, vez]);

  const escribir = async () => {
    setOcupado(true);
    avisar("Escribiendo el número… (tarda un minuto)");
    try {
      await api("/newsletter/numeros", { method: "POST", body: JSON.stringify({ notas }) });
      setNotas("");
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
      {mensaje.texto && <div className={`publication-feedback ${mensaje.error ? "error" : "success"}`}>{mensaje.texto}</div>}
      {datos && !datos.conectado && (
        <p className="est-vacio">Falta conectar Brevo: crea la cuenta en brevo.com y pega su clave (empieza por xkeysib-) con poner-clave.command.</p>
      )}
      {datos && (
        <>
          <button type="button" className="button" disabled={ocupado} onClick={async()=>{setOcupado(true);try{await api("/newsletter/borrador",{method:"POST"});await recargar();avisar("Borrador en blanco listo para maquetar.");}catch(e){avisar(e.message,true);}finally{setOcupado(false);}}}>Nuevo correo en blanco</button>
          <div className="vis-tema">
            <input placeholder="Algo que quieras contar en este número (opcional)" value={notas} onChange={(e) => setNotas(e.target.value)} />
            <button type="button" className="button" disabled={ocupado} onClick={escribir}>{ocupado ? "Escribiendo…" : "Escribir un número"}</button>
          </div>
          <p className="est-pie">Flow prepara el borrador con tus artículos recientes, las notas que escribas aquí y tu estilo de Mi voz. Lo revisas, te mandas una prueba y lo envías.</p>
          <div className="vis-borradores">
            {(datos.numeros || []).map((n) => <Numero key={`${n.id}-${n.actualizado}-${n.estado}`} n={n} api={api} recargar={recargar} avisar={avisar} />)}
          </div>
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
