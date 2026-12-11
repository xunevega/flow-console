import { useState } from "react";
import { patch, post } from "../api.js";
import { Cargando, Enlace, Estado, NOMBRES_CANAL, fechaDia, hora, hoyIso, navegar, useAccion, useAviso, useDatos } from "../util.jsx";

function PublicarAMano({ v, abrir, alTerminar }) {
  const avisar = useAviso();
  const [url, setUrl] = useState("");
  const [ejecutar, ocupado] = useAccion();
  const copiar = async () => {
    await navigator.clipboard.writeText(v.texto || "");
    avisar("Texto copiado.");
  };
  const archivo = v.video_url || v.imagen_url;
  return (
    <article className="tarjeta">
      <div className="tarjeta-cabeza">
        <strong>{NOMBRES_CANAL[v.canal]}</strong> · <Enlace a={`/crear/pieza/${v.pieza_id}`}>{v.pieza_titulo || "Sin título"}</Enlace>
      </div>
      <pre className="texto-previo">{v.texto}</pre>
      <div className="fila">
        <button className="boton secundario" onClick={copiar}>Copiar texto</button>
        {archivo && <a className="boton secundario" href={archivo} download>Descargar {v.video_url ? "vídeo" : "imagen"}</a>}
        {abrir && <a className="boton secundario" href={abrir} target="_blank" rel="noreferrer">Abrir {NOMBRES_CANAL[v.canal]} ↗</a>}
      </div>
      <div className="fila">
        <input placeholder="Enlace de la publicación (opcional)" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button className="boton" disabled={ocupado} onClick={async () => {
          if (await ejecutar(() => post(`/api/versiones/${v.id}/publicada`, { url }), "Marcada como publicada.")) alTerminar();
        }}>Ya está publicada</button>
      </div>
    </article>
  );
}

function Fallida({ v, alTerminar }) {
  const [ejecutar, ocupado] = useAccion();
  const incierta = /no se sabe si llegó/.test(v.error || "");
  return (
    <article className="tarjeta alerta">
      <div className="tarjeta-cabeza">
        <strong>{NOMBRES_CANAL[v.canal]}</strong> · <Enlace a={`/crear/pieza/${v.pieza_id}`}>{v.pieza_titulo || "Sin título"}</Enlace>
      </div>
      <p className="error">{v.error}</p>
      <div className="fila">
        {!incierta && <button className="boton" disabled={ocupado} onClick={async () => { if (await ejecutar(() => post(`/api/versiones/${v.id}/reintentar`), "Reintentando.")) alTerminar(); }}>Reintentar</button>}
        {incierta && <button className="boton secundario" disabled={ocupado} onClick={async () => { if (await ejecutar(() => post(`/api/versiones/${v.id}/reintentar`), "Reintentando.")) alTerminar(); }}>No salió: reintentar</button>}
        <button className="boton secundario" disabled={ocupado} onClick={async () => { if (await ejecutar(() => post(`/api/versiones/${v.id}/publicada`, {}), "Marcada como publicada.")) alTerminar(); }}>Sí salió: marcar publicada</button>
      </div>
    </article>
  );
}

function Tareas({ tareas, atrasadas, recargar }) {
  const [titulo, setTitulo] = useState("");
  const [ejecutar] = useAccion();
  const marcar = (t) => ejecutar(() => patch(`/api/tareas/${t.id}`, { hecha: !t.hecha })).then(recargar);
  const Linea = ({ t, conFecha }) => (
    <li className={t.hecha ? "hecha" : ""}>
      <label><input type="checkbox" checked={t.hecha} onChange={() => marcar(t)} /> {t.hora && <span className="tenue">{t.hora}</span>} {t.titulo}</label>
      {conFecha && <span className="tenue"> · {fechaDia(t.fecha)}</span>}
    </li>
  );
  return (
    <section>
      <h2>Tareas</h2>
      <ul className="lista-tareas">
        {tareas.map((t) => <Linea key={t.id} t={t} />)}
        {!tareas.length && <li className="tenue">Nada apuntado para hoy.</li>}
      </ul>
      {atrasadas.length > 0 && (
        <>
          <h3>Pendientes de días anteriores</h3>
          <ul className="lista-tareas">{atrasadas.map((t) => <Linea key={t.id} t={t} conFecha />)}</ul>
        </>
      )}
      <form className="fila" onSubmit={async (e) => {
        e.preventDefault();
        if (!titulo.trim()) return;
        if (await ejecutar(() => post("/api/tareas", { titulo, fecha: hoyIso() }))) { setTitulo(""); recargar(); }
      }}>
        <input placeholder="Añadir tarea para hoy" value={titulo} onChange={(e) => setTitulo(e.target.value)} />
        <button className="boton secundario">Añadir</button>
      </form>
    </section>
  );
}

export default function Hoy() {
  const { datos, error, recargar } = useDatos("/api/hoy");
  const { datos: canales } = useDatos("/api/canales");
  const [ejecutar] = useAccion();
  if (!datos) return <Cargando error={error} recargar={recargar} />;
  const abrir = Object.fromEntries((canales || []).map((c) => [c.id, c.abrir]));
  const nada = !datos.fallidas.length && !datos.aMano.length && !datos.salenHoy.length && !datos.borradores.length;
  return (
    <div className="hoy">
      <h1>Pendientes, {fechaDia(datos.fecha)}</h1>
      {datos.desconectados.length > 0 && (
        <div className="banda ambar">
          Sin conexión: {datos.desconectados.map((c) => c.nombre).join(", ")}. <Enlace a="/ajustes">Revisar en Ajustes</Enlace>
        </div>
      )}
      <div className="columnas">
        <div>
          {datos.fallidas.length > 0 && <section><h2>Necesita tu atención</h2>{datos.fallidas.map((v) => <Fallida key={v.id} v={v} alTerminar={recargar} />)}</section>}
          {datos.aMano.length > 0 && <section><h2>Para publicar a mano</h2>{datos.aMano.map((v) => <PublicarAMano key={v.id} v={v} abrir={abrir[v.canal]} alTerminar={recargar} />)}</section>}
          {(datos.salenHoy.length > 0 || datos.publicadasHoy.length > 0) && (
            <section>
              <h2>Publicaciones de hoy</h2>
              <ul className="lista">
                {[...datos.publicadasHoy, ...datos.salenHoy].map((v) => (
                  <li key={v.id}>
                    <span className="tenue">{hora(v.enviada_en || v.programada_para)}</span> <strong>{NOMBRES_CANAL[v.canal]}</strong> · <Enlace a={`/crear/pieza/${v.pieza_id}`}>{v.pieza_titulo || "Sin título"}</Enlace> <Estado estado={v.estado} />
                    {v.url_publica && <> · <a href={v.url_publica} target="_blank" rel="noreferrer">ver ↗</a></>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {datos.borradores.length > 0 && (
            <section>
              <h2>Borradores sin aprobar</h2>
              <ul className="lista">
                {datos.borradores.map((p) => <li key={p.id}><Enlace a={`/crear/pieza/${p.id}`}>{p.titulo || "Sin título"}</Enlace> <span className="tenue">· {p.versiones} {p.versiones === 1 ? "versión" : "versiones"}</span></li>)}
              </ul>
            </section>
          )}
          {nada && <div className="vacio">Todo en orden: no hay nada pendiente de publicar. <Enlace a="/crear">Crear una pieza</Enlace></div>}
        </div>
        <div>
          <Tareas tareas={datos.tareas} atrasadas={datos.atrasadas} recargar={recargar} />
          {datos.oportunidades.length > 0 && (
            <section>
              <h2>Oportunidades</h2>
              {datos.oportunidades.map((o) => (
                <article key={o.id} className="tarjeta">
                  <strong>{o.titulo}</strong>
                  <p className="tenue">{o.detalle}</p>
                  <div className="fila">
                    {o.tipo === "seo" && <button className="boton secundario" onClick={async () => { const r = await ejecutar(() => post(`/api/oportunidades/${o.id}/pieza`)); if (r) navegar(`/crear/pieza/${r.pieza_id}`); }}>Escribir sobre esto</button>}
                    {o.tipo === "enlace_roto" && <button className="boton secundario" onClick={async () => { await ejecutar(() => patch(`/api/oportunidades/${o.id}`, { estado: "hecha" })); recargar(); }}>Ya lo arreglé</button>}
                    <button className="enlace" onClick={async () => { await ejecutar(() => patch(`/api/oportunidades/${o.id}`, { estado: "descartada" })); recargar(); }}>Descartar</button>
                  </div>
                </article>
              ))}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
