import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { get, subirArchivo } from "./api.js";

// Un color por canal: es la única codificación de color del producto además de los
// estados. El tono tiñe el bloque del calendario; el nombre acompaña siempre en texto.
export const CANALES = {
  blog: { nombre: "Blog", tono: "blog" },
  newsletter: { nombre: "Newsletter", tono: "newsletter" },
  linkedin: { nombre: "LinkedIn", tono: "linkedin" },
  linkedin_articulo: { nombre: "LinkedIn artículo", tono: "linkedin" },
  instagram: { nombre: "Instagram", tono: "instagram" },
  pinterest: { nombre: "Pinterest", tono: "pinterest" },
  youtube: { nombre: "YouTube", tono: "youtube" },
  tiktok: { nombre: "TikTok", tono: "tiktok" },
};

export const NOMBRES_CANAL = Object.fromEntries(Object.entries(CANALES).map(([id, c]) => [id, c.nombre]));
export const tonoCanal = (canal) => CANALES[canal]?.tono || "gris";

export function EtiquetaCanal({ canal, children }) {
  return (
    <span className={`etiqueta-canal tono-${tonoCanal(canal)}`}>
      <span className="punto" />
      {children || NOMBRES_CANAL[canal] || canal}
    </span>
  );
}

export const ESTADOS = {
  borrador: ["Borrador", "gris"],
  aprobada: ["Aprobada", "azul"],
  programada: ["Programada", "azul"],
  enviando: ["Enviando…", "azul"],
  enviada: ["Publicada", "verde"],
  fallida: ["Falló", "rojo"],
  manual_pendiente: ["Publicar a mano", "ambar"],
};

export function Estado({ estado }) {
  const [texto, color] = ESTADOS[estado] || [estado, "gris"];
  return <span className={`estado ${color}`}>{texto}</span>;
}

const fmtFecha = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", weekday: "short", day: "numeric", month: "short" });
const fmtHora = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit" });
const fmtLarga = new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long" });
const fmtMes = new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric" });
const fmtDiaSemana = new Intl.DateTimeFormat("es-ES", { weekday: "long" });
export const fecha = (v) => (v ? fmtFecha.format(new Date(v)) : "");
export const hora = (v) => (v ? fmtHora.format(new Date(v)) : "");
export const fechaHora = (v) => (v ? `${fecha(v)}, ${hora(v)}` : "");
export const fechaDia = (iso) => fmtFecha.format(new Date(`${iso}T12:00:00Z`));
const mayuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);
export const fechaLarga = (iso) => mayuscula(fmtLarga.format(new Date(`${iso}T12:00:00Z`)));
export const diaSemana = (iso) => mayuscula(fmtDiaSemana.format(new Date(`${iso}T12:00:00Z`)));
export const nombreMes = (iso) => mayuscula(fmtMes.format(new Date(`${iso}T12:00:00Z`)));
export const hoyIso = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());

// Valor para <input type="datetime-local"> en hora local del navegador.
export function aLocal(v) {
  const d = v ? new Date(v) : new Date(Date.now() + 3600e3);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

// Carga datos de la API con estado de carga y error.
export function useDatos(ruta, deps = []) {
  const [estado, setEstado] = useState({ datos: null, error: null, cargando: true });
  const vivo = useRef(true);
  const pedido = useRef(0);
  const recargar = useCallback(async () => {
    if (!ruta) return;
    const numero = ++pedido.current;
    setEstado((e) => ({ ...e, cargando: true }));
    try {
      const datos = await get(ruta);
      if (vivo.current && numero === pedido.current) setEstado({ datos, error: null, cargando: false });
    } catch (error) {
      if (vivo.current && numero === pedido.current) setEstado((e) => ({ ...e, error: error.message, cargando: false }));
    }
  }, [ruta]);
  useEffect(() => {
    vivo.current = true;
    recargar();
    return () => { vivo.current = false; pedido.current += 1; };
  }, [recargar, ...deps]);
  return { ...estado, recargar, setDatos: (d) => setEstado((e) => ({ ...e, datos: typeof d === "function" ? d(e.datos) : d })) };
}

// Avisos breves en la esquina.
const ContextoAviso = createContext(() => {});
export const useAviso = () => useContext(ContextoAviso);
export function ProveedorAvisos({ children }) {
  const [avisos, setAvisos] = useState([]);
  const avisar = useCallback((texto, tipo = "ok") => {
    const id = Math.random();
    setAvisos((a) => [...a, { id, texto, tipo }]);
    setTimeout(() => setAvisos((a) => a.filter((x) => x.id !== id)), tipo === "error" ? 7000 : 3500);
  }, []);
  return (
    <ContextoAviso.Provider value={avisar}>
      {children}
      <div className="avisos" role="status">
        {avisos.map((a) => <div key={a.id} className={`aviso ${a.tipo}`}>{a.texto}</div>)}
      </div>
    </ContextoAviso.Provider>
  );
}

// Ejecuta una acción mostrando error si falla. Devuelve [ejecutar, ocupado].
export function useAccion() {
  const avisar = useAviso();
  const [ocupado, setOcupado] = useState(false);
  const ejecutar = useCallback(async (fn, exito) => {
    setOcupado(true);
    try {
      const r = await fn();
      if (exito) avisar(exito);
      return r;
    } catch (error) {
      avisar(error.message, "error");
      return undefined;
    } finally {
      setOcupado(false);
    }
  }, [avisar]);
  return [ejecutar, ocupado];
}

// Cabecera común de pantalla: etiqueta contextual, título y una línea de para qué sirve.
export function Pagina({ etiqueta, titulo, entrada, acciones, children }) {
  return (
    <div className="pagina">
      <header className="pagina-cabeza">
        <div className="pagina-titulo">
          {etiqueta && <p className="etiqueta">{etiqueta}</p>}
          <h1>{titulo}</h1>
          {entrada && <p className="entrada">{entrada}</p>}
        </div>
        {acciones && <div className="pagina-acciones">{acciones}</div>}
      </header>
      {children}
    </div>
  );
}

// Cabecera de sección con recuento opcional y una regla que la separa de lo anterior.
export function CabezaSeccion({ titulo, cuenta, acciones }) {
  return (
    <div className="cabeza-seccion">
      <h2>{titulo}</h2>
      {cuenta !== undefined && cuenta !== null && <span className="cuenta">{cuenta}</span>}
      {acciones && <div className="acciones-cabeza">{acciones}</div>}
    </div>
  );
}

export function Cargando({ error, recargar }) {
  if (error) return <div className="vacio error">{error} {recargar && <button className="enlace" onClick={recargar}>Reintentar</button>}</div>;
  return <div className="vacio">Cargando…</div>;
}

export function SubirArchivo({ onSubido, acepta = "image/*,video/*", texto = "Subir archivo" }) {
  const [ejecutar, ocupado] = useAccion();
  return (
    <label className={`boton secundario ${ocupado ? "ocupado" : ""}`}>
      {ocupado ? "Subiendo…" : texto}
      <input type="file" accept={acepta} hidden disabled={ocupado} onChange={async (e) => {
        const archivo = e.target.files?.[0];
        e.target.value = "";
        if (!archivo) return;
        const r = await ejecutar(() => subirArchivo(archivo));
        if (r) onSubido(r);
      }} />
    </label>
  );
}

export const navegar = (ruta) => {
  window.history.pushState({}, "", ruta);
  window.dispatchEvent(new PopStateEvent("popstate"));
};

export function Enlace({ a, children, className = "" }) {
  return <a href={a} className={className} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); navegar(a); }}>{children}</a>;
}
