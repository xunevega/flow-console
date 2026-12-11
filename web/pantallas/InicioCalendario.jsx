import { Calendario } from './Publicar.jsx';
import { Enlace, useDatos } from '../util.jsx';

export default function InicioCalendario() {
  const {datos} = useDatos('/api/hoy');
  const atencion = (datos?.fallidas?.length || 0) + (datos?.aMano?.length || 0) + (datos?.atrasadas?.length || 0);
  return <div className="calendario-portada">
    <header className="cal-inicio-cabeza">
      <h1>Calendario</h1>
      <Enlace a="/pendientes">{atencion ? `${atencion} pendientes de atención` : 'Pendientes y borradores'} →</Enlace>
    </header>
    <Calendario />
  </div>;
}
