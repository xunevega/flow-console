import BrainSettings from "./BrainSettings.jsx";
import { useEffect, useRef, useState } from "react";
import useUnsavedChanges from "./useUnsavedChanges.js";
import "./mi-voz.css";

// Preferencias editoriales independientes.

const fecha = (iso) => (iso && Number.isFinite(Date.parse(iso)) ? new Date(iso).toLocaleString("es-ES", { timeZone: "Europe/Madrid", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "Sin fecha disponible");
const estados = { processing: "Procesando", learned: "Lecciones extraídas", no_lessons: "Sin lecciones nuevas", failed: "No se pudo analizar", unchanged: "Sin cambios de texto", recovered: "Edición histórica recuperada" };
function contexto(correction) {
  const c = correction.context;
  const fields = c && typeof c === "object" ? [c.channel || c.canal, c.title || c.titulo] : [c];
  return [...new Set([correction.where, ...fields].filter(value => typeof value === "string" && value.trim()))].join(" · ") || "Origen no indicado";
}
function Leccion({ value, onToggle, onDelete, busy }) {
  const active = value.activa !== false;
  return <article className={`mv-lesson ${active ? "" : "mv-inactive"}`}>
    <div><p>{value.texto}</p><small>{active ? "Activa para las consultas de Cerebro" : "Descartada · se conserva en el registro"} · {fecha(value.fecha)}{value.donde || value.where ? ` · ${value.donde || value.where}` : ""}</small></div>
    <div className="mv-lesson-actions"><button type="button" className="button ghost" disabled={busy} onClick={() => onToggle(value, !active)}>{active ? "Descartar lección" : "Reactivar lección"}</button><button type="button" className="button ghost mv-delete" disabled={busy} onClick={() => onDelete(value)}>Eliminar lección</button></div>
  </article>;
}
function Correccion({ value, lessons, onToggle, onDelete, onRetry, receipt, busy }) {
  const recovered = value.status === "recovered";
  const evidence = recovered && value.recoveryEvidence && typeof value.recoveryEvidence === "object" ? value.recoveryEvidence : null;
  const ids = [...new Set(Array.isArray(value.lessonIds) ? value.lessonIds : [])];
  const linked = ids.map(id => lessons.find(lesson => lesson.id === id)).filter(Boolean);
  const missing = ids.filter(id => !lessons.some(lesson => lesson.id === id));
  const snapshots = (Array.isArray(value.lessons) ? value.lessons : []).filter(lesson => missing.includes(lesson.id));
  return <details className="mv-correction">
    <summary><span><strong>{contexto(value)}</strong><small>{recovered ? `Edición observada: ${fecha(value.sourceEditedAt)}` : fecha(value.createdAt || value.updatedAt)}</small></span><span className={`mv-state mv-state-${value.status || "unknown"}`}>{estados[value.status] || "Estado no disponible"}</span></summary>
    <div className="mv-correction-body">
      {recovered && <section className="mv-receipt" aria-label="Procedencia de la edición recuperada"><p>Entrada observada en esta sesión; identidad del autor no firmada.</p><dl><div><dt>Edición original observada</dt><dd>{fecha(value.sourceEditedAt)}</dd></div><div><dt>Recuperada en Mi voz</dt><dd>{fecha(value.importedAt)}</dd></div></dl><p>«Antes» conserva la versión visible anterior; no se atribuye al texto generado por Cerebro. Este registro no acredita un análisis ni aprendizaje en la fecha original.</p></section>}
      {evidence && <details className="mv-receipt"><summary>Ver trazas de recuperación</summary><p className="mv-explanation">Segmento de la sesión: {typeof evidence.sourceSegment === "string" ? evidence.sourceSegment : "No indicado"}. {Array.isArray(evidence.events) ? `${evidence.events.length} eventos conservados.` : "Número de eventos no indicado."}</p>{typeof evidence.sourceFile === "string" && <p className="mv-explanation">Archivo de procedencia: {evidence.sourceFile}</p>}{typeof evidence.beforeEventId === "string" && <p className="mv-explanation">Evento de la versión anterior: {evidence.beforeEventId}</p>}{typeof evidence.afterEventId === "string" && <p className="mv-explanation">Evento de la versión posterior: {evidence.afterEventId}</p>}{typeof evidence.sourceFileHash === "string" && <p className="mv-explanation">Huella del archivo: {evidence.sourceFileHash}</p>}{typeof evidence.evidenceHash === "string" && <p className="mv-explanation">Huella de las trazas: {evidence.evidenceHash}</p>}</details>}
      {value.reason && <p className="mv-explanation">{value.reason}</p>}
      {value.error && <p className="mv-error">{value.error}</p>}
      {value.status === "failed" && value.before?.trim() && value.after?.trim() && <button type="button" className="button" disabled={busy} onClick={() => onRetry(value)}>{busy ? "Analizando…" : "Reintentar análisis"}</button>}
      {receipt && <section className="mv-receipt" aria-label="Recibo del análisis"><h4>Respuesta de Cerebro</h4>{receipt.message && <p>{receipt.message}</p>}<dl><div><dt>Corrección guardada</dt><dd>{receipt.stored === true ? "Sí" : receipt.stored === false ? "No" : "Sin confirmación"}</dd></div><div><dt>Resultado</dt><dd>{estados[receipt.status] || receipt.status || "No disponible"}</dd></div><div><dt>Lecciones devueltas</dt><dd>{typeof receipt.lessonCount === "number" ? receipt.lessonCount : "No disponible"}</dd></div></dl>{receipt.error && <p className="mv-error">{receipt.error}</p>}{receipt.reason && <p>{receipt.reason}</p>}</section>}
      <div className="mv-comparison"><section><h4>Antes</h4><p>{value.before || "No se conservó el texto original."}</p></section><section><h4>{recovered ? "Después observado" : "Después de tu corrección"}</h4><p>{value.after || "No se conservó la versión corregida."}</p></section></div>
      <h4>Lecciones vinculadas · {ids.length}</h4>
      {linked.map(lesson => <Leccion key={lesson.id} value={lesson} onToggle={onToggle} onDelete={onDelete} busy={busy}/>)}
      {snapshots.map(lesson => <article key={lesson.id} className="mv-lesson mv-inactive"><div><p>{lesson.texto}</p><small>Evidencia conservada · ya no figura en el perfil disponible</small></div></article>)}
      {missing.length > snapshots.length && <p className="mv-explanation">{missing.length - snapshots.length} {missing.length - snapshots.length === 1 ? "lección vinculada ya no figura" : "lecciones vinculadas ya no figuran"} en el perfil disponible. La corrección sigue en este registro.</p>}
      {!ids.length && <p className="mv-explanation">{recovered ? "No hay un recibo de análisis ni lecciones vinculadas de aquel momento que acrediten aprendizaje." : value.status === "processing" ? "El análisis todavía no tiene un resultado. Actualiza el registro para consultarlo." : value.status === "failed" ? "El fallo no confirma que se haya aprendido esta corrección." : "No se añadieron lecciones a partir de esta corrección."}</p>}
      {value.updatedAt && value.updatedAt !== value.createdAt && <small>{recovered ? "Registro actualizado" : "Último resultado"}: {fecha(value.updatedAt)}.</small>}
    </div>
  </details>;
}

const recoverVoiceRules=()=>{try{const value=JSON.parse(localStorage.getItem('flow-mivoz-rules')||'null');return typeof value==='string'?value:null;}catch{return null;}};
export default function MiVoz({ api }) {
  const [voz, setVoz] = useState(null);
  const perfilRecibido = useRef(false);
  const [recoveredRules]=useState(recoverVoiceRules);
  const [reglas, setReglas] = useState(recoveredRules || "");
  const [reglasGuardadas, setReglasGuardadas] = useState("");
  const [guardandoReglas, setGuardandoReglas] = useState(false);
  const reglasModificadas = voz !== null && reglas !== reglasGuardadas;
  useUnsavedChanges(reglasModificadas, "las reglas de Mi voz");
  useEffect(()=>{if(!voz)return;try{if(reglasModificadas)localStorage.setItem('flow-mivoz-rules',JSON.stringify(reglas));else localStorage.removeItem('flow-mivoz-rules');}catch{ /* La recuperación local no bloquea el guardado. */ }},[voz,reglas,reglasModificadas]);
  const [ejemplo, setEjemplo] = useState("");
  const [donde, setDonde] = useState("");
  const [url, setUrl] = useState("");
  const [leyendo, setLeyendo] = useState(false);
  const [leccion, setLeccion] = useState("");
  const [mensaje, setMensaje] = useState({ texto: "", error: false });
  const [vez, setVez] = useState(0);
  const [setupOpen, setSetupOpen] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [cargaError, setCargaError] = useState("");
  const [consultado, setConsultado] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [buscarCorreccion, setBuscarCorreccion] = useState("");
  const [estadoCorreccion, setEstadoCorreccion] = useState("todos");
  const [filtroLecciones, setFiltroLecciones] = useState("activas");
  const [paginaCorrecciones, setPaginaCorrecciones] = useState(0);
  const [reciboAnalisis, setReciboAnalisis] = useState(null);
  useUnsavedChanges(Boolean(ejemplo.trim() || donde.trim() || url.trim() || leccion.trim()), "los datos de configuración de Mi voz");

  const avisar = (texto, error = false) => setMensaje({ texto, error });
  const recargar = () => setVez((v) => v + 1);

  useEffect(() => {
    let vivo = true;
    setCargando(true);
    setCargaError("");
    api("/mivoz")
      .then((v) => {
        if (!vivo) return;
        const primeraConsulta = !perfilRecibido.current;
        perfilRecibido.current = true;
        setVoz(v);
        setReglasGuardadas(v.reglas || "");
        setReglas(current => primeraConsulta ? (recoveredRules ?? v.reglas ?? "") : current);
        setConsultado(new Date().toISOString());
        if (primeraConsulta) setSetupOpen((recoveredRules !== null && recoveredRules !== (v.reglas || "")) || (!v.reglas?.trim() && !v.ejemplos?.length));
      })
      .catch((e) => vivo && setCargaError(e.message))
      .finally(() => vivo && setCargando(false));
    return () => {
      vivo = false;
    };
  }, [api, vez, recoveredRules]);

  const hacer = async (fn, ok) => {
    setOcupado(true);
    try {
      await fn();
      recargar();
      if (ok) avisar(ok);
    } catch (error) {
      avisar(error.message, true);
    } finally {
      setOcupado(false);
    }
  };
  const cambiarLeccion = (value, activa) => hacer(async () => {
    const updated = await api(`/mivoz/lecciones/${encodeURIComponent(value.id)}`, { method: "PATCH", body: JSON.stringify({ activa }) });
    setVoz(updated);
  }, activa ? "Lección reactivada. Su corrección de origen se conserva." : "Lección descartada. Su corrección de origen se conserva.");
  const borrarLeccion = value => {
    if (window.confirm("¿Eliminar esta lección del perfil? La evidencia de su corrección, si está registrada, se conserva.")) hacer(() => api(`/mivoz/lecciones/${encodeURIComponent(value.id)}`, { method: "DELETE" }), "Lección eliminada del perfil.");
  };
  const reintentarAnalisis = async value => {
    setOcupado(true);
    setReciboAnalisis(null);
    try {
      const receipt = await api("/generator/feedback", { method: "POST", body: JSON.stringify({ id: value.id, original: value.before, edited: value.after, where: value.where, context: value.context || {} }) });
      setReciboAnalisis({ id: value.id, receipt });
      avisar(receipt.message || (receipt.status === "learned" ? "Análisis terminado. Revisa las lecciones vinculadas y el recibo." : receipt.status === "no_lessons" ? "Análisis terminado sin lecciones nuevas." : "Cerebro devolvió un resultado; consulta el recibo de esta corrección."), receipt.ok !== true || receipt.stored !== true);
    } catch (error) {
      if (error.response) setReciboAnalisis({ id: value.id, receipt: error.response });
      avisar(error.message, true);
    } finally {
      recargar();
      setOcupado(false);
    }
  };
  const ejemplos = Array.isArray(voz?.ejemplos) ? voz.ejemplos : [];
  const lecciones = Array.isArray(voz?.lecciones) ? voz.lecciones : [];
  const leccionesVisibles = lecciones.filter(value => filtroLecciones === "todas" || (value.activa !== false) === (filtroLecciones === "activas"));
  const correcciones = (Array.isArray(voz?.correcciones) ? voz.correcciones : []).filter(correction => (estadoCorreccion === "todos" || correction.status === estadoCorreccion) && `${contexto(correction)} ${correction.before || ""} ${correction.after || ""}`.toLocaleLowerCase("es-ES").includes(buscarCorreccion.toLocaleLowerCase("es-ES"))).sort((a, b) => String(b.createdAt || b.updatedAt || "").localeCompare(String(a.createdAt || a.updatedAt || "")));
  const paginas = Math.max(1, Math.ceil(correcciones.length / 10)), pagina = Math.min(paginaCorrecciones, paginas - 1);

  return (
    <main className="stats-workspace mivoz-workspace">
      <section className="stats-shell est vis mv-shell">
        <header className="est-cabecera">
          <div>
            <span className="eyebrow">Mi voz</span>
            <h2>Configuración y registro de aprendizaje</h2>
          </div>
        </header>
        <p className="est-frase">
          Guarda tus reglas y ejemplos como punto de partida. Cerebro puede consultar este perfil al preparar textos.
          Aquí ves las ediciones conservadas, los análisis acreditados y qué lecciones siguen activas.
        </p>
        {mensaje.texto && <div role={mensaje.error ? "alert" : "status"} className={`publication-feedback ${mensaje.error ? "error" : "success"}`}>{mensaje.texto}</div>}
        <section className="panel mv-connection" aria-label="Consulta del perfil"><div><strong>{cargando ? "Consultando perfil…" : cargaError ? "No se pudo consultar el perfil" : voz ? "Perfil consultado" : "Perfil pendiente de consulta"}</strong><p>{cargaError || (consultado ? `Última consulta en Flow: ${fecha(consultado)}. El registro no se actualiza continuamente.` : "Se consulta el perfil guardado al abrir este apartado.")}</p></div><button type="button" className="button" disabled={cargando || ocupado || guardandoReglas} onClick={recargar}>{cargaError ? "Reintentar consulta" : "Actualizar registro"}</button></section>
        {cargaError && <p role="alert" className="mv-error">{voz ? "Se conserva el último perfil recibido. " : ""}{cargaError}</p>}

        {voz && (
          <>
            <section className="mv-advanced" aria-label="Control editorial y configuración de Cerebro"><BrainSettings api={api}/></section>
            <section className="panel est-panel mv-learning">
              <div className="est-panel-cab"><div><h3>Registro de correcciones</h3><p className="est-pie">Guardar o recuperar un texto no confirma aprendizaje. Los análisis se muestran cuando consta su resultado.</p></div><small>{Array.isArray(voz.correcciones) ? voz.correcciones.length : 0} registradas</small></div>
              <div className="mv-filters"><label>Buscar corrección<input type="search" value={buscarCorreccion} onChange={event => { setBuscarCorreccion(event.target.value); setPaginaCorrecciones(0); }} placeholder="Canal o texto corregido…"/></label><label>Resultado<select value={estadoCorreccion} onChange={event => { setEstadoCorreccion(event.target.value); setPaginaCorrecciones(0); }}><option value="todos">Todos</option>{Object.entries(estados).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label></div>
              {!correcciones.length && <p className="est-vacio">{buscarCorreccion || estadoCorreccion !== "todos" ? "No hay correcciones para esta selección." : "Todavía no hay correcciones registradas. Las lecciones anteriores se conservan debajo; no se reconstruye un historial que no exista."}</p>}
              <div className="mv-corrections">{correcciones.slice(pagina * 10, pagina * 10 + 10).map(correction => <Correccion key={correction.id} value={correction} lessons={lecciones} onToggle={cambiarLeccion} onDelete={borrarLeccion} onRetry={reintentarAnalisis} receipt={reciboAnalisis?.id === correction.id ? reciboAnalisis.receipt : null} busy={ocupado || cargando || guardandoReglas}/>)}</div>
              {correcciones.length > 10 && <div className="mv-pagination"><span>{correcciones.length} correcciones · página {pagina + 1} de {paginas}</span><button type="button" className="button ghost" disabled={!pagina} onClick={() => setPaginaCorrecciones(pagina - 1)}>Anterior</button><button type="button" className="button ghost" disabled={pagina >= paginas - 1} onClick={() => setPaginaCorrecciones(pagina + 1)}>Siguiente</button></div>}
            </section>

            <section className="panel est-panel mv-lessons">
              <div className="est-panel-cab"><h3>Lecciones del perfil</h3><small>{lecciones.filter(value => value.activa !== false).length} activas · {lecciones.filter(value => value.activa === false).length} descartadas</small></div>
              <p className="est-pie">Las activas quedan disponibles para las consultas de Cerebro. Descartar una lección conserva su evidencia; no acredita que una tarea concreta la haya utilizado.</p>
              <label className="mv-lesson-filter">Mostrar<select value={filtroLecciones} onChange={event => setFiltroLecciones(event.target.value)}><option value="activas">Activas</option><option value="descartadas">Descartadas</option><option value="todas">Todas</option></select></label>
              <div className="mv-lesson-list">{leccionesVisibles.map(value => <Leccion key={value.id} value={value} onToggle={cambiarLeccion} onDelete={borrarLeccion} busy={ocupado || cargando || guardandoReglas}/>)}</div>
              {!leccionesVisibles.length && <p className="est-vacio">{lecciones.length ? "No hay lecciones para esta selección." : "Todavía no hay lecciones en el perfil."}</p>}
            </section>

            <details className="panel mv-setup" open={setupOpen} onToggle={event => setSetupOpen(event.currentTarget.open)}>
              <summary><strong>Configuración inicial</strong><span>{reglasGuardadas.trim() ? "Reglas guardadas" : "Sin reglas propias"} · {ejemplos.length} ejemplos guardados{reglasModificadas ? " · cambios sin guardar" : ""}</span></summary>
              <div className="mv-setup-body">
            <section className="panel est-panel">
              <div className="est-panel-cab"><h3>Reglas</h3></div>
              <p className="est-pie">Lo que sí y lo que no, con tus palabras. Una por línea.</p>{recoveredRules!==null&&reglasModificadas&&<p role="status">Borrador de reglas recuperado de este navegador. Guárdalo para incorporarlo al perfil.</p>}
              <textarea aria-label="Reglas de escritura" rows={6} value={reglas} onChange={(e) => setReglas(e.target.value)} placeholder={"Nada de frases de gurú ni de «potenciar».\nHablo de procesos reales, con ejemplos.\nSin preguntas retóricas al principio."} />
              <div className="vis-acciones">
                <span role="status">{guardandoReglas ? "Guardando…" : reglasModificadas ? "Cambios sin guardar" : "Reglas guardadas"}</span>
                <button type="button" className="button" disabled={!reglasModificadas || guardandoReglas || ocupado || cargando} onClick={async () => { const snapshot = reglas; setGuardandoReglas(true); try { await api("/mivoz/reglas", { method: "PUT", body: JSON.stringify({ reglas: snapshot }) }); setReglasGuardadas(snapshot); recargar(); avisar("Reglas guardadas."); } catch (error) { avisar(error.message, true); } finally { setGuardandoReglas(false); } }}>Guardar reglas</button>
              </div>
            </section>

            <section className="panel est-panel">
              <div className="est-panel-cab"><h3>Ejemplos de tu escritura</h3><small>{ejemplos.length}/20</small></div>
              <p className="est-pie">Tus ejemplos guardados se conservan. Puedes añadir referencias de tono, ritmo y vocabulario.</p>
              <details className="mv-add-example"><summary>Añadir otro ejemplo</summary><fieldset disabled={ocupado || leyendo || cargando || guardandoReglas}>
              <textarea aria-label="Texto del ejemplo" aria-describedby="mivoz-example-requirement" rows={6} value={ejemplo} onChange={(e) => setEjemplo(e.target.value)} placeholder="Pega aquí un texto tuyo…" />
              <p id="mivoz-example-requirement" className="est-pie">{ejemplo.trim().length} caracteres · mínimo 80 para añadir un ejemplo.</p>
              <div className="vis-tema">
                <input aria-label="Origen del ejemplo" placeholder="De dónde es (LinkedIn, blog…), opcional" value={donde} onChange={(e) => setDonde(e.target.value)} />
                <button type="button" className="button" disabled={ejemplo.trim().length < 80} onClick={() => hacer(async () => {
                  await api("/mivoz/ejemplos", { method: "POST", body: JSON.stringify({ texto: ejemplo, donde }) });
                  setEjemplo("");
                  setDonde("");
                }, "Ejemplo añadido.")}>Añadir ejemplo</button>
              </div>
              <div className="vis-tema">
                <input aria-label="Dirección de texto propio" placeholder="…o la dirección de un texto tuyo (artículo del blog, post público…)" value={url} onChange={(e) => setUrl(e.target.value)} />
                <button type="button" className="button" disabled={!/^https?:\/\/\S+\.\S+/.test(url.trim()) || leyendo} onClick={async () => {
                  setLeyendo(true);
                  await hacer(async () => {
                    await api("/mivoz/ejemplos", { method: "POST", body: JSON.stringify({ url: url.trim(), donde }) });
                    setUrl("");
                    setDonde("");
                  }, "Texto leído y añadido.");
                  setLeyendo(false);
                }}>{leyendo ? "Leyendo…" : "Leer y añadir"}</button>
              </div></fieldset></details>
              <div className="vis-lista">
                {ejemplos.map((e) => (
                  <details className="mv-example" key={e.id}>
                    <summary>{e.donde || String(e.texto || "").split("\n")[0].slice(0, 90) || "Ejemplo guardado"}</summary>
                    <p>{e.texto}</p>
                    <small>{e.url ? <a href={e.url} target="_blank" rel="noreferrer">{e.donde || "enlace"}</a> : (e.donde || "sin origen")} · {fecha(e.fecha)}</small>
                    <button type="button" className="button ghost" disabled={ocupado || cargando || guardandoReglas} onClick={() => { if (window.confirm("¿Eliminar este ejemplo guardado del perfil?")) hacer(() => api(`/mivoz/ejemplos/${encodeURIComponent(e.id)}`, { method: "DELETE" }), "Ejemplo eliminado."); }}>Eliminar ejemplo</button>
                  </details>
                ))}
              </div>
            </section>

            <section className="panel est-panel mv-manual-lesson">
              <h3>Añadir una preferencia a mano</h3><p className="est-pie">Se registra como aportación manual, sin atribuirla al análisis de una corrección.</p>
              <fieldset disabled={ocupado || cargando || guardandoReglas}>
              <div className="vis-tema">
                <input aria-label="Nueva lección manual" placeholder="Añadir una lección a mano…" maxLength={240} value={leccion} onChange={(e) => setLeccion(e.target.value)} />
                <button type="button" className="button ghost" disabled={!leccion.trim()} onClick={() => hacer(async () => {
                  await api("/mivoz/lecciones", { method: "POST", body: JSON.stringify({ texto: leccion }) });
                  setLeccion("");
                }, "Preferencia manual guardada en el perfil.")}>Añadir</button>
              </div>
              </fieldset>
            </section>
              </div>
            </details>
          </>
        )}
      </section>
    </main>
  );
}
