import { useEffect, useState } from "react";
import { borrar, patch, post } from "../api.js";
import { Cargando, Enlace, Estado, NOMBRES_CANAL, SubirArchivo, aLocal, fechaHora, navegar, useAccion, useAviso, useDatos } from "../util.jsx";

const ORDEN = ["blog", "linkedin_articulo", "newsletter", "linkedin", "instagram", "pinterest", "youtube", "tiktok"];
const LIMITES = { linkedin: 3000, instagram: 2200, tiktok: 2200, pinterest: 500 };
const EDITABLE = ["borrador", "fallida"];

function Medio({ url }) {
  if (!url) return null;
  return /\.(mp4|webm|mov)$/i.test(url) ? <video src={url} controls className="medio" /> : <img src={url} alt="" className="medio" />;
}

function GenerarImagen({ sugerencia, onHecha }) {
  const [prompt, setPrompt] = useState(sugerencia || "");
  const [abierto, setAbierto] = useState(false);
  const [ejecutar, ocupado] = useAccion();
  if (!abierto) return <button className="boton secundario" onClick={() => setAbierto(true)}>Crear imagen con IA</button>;
  return (
    <div className="caja">
      <textarea rows={2} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Describe la imagen" />
      <div className="fila">
        <button className="boton" disabled={ocupado || !prompt.trim()} onClick={async () => {
          const r = await ejecutar(() => post("/api/ia/imagen", { prompt }), "Imagen creada.");
          if (r) { onHecha(r.ruta); setAbierto(false); }
        }}>{ocupado ? "Creando… (tarda un poco)" : "Crear"}</button>
        <button className="enlace" onClick={() => setAbierto(false)}>Cancelar</button>
      </div>
    </div>
  );
}

function Version({ v, info, ia, alCambiar }) {
  const avisar = useAviso();
  const [borradorLocal, setBorradorLocal] = useState(v);
  const [cuando, setCuando] = useState(aLocal(v.programada_para));
  const [programar, setProgramar] = useState(false);
  const [ejecutar, ocupado] = useAccion();
  useEffect(() => { setBorradorLocal(v); }, [v]);
  const editable = EDITABLE.includes(v.estado) || ["programada", "manual_pendiente", "aprobada"].includes(v.estado);
  const sucio = ["titulo", "texto", "imagen_url", "video_url"].some((k) => (borradorLocal[k] || "") !== (v[k] || "")) || JSON.stringify(borradorLocal.opciones || {}) !== JSON.stringify(v.opciones || {});
  const cambiar = (k, valor) => setBorradorLocal((b) => ({ ...b, [k]: valor }));
  const opcion = (k, valor) => setBorradorLocal((b) => ({ ...b, opciones: { ...(b.opciones || {}), [k]: valor } }));
  const limite = LIMITES[v.canal];
  const largo = (borradorLocal.texto || "").length;

  const guardar = async () => {
    const r = await ejecutar(() => patch(`/api/versiones/${v.id}`, { titulo: borradorLocal.titulo, texto: borradorLocal.texto, imagen_url: borradorLocal.imagen_url, video_url: borradorLocal.video_url, opciones: borradorLocal.opciones }));
    if (r) {
      if (v.estado !== "borrador" && r.estado === "borrador") avisar("Guardado. Como cambió el contenido, vuelve a estar en borrador: apruébalo otra vez.");
      else avisar("Guardado.");
      alCambiar();
    }
    return r;
  };
  const accion = async (fn, exito) => { if (await ejecutar(fn, exito)) alCambiar(); };

  return (
    <article className={`version ${v.estado}`}>
      <header className="version-cabeza">
        <h3>{NOMBRES_CANAL[v.canal]}{info?.manual ? " ✋" : ""}</h3>
        <Estado estado={v.estado} />
        {v.programada_para && v.estado === "programada" && <span className="tenue">sale {fechaHora(v.programada_para)}</span>}
        {v.enviada_en && <span className="tenue">publicada {fechaHora(v.enviada_en)}</span>}
        {v.url_publica && <a href={v.url_publica} target="_blank" rel="noreferrer">ver ↗</a>}
      </header>
      {v.error && <p className="error">{v.error}</p>}

      {(info?.necesitaTitulo || ["pinterest", "youtube", "newsletter", "blog", "linkedin_articulo"].includes(v.canal)) && (
        <input placeholder={v.canal === "newsletter" ? "Asunto del correo" : "Título"} value={borradorLocal.titulo || ""} disabled={!editable} onChange={(e) => cambiar("titulo", e.target.value)} />
      )}
      <textarea rows={["blog", "linkedin_articulo", "newsletter"].includes(v.canal) ? 16 : 9} value={borradorLocal.texto || ""} disabled={!editable} onChange={(e) => cambiar("texto", e.target.value)} placeholder="Texto para este canal" />
      <div className="fila tenue pequeno">
        <span className={limite && largo > limite ? "error" : ""}>{largo} caracteres{limite ? ` de ${limite}` : ""}</span>
        {v.texto_generado && v.texto_generado !== borradorLocal.texto && <span>· editado sobre la propuesta de la IA (Flow aprenderá de tus cambios al aprobar)</span>}
      </div>

      {v.canal === "tiktok" && <textarea rows={4} placeholder="Guion del vídeo" value={borradorLocal.opciones?.guion || ""} disabled={!editable} onChange={(e) => opcion("guion", e.target.value)} />}
      {v.canal === "newsletter" && <input placeholder="Texto de vista previa (opcional)" value={borradorLocal.opciones?.preencabezado || ""} disabled={!editable} onChange={(e) => opcion("preencabezado", e.target.value)} />}
      {v.canal === "pinterest" && <input placeholder="Enlace del pin (por defecto, la web)" value={borradorLocal.opciones?.enlace || ""} disabled={!editable} onChange={(e) => opcion("enlace", e.target.value)} />}
      {v.canal === "youtube" && (
        <select value={borradorLocal.opciones?.privacidad || ""} disabled={!editable} onChange={(e) => opcion("privacidad", e.target.value)}>
          <option value="">Privacidad por defecto</option>
          <option value="public">Público</option>
          <option value="unlisted">Oculto</option>
          <option value="private">Privado</option>
        </select>
      )}

      <div className="medios">
        <Medio url={borradorLocal.video_url || borradorLocal.imagen_url} />
        {editable && (
          <div className="fila">
            {!info?.necesitaVideo && <SubirArchivo acepta="image/*" texto={borradorLocal.imagen_url ? "Cambiar imagen" : "Subir imagen"} onSubido={(r) => cambiar("imagen_url", r.ruta)} />}
            {(info?.necesitaVideo || ["instagram", "youtube", "tiktok", "blog"].includes(v.canal)) && <SubirArchivo acepta="video/*" texto={borradorLocal.video_url ? "Cambiar vídeo" : "Subir vídeo"} onSubido={(r) => cambiar("video_url", r.ruta)} />}
            {(borradorLocal.imagen_url || borradorLocal.video_url) && <button className="enlace" onClick={() => setBorradorLocal((b) => ({ ...b, imagen_url: "", video_url: "" }))}>Quitar</button>}
            {ia && !info?.necesitaVideo && <GenerarImagen sugerencia={v.opciones?.sugerencia_imagen} onHecha={(ruta) => cambiar("imagen_url", ruta)} />}
          </div>
        )}
        {v.opciones?.sugerencia_imagen && <p className="tenue pequeno">Imagen sugerida: {v.opciones.sugerencia_imagen}</p>}
      </div>

      <footer className="fila acciones">
        {editable && sucio && <button className="boton" disabled={ocupado} onClick={guardar}>Guardar</button>}
        {v.estado === "borrador" && !sucio && (
          programar ? (
            <>
              <input type="datetime-local" value={cuando} onChange={(e) => setCuando(e.target.value)} />
              <button className="boton" disabled={ocupado} onClick={() => accion(() => post(`/api/versiones/${v.id}/aprobar`, { cuando: new Date(cuando).toISOString() }), "Programada.")}>Programar</button>
              <button className="enlace" onClick={() => setProgramar(false)}>Cancelar</button>
            </>
          ) : (
            <>
              <button className="boton" disabled={ocupado} onClick={() => accion(() => post(`/api/versiones/${v.id}/aprobar`), info?.manual ? "Lista: la tienes en Hoy para publicarla." : "Aprobada: se publica ahora.")}>{info?.manual ? "Aprobar" : "Aprobar y publicar ya"}</button>
              <button className="boton secundario" onClick={() => setProgramar(true)}>Programar…</button>
            </>
          )
        )}
        {["programada", "manual_pendiente"].includes(v.estado) && <button className="boton secundario" disabled={ocupado} onClick={() => accion(() => post(`/api/versiones/${v.id}/desaprobar`), "Vuelve a borrador.")}>Desaprobar</button>}
        {v.estado === "fallida" && <button className="boton secundario" disabled={ocupado} onClick={() => accion(() => post(`/api/versiones/${v.id}/reintentar`), "Reintentando.")}>Reintentar</button>}
        {["fallida", "manual_pendiente"].includes(v.estado) && <button className="boton secundario" disabled={ocupado} onClick={() => { const url = window.prompt("Enlace de la publicación (opcional):", "") ?? null; if (url !== null) accion(() => post(`/api/versiones/${v.id}/publicada`, { url }), "Marcada como publicada."); }}>Ya está publicada</button>}
        {v.canal === "newsletter" && v.estado !== "enviada" && !sucio && <button className="boton secundario" disabled={ocupado} onClick={() => accion(() => post(`/api/versiones/${v.id}/prueba`), "Prueba enviada a tu correo.")}>Enviarme una prueba</button>}
        {ia && v.estado === "borrador" && !["blog", "linkedin_articulo"].includes(v.canal) && <button className="boton secundario" disabled={ocupado} onClick={() => accion(() => post(`/api/versiones/${v.id}/generar`), "Reescrita.")}>{ocupado ? "Escribiendo…" : "Reescribir con IA"}</button>}
        {!["enviada", "enviando"].includes(v.estado) && <button className="enlace peligro" disabled={ocupado} onClick={() => { if (window.confirm(`¿Quitar la versión de ${NOMBRES_CANAL[v.canal]}?`)) accion(() => borrar(`/api/versiones/${v.id}`), "Versión quitada."); }}>Quitar</button>}
      </footer>
    </article>
  );
}

function Maestro({ pieza, proyectos, ia, alCambiar }) {
  const [p, setP] = useState(pieza);
  const [verIdea, setVerIdea] = useState(!pieza.texto);
  const [ejecutar, ocupado] = useAccion();
  useEffect(() => { setP(pieza); }, [pieza]);
  const sucio = ["titulo", "idea", "texto", "proyecto_id", "imagen_url"].some((k) => (p[k] || "") !== (pieza[k] || ""));
  const guardar = () => ejecutar(() => patch(`/api/piezas/${pieza.id}`, { titulo: p.titulo, idea: p.idea, texto: p.texto, proyecto_id: p.proyecto_id || null, imagen_url: p.imagen_url }), "Guardado.").then((r) => r && alCambiar());
  return (
    <section className="tarjeta maestro">
      <input className="titulo-grande" placeholder="Título" value={p.titulo || ""} onChange={(e) => setP({ ...p, titulo: e.target.value })} />
      <div className="fila">
        <select value={p.proyecto_id || ""} onChange={(e) => setP({ ...p, proyecto_id: e.target.value })}>
          <option value="">Sin proyecto</option>
          {proyectos.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
        </select>
        <button className="enlace" onClick={() => setVerIdea(!verIdea)}>{verIdea ? "Ocultar la idea" : "Ver la idea"}</button>
      </div>
      {verIdea && <textarea rows={3} placeholder="La idea de partida" value={p.idea || ""} onChange={(e) => setP({ ...p, idea: e.target.value })} />}
      <label className="tenue pequeno">Texto maestro (Markdown). El blog, el artículo de LinkedIn y la newsletter parten de aquí; el resto de canales se adaptan a partir de él.</label>
      <textarea rows={14} value={p.texto || ""} onChange={(e) => setP({ ...p, texto: e.target.value })} placeholder="Escribe aquí el texto completo." />
      <div className="medios">
        <Medio url={p.imagen_url} />
        <div className="fila">
          <SubirArchivo acepta="image/*" texto={p.imagen_url ? "Cambiar imagen principal" : "Imagen principal"} onSubido={(r) => setP({ ...p, imagen_url: r.ruta })} />
        </div>
      </div>
      <div className="fila acciones">
        {sucio && <button className="boton" disabled={ocupado} onClick={guardar}>Guardar</button>}
        {ia && <button className="boton secundario" disabled={ocupado || !(p.idea || "").trim()} onClick={async () => {
          if (p.texto && !window.confirm("Esto sustituye el texto maestro por uno nuevo escrito desde la idea. ¿Seguir?")) return;
          const r = await ejecutar(() => post("/api/ia/maestro", { idea: p.idea, titulo: p.titulo, proyecto_id: p.proyecto_id || null }));
          if (r) setP({ ...p, titulo: r.titulo || p.titulo, texto: r.texto });
        }}>{ocupado ? "Escribiendo…" : "Escribir el texto con IA"}</button>}
      </div>
    </section>
  );
}

export default function Pieza({ id }) {
  const { datos: pieza, error, recargar } = useDatos(`/api/piezas/${id}`, [id]);
  const { datos: canales } = useDatos("/api/canales");
  const { datos: proyectos } = useDatos("/api/proyectos");
  const { datos: servicios } = useDatos("/api/servicios");
  const [nuevoCanal, setNuevoCanal] = useState("");
  const [ejecutar, ocupado] = useAccion();
  if (!pieza || !canales) return <Cargando error={error} recargar={recargar} />;
  const info = Object.fromEntries(canales.map((c) => [c.id, c]));
  const libres = canales.filter((c) => !pieza.versiones.some((v) => v.canal === c.id));
  const borradores = pieza.versiones.filter((v) => v.estado === "borrador");
  const ia = servicios?.ia;
  return (
    <div className="pieza">
      <div className="titular">
        <Enlace a="/crear">← Piezas</Enlace>
        <div className="fila">
          <button className="enlace" onClick={() => ejecutar(() => patch(`/api/piezas/${id}`, { archivada: !pieza.archivada }), pieza.archivada ? "Recuperada." : "Archivada.").then((r) => r && recargar())}>{pieza.archivada ? "Desarchivar" : "Archivar"}</button>
          <button className="enlace peligro" onClick={async () => {
            if (!window.confirm("¿Borrar esta pieza? Si algo ya se publicó, solo se archiva.")) return;
            const r = await ejecutar(() => borrar(`/api/piezas/${id}`));
            if (r?.borrada) navegar("/crear"); else recargar();
          }}>Borrar</button>
        </div>
      </div>
      <Maestro pieza={pieza} proyectos={proyectos?.proyectos || []} ia={ia} alCambiar={recargar} />

      <div className="titular">
        <h2>Versiones por canal</h2>
        <div className="fila">
          {ia && borradores.length > 0 && <button className="boton secundario" disabled={ocupado} onClick={() => ejecutar(async () => {
            const r = await post(`/api/piezas/${id}/generar`);
            const fallos = r.resultados.filter((x) => !x.ok);
            if (fallos.length) throw new Error(fallos.map((f) => `${NOMBRES_CANAL[f.canal]}: ${f.error}`).join(" · "));
          }, "Versiones escritas.").then(recargar)}>{ocupado ? "Escribiendo…" : "Adaptar todas con IA"}</button>}
          {libres.length > 0 && (
            <>
              <select value={nuevoCanal} onChange={(e) => setNuevoCanal(e.target.value)}>
                <option value="">Añadir canal…</option>
                {libres.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
              {nuevoCanal && <button className="boton secundario" onClick={() => ejecutar(() => post(`/api/piezas/${id}/versiones`, { canal: nuevoCanal })).then((r) => { if (r) { setNuevoCanal(""); recargar(); } })}>Añadir</button>}
            </>
          )}
        </div>
      </div>
      {[...pieza.versiones].sort((a, b) => ORDEN.indexOf(a.canal) - ORDEN.indexOf(b.canal)).map((v) => <Version key={v.id} v={v} info={info[v.canal]} ia={ia} alCambiar={recargar} />)}
      {!pieza.versiones.length && <div className="vacio">Añade al menos un canal para poder publicar.</div>}
    </div>
  );
}
