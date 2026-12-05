import { useEffect, useState } from "react";
import { borrar, patch, post, put } from "../api.js";
import { Cargando, fechaHora, useAccion, useAviso, useDatos } from "../util.jsx";

function Conexiones() {
  const avisar = useAviso();
  const [refrescar, setRefrescar] = useState(false);
  const { datos, error, recargar } = useDatos(`/api/conexiones${refrescar ? "?refrescar=1" : ""}`, [refrescar]);
  const { datos: servicios } = useDatos("/api/servicios");
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get("conectado")) {
      avisar(`Conectado: ${p.get("conectado")}.`);
      window.history.replaceState({}, "", "/ajustes");
      setRefrescar(true);
    }
  }, [avisar]);
  if (!datos) return <Cargando error={error} recargar={recargar} />;
  const S = ({ ok, nombre, detalle, conectar }) => (
    <tr>
      <td><span className={`punto ${ok ? "verde" : "gris"}`} /> <strong>{nombre}</strong></td>
      <td className="tenue">{detalle}</td>
      <td>{conectar && <a className="boton secundario" href={conectar}>{ok ? "Reconectar" : "Conectar"}</a>}</td>
    </tr>
  );
  return (
    <section>
      <div className="titular">
        <h2>Conexiones</h2>
        <button className="enlace" onClick={() => { setRefrescar(false); setTimeout(() => setRefrescar(true)); }}>Comprobar de nuevo</button>
      </div>
      <table className="tabla">
        <tbody>
          {datos.canales.map((c) => <S key={c.id} ok={c.conectado} nombre={c.nombre} detalle={c.detalle} conectar={c.conectar} />)}
          {servicios && (
            <>
              <S ok={servicios.google.ga4} nombre="Google Analytics" detalle={servicios.google.ga4 ? "Conectado." : "Conecta Google y define GA4_PROPERTY_ID."} conectar={servicios.google.conectar} />
              <S ok={servicios.google.searchConsole} nombre="Search Console" detalle={servicios.google.searchConsole ? "Conectado." : "Conecta Google y define SEARCH_CONSOLE_SITE_URL."} conectar={servicios.google.conectar} />
              <S ok={servicios.bing} nombre="Bing Webmaster" detalle={servicios.bing ? "Clave configurada." : "Falta BING_WEBMASTER_API_KEY."} />
              <S ok={servicios.umami} nombre="Umami" detalle={servicios.umami ? "Configurado." : "Faltan las variables de Umami."} />
              <S ok={servicios.ia} nombre="IA (OpenAI)" detalle={servicios.ia ? "Disponible." : "Falta OPENAI_API_KEY."} />
            </>
          )}
        </tbody>
      </table>
      <p className="tenue pequeno">Un solo botón de Google conecta YouTube, Analytics y Search Console a la vez.</p>
    </section>
  );
}

function ListaEditable({ valores, onGuardar, placeholder }) {
  const [lista, setLista] = useState(valores);
  const [nueva, setNueva] = useState("");
  useEffect(() => setLista(valores), [valores]);
  const cambiado = JSON.stringify(lista) !== JSON.stringify(valores);
  return (
    <div>
      <ol className="lista-editable">
        {lista.map((r, i) => (
          <li key={i}>
            <input value={r} onChange={(e) => setLista(lista.map((x, j) => (j === i ? e.target.value : x)))} />
            <button className="enlace peligro" onClick={() => setLista(lista.filter((_, j) => j !== i))}>Quitar</button>
          </li>
        ))}
      </ol>
      <div className="fila">
        <input placeholder={placeholder} value={nueva} onChange={(e) => setNueva(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && nueva.trim()) { setLista([...lista, nueva.trim()]); setNueva(""); } }} />
        <button className="boton secundario" disabled={!nueva.trim()} onClick={() => { setLista([...lista, nueva.trim()]); setNueva(""); }}>Añadir</button>
        {cambiado && <button className="boton" onClick={() => onGuardar(lista.filter((x) => x.trim()))}>Guardar reglas</button>}
      </div>
    </div>
  );
}

function MiVoz() {
  const { datos, error, recargar } = useDatos("/api/voz");
  const [ejecutar] = useAccion();
  const [ejemplo, setEjemplo] = useState({ texto: "", donde: "" });
  const [leccion, setLeccion] = useState("");
  if (!datos) return <Cargando error={error} recargar={recargar} />;
  return (
    <section>
      <h2>Mi voz</h2>
      <p className="tenue">Lo que la IA tiene en cuenta cada vez que escribe por ti.</p>
      <h3>Reglas</h3>
      <ListaEditable valores={datos.reglas} placeholder="Nueva regla (p. ej.: nunca uses «sinergia»)" onGuardar={(reglas) => ejecutar(() => put("/api/voz/reglas", { reglas }), "Reglas guardadas.").then(recargar)} />

      <h3>Lecciones aprendidas de tus correcciones</h3>
      <ul className="lista">
        {datos.lecciones.map((l) => (
          <li key={l.id} className={l.activa ? "" : "apagada"}>
            {l.texto} <span className="tenue pequeno">· {l.origen}</span>{" "}
            <button className="enlace" onClick={() => ejecutar(() => patch(`/api/voz/lecciones/${l.id}`, { activa: !l.activa })).then(recargar)}>{l.activa ? "Desactivar" : "Activar"}</button>{" "}
            <button className="enlace peligro" onClick={() => ejecutar(() => borrar(`/api/voz/lecciones/${l.id}`)).then(recargar)}>Borrar</button>
          </li>
        ))}
        {!datos.lecciones.length && <li className="tenue">Aún no hay lecciones. Aparecen solas cuando apruebas un texto que has corregido.</li>}
      </ul>
      <div className="fila">
        <input placeholder="Añadir una lección a mano" value={leccion} onChange={(e) => setLeccion(e.target.value)} />
        <button className="boton secundario" disabled={!leccion.trim()} onClick={() => ejecutar(() => post("/api/voz/lecciones", { texto: leccion })).then((r) => { if (r) { setLeccion(""); recargar(); } })}>Añadir</button>
      </div>

      <h3>Ejemplos de textos tuyos</h3>
      {datos.ejemplos.map((e) => (
        <details key={e.id} className="tarjeta">
          <summary>{e.donde || "Ejemplo"} · {e.texto.slice(0, 80)}…</summary>
          <pre className="texto-previo">{e.texto}</pre>
          <button className="enlace peligro" onClick={() => ejecutar(() => borrar(`/api/voz/ejemplos/${e.id}`)).then(recargar)}>Borrar</button>
        </details>
      ))}
      <div className="caja">
        <textarea rows={4} placeholder="Pega un texto que hayas escrito tú y que suene a ti" value={ejemplo.texto} onChange={(e) => setEjemplo({ ...ejemplo, texto: e.target.value })} />
        <div className="fila">
          <input placeholder="Dónde se publicó (LinkedIn, blog…)" value={ejemplo.donde} onChange={(e) => setEjemplo({ ...ejemplo, donde: e.target.value })} />
          <button className="boton secundario" disabled={!ejemplo.texto.trim()} onClick={() => ejecutar(() => post("/api/voz/ejemplos", ejemplo), "Ejemplo guardado.").then((r) => { if (r) { setEjemplo({ texto: "", donde: "" }); recargar(); } })}>Guardar ejemplo</button>
        </div>
      </div>
    </section>
  );
}

function FichaProyecto({ p, alCambiar }) {
  const [f, setF] = useState(p);
  const [abierta, setAbierta] = useState(!p.id);
  const [ejecutar, ocupado] = useAccion();
  if (!abierta) {
    return (
      <li className={p.activo ? "" : "apagada"}>
        <button className="enlace" onClick={() => setAbierta(true)}><strong>{p.nombre}</strong></button> {p.url && <a href={p.url} target="_blank" rel="noreferrer" className="tenue">{p.url}</a>}
      </li>
    );
  }
  return (
    <li className="tarjeta">
      <input placeholder="Nombre" value={f.nombre || ""} onChange={(e) => setF({ ...f, nombre: e.target.value })} />
      <div className="fila">
        <input placeholder="Web" value={f.url || ""} onChange={(e) => setF({ ...f, url: e.target.value })} />
        <input placeholder="Demo" value={f.demo || ""} onChange={(e) => setF({ ...f, demo: e.target.value })} />
      </div>
      <textarea rows={2} placeholder="Para quién es" value={f.para || ""} onChange={(e) => setF({ ...f, para: e.target.value })} />
      <textarea rows={4} placeholder="Hechos verificados: lo único que la IA puede afirmar sobre el proyecto" value={f.hechos || ""} onChange={(e) => setF({ ...f, hechos: e.target.value })} />
      <div className="fila acciones">
        <button className="boton" disabled={ocupado || !f.nombre?.trim()} onClick={async () => {
          const r = await ejecutar(() => (p.id ? patch(`/api/proyectos/${p.id}`, f) : post("/api/proyectos", f)), "Ficha guardada.");
          if (r) { setAbierta(false); alCambiar(); }
        }}>Guardar</button>
        {p.id && <label className="tenue"><input type="checkbox" checked={f.activo} onChange={(e) => setF({ ...f, activo: e.target.checked })} /> Activo</label>}
        {p.id && <button className="enlace peligro" onClick={() => window.confirm(`¿Quitar ${p.nombre}?`) && ejecutar(() => borrar(`/api/proyectos/${p.id}`)).then(alCambiar)}>Quitar</button>}
        <button className="enlace" onClick={() => (p.id ? setAbierta(false) : alCambiar())}>Cerrar</button>
      </div>
    </li>
  );
}

function Proyectos() {
  const { datos, error, recargar } = useDatos("/api/proyectos");
  const [nuevo, setNuevo] = useState(false);
  if (!datos) return <Cargando error={error} recargar={recargar} />;
  return (
    <section>
      <div className="titular"><h2>Proyectos</h2><button className="boton secundario" onClick={() => setNuevo(true)}>Nuevo proyecto</button></div>
      <p className="tenue">Las fichas evitan que la IA invente: solo afirma lo que pone en «hechos».</p>
      <ul className="lista">
        {nuevo && <FichaProyecto p={{ activo: true }} alCambiar={() => { setNuevo(false); recargar(); }} />}
        {datos.proyectos.map((p) => <FichaProyecto key={p.id} p={p} alCambiar={recargar} />)}
      </ul>
    </section>
  );
}

function Mantenimiento() {
  const { datos, recargar } = useDatos("/api/servicios");
  const [ejecutar, ocupado] = useAccion();
  const nombres = { series: "Alargar tareas repetidas", altas: "Limpiar altas sin confirmar", pinterest: "Renovar token de Pinterest", oportunidades: "Buscar oportunidades" };
  return (
    <section>
      <h2>Trabajos automáticos</h2>
      <table className="tabla">
        <tbody>
          {Object.entries(nombres).map(([k, n]) => {
            const t = datos?.trabajos?.[k];
            return <tr key={k}><td>{n}</td><td className="tenue">{t ? `${fechaHora(t.fin)} · ${t.ok ? "bien" : `error: ${t.error}`}` : "Aún no se ha ejecutado"}</td></tr>;
          })}
        </tbody>
      </table>
      <button className="boton secundario" disabled={ocupado} onClick={() => ejecutar(() => post("/api/oportunidades/revisar"), "Revisión terminada.").then(recargar)}>{ocupado ? "Revisando la web…" : "Buscar oportunidades ahora"}</button>
    </section>
  );
}

export default function Ajustes() {
  return (
    <div className="ajustes">
      <h1>Ajustes</h1>
      <Conexiones />
      <MiVoz />
      <Proyectos />
      <Mantenimiento />
    </div>
  );
}
