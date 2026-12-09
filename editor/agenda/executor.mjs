// Lanzar una ejecución contra n8n (un POST por instrucción) y aplicar lo que responda.
// Contrato: petición { runId, flujo, instruccion, destino, desde }, cabecera X-Agenda-Token;
// respuesta { results: [{ taskId, estado, ejecutadoEl, notas }] }.
import { copia, ErrorAgenda } from "./almacen.mjs";
import { recortarIso, ahoraLocal } from "./fechas.mjs";
import { urlDe } from "./flujos.mjs";

const RELANZABLES = ["programada", "error", "timeout", "parcial", "perdida"];

export function construirPayload(db, ejecucionId) {
  const d = db.datos;
  const ej = d.ejecuciones.find((e) => e.id === ejecucionId);
  if (!ej) throw new ErrorAgenda("No existe esa ejecución.", 404);
  const flujo = d.flujos.find((f) => f.id === ej.flujoId);
  const destino = d.acciones.find((a) => a.id === ej.accionId);
  const desde = ej.desdeId ? d.acciones.find((a) => a.id === ej.desdeId) : null;
  return {
    runId: ej.runId,
    intento: ej.intentos,
    flujo: flujo?.nombre ?? null,
    instruccion: copia(ej.instruccion.payload),
    destino: destino
      ? { taskId: destino.id, titulo: destino.titulo, fecha: destino.fecha, hora: destino.hora, params: copia(destino.params) }
      : null,
    desde: desde ? { taskId: desde.id, titulo: desde.titulo, resueltoEl: desde.resueltoEl?.slice(0, 10) ?? null } : null,
  };
}

/**
 * @param {object} opciones fetchImpl (para pruebas), ahora () => "YYYY-MM-DDTHH:mm", n8nUrl
 */
export async function ejecutar(db, ejecucionId, opciones = {}) {
  const fetchImpl = opciones.fetchImpl ?? fetch;
  const ahora = opciones.ahora ?? (() => ahoraLocal());
  const n8nUrl = opciones.n8nUrl ?? process.env.N8N_URL ?? "";

  // 1) Marcar "lanzada" antes de salir (así el reloj y un clic no la lanzan dos veces).
  const { payload, url, token, timeoutMs, motivo } = db.cambiar((d) => {
    const ej = d.ejecuciones.find((e) => e.id === ejecucionId);
    if (!ej) throw new ErrorAgenda("No existe esa ejecución.", 404);
    if (ej.estado === "lanzada") throw new ErrorAgenda("Esta ejecución ya se está lanzando.");
    if (!RELANZABLES.includes(ej.estado)) throw new ErrorAgenda(`No se puede lanzar una ejecución «${ej.estado}».`);
    const accion = d.acciones.find((a) => a.id === ej.accionId);
    if (!accion || accion.estado === "cancelada") throw new ErrorAgenda("La acción de esta ejecución está cancelada o borrada.");
    ej.estado = "lanzada";
    ej.intentos = (ej.intentos ?? 0) + 1;
    ej.iniciada = ahora();
    ej.terminada = null;
    ej.error = null;
    ej.respuesta = null;
    const flujo = d.flujos.find((f) => f.id === ej.flujoId);
    const u = urlDe(flujo, n8nUrl);
    return {
      payload: construirPayload(db, ej.id),
      url: u.url,
      motivo: u.error,
      token: flujo?.token ?? "",
      timeoutMs: flujo?.timeoutMs ?? 30_000,
    };
  });

  // 2) Llamar a n8n.
  let resultado;
  if (!url) {
    resultado = { estado: "error", error: motivo };
  } else {
    try {
      const r = await fetchImpl(url, {
        method: "POST",
        headers: { "content-type": "application/json", "x-agenda-token": token },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const cuerpo = await r.text();
      if (!r.ok) {
        resultado = { estado: "error", error: `n8n respondió ${r.status}${cuerpo ? `: ${cuerpo.slice(0, 300)}` : ""}` };
      } else {
        let json = null;
        try { json = JSON.parse(cuerpo); } catch { /* respuesta sin JSON: se trata como lista vacía */ }
        resultado = { estado: "respuesta", json, crudo: cuerpo.slice(0, 5000) };
      }
    } catch (e) {
      resultado = e?.name === "TimeoutError" || e?.name === "AbortError"
        ? { estado: "timeout", error: `n8n no respondió en ${Math.round(timeoutMs / 1000)} s.` }
        : { estado: "error", error: `No se pudo conectar con n8n: ${e?.cause?.code || e?.message || e}` };
    }
  }

  // 3) Aplicar.
  return db.cambiar((d) => {
    const ej = d.ejecuciones.find((e) => e.id === ejecucionId);
    const fin = ahora();
    ej.terminada = fin;
    const viva = (a) => a && a.estado !== "cancelada";
    if (resultado.estado !== "respuesta") {
      ej.estado = resultado.estado;
      ej.error = resultado.error;
      for (const id of ej.accionIds) {
        const a = d.acciones.find((x) => x.id === id);
        if (!viva(a)) continue;
        a.estado = "fallida";
        a.programadaPara = null;
        a.ultimoError = resultado.error;
      }
      return copia(ej);
    }

    const results = Array.isArray(resultado.json?.results) ? resultado.json.results : [];
    ej.respuesta = resultado.json ?? resultado.crudo;
    const destinos = new Set(ej.accionIds);
    const vistos = new Set();
    const notas = [];
    for (const r of results) {
      const a = destinos.has(r?.taskId) ? d.acciones.find((x) => x.id === r.taskId) : null;
      if (!a) {
        notas.push(`taskId desconocido ignorado: ${String(r?.taskId).slice(0, 80)}`);
        continue;
      }
      if (vistos.has(a.id)) {
        notas.push(`taskId repetido ignorado: ${a.id}`);
        continue;
      }
      vistos.add(a.id);
      if (!viva(a)) continue;
      if (r.estado === "resuelto") {
        a.estado = "resuelto";
        a.ejecutadoEl = recortarIso(r.ejecutadoEl) ?? fin;
        a.programadaPara = null;
        a.ultimoError = null;
      } else if (r.estado === "fallida" || r.estado === "error") {
        a.estado = "fallida";
        a.programadaPara = null;
        a.ultimoError = String(r.notas || "n8n dice que el flujo falló.").slice(0, 500);
      }
      // estado ausente: no se toca la acción.
    }
    ej.estado = ej.accionIds.every((id) => vistos.has(id)) ? "ok" : "parcial";
    if (ej.estado === "parcial") notas.unshift("n8n no devolvió resultado para la acción.");
    ej.error = notas.length ? notas.join(" · ") : null;
    return copia(ej);
  });
}

/** "No la lances": la ejecución se cancela y la acción queda hecha (no me queda nada). */
export function descartarEjecucion(db, ejecucionId, ahora) {
  return db.cambiar((d) => {
    const ej = d.ejecuciones.find((e) => e.id === ejecucionId);
    if (!ej) throw new ErrorAgenda("No existe esa ejecución.", 404);
    if (!["programada", "error", "timeout", "parcial", "perdida"].includes(ej.estado)) {
      throw new ErrorAgenda(`No se puede descartar una ejecución «${ej.estado}».`);
    }
    ej.estado = "cancelada";
    ej.terminada = ahora;
    const a = d.acciones.find((x) => x.id === ej.accionId);
    if (a && a.estado !== "cancelada") {
      a.estado = "resuelto";
      a.resueltoEl ??= ahora;
      a.programadaPara = null;
      a.ultimoError = null;
    }
    return copia(ej);
  });
}

/** La ejecución que lanzaría «Ejecutar ahora» / «Reintentar» para una acción. */
export function ejecucionLanzable(db, accionId) {
  const lista = db.datos.ejecuciones.filter((e) => e.accionId === accionId && RELANZABLES.includes(e.estado));
  return lista.at(-1)?.id ?? null;
}
