import { useState } from "react";
import { post } from "../api.js";
import { Cargando, Enlace, Estado, NOMBRES_CANAL, fecha, navegar, useAccion, useDatos } from "../util.jsx";

const CANALES_DEFECTO = ["blog", "linkedin"];

export function SelectorCanales({ valor, onChange, canales }) {
  return (
    <div className="chips">
      {canales.map((c) => (
        <label key={c.id} className={`chip ${valor.includes(c.id) ? "activo" : ""}`}>
          <input type="checkbox" hidden checked={valor.includes(c.id)} onChange={() => onChange(valor.includes(c.id) ? valor.filter((x) => x !== c.id) : [...valor, c.id])} />
          {c.nombre}{c.manual ? " ✋" : ""}
        </label>
      ))}
    </div>
  );
}

function NuevaPieza({ canales, proyectos, ia }) {
  const [idea, setIdea] = useState("");
  const [titulo, setTitulo] = useState("");
  const [proyecto, setProyecto] = useState("");
  const [elegidos, setElegidos] = useState(CANALES_DEFECTO);
  const [extension, setExtension] = useState("media");
  const [ejecutar, ocupado] = useAccion();

  const crear = async (conIa) => {
    const r = await ejecutar(async () => {
      let texto = "";
      let t = titulo;
      if (conIa) {
        const m = await post("/api/ia/maestro", { idea, titulo, proyecto_id: proyecto || null, extension });
        texto = m.texto;
        t = m.titulo;
      }
      const pieza = await post("/api/piezas", { titulo: t, idea, texto, proyecto_id: proyecto || null, canales: elegidos });
      if (conIa && elegidos.some((c) => !["blog", "linkedin_articulo"].includes(c))) {
        await post(`/api/piezas/${pieza.id}/generar`, {}).catch(() => null);
      }
      return pieza;
    });
    if (r) navegar(`/crear/pieza/${r.id}`);
  };

  return (
    <section className="tarjeta nueva">
      <h2>Nueva pieza</h2>
      <input placeholder="Título (opcional)" value={titulo} onChange={(e) => setTitulo(e.target.value)} />
      <textarea rows={4} placeholder="¿De qué quieres hablar? Cuenta la idea con tus palabras: qué pasó, qué aprendiste, a quién le sirve." value={idea} onChange={(e) => setIdea(e.target.value)} />
      <div className="fila">
        <select value={proyecto} onChange={(e) => setProyecto(e.target.value)}>
          <option value="">Sin proyecto</option>
          {proyectos.filter((p) => p.activo).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select>
        <select value={extension} onChange={(e) => setExtension(e.target.value)} title="Extensión del texto maestro">
          <option value="corta">Texto corto</option>
          <option value="media">Texto medio</option>
          <option value="larga">Texto largo</option>
        </select>
      </div>
      <p className="tenue">Dónde se publicará (✋ = lo publicas tú con el texto preparado):</p>
      <SelectorCanales valor={elegidos} onChange={setElegidos} canales={canales} />
      <div className="fila">
        {ia && <button className="boton" disabled={ocupado || !idea.trim() || !elegidos.length} onClick={() => crear(true)}>{ocupado ? "Escribiendo…" : "Escribir con IA"}</button>}
        <button className={ia ? "boton secundario" : "boton"} disabled={ocupado || (!idea.trim() && !titulo.trim()) || !elegidos.length} onClick={() => crear(false)}>Lo escribo yo</button>
      </div>
    </section>
  );
}

export default function Crear() {
  const [archivadas, setArchivadas] = useState(false);
  const { datos, error, recargar } = useDatos(`/api/piezas${archivadas ? "?archivadas=1" : ""}`, [archivadas]);
  const { datos: canales } = useDatos("/api/canales");
  const { datos: proyectos } = useDatos("/api/proyectos");
  const { datos: servicios } = useDatos("/api/servicios");
  return (
    <div>
      <div className="titular">
        <h1>Crear</h1>
        <nav className="pestanas">
          <Enlace a="/crear" className="activa">Piezas</Enlace>
          <Enlace a="/crear/libreta">Libreta</Enlace>
        </nav>
      </div>
      <div className="columnas ancha-izq">
        <div>
          {!datos ? <Cargando error={error} recargar={recargar} /> : (
            <>
              <ul className="lista-piezas">
                {datos.piezas.map((p) => (
                  <li key={p.id}>
                    <Enlace a={`/crear/pieza/${p.id}`} className="pieza-enlace">
                      <strong>{p.titulo || "Sin título"}</strong>
                      <span className="tenue">{fecha(p.actualizada)}</span>
                    </Enlace>
                    <div className="mini-versiones">
                      {p.versiones.map((v) => <span key={v.id} title={NOMBRES_CANAL[v.canal]}>{NOMBRES_CANAL[v.canal]} <Estado estado={v.estado} /></span>)}
                    </div>
                  </li>
                ))}
                {!datos.piezas.length && <li className="vacio">{archivadas ? "No hay piezas archivadas." : "Aún no hay piezas. Empieza con una idea."}</li>}
              </ul>
              <button className="enlace" onClick={() => setArchivadas(!archivadas)}>{archivadas ? "Ver piezas activas" : "Ver archivadas"}</button>
            </>
          )}
        </div>
        <div>
          {canales && proyectos && <NuevaPieza canales={canales} proyectos={proyectos.proyectos} ia={servicios?.ia} />}
        </div>
      </div>
    </div>
  );
}
