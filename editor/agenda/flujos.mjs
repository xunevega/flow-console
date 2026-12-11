// Flujos de n8n: nombre, webhook y token. La URL puede ser completa (https://…/webhook/x)
// o una ruta (/webhook/x) que se completa con la variable N8N_URL.
import { nuevoId, copia, ErrorAgenda } from "./almacen.mjs";

function limpiar(input, previo = {}) {
  const nombre = String(input?.nombre ?? previo.nombre ?? "").trim().slice(0, 100);
  if (!nombre) throw new ErrorAgenda("El flujo necesita un nombre.", 400);
  const webhookUrl = String(input?.webhookUrl ?? previo.webhookUrl ?? "").trim().slice(0, 1000);
  if (webhookUrl && !/^https?:\/\//i.test(webhookUrl) && !webhookUrl.startsWith("/")) {
    throw new ErrorAgenda("El webhook tiene que empezar por https:// o por /.", 400);
  }
  const t = input?.timeoutMs ?? previo.timeoutMs ?? 30_000;
  const timeoutMs = Math.max(1000, Math.min(300_000, Number(t) || 30_000));
  const token = input?.token !== undefined ? String(input.token || "").slice(0, 500) : previo.token ?? "";
  return { nombre, webhookUrl, token, timeoutMs };
}

/** Lo que ve la pantalla: el token no sale nunca del servidor. */
export const publico = ({ token, ...f }) => ({ ...f, tieneToken: Boolean(token) });

export function crearFlujo(db, input) {
  return db.cambiar((d) => {
    const f = { id: nuevoId("f"), ...limpiar(input) };
    d.flujos.push(f);
    return publico(copia(f));
  });
}

export function editarFlujo(db, id, input) {
  return db.cambiar((d) => {
    const f = d.flujos.find((x) => x.id === id);
    if (!f) throw new ErrorAgenda("No existe ese flujo.", 404);
    Object.assign(f, limpiar(input, f));
    return publico(copia(f));
  });
}

export function borrarFlujo(db, id) {
  return db.cambiar((d) => {
    const usado = d.ejecuciones.some((e) => e.flujoId === id && e.estado === "programada");
    if (usado) throw new ErrorAgenda("Hay ejecuciones programadas con este flujo. Cancélalas antes.");
    d.flujos = d.flujos.filter((x) => x.id !== id);
    return { ok: true };
  });
}

export const listarFlujos = (db) => db.datos.flujos.map((f) => publico(copia(f)));

/** URL final del webhook, o un motivo de por qué no hay n8n al que llamar. */
export function urlDe(flujo, n8nUrl = process.env.N8N_URL || "") {
  if (!flujo) return { error: "El flujo ya no existe." };
  const w = flujo.webhookUrl || "";
  if (/^https?:\/\//i.test(w)) return { url: w };
  if (!n8nUrl) {
    return { error: w ? "No hay n8n conectado (falta la variable N8N_URL)." : "Este flujo no tiene webhook de n8n." };
  }
  return { url: n8nUrl.replace(/\/+$/, "") + (w.startsWith("/") ? w : `/webhook/${encodeURIComponent(flujo.nombre)}`) };
}
