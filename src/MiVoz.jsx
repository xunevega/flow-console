import BrainSettings from "./BrainSettings.jsx";
import { useEffect, useState } from "react";
import useUnsavedChanges from "./useUnsavedChanges.js";

// Preferencias editoriales independientes.

const fecha = (iso) => (iso ? new Date(iso).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "nunca");

const recoverVoiceRules=()=>{try{const value=JSON.parse(localStorage.getItem('flow-mivoz-rules')||'null');return typeof value==='string'?value:null;}catch{return null;}};
export default function MiVoz({ api }) {
  const [voz, setVoz] = useState(null);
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

  const avisar = (texto, error = false) => setMensaje({ texto, error });
  const recargar = () => setVez((v) => v + 1);

  useEffect(() => {
    let vivo = true;
    api("/mivoz")
      .then((v) => {
        if (!vivo) return;
        setVoz(v);
        setReglasGuardadas(v.reglas || "");
        setReglas(current => vez === 0 ? (recoveredRules ?? v.reglas ?? "") : current);
      })
      .catch((e) => vivo && setMensaje({ texto: e.message, error: true }));
    return () => {
      vivo = false;
    };
  }, [api, vez, recoveredRules]);

  const hacer = async (fn, ok) => {
    try {
      await fn();
      recargar();
      if (ok) avisar(ok);
    } catch (error) {
      avisar(error.message, true);
    }
  };

  return (
    <main className="stats-workspace">
      <section className="stats-shell est vis">
        <header className="est-cabecera">
          <div>
            <span className="eyebrow">Mi voz</span>
            <h2>Que todo lo que escribe Flow suene a ti</h2>
          </div>
        </header>
        <p className="est-frase">
          Lo de aquí entra en todo lo que escribe Flow: artículos, publicaciones y versiones para cada red.
          Cuando corriges un borrador antes de publicarlo, Flow saca la lección solo y la apunta abajo.
        </p>
        <BrainSettings api={api} />
        {mensaje.texto && <div role={mensaje.error ? "alert" : "status"} className={`publication-feedback ${mensaje.error ? "error" : "success"}`}>{mensaje.texto}</div>}
        {!voz && !mensaje.error && <p className="est-vacio">Cargando…</p>}

        {voz && (
          <>
            <section className="panel est-panel">
              <div className="est-panel-cab"><h3>Reglas</h3></div>
              <p className="est-pie">Lo que sí y lo que no, con tus palabras. Una por línea.</p>{recoveredRules!==null&&reglasModificadas&&<p role="status">Borrador de reglas recuperado de este navegador. Guárdalo para aplicarlo.</p>}
              <textarea aria-label="Reglas de escritura" rows={6} value={reglas} onChange={(e) => setReglas(e.target.value)} placeholder={"Nada de frases de gurú ni de «potenciar».\nHablo de procesos reales, con ejemplos.\nSin preguntas retóricas al principio."} />
              <div className="vis-acciones">
                <span role="status">{guardandoReglas ? "Guardando…" : reglasModificadas ? "Cambios sin guardar" : "Reglas guardadas"}</span>
                <button type="button" className="button" disabled={!reglasModificadas || guardandoReglas} onClick={async () => { const snapshot = reglas; setGuardandoReglas(true); try { await api("/mivoz/reglas", { method: "PUT", body: JSON.stringify({ reglas: snapshot }) }); setReglasGuardadas(snapshot); recargar(); avisar("Reglas guardadas."); } catch (error) { avisar(error.message, true); } finally { setGuardandoReglas(false); } }}>Guardar reglas</button>
              </div>
            </section>

            <section className="panel est-panel">
              <div className="est-panel-cab"><h3>Textos tuyos que te gustan</h3><small>{voz.ejemplos.length}/20</small></div>
              <p className="est-pie">Pega posts, párrafos o artículos que hayas escrito tú. Flow imita el tono, no el tema.</p>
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
                  }, "Texto leído y añadido.");
                  setLeyendo(false);
                }}>{leyendo ? "Leyendo…" : "Leer y añadir"}</button>
              </div>
              <div className="vis-lista">
                {voz.ejemplos.map((e) => (
                  <article key={e.id}>
                    <p>{e.texto.length > 320 ? `${e.texto.slice(0, 320)}…` : e.texto}</p>
                    <small>{e.url ? <a href={e.url} target="_blank" rel="noreferrer">{e.donde || "enlace"}</a> : (e.donde || "sin origen")} · {fecha(e.fecha)}</small>
                    <button type="button" className="button ghost" onClick={() => hacer(() => api(`/mivoz/ejemplos/${e.id}`, { method: "DELETE" }))}>Borrar</button>
                  </article>
                ))}
              </div>
            </section>

            <section className="panel est-panel">
              <div className="est-panel-cab"><h3>Lo aprendido de tus correcciones</h3><small>{voz.lecciones.length}/40</small></div>
              {!voz.lecciones.length && <p className="est-vacio">Todavía nada. Aparecerán cuando cambies un borrador antes de publicarlo.</p>}
              <div className="vis-lista">
                {voz.lecciones.map((l) => (
                  <article key={l.id}>
                    <p>{l.texto}</p>
                    <small>{l.donde ? `de «${l.donde}»` : ""} · {fecha(l.fecha)}</small>
                    <button type="button" className="button ghost" onClick={() => hacer(() => api(`/mivoz/lecciones/${l.id}`, { method: "DELETE" }))}>Borrar</button>
                  </article>
                ))}
              </div>
              <div className="vis-tema">
                <input aria-label="Nueva lección manual" placeholder="Añadir una lección a mano…" value={leccion} onChange={(e) => setLeccion(e.target.value)} />
                <button type="button" className="button ghost" disabled={!leccion.trim()} onClick={() => hacer(async () => {
                  await api("/mivoz/lecciones", { method: "POST", body: JSON.stringify({ texto: leccion }) });
                  setLeccion("");
                })}>Añadir</button>
              </div>
            </section>

          </>
        )}
      </section>
    </main>
  );
}
