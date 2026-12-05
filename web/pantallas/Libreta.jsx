import { useState } from "react";
import { borrar, patch, post } from "../api.js";
import { Cargando, Enlace, SubirArchivo, fecha, navegar, useAccion, useDatos } from "../util.jsx";

function Editor({ idea, cuadernos, alCerrar }) {
  const [i, setI] = useState({ ...idea, etiquetas: (idea.etiquetas || []).join(", ") });
  const [ejecutar, ocupado] = useAccion();
  const guardar = async () => {
    const cuerpo = { titulo: i.titulo, cuerpo: i.cuerpo, cuaderno: i.cuaderno, etiquetas: i.etiquetas, imagenes: i.imagenes || [], fijada: i.fijada };
    const r = await ejecutar(() => (idea.id ? patch(`/api/ideas/${idea.id}`, cuerpo) : post("/api/ideas", cuerpo)), "Guardada.");
    if (r) alCerrar(true);
  };
  return (
    <div className="tarjeta editor-idea">
      <input className="titulo-grande" placeholder="Título" value={i.titulo || ""} onChange={(e) => setI({ ...i, titulo: e.target.value })} autoFocus />
      <textarea rows={8} placeholder="Apunta la idea" value={i.cuerpo || ""} onChange={(e) => setI({ ...i, cuerpo: e.target.value })} />
      <div className="fila">
        <input list="cuadernos" placeholder="Cuaderno" value={i.cuaderno || ""} onChange={(e) => setI({ ...i, cuaderno: e.target.value })} />
        <datalist id="cuadernos">{cuadernos.map((c) => <option key={c.cuaderno} value={c.cuaderno} />)}</datalist>
        <input placeholder="Etiquetas, separadas por comas" value={i.etiquetas} onChange={(e) => setI({ ...i, etiquetas: e.target.value })} />
      </div>
      <div className="miniaturas">
        {(i.imagenes || []).map((url) => (
          <figure key={url}><img src={url} alt="" /><button className="enlace" onClick={() => setI({ ...i, imagenes: i.imagenes.filter((x) => x !== url) })}>Quitar</button></figure>
        ))}
        <SubirArchivo acepta="image/*" texto="Añadir imagen" onSubido={(r) => setI({ ...i, imagenes: [...(i.imagenes || []), r.ruta] })} />
      </div>
      <div className="fila acciones">
        <button className="boton" disabled={ocupado} onClick={guardar}>Guardar</button>
        <button className="enlace" onClick={() => alCerrar(false)}>Cancelar</button>
      </div>
    </div>
  );
}

export default function Libreta() {
  const [cuaderno, setCuaderno] = useState("");
  const [buscar, setBuscar] = useState("");
  const [papelera, setPapelera] = useState(false);
  const [editando, setEditando] = useState(null);
  const params = new URLSearchParams({ ...(cuaderno && { cuaderno }), ...(buscar && { q: buscar }), ...(papelera && { papelera: "1" }) });
  const { datos, error, recargar } = useDatos(`/api/ideas?${params}`, [cuaderno, buscar, papelera]);
  const [ejecutar] = useAccion();

  return (
    <div>
      <div className="titular">
        <h1>Crear</h1>
        <nav className="pestanas">
          <Enlace a="/crear">Piezas</Enlace>
          <Enlace a="/crear/libreta" className="activa">Libreta</Enlace>
        </nav>
      </div>
      <div className="columnas libreta">
        <aside>
          <button className="boton" onClick={() => setEditando({ cuaderno: cuaderno || "General", imagenes: [] })}>Nueva idea</button>
          <ul className="cuadernos">
            <li className={!cuaderno && !papelera ? "activo" : ""}><button className="enlace" onClick={() => { setCuaderno(""); setPapelera(false); }}>Todas</button></li>
            {(datos?.cuadernos || []).map((c) => (
              <li key={c.cuaderno} className={cuaderno === c.cuaderno ? "activo" : ""}><button className="enlace" onClick={() => { setCuaderno(c.cuaderno); setPapelera(false); }}>{c.cuaderno} <span className="tenue">{c.n}</span></button></li>
            ))}
            <li className={papelera ? "activo" : ""}><button className="enlace" onClick={() => { setPapelera(true); setCuaderno(""); }}>Papelera</button></li>
          </ul>
        </aside>
        <div>
          <input type="search" placeholder="Buscar en la Libreta" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
          {editando && <Editor idea={editando} cuadernos={datos?.cuadernos || []} alCerrar={(cambio) => { setEditando(null); if (cambio) recargar(); }} />}
          {!datos ? <Cargando error={error} recargar={recargar} /> : (
            <div className="rejilla-ideas">
              {datos.ideas.map((i) => (
                <article key={i.id} className={`tarjeta idea ${i.fijada ? "fijada" : ""}`}>
                  {i.imagenes?.[0] && <img src={i.imagenes[0]} alt="" className="idea-imagen" />}
                  <strong>{i.titulo || "Sin título"}</strong>
                  <p className="idea-cuerpo">{i.cuerpo}</p>
                  <div className="tenue pequeno">{i.cuaderno} · {fecha(i.actualizada)}{i.etiquetas?.length ? ` · ${i.etiquetas.map((e) => `#${e}`).join(" ")}` : ""}</div>
                  <div className="fila acciones">
                    {papelera ? (
                      <>
                        <button className="enlace" onClick={() => ejecutar(() => patch(`/api/ideas/${i.id}`, { restaurar: true }), "Recuperada.").then(recargar)}>Recuperar</button>
                        <button className="enlace peligro" onClick={() => window.confirm("¿Borrar para siempre?") && ejecutar(() => borrar(`/api/ideas/${i.id}?definitivo=1`)).then(recargar)}>Borrar del todo</button>
                      </>
                    ) : (
                      <>
                        {i.pieza_id ? <Enlace a={`/crear/pieza/${i.pieza_id}`}>Ver pieza</Enlace> : (
                          <button className="enlace" onClick={async () => { const r = await ejecutar(() => post(`/api/ideas/${i.id}/pieza`)); if (r) navegar(`/crear/pieza/${r.pieza_id}`); }}>Convertir en pieza</button>
                        )}
                        <button className="enlace" onClick={() => setEditando(i)}>Editar</button>
                        <button className="enlace" onClick={() => ejecutar(() => patch(`/api/ideas/${i.id}`, { fijada: !i.fijada })).then(recargar)}>{i.fijada ? "Soltar" : "Fijar"}</button>
                        <button className="enlace peligro" onClick={() => ejecutar(() => borrar(`/api/ideas/${i.id}`), "A la papelera.").then(recargar)}>Borrar</button>
                      </>
                    )}
                  </div>
                </article>
              ))}
              {!datos.ideas.length && <div className="vacio">{papelera ? "La papelera está vacía." : "No hay ideas aquí todavía."}</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
