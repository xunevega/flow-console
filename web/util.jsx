import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { get, subirArchivo } from "./api.js";

export const NOMBRES_CANAL = {
  blog: "Blog",
  linkedin: "LinkedIn",
  linkedin_articulo: "LinkedIn artículo",
  instagram: "Instagram",
  pinterest: "Pinterest",
  youtube: "YouTube",
  tiktok: "TikTok",
  newsletter: "Newsletter",
};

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
export const fecha = (v) => (v ? fmtFecha.format(new Date(v)) : "");
export const hora = (v) => (v ? fmtHora.format(new Date(v)) : "");
export const fechaHora = (v) => (v ? `${fecha(v)}, ${hora(v)}` : "");
export const fechaDia = (iso) => fmtFecha.format(new Date(`${iso}T12:00:00Z`));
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
  const recargar = useCallback(async () => {
    if (!ruta) return;
    setEstado((e) => ({ ...e, cargando: true }));
    try {
      const datos = await get(ruta);
      if (vivo.current) setEstado({ datos, error: null, cargando: false });
    } catch (error) {
      if (vivo.current) setEstado((e) => ({ ...e, error: error.message, cargando: false }));
    }
  }, [ruta]);
  useEffect(() => {
    vivo.current = true;
    recargar();
    return () => { vivo.current = false; };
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
