// El reloj: cada minuto lanza lo que ha vencido. Al arrancar, lo que venció con Flow apagado
// pasa a "perdida" (no se lanza en silencio: se decide desde el registro).
import { copia } from "./almacen.mjs";
import { sumarMinutos } from "./fechas.mjs";

const vence = (e, limite) => e.estado === "programada" && e.programadaPara != null && e.programadaPara <= limite;

export function vencidas(db, ahora) {
  return copia(db.datos.ejecuciones.filter((e) => vence(e, ahora)));
}

/**
 * @param graciaMin lo vencido hace menos de estos minutos no se da por perdido (un reinicio
 *   por despliegue tarda uno o dos minutos); el primer tick lo lanza.
 */
export function marcarPerdidas(db, ahora, graciaMin = 0) {
  const limite = graciaMin ? sumarMinutos(ahora, -graciaMin) : ahora;
  return db.cambiar((d) => {
    const perdidas = d.ejecuciones.filter((e) => vence(e, limite));
    for (const e of perdidas) {
      e.estado = "perdida";
      e.error = "No se lanzó: Flow estaba apagado a esa hora.";
      const a = d.acciones.find((x) => x.id === e.accionId);
      if (a && a.estado !== "cancelada") {
        a.estado = "fallida";
        a.programadaPara = null;
        a.ultimoError = e.error;
      }
    }
    // Una ejecución que se quedó a medias en un reinicio no se sabe si llegó a n8n.
    for (const e of d.ejecuciones) {
      if (e.estado !== "lanzada") continue;
      e.estado = "error";
      e.terminada = ahora;
      e.error = "Flow se reinició mientras la enviaba: no se sabe si llegó a n8n.";
      const a = d.acciones.find((x) => x.id === e.accionId);
      if (a && a.estado !== "cancelada") {
        a.estado = "fallida";
        a.programadaPara = null;
        a.ultimoError = e.error;
      }
    }
    return copia(perdidas);
  });
}

export async function tick(db, ahora, ejecutar) {
  const ids = vencidas(db, ahora).map((e) => e.id);
  for (const id of ids) {
    try {
      await ejecutar(id);
    } catch (e) {
      console.error(`[agenda] no se pudo lanzar ${id}:`, e.message);
    }
  }
  return ids;
}

export function arrancarReloj(db, { ejecutar, ahora, cadaMs = 60_000, graciaMin = 5 }) {
  const perdidas = marcarPerdidas(db, ahora(), graciaMin);
  if (perdidas.length) console.log(`[agenda] ${perdidas.length} ejecución(es) perdida(s) mientras Flow estaba apagado.`);
  let enMarcha = false;
  const vuelta = async () => {
    if (enMarcha) return;
    enMarcha = true;
    try {
      await tick(db, ahora(), ejecutar);
    } finally {
      enMarcha = false;
    }
  };
  vuelta();
  const t = setInterval(vuelta, cadaMs);
  t.unref?.();
  return { parar: () => clearInterval(t), vuelta };
}
