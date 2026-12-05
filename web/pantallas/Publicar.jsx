import { useState } from "react";
import { borrar, patch, post } from "../api.js";
import { Cargando, Enlace, Estado, NOMBRES_CANAL, fechaDia, fechaHora, hora, hoyIso, useAccion, useDatos } from "../util.jsx";

const sumar = (iso, dias) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};
const lunes = (iso) => sumar(iso, -((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7));
const diaMadrid = (v) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date(v));

function FormTarea({ tarea, alCerrar }) {
  const [t, setT] = useState({ titulo: "", notas: "", fecha: hoyIso(), hora: "", duracion: 60, ...tarea });
  const [repetir, setRepetir] = useState(tarea?.repeticion?.cada || "");
  const [hasta, setHasta] = useState(tarea?.repeticion?.hasta || "");
  const [ejecutar, ocupado] = useAccion();
  const enSerie = Boolean(tarea?.serie_id);
  const guardar = async (alcance) => {
    const cuerpo = { titulo: t.titulo, notas: t.notas, fecha: t.fecha, hora: t.hora, duracion: t.duracion };
    const r = await ejecutar(() => (tarea?.id
      ? patch(`/api/tareas/${tarea.id}`, { ...cuerpo, alcance })
      : post("/api/tareas", { ...cuerpo, repeticion: repetir ? { cada: repetir, hasta: hasta || null } : null })), "Guardada.");
    if (r) alCerrar(true);
  };
  const quitar = async (alcance) => {
    const r = await ejecutar(() => borrar(`/api/tareas/${tarea.id}${alcance ? `?alcance=${alcance}` : ""}`), "Borrada.");
    if (r) alCerrar(true);
  };
  return (
    <div className="tarjeta">
      <input placeholder="Tarea" value={t.titulo} autoFocus onChange={(e) => setT({ ...t, titulo: e.target.value })} />
      <div className="fila">
        <input type="date" value={t.fecha} onChange={(e) => setT({ ...t, fecha: e.target.value })} />
        <input type="time" value={t.hora} onChange={(e) => setT({ ...t, hora: e.target.value })} />
        {!tarea?.id && (
          <select value={repetir} onChange={(e) => setRepetir(e.target.value)}>
            <option value="">No se repite</option>
            <option value="dia">Cada día</option>
            <option value="semana">Cada semana</option>
            <option value="mes">Cada mes</option>
          </select>
        )}
        {!tarea?.id && repetir && <label className="tenue">hasta <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} /></label>}
      </div>
      <textarea rows={2} placeholder="Notas" value={t.notas} onChange={(e) => setT({ ...t, notas: e.target.value })} />
      <div className="fila acciones">
        <button className="boton" disabled={ocupado || !t.titulo.trim()} onClick={() => guardar()}>{enSerie ? "Guardar solo esta" : "Guardar"}</button>
        {enSerie && <button className="boton secundario" disabled={ocupado} onClick={() => guardar("siguientes")}>Guardar esta y las siguientes</button>}
        {tarea?.id && <button className="enlace peligro" onClick={() => quitar()}>Borrar{enSerie ? " solo esta" : ""}</button>}
        {enSerie && <button className="enlace peligro" onClick={() => quitar("siguientes")}>Borrar esta y las siguientes</button>}
        <button className="enlace" onClick={() => alCerrar(false)}>Cancelar</button>
      </div>
    </div>
  );
}

function Calendario() {
  const [inicio, setInicio] = useState(lunes(hoyIso()));
  const fin = sumar(inicio, 13);
  const { datos, error, recargar } = useDatos(`/api/tareas?desde=${inicio}&hasta=${fin}`, [inicio]);
  const [editando, setEditando] = useState(null);
  const [ejecutar] = useAccion();
  const dias = Array.from({ length: 14 }, (_, i) => sumar(inicio, i));
  const hoy = hoyIso();
  return (
    <section>
      <div className="titular">
        <h2>Calendario</h2>
        <div className="fila">
          <button className="boton secundario" onClick={() => setInicio(sumar(inicio, -7))}>←</button>
          <button className="boton secundario" onClick={() => setInicio(lunes(hoyIso()))}>Esta semana</button>
          <button className="boton secundario" onClick={() => setInicio(sumar(inicio, 7))}>→</button>
          <button className="boton" onClick={() => setEditando({})}>Nueva tarea</button>
        </div>
      </div>
      {editando && <FormTarea tarea={editando.id ? editando : null} alCerrar={(c) => { setEditando(null); if (c) recargar(); }} />}
      {!datos ? <Cargando error={error} recargar={recargar} /> : (
        <div className="calendario">
          {dias.map((d) => {
            const tareas = datos.tareas.filter((t) => t.fecha === d);
            const pubs = datos.publicaciones.filter((p) => diaMadrid(p.programada_para || p.enviada_en) === d);
            return (
              <div key={d} className={`dia ${d === hoy ? "hoy" : ""} ${d < hoy ? "pasado" : ""}`}>
                <div className="dia-cabeza" onDoubleClick={() => setEditando({ fecha: d })}>{fechaDia(d)}</div>
                {pubs.map((p) => (
                  <Enlace key={p.id} a={`/crear/pieza/${p.pieza_id}`} className={`evento pub ${p.estado}`}>
                    {hora(p.programada_para || p.enviada_en)} {NOMBRES_CANAL[p.canal]}: {p.titulo || "Sin título"}
                  </Enlace>
                ))}
                {tareas.map((t) => (
                  <div key={t.id} className={`evento tarea ${t.hecha ? "hecha" : ""}`}>
                    <input type="checkbox" checked={t.hecha} onChange={() => ejecutar(() => patch(`/api/tareas/${t.id}`, { hecha: !t.hecha })).then(recargar)} />
                    <button className="enlace" onClick={() => setEditando(t)}>{t.hora && `${t.hora} `}{t.titulo}{t.serie_id ? " ↻" : ""}</button>
                  </div>
                ))}
                <button className="enlace mas" onClick={() => setEditando({ fecha: d })}>+</button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function Cola() {
  const { datos, error, recargar } = useDatos("/api/envios");
  const [ejecutar] = useAccion();
  if (!datos) return <Cargando error={error} recargar={recargar} />;
  const grupos = [
    ["Fallidas", datos.envios.filter((v) => v.estado === "fallida")],
    ["Para publicar a mano", datos.envios.filter((v) => v.estado === "manual_pendiente")],
    ["Programadas", datos.envios.filter((v) => ["programada", "enviando"].includes(v.estado)).sort((a, b) => new Date(a.programada_para) - new Date(b.programada_para))],
    ["Publicadas", datos.envios.filter((v) => v.estado === "enviada").slice(0, 30)],
  ];
  return (
    <section>
      <h2>Cola de publicación</h2>
      {grupos.map(([titulo, lista]) => lista.length > 0 && (
        <div key={titulo}>
          <h3>{titulo}</h3>
          <table className="tabla">
            <tbody>
              {lista.map((v) => (
                <tr key={v.id}>
                  <td className="tenue">{fechaHora(v.enviada_en || v.programada_para)}</td>
                  <td><strong>{NOMBRES_CANAL[v.canal]}</strong></td>
                  <td><Enlace a={`/crear/pieza/${v.pieza_id}`}>{v.pieza_titulo || "Sin título"}</Enlace>{v.error && <div className="error pequeno">{v.error}</div>}</td>
                  <td><Estado estado={v.estado} /></td>
                  <td>
                    {v.url_publica && <a href={v.url_publica} target="_blank" rel="noreferrer">ver ↗</a>}
                    {v.estado === "programada" && <button className="enlace" onClick={() => ejecutar(() => post(`/api/versiones/${v.id}/desaprobar`), "Vuelve a borrador.").then(recargar)}>Parar</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      {!datos.envios.length && <div className="vacio">No hay nada en la cola. Aprueba una versión desde una pieza y aparecerá aquí.</div>}
    </section>
  );
}

export default function Publicar() {
  return (
    <div>
      <h1>Publicar</h1>
      <Calendario />
      <Cola />
    </div>
  );
}
