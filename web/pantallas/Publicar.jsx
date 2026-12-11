import { useEffect, useMemo, useState } from "react";
import { borrar, patch, post } from "../api.js";
import "../calendario.css";
import {
  CabezaSeccion, Cargando, Enlace, Estado, ESTADOS, NOMBRES_CANAL, Pagina, fechaDia, fechaHora,
  fechaLarga, hoyIso, nombreMes, tonoCanal, useAccion, useDatos,
} from "../util.jsx";

/* ------------------------------------------------------------------ fechas */

const ALTO_HORA = 52;
const HORA_INICIO = 8;
const HORA_FIN = 21;
const DIAS_CORTOS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

const aFecha = (iso) => new Date(`${iso}T12:00:00Z`);
const sumarDias = (iso, dias) => {
  const d = aFecha(iso);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};
const diaSemanaIso = (iso) => (aFecha(iso).getUTCDay() + 6) % 7; // 0 = lunes
const lunesDe = (iso) => sumarDias(iso, -diaSemanaIso(iso));
const primerDiaMes = (iso) => `${iso.slice(0, 7)}-01`;
const mesVecino = (iso, salto) => {
  const d = aFecha(primerDiaMes(iso));
  d.setUTCMonth(d.getUTCMonth() + salto);
  return d.toISOString().slice(0, 10);
};
const pad = (n) => String(n).padStart(2, "0");
const textoHora = (minutos) => `${pad(Math.floor(minutos / 60))}:${pad(minutos % 60)}`;
const minutosMadrid = () => {
  const p = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date());
  const o = Object.fromEntries(p.map((x) => [x.type, x.value]));
  return Number(o.hour) * 60 + Number(o.minute);
};

// Fecha (YYYY-MM-DD) y minutos del día en hora de Madrid para un instante ISO.
function partesMadrid(instante) {
  const p = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(instante));
  const o = Object.fromEntries(p.map((x) => [x.type, x.value]));
  return { fecha: `${o.year}-${o.month}-${o.day}`, minutos: Number(o.hour) * 60 + Number(o.minute) };
}

/* ----------------------------------------------------------------- eventos */

// Traduce tareas y publicaciones a un único tipo de evento con día y minutos.
function listaEventos(datos) {
  if (!datos) return [];
  const publicaciones = (datos.publicaciones || []).map((p) => {
    const m = partesMadrid(p.programada_para || p.enviada_en);
    return {
      clave: `pub-${p.id}`, tipo: "publicacion", id: p.id, fecha: m.fecha, minutos: m.minutos,
      duracion: 30, titulo: p.titulo || "Sin título", canal: p.canal, estado: p.estado,
      pieza_id: p.pieza_id, original: p,
    };
  });
  const tareas = (datos.tareas || []).map((t) => {
    const [h, m] = (t.hora || "").split(":").map(Number);
    return {
      clave: `tarea-${t.id}`, tipo: "tarea", id: t.id, fecha: t.fecha,
      minutos: t.hora ? h * 60 + m : null, duracion: Number(t.duracion) || 60,
      titulo: t.titulo, hecha: t.hecha, serie_id: t.serie_id, original: t,
    };
  });
  return [...publicaciones, ...tareas];
}

const porHora = (a, b) => (a.minutos ?? -1) - (b.minutos ?? -1) || a.titulo.localeCompare(b.titulo, "es");

const tonoDe = (e) => (e.tipo === "publicacion" ? tonoCanal(e.canal) : "tarea");
const estiloTono = (e) => ({
  "--tono": e.tipo === "publicacion" ? `var(--${tonoCanal(e.canal)})` : "var(--tenue)",
  "--tono-claro": e.tipo === "publicacion" ? `var(--${tonoCanal(e.canal)}-claro)` : "var(--papel)",
});

// Reparte los eventos solapados en carriles. Cada grupo de solapes se calcula aparte:
// una tarea a las 10:00 no se estrecha porque a las 18:00 haya dos publicaciones.
function colocar(eventos) {
  const orden = [...eventos].sort((a, b) => a.minutos - b.minutos || b.duracion - a.duracion);
  const salida = [];
  let grupo = [];
  let finGrupo = -1;
  const cerrar = () => {
    const fines = [];
    for (const e of grupo) {
      const fin = e.minutos + Math.max(e.duracion, 15);
      let carril = fines.findIndex((f) => f <= e.minutos);
      if (carril === -1) { carril = fines.length; fines.push(fin); } else { fines[carril] = fin; }
      e.carril = carril;
    }
    for (const e of grupo) { e.carriles = Math.max(1, fines.length); salida.push(e); }
    grupo = [];
    finGrupo = -1;
  };
  for (const e of orden) {
    if (grupo.length && e.minutos >= finGrupo) cerrar();
    grupo.push(e);
    finGrupo = Math.max(finGrupo, e.minutos + Math.max(e.duracion, 15));
  }
  if (grupo.length) cerrar();
  return salida;
}

/* ------------------------------------------------------------- piezas UI */

function ChipEvento({ e, alAbrir }) {
  return (
    <button
      type="button"
      className={`chip-ev ${e.tipo} ${e.hecha ? "hecha" : ""}`}
      style={estiloTono(e)}
      onClick={(ev) => { ev.stopPropagation(); alAbrir(e); }}
      title={`${e.tipo === "publicacion" ? NOMBRES_CANAL[e.canal] : "Tarea"} · ${e.titulo}`}
    >
      {e.tipo === "tarea" && <span className="chip-marca" aria-hidden="true">{e.hecha ? "✓" : "□"}</span>}
      {e.estado === "fallida" && <span className="ev-alerta" title="Falló">!</span>}
      {e.minutos !== null && <span className="chip-hora">{textoHora(e.minutos)}</span>}
      <span className="chip-titulo">{e.titulo}</span>
    </button>
  );
}

function BloqueEvento({ e, alAbrir, horaInicio = HORA_INICIO, horaFin = HORA_FIN }) {
  const margen = (horaFin - horaInicio) * ALTO_HORA;
  const altura = Math.max(24, (e.duracion / 60) * ALTO_HORA);
  const meta = e.tipo === "publicacion"
    ? `${NOMBRES_CANAL[e.canal]}${e.estado ? ` · ${ESTADOS[e.estado]?.[0] || e.estado}` : ""}`
    : (e.original?.notas || "Tarea");
  const top = Math.max(0, Math.min(((e.minutos - horaInicio * 60) / 60) * ALTO_HORA, margen - altura));
  const ancho = 100 / e.carriles;
  return (
    <button
      type="button"
      className={`ev ${e.tipo} ${e.hecha ? "hecha" : ""} ${e.carriles > 1 ? "angosto" : ""}`}
      style={{
        ...estiloTono(e),
        top: `${top}px`,
        height: `${altura - 2}px`,
        left: `calc(${e.carril * ancho}% + 2px)`,
        width: `calc(${ancho}% - 5px)`,
      }}
      onClick={(ev) => { ev.stopPropagation(); alAbrir(e); }}
      title={`${textoHora(e.minutos)} · ${e.tipo === "publicacion" ? NOMBRES_CANAL[e.canal] : "Tarea"} · ${e.titulo}`}
    >
      <span className="ev-linea">
        {e.tipo === "tarea" && <span className="ev-marca" aria-hidden="true">{e.hecha ? "✓" : "□"}</span>}
        {e.estado === "fallida" && <span className="ev-alerta" title="Falló">!</span>}
        <span className="ev-hora">{textoHora(e.minutos)}</span>
        <span className="ev-titulo">{e.titulo}</span>
      </span>
      {altura >= 44 && <span className="ev-meta">{meta}</span>}
    </button>
  );
}

function Panel({ etiqueta, titulo, alCerrar, children, pie }) {
  useEffect(() => {
    const escuchar = (ev) => { if (ev.key === "Escape") alCerrar(); };
    window.addEventListener("keydown", escuchar);
    return () => window.removeEventListener("keydown", escuchar);
  }, [alCerrar]);
  return (
    <aside className="panel" role="dialog" aria-label={titulo}>
      <header className="panel-cabeza">
        <div>
          {etiqueta && <p className="etiqueta">{etiqueta}</p>}
          <h2>{titulo}</h2>
        </div>
        <button type="button" className="cerrar" onClick={alCerrar} aria-label="Cerrar">×</button>
      </header>
      <div className="panel-cuerpo">{children}</div>
      {pie && <div className="panel-pie">{pie}</div>}
    </aside>
  );
}

/* ---------------------------------------------------------------- la tarea */

function FormTarea({ tarea, fecha, hora: horaInicial, alCerrar }) {
  const [t, setT] = useState(() => ({
    titulo: "", notas: "", duracion: 60, ...(tarea || {}),
    fecha: tarea?.fecha || fecha || hoyIso(),
    hora: tarea?.hora ?? horaInicial ?? "",
  }));
  const [repetir, setRepetir] = useState(tarea?.repeticion?.cada || "");
  const [hasta, setHasta] = useState(tarea?.repeticion?.hasta || "");
  const [ejecutar, ocupado] = useAccion();
  const enSerie = Boolean(tarea?.serie_id);

  const guardar = async (alcance) => {
    const cuerpo = { titulo: t.titulo.trim(), notas: t.notas, fecha: t.fecha, hora: t.hora, duracion: Number(t.duracion) || 60, ...(tarea?.id ? {hecha: Boolean(t.hecha)} : {}) };
    const r = await ejecutar(() => (tarea?.id
      ? patch(`/api/tareas/${tarea.id}`, { ...cuerpo, alcance })
      : post("/api/tareas", { ...cuerpo, repeticion: repetir ? { cada: repetir, hasta: hasta || null } : null })), "Tarea guardada.");
    if (r) alCerrar(true);
  };
  const quitar = async (alcance) => {
    const r = await ejecutar(() => borrar(`/api/tareas/${tarea.id}${alcance ? `?alcance=${alcance}` : ""}`), "Tarea borrada.");
    if (r) alCerrar(true);
  };

  return (
    <form className="form-tarea" onSubmit={(ev) => { ev.preventDefault(); if (t.titulo.trim()) guardar(); }}>
      <label className="campo">
        <span>Tarea</span>
        <input placeholder="Qué hay que hacer" value={t.titulo} autoFocus onChange={(ev) => setT({ ...t, titulo: ev.target.value })} />
      </label>
      <div className="campos-2">
        <label className="campo">
          <span>Día</span>
          <input type="date" value={t.fecha} onChange={(ev) => setT({ ...t, fecha: ev.target.value })} />
        </label>
        <label className="campo">
          <span>Hora</span>
          <input type="time" value={t.hora || ""} onChange={(ev) => setT({ ...t, hora: ev.target.value })} />
        </label>
      </div>
      <div className="campos-2">
        <label className="campo">
          <span>Duración (min)</span>
          <input type="number" min="5" max="1440" step="5" value={t.duracion ?? 60} onChange={(ev) => setT({ ...t, duracion: ev.target.value })} />
        </label>
        {!tarea?.id && (
          <label className="campo">
            <span>Se repite</span>
            <select value={repetir} onChange={(ev) => setRepetir(ev.target.value)}>
              <option value="">No se repite</option>
              <option value="dia">Cada día</option>
              <option value="semana">Cada semana</option>
              <option value="mes">Cada mes</option>
            </select>
          </label>
        )}
      </div>
      {!tarea?.id && repetir && (
        <label className="campo">
          <span>Repetir hasta (opcional)</span>
          <input type="date" value={hasta} onChange={(ev) => setHasta(ev.target.value)} />
        </label>
      )}
      {tarea?.id && <label className="cal-completada"><input type="checkbox" checked={Boolean(t.hecha)} onChange={ev => setT({...t, hecha: ev.target.checked})} />Tarea completada</label>}
      <label className="campo">
        <span>Notas</span>
        <textarea rows={3} placeholder="Detalles, enlaces, recordatorios" value={t.notas} onChange={(ev) => setT({ ...t, notas: ev.target.value })} />
      </label>
      <div className="acciones-form">
        <button className="boton" type="submit" disabled={ocupado || !t.titulo.trim()}>{enSerie ? "Guardar solo esta" : tarea?.id ? "Guardar" : "Crear tarea"}</button>
        {enSerie && <button className="boton secundario" type="button" disabled={ocupado} onClick={() => guardar("siguientes")}>Guardar esta y las siguientes</button>}
        <button className="boton terciario" type="button" onClick={() => alCerrar(false)}>Cancelar</button>
      </div>
      {tarea?.id && (
        <div className="acciones-form">
          <button className="enlace peligro" type="button" onClick={() => quitar()}>Borrar{enSerie ? " solo esta" : " tarea"}</button>
          {enSerie && <button className="enlace peligro" type="button" onClick={() => quitar("siguientes")}>Borrar esta y las siguientes</button>}
        </div>
      )}
    </form>
  );
}

/* ---------------------------------------------------------------- el día */

function AgendaDia({ fecha, eventos, alAbrirEvento }) {
  const delDia = eventos.filter((e) => e.fecha === fecha).sort(porHora);
  if (!delDia.length) return <p className="vacio">Nada para este día.</p>;
  return (
    <ul className="agenda">
      {delDia.map((e) => (
        <li key={e.clave}>
          <button type="button" className="fila-ev" onClick={() => alAbrirEvento(e)}>
            <span className="hora-ev">{e.minutos === null ? "Día" : textoHora(e.minutos)}</span>
            <span className="cuerpo-ev">
              <span className={`titulo-ev ${e.hecha ? "hecho" : ""}`}>{e.titulo}</span>
              <span className="meta-ev">
                <span className={`punto tono-${tonoDe(e)}`} />
                {e.tipo === "publicacion" ? NOMBRES_CANAL[e.canal] : "Tarea"}
                {e.tipo === "publicacion" && e.estado && <Estado estado={e.estado} />}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------ vista mes */

function VistaMes({ inicio, eventos, hoy, mes, alAbrirDia, alAbrirEvento }) {
  const dias = Array.from({ length: 42 }, (_, i) => sumarDias(inicio, i));
  return (
    <div className="solo-ancho">
      <div className="mes-semanas" aria-hidden="true">
        {DIAS_CORTOS.map((d) => <span key={d}>{d}</span>)}
      </div>
      <div className="mes-rejilla" role="grid" aria-label={`Calendario de ${mes}`}>
        {dias.map((d) => {
          const delDia = eventos.filter((e) => e.fecha === d).sort(porHora);
          const fuera = d.slice(0, 7) !== mes.slice(0, 7);
          const visibles = delDia.slice(0, 3);
          return (
            <div
              key={d}
              role="gridcell"
              className={`mes-dia ${fuera ? "fuera" : ""} ${d === hoy ? "hoy" : ""}`}
              onClick={() => alAbrirDia(d)}
            >
              <div className="mes-num">
                <button
                  type="button"
                  className="numero"
                  onClick={(ev) => { ev.stopPropagation(); alAbrirDia(d); }}
                  aria-label={`Ver el ${fechaDia(d)}`}
                >
                  {Number(d.slice(8))}
                </button>
                {delDia.length > 0 && <span className="cuenta-dia">{delDia.length}</span>}
              </div>
              <div className="mes-eventos">
                {visibles.map((e) => <ChipEvento key={e.clave} e={e} alAbrir={alAbrirEvento} />)}
                {delDia.length > visibles.length && (
                  <button
                    type="button"
                    className="mes-mas"
                    onClick={(ev) => { ev.stopPropagation(); alAbrirDia(d); }}
                  >
                    +{delDia.length - visibles.length} más
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------- vista semana */

function VistaSemana({ inicio, eventos, hoy, alAbrirDia, alAbrirEvento, alNuevaTarea, numeroDias = 7 }) {
  const dias = Array.from({ length: numeroDias }, (_, i) => sumarDias(inicio, i));
  // El rango horario se ajusta a lo que hay: nunca recorta una tarea de madrugada o de noche.
  const conHora = eventos.filter((e) => e.minutos !== null);
  const primero = conHora.length ? Math.min(...conHora.map((e) => e.minutos)) : HORA_INICIO * 60;
  const ultimo = conHora.length ? Math.max(...conHora.map((e) => e.minutos + Math.max(e.duracion, 24))) : HORA_FIN * 60;
  const horaInicio = Math.min(HORA_INICIO, Math.floor(primero / 60));
  const horaFin = Math.max(HORA_FIN, Math.ceil(ultimo / 60));
  const totalAlto = (horaFin - horaInicio) * ALTO_HORA;
  const horas = Array.from({ length: horaFin - horaInicio + 1 }, (_, i) => horaInicio + i);
  const ahora = minutosMadrid();
  const [minutoActual, setMinutoActual] = useState(ahora);
  useEffect(() => {
    const t = setInterval(() => setMinutoActual(minutosMadrid()), 60000);
    return () => clearInterval(t);
  }, []);

  const delDia = (d) => eventos.filter((e) => e.fecha === d);
  const nuevaEnHueco = (d, ev) => {
    if (ev.target.closest(".ev, .chip-ev")) return;
    const caja = ev.currentTarget.getBoundingClientRect();
    const y = Math.max(0, Math.min(ev.clientY - caja.top, totalAlto));
    const minutos = Math.round((y / ALTO_HORA * 60 + horaInicio * 60) / 15) * 15;
    const valido = Math.max(0, Math.min(23 * 60 + 45, minutos));
    alNuevaTarea(d, textoHora(valido));
  };

  return (
    <div className="solo-ancho semana-scroll">
      <div className={`semana ${numeroDias === 1 ? "vista-dia" : ""}`} style={{"--dias": numeroDias}}>
        <div className="semana-fila semana-cab">
          <div className="semana-gutter" />
          {dias.map((d) => (
            <div key={d} className={`semana-cab-celda ${d === hoy ? "hoy" : ""}`}>
              <button type="button" className="dia-nombre" onClick={() => alAbrirDia(d)}>{DIAS_CORTOS[diaSemanaIso(d)]}</button>
              <span className="dia-numero">{Number(d.slice(8))}</span>
              {d === hoy && <span className="dia-marca">hoy</span>}
            </div>
          ))}
        </div>

        <div className="semana-fila semana-todo-fila">
          <div className="semana-gutter" title="Tareas sin hora">Día</div>
          {dias.map((d) => (
            <div key={d} className="semana-todo" onClick={() => alNuevaTarea(d, "")}>
              {delDia(d).filter((e) => e.minutos === null).sort(porHora).map((e) => (
                <ChipEvento key={e.clave} e={e} alAbrir={alAbrirEvento} />
              ))}
            </div>
          ))}
        </div>

        <div className="semana-fila semana-cuerpo">
          <div className="semana-gutter horas">
            {horas.map((h) => <div key={h} className="semana-hora">{pad(h)}:00</div>)}
          </div>
          {dias.map((d) => {
            const conHora = colocar(delDia(d).filter((e) => e.minutos !== null));
            return (
              <div key={d} className={`semana-col ${d === hoy ? "hoy" : ""}`} style={{ height: totalAlto }} onClick={(ev) => nuevaEnHueco(d, ev)}>
                {conHora.map((e) => <BloqueEvento key={e.clave} e={e} alAbrir={alAbrirEvento} horaInicio={horaInicio} horaFin={horaFin} />)}
              </div>
            );
          })}
          {dias.includes(hoy) && minutoActual >= horaInicio * 60 && minutoActual <= horaFin * 60 && (
            <div className="ahora" style={{ top: `${((minutoActual - horaInicio * 60) / 60) * ALTO_HORA}px`, left: `calc(${100 * dias.indexOf(hoy) / numeroDias}% + ${58 * (1 - dias.indexOf(hoy) / numeroDias)}px)`, width: `calc(${100 / numeroDias}% - ${58 / numeroDias}px)` }} />
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------- lista para móvil */

function ListaDias({ dias, eventos, hoy, alAbrirDia, alAbrirEvento }) {
  const conAlgo = dias.filter((d) => d === hoy || eventos.some((e) => e.fecha === d));
  if (!conAlgo.length) return <div className="vacio">Nada programado en estas fechas.</div>;
  return (
    <div className="mes-lista">
      {conAlgo.map((d) => (
        <div key={d} className={`dia-fila ${d === hoy ? "hoy" : ""}`} onClick={() => alAbrirDia(d)}>
          <div className="dia-fecha">
            <strong>{Number(d.slice(8))}</strong>
            <span>{DIAS_CORTOS[(new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7]}</span>
          </div>
          <div className="mes-eventos">
            {eventos.filter((e) => e.fecha === d).sort(porHora).map((e) => (
              <ChipEvento key={e.clave} e={e} alAbrir={alAbrirEvento} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------ calendario */

export function Calendario() {
  const [vista, setVista] = useState("semana");
  const [mes, setMes] = useState(hoyIso);
  const [panel, setPanel] = useState(null);
  const hoy = hoyIso();

  const inicio = vista === "mes" ? lunesDe(primerDiaMes(mes)) : vista === "dia" ? mes : lunesDe(mes);
  const totalDias = vista === "mes" ? 42 : vista === "dia" ? 1 : 7;
  const fin = sumarDias(inicio, totalDias - 1);
  const { datos, error, recargar } = useDatos(`/api/tareas?desde=${inicio}&hasta=${fin}`, [inicio, fin]);
  const eventos = useMemo(() => listaEventos(datos), [datos]);

  const visible = eventos.filter((e) => e.fecha >= inicio && e.fecha <= fin);
  const cuentaMes = eventos.filter((e) => e.fecha.slice(0, 7) === mes.slice(0, 7));
  const publicaciones = (vista === "mes" ? cuentaMes : visible).filter((e) => e.tipo === "publicacion").length;
  const tareas = (vista === "mes" ? cuentaMes : visible).filter((e) => e.tipo === "tarea").length;

  const mover = (salto) => {
    if (vista === "dia") setMes(sumarDias(mes, salto));
    else if (vista === "semana") setMes(sumarDias(mes, salto * 7));
    else setMes(mesVecino(mes, salto));
  };
  const irHoy = () => setMes(vista === "mes" ? primerDiaMes(hoy) : hoy);
  const cambiarVista = (nueva) => {
    if (nueva === vista) return;
    if (vista === "mes" && mes.slice(0, 7) === hoy.slice(0, 7)) setMes(hoy);
    setVista(nueva);
  };
  const fechaNueva = hoy >= inicio && hoy <= fin ? hoy : inicio;

  const abrirDia = (fecha) => setPanel({ tipo: "dia", fecha });
  const abrirEvento = (e) => setPanel(e.tipo === "tarea"
    ? { tipo: "tarea", tarea: e.original }
    : { tipo: "publicacion", publicacion: e.original });
  const nuevaTarea = (fecha, hora) => setPanel({ tipo: "tarea", fecha, hora });
  const cerrar = (cambio) => { setPanel(null); if (cambio) recargar(); };

  const titulo = vista === "mes" ? nombreMes(mes) : vista === "dia" ? fechaLarga(mes) : tituloSemana(inicio, fin);

  return (
    <div className="calendario">
      <section className="cal-marco" aria-label="Calendario">
        <div className="cal-barra">
          <div className="cal-titulo">
            <h2>{titulo}</h2>
            <span className="cal-rango">
              {publicaciones} {publicaciones === 1 ? "publicación" : "publicaciones"} · {tareas} {tareas === 1 ? "tarea" : "tareas"}
            </span>
          </div>
          <div className="cal-controles">
            <div className="cal-nav">
              <button type="button" onClick={() => mover(-1)} aria-label="Anterior">‹</button>
              <button type="button" className="hoy" onClick={irHoy}>Hoy</button>
              <button type="button" onClick={() => mover(1)} aria-label="Siguiente">›</button>
            </div>
            <label className="cal-salto"><span className="solo-lector">Ir a una fecha</span><input aria-label="Ir a una fecha" type="date" value={mes} onChange={ev => {if(ev.target.value) setMes(ev.target.value);}} /></label>
            <div className="segmentado" role="group" aria-label="Vista del calendario">
              <button type="button" aria-pressed={vista === "dia"} className={vista === "dia" ? "activo" : ""} onClick={() => cambiarVista("dia")}>Día</button>
              <button type="button" aria-pressed={vista === "mes"} className={vista === "mes" ? "activo" : ""} onClick={() => cambiarVista("mes")}>Mes</button>
              <button type="button" aria-pressed={vista === "semana"} className={vista === "semana" ? "activo" : ""} onClick={() => cambiarVista("semana")}>Semana</button>
            </div>
            <button type="button" className="boton" onClick={() => nuevaTarea(fechaNueva, "")}>Nueva tarea</button>
          </div>
        </div>

        <div className="cal-leyenda" aria-label="Canales">
          {Object.entries(CANALES_VISIBLES).map(([canal, nombre]) => (
            <span key={canal} className="leyenda"><span className={`punto tono-${canal}`} />{nombre}</span>
          ))}
          <span className="leyenda"><span className="cuadro" />Tarea</span>
          {visible.some((e) => e.estado === "fallida") && <span className="leyenda"><span className="ev-alerta">!</span>Falló</span>}
        </div>

        {datos && error && <p role="alert" className="error">No se pudieron actualizar estas fechas. <button type="button" className="enlace" onClick={recargar}>Reintentar</button></p>}
        {!datos ? <Cargando error={error} recargar={recargar} /> : (
          <>
            {vista === "mes" ? (
              <>
                <VistaMes inicio={inicio} eventos={visible} hoy={hoy} mes={mes} alAbrirDia={abrirDia} alAbrirEvento={abrirEvento} />
                <div className="solo-movil">
                  <ListaDias
                    dias={Array.from({ length: 42 }, (_, i) => sumarDias(inicio, i)).filter((d) => d.slice(0, 7) === mes.slice(0, 7))}
                    eventos={visible} hoy={hoy} alAbrirDia={abrirDia} alAbrirEvento={abrirEvento}
                  />
                </div>
              </>
            ) : (
              <>
                <VistaSemana
                  inicio={inicio} numeroDias={totalDias} eventos={visible} hoy={hoy}
                  alAbrirDia={abrirDia} alAbrirEvento={abrirEvento} alNuevaTarea={nuevaTarea}
                />
                <div className="solo-movil">
                  <ListaDias
                    dias={Array.from({ length: totalDias }, (_, i) => sumarDias(inicio, i))}
                    eventos={visible} hoy={hoy} alAbrirDia={abrirDia} alAbrirEvento={abrirEvento}
                  />
                </div>
              </>
            )}
          </>
        )}
      </section>

      {panel?.tipo === "dia" && (
        <Panel
          etiqueta={panel.fecha === hoy ? "Hoy" : "Agenda del día"}
          titulo={fechaLarga(panel.fecha)}
          alCerrar={() => setPanel(null)}
          pie={<button type="button" className="boton" onClick={() => setPanel({ tipo: "tarea", fecha: panel.fecha, hora: "" })}>Nueva tarea</button>}
        >
          <AgendaDia fecha={panel.fecha} eventos={visible} alAbrirEvento={abrirEvento} />
          <p className="tenue pequeno">Haz clic en cualquier hueco del calendario para crear una tarea a esa hora.</p>
        </Panel>
      )}

      {panel?.tipo === "tarea" && (
        <Panel
          etiqueta={fechaLarga(panel.tarea?.fecha || panel.fecha)}
          titulo={panel.tarea?.id ? "Editar tarea" : "Nueva tarea"}
          alCerrar={() => setPanel(null)}
        >
          <FormTarea tarea={panel.tarea} fecha={panel.fecha} hora={panel.hora} alCerrar={cerrar} />
        </Panel>
      )}

      {panel?.tipo === "publicacion" && (
        <DetallePublicacion publicacion={panel.publicacion} alCerrar={() => setPanel(null)} recargar={recargar} />
      )}
    </div>
  );
}

const CANALES_VISIBLES = {
  blog: "Blog",
  newsletter: "Newsletter",
  linkedin: "LinkedIn",
  instagram: "Instagram",
  pinterest: "Pinterest",
  youtube: "YouTube",
  tiktok: "TikTok",
};

function tituloSemana(inicio, fin) {
  const mismoMes = inicio.slice(0, 7) === fin.slice(0, 7);
  return mismoMes
    ? `Semana del ${Number(inicio.slice(8))} al ${Number(fin.slice(8))} de ${nombreMes(inicio).replace(/ de \d{4}$/, "").toLowerCase()}`
    : `Semana del ${Number(inicio.slice(8))} de ${nombreMes(inicio).replace(/ de \d{4}$/, "").toLowerCase()} al ${Number(fin.slice(8))} de ${nombreMes(fin).replace(/ de \d{4}$/, "").toLowerCase()}`;
}

function DetallePublicacion({ publicacion, alCerrar, recargar }) {
  const [ejecutar, ocupado] = useAccion();
  const cuando = publicacion.programada_para || publicacion.enviada_en;
  return (
    <Panel
      etiqueta={`${NOMBRES_CANAL[publicacion.canal]} · ${ESTADOS[publicacion.estado]?.[0] || publicacion.estado}`}
      titulo={publicacion.titulo || "Publicación"}
      alCerrar={alCerrar}
      pie={
        <>
          {publicacion.estado === "programada" && (
            <button
              type="button"
              className="boton secundario"
              disabled={ocupado}
              onClick={async () => {
                const r = await ejecutar(() => post(`/api/versiones/${publicacion.id}/desaprobar`), "Vuelve a borrador.");
                if (r) { alCerrar(); recargar(); }
              }}
            >
              Quitar de la cola
            </button>
          )}
          <button type="button" className="boton secundario" onClick={alCerrar}>Cerrar</button>
          <Enlace a={`/crear/pieza/${publicacion.pieza_id}`} className="boton">Abrir pieza</Enlace>
        </>
      }
    >
      <div className="detalle-pub">
        <dl className="meta-lista">
          <div><dt>Canal</dt><dd>{NOMBRES_CANAL[publicacion.canal]}</dd></div>
          <div><dt>Estado</dt><dd><Estado estado={publicacion.estado} /></dd></div>
          <div><dt>Cuándo</dt><dd>{cuando ? fechaHora(cuando) : "—"}</dd></div>
        </dl>
        {publicacion.error && <p className="error pequeno">{publicacion.error}</p>}
        <p className="tenue pequeno">El texto y la programación de esta entrega se editan desde la pieza.</p>
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------ la cola */

const GRUPOS = [
  { clave: "fallida", texto: "Fallidas", rojo: true },
  { clave: "manual_pendiente", texto: "A mano" },
  { clave: "programada", texto: "Programadas" },
  { clave: "enviada", texto: "Publicadas" },
];

function Cola() {
  const { datos, error, recargar } = useDatos("/api/envios");
  const [grupo, setGrupo] = useState("programada");
  const [ejecutar] = useAccion();
  if (!datos) return <Cargando error={error} recargar={recargar} />;

  const enGrupo = (clave) => datos.envios.filter((v) => (clave === "programada" ? ["programada", "enviando"].includes(v.estado) : v.estado === clave));
  const lista = enGrupo(grupo).sort((a, b) => new Date(a.programada_para || a.enviada_en || 0) - new Date(b.programada_para || b.enviada_en || 0));

  return (
    <section>
      <CabezaSeccion titulo="Cola de publicación" cuenta={`${datos.envios.length} entregas`} />
      <div className="tabs" role="tablist">
        {GRUPOS.map((g) => {
          const n = enGrupo(g.clave).length;
          return (
            <button
              key={g.clave}
              type="button"
              role="tab"
              aria-selected={grupo === g.clave}
              className={`${grupo === g.clave ? "activo" : ""} ${g.rojo && n > 0 ? "rojo" : ""}`}
              onClick={() => setGrupo(g.clave)}
            >
              {g.texto}<span className="cuenta">{n}</span>
            </button>
          );
        })}
      </div>

      {!lista.length ? (
        <div className="vacio">
          {datos.envios.length
            ? "No hay entregas en este grupo."
            : "No hay nada en la cola. Aprueba una versión desde una pieza y aparecerá aquí."}
        </div>
      ) : (
        <div className="tabla-scroll"><table className="tabla">
          <thead>
            <tr>
              <th>Cuándo</th>
              <th>Canal</th>
              <th>Pieza</th>
              <th>Estado</th>
              <th aria-label="Acciones" />
            </tr>
          </thead>
          <tbody>
            {lista.map((v) => (
              <tr key={v.id}>
                <td style={{ whiteSpace: "nowrap" }}>{fechaHora(v.enviada_en || v.programada_para) || "—"}</td>
                <td><span className="leyenda"><span className={`punto tono-${tonoCanal(v.canal)}`} />{NOMBRES_CANAL[v.canal]}</span></td>
                <td>
                  <Enlace a={`/crear/pieza/${v.pieza_id}`}>{v.pieza_titulo || "Sin título"}</Enlace>
                  {v.error && <div className="error pequeno" style={{ marginTop: 4 }}>{v.error}</div>}
                </td>
                <td><Estado estado={v.estado} /></td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                  {v.url_publica && <a href={v.url_publica} target="_blank" rel="noreferrer">ver →</a>}
                  {v.estado === "programada" && (
                    <button className="enlace" style={{ marginLeft: 12 }} onClick={() => ejecutar(() => post(`/api/versiones/${v.id}/desaprobar`), "Vuelve a borrador.").then(recargar)}>Parar</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </section>
  );
}

/* --------------------------------------------------------------- página */

export default function Publicar() {
  return (
    <Pagina
      titulo="Publicar"
      entrada="El calendario de lo que sale y lo que hay que hacer, y la cola de envíos."
    >
      <Calendario />
      <Cola />
    </Pagina>
  );
}
