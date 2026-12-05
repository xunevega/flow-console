import { useState } from "react";
import { put } from "../api.js";
import { Cargando, Enlace, NOMBRES_CANAL, fecha, hoyIso, useAccion, useDatos } from "../util.jsx";

const num = (v) => (v === null || v === undefined ? "—" : new Intl.NumberFormat("es-ES").format(v));
const NOMBRES_FUENTE = { ga4: "Web (Google Analytics)", umami: "Web (Umami)", searchConsole: "Google Search", bing: "Bing", pinterest: "Pinterest", youtube: "YouTube", newsletter: "Newsletter" };

function Cifra({ etiqueta, valor, anterior }) {
  const cambio = anterior ? Math.round(((valor - anterior) / anterior) * 100) : null;
  return (
    <div className="cifra">
      <div className="cifra-valor">{num(valor)}</div>
      <div className="tenue pequeno">{etiqueta}{cambio !== null && Number.isFinite(cambio) && <span className={cambio >= 0 ? "sube" : "baja"}> {cambio >= 0 ? "+" : ""}{cambio}%</span>}</div>
    </div>
  );
}

function Fuente({ id, f }) {
  if (!f) return null;
  if (f.estado !== "ok") {
    return (
      <article className="tarjeta fuente apagada">
        <h3>{NOMBRES_FUENTE[id]}</h3>
        <p className="tenue">{f.estado === "sin_conectar" ? "Sin conectar. " : f.estado === "error" ? "Error: " : ""}{f.detalle}</p>
        {f.estado === "sin_conectar" && <Enlace a="/ajustes">Conectar</Enlace>}
      </article>
    );
  }
  const a = f.anterior || {};
  const cifras = {
    ga4: [["Visitas", f.visitas, a.visitas], ["Personas", f.personas, a.personas], ["Páginas vistas", f.vistas, a.vistas]],
    umami: [["Visitas", f.visitas], ["Personas", f.personas], ["Páginas vistas", f.vistas]],
    searchConsole: [["Clics", f.clics, a.clics], ["Impresiones", f.impresiones, a.impresiones], ["Posición media", f.posicion]],
    bing: [["Clics", f.clics], ["Impresiones", f.impresiones]],
    pinterest: [["Impresiones", f.impresiones], ["Guardados", f.guardados], ["Clics a la web", f.clicsWeb]],
    youtube: [["Visualizaciones del mes", f.mes?.visualizaciones], ["Suscriptores nuevos", f.mes?.suscriptoresNuevos], ["Suscriptores", f.suscriptores]],
    newsletter: [["Campañas enviadas", f.campanas?.length], ["Altas confirmadas", f.altas?.confirmadas], ["Altas pedidas", f.altas?.solicitadas]],
  }[id] || [];
  return (
    <article className="tarjeta fuente">
      <h3>{NOMBRES_FUENTE[id]}</h3>
      <div className="cifras">{cifras.map(([e, v, ant]) => <Cifra key={e} etiqueta={e} valor={v} anterior={ant} />)}</div>
      {f.parcial && <p className="tenue pequeno">Solo los días de los últimos 90.</p>}
      {f.nota && <p className="tenue pequeno">{f.nota}</p>}
    </article>
  );
}

function MetricasManual({ mes, filas, recargar }) {
  const canales = ["linkedin", "instagram", "tiktok"];
  const [valores, setValores] = useState(() => Object.fromEntries(canales.map((c) => [c, filas.find((f) => f.canal === c) || {}])));
  const [ejecutar] = useAccion();
  const campos = [["publicaciones", "Publicaciones"], ["impresiones", "Impresiones"], ["interacciones", "Interacciones"], ["clics", "Clics"], ["seguidores", "Seguidores"]];
  return (
    <section>
      <h2>Datos a mano</h2>
      <p className="tenue">LinkedIn, Instagram y TikTok no dan estadísticas por API a cuentas personales. Copia aquí las cifras del mes desde cada app.</p>
      <table className="tabla">
        <thead><tr><th />{campos.map(([, e]) => <th key={e}>{e}</th>)}<th /></tr></thead>
        <tbody>
          {canales.map((c) => (
            <tr key={c}>
              <td><strong>{NOMBRES_CANAL[c]}</strong></td>
              {campos.map(([k]) => (
                <td key={k}><input type="number" min="0" className="corto" value={valores[c][k] ?? ""} onChange={(e) => setValores({ ...valores, [c]: { ...valores[c], [k]: e.target.value } })} /></td>
              ))}
              <td><button className="boton secundario" onClick={() => ejecutar(() => put("/api/resultados/manual", { ...valores[c], canal: c, mes }), "Guardado.").then(recargar)}>Guardar</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default function Resultados() {
  const [mes, setMes] = useState(hoyIso().slice(0, 7));
  const [refrescar, setRefrescar] = useState(0);
  const { datos, error, cargando, recargar } = useDatos(`/api/resultados?mes=${mes}${refrescar ? `&refrescar=1&r=${refrescar}` : ""}`, [mes, refrescar]);
  return (
    <div>
      <div className="titular">
        <h1>Resultados</h1>
        <div className="fila">
          <input type="month" value={mes} max={hoyIso().slice(0, 7)} onChange={(e) => e.target.value && setMes(e.target.value)} />
          <button className="boton secundario" disabled={cargando} onClick={() => setRefrescar(Date.now())}>{cargando ? "Consultando…" : "Actualizar"}</button>
        </div>
      </div>
      {!datos ? <Cargando error={error} recargar={recargar} /> : (
        <>
          <p className="tenue pequeno">Datos consultados {fecha(datos.generado)}.</p>
          <div className="rejilla-fuentes">
            {Object.entries(datos.fuentes).map(([id, f]) => <Fuente key={id} id={id} f={f} />)}
          </div>

          <section>
            <h2>Qué ha traído cada pieza</h2>
            <p className="tenue">Visitas a la web que llegaron desde los enlaces que Flow marca en cada publicación (requiere Google Analytics).</p>
            <table className="tabla">
              <tbody>
                {datos.piezas.map((p) => (
                  <tr key={p.pieza_id}>
                    <td><Enlace a={`/crear/pieza/${p.pieza_id}`}>{p.titulo || "Sin título"}</Enlace></td>
                    <td>{p.canales.map((c) => <span key={c.canal + c.enviada_en} className="chip pequeno">{NOMBRES_CANAL[c.canal]}{c.visitas ? ` · ${c.visitas}` : ""}</span>)}</td>
                    <td><strong>{num(p.visitas)}</strong> visitas</td>
                  </tr>
                ))}
                {!datos.piezas.length && <tr><td className="tenue">Nada publicado desde Flow este mes.</td></tr>}
              </tbody>
            </table>
          </section>

          <div className="columnas">
            {datos.fuentes.searchConsole?.consultas?.length > 0 && (
              <section>
                <h2>Búsquedas en Google</h2>
                <table className="tabla">
                  <thead><tr><th>Búsqueda</th><th>Clics</th><th>Impresiones</th><th>Posición</th></tr></thead>
                  <tbody>{datos.fuentes.searchConsole.consultas.map((c) => <tr key={c.texto}><td>{c.texto}</td><td>{num(c.clics)}</td><td>{num(c.impresiones)}</td><td>{c.posicion}</td></tr>)}</tbody>
                </table>
              </section>
            )}
            {datos.fuentes.ga4?.paginas?.length > 0 && (
              <section>
                <h2>Páginas más vistas</h2>
                <table className="tabla">
                  <tbody>{datos.fuentes.ga4.paginas.map((p) => <tr key={p.ruta}><td title={p.ruta}>{p.titulo || p.ruta}</td><td>{num(p.vistas)}</td></tr>)}</tbody>
                </table>
                <h3>De dónde vienen</h3>
                <table className="tabla">
                  <tbody>{datos.fuentes.ga4.origenes.map((o) => <tr key={o.origen}><td>{o.origen}</td><td>{num(o.visitas)}</td></tr>)}</tbody>
                </table>
              </section>
            )}
          </div>

          {datos.fuentes.newsletter?.campanas?.length > 0 && (
            <section>
              <h2>Newsletter</h2>
              <table className="tabla">
                <thead><tr><th>Asunto</th><th>Enviados</th><th>Aperturas</th><th>Clics</th><th>Bajas</th></tr></thead>
                <tbody>{datos.fuentes.newsletter.campanas.map((c) => <tr key={c.nombre + c.enviada}><td>{c.asunto}</td><td>{num(c.destinatarios)}</td><td>{num(c.aperturas)}</td><td>{num(c.clics)}</td><td>{num(c.bajas)}</td></tr>)}</tbody>
              </table>
            </section>
          )}
          <MetricasManual key={mes + datos.generado} mes={mes} filas={datos.manual} recargar={recargar} />
        </>
      )}
    </div>
  );
}
