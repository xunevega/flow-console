import { useEffect, useState } from "react";
import { get, post, siCaducaLaSesion } from "./api.js";
import { Enlace, ProveedorAvisos } from "./util.jsx";
import Hoy from "./pantallas/Hoy.jsx";
import InicioCalendario from "./pantallas/InicioCalendario.jsx";
import Crear from "./pantallas/Crear.jsx";
import Pieza from "./pantallas/Pieza.jsx";
import Libreta from "./pantallas/Libreta.jsx";
import Publicar from "./pantallas/Publicar.jsx";
import Resultados from "./pantallas/Resultados.jsx";
import Ajustes from "./pantallas/Ajustes.jsx";

const SECCIONES = [
  ["/", "Calendario"],
  ["/pendientes", "Pendientes"],
  ["/crear", "Crear"],
  ["/publicar", "Publicar"],
  ["/resultados", "Resultados"],
];

function useRuta() {
  const [ruta, setRuta] = useState(window.location.pathname);
  useEffect(() => {
    const cambio = () => { setRuta(window.location.pathname); window.scrollTo(0, 0); };
    window.addEventListener("popstate", cambio);
    return () => window.removeEventListener("popstate", cambio);
  }, []);
  return ruta;
}

function Entrar({ alEntrar }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  return (
    <main className="entrar">
      <form onSubmit={async (e) => {
        e.preventDefault();
        setOcupado(true);
        setError("");
        try {
          await post("/api/login", { password });
          alEntrar();
        } catch (err) {
          setError(err.message);
        } finally {
          setOcupado(false);
        }
      }}>
        <div className="marca grande"><span>Æ</span> Flow</div>
        <label htmlFor="pw">Contraseña</label>
        <input id="pw" type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        {error && <p className="error">{error}</p>}
        <button className="boton" disabled={ocupado || !password}>{ocupado ? "Entrando…" : "Entrar"}</button>
      </form>
    </main>
  );
}

function Pantalla({ ruta }) {
  let m;
  if (ruta === "/") return <InicioCalendario />;
  if (ruta === "/pendientes") return <Hoy />;
  if (ruta === "/crear") return <Crear />;
  if (ruta === "/crear/libreta") return <Libreta />;
  if ((m = ruta.match(/^\/crear\/pieza\/([0-9a-f-]{36})$/))) return <Pieza id={m[1]} />;
  if (ruta === "/publicar") return <Publicar />;
  if (ruta === "/resultados") return <Resultados />;
  if (ruta.startsWith("/ajustes")) return <Ajustes />;
  return <div className="vacio">Esta página no existe. <Enlace a="/">Ir al calendario</Enlace></div>;
}

export default function App() {
  const ruta = useRuta();
  const [sesion, setSesion] = useState(null);
  useEffect(() => {
    siCaducaLaSesion(() => setSesion(false));
    get("/api/sesion").then((r) => setSesion(r.sesion)).catch(() => setSesion(false));
  }, []);
  if (sesion === null) return <div className="vacio">Cargando…</div>;
  if (!sesion) return <ProveedorAvisos><Entrar alEntrar={() => setSesion(true)} /></ProveedorAvisos>;
  const activa = (r) => (r === "/" ? ruta === "/" : ruta.startsWith(r));
  return (
    <ProveedorAvisos>
      <header className="cabecera">
        <Enlace a="/" className="marca"><span>Æ</span> Flow</Enlace>
        <nav>
          {SECCIONES.map(([r, nombre]) => <Enlace key={r} a={r} className={activa(r) ? "activa" : ""}>{nombre}</Enlace>)}
        </nav>
        <div className="cabecera-fin">
          <Enlace a="/ajustes" className={activa("/ajustes") ? "activa" : ""}>Ajustes</Enlace>
          <button className="enlace" onClick={async () => { await post("/api/logout"); setSesion(false); }}>Salir</button>
        </div>
      </header>
      <main className="contenido"><Pantalla ruta={ruta} /></main>
    </ProveedorAvisos>
  );
}
