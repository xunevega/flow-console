// API de la agenda, montada en /api/agenda (detrás de la misma clave que el editor).
import express from "express";
import path from "node:path";
import { crearAlmacen, ErrorAgenda } from "./almacen.mjs";
import { ahoraLocal } from "./fechas.mjs";
import {
  crearAccion, obtenerAccion, listarAcciones, resolverAccion, moverAccion,
  cancelarAccion, reabrirAccion, editarAccion, borrarAccion,
} from "./acciones.mjs";
import { crearVinculo, listarVinculos, borrarVinculo, editarVinculo } from "./vinculos.mjs";
import { crearSerie } from "./series.mjs";
import { crearFlujo, editarFlujo, borrarFlujo, listarFlujos } from "./flujos.mjs";
import { ejecutar, descartarEjecucion, ejecucionLanzable } from "./executor.mjs";
import { arrancarReloj } from "./scheduler.mjs";

export function crearAgenda({ dataDir, ruta, ahora, fetchImpl, n8nUrl } = {}) {
  const db = crearAlmacen(ruta ?? (dataDir ? path.join(dataDir, "agenda.json") : null));
  const reloj = ahora ?? (() => ahoraLocal());
  const n8n = () => n8nUrl ?? process.env.N8N_URL ?? "";
  const lanzar = (id) => ejecutar(db, id, { fetchImpl, ahora: reloj, n8nUrl: n8n() });

  const r = express.Router();
  r.use(express.json({ limit: "1mb" }));
  // Envuelve cada ruta: los errores de reglas salen como { error } con su código.
  const h = (fn) => async (req, res) => {
    try {
      const out = await fn(req, res);
      if (!res.headersSent) res.json(out);
    } catch (e) {
      if (e instanceof ErrorAgenda) return res.status(e.status).json({ error: e.message });
      console.error("[agenda]", e);
      res.status(500).json({ error: "Algo ha fallado en la agenda." });
    }
  };

  r.get("/estado", h(() => ({ ahora: reloj(), zona: process.env.AGENDA_ZONA || "Europe/Madrid", n8n: Boolean(n8n()), n8nUrl: n8n().replace(/\/+$/, "") || null })));

  // Acciones
  r.get("/acciones", h((req) => listarAcciones(db, req.query)));
  r.post("/acciones", h((req, res) => {
    res.status(201);
    return crearAccion(db, req.body, reloj());
  }));
  r.get("/acciones/:id", h((req) => {
    const a = obtenerAccion(db, req.params.id);
    if (!a) throw new ErrorAgenda("No existe esa acción.", 404);
    const vinculos = listarVinculos(db, a.id).map((v) => {
      const otra = obtenerAccion(db, v.from === a.id ? v.to : v.from);
      return { ...v, otra: otra && { id: otra.id, titulo: otra.titulo, fecha: otra.fecha, estado: otra.estado } };
    });
    const ejecuciones = db.datos.ejecuciones.filter((e) => e.accionId === a.id).slice(-10).reverse();
    return { accion: a, vinculos, ejecuciones, lanzable: ejecucionLanzable(db, a.id) };
  }));
  r.put("/acciones/:id", h((req) => editarAccion(db, req.params.id, req.body, reloj())));
  r.delete("/acciones/:id", h((req) => borrarAccion(db, req.params.id, reloj())));
  r.post("/acciones/:id/resolver", h((req) => resolverAccion(db, req.params.id, reloj())));
  r.post("/acciones/:id/mover", h((req) => moverAccion(db, req.params.id, req.body?.fecha, req.body?.hora || null, reloj())));
  r.post("/acciones/:id/cancelar", h((req) => cancelarAccion(db, req.params.id, reloj())));
  r.post("/acciones/:id/reabrir", h((req) => reabrirAccion(db, req.params.id)));
  // «Ejecutar ahora» y «Reintentar»: lanza ya, sin esperar a programadaPara.
  r.post("/acciones/:id/ejecutar", h(async (req) => {
    const id = ejecucionLanzable(db, req.params.id);
    if (!id) throw new ErrorAgenda("Esta acción no tiene ningún flujo pendiente de lanzar.");
    return lanzar(id);
  }));

  // Uniones
  r.get("/vinculos", h(() => listarVinculos(db)));
  r.post("/vinculos", h((req, res) => {
    res.status(201);
    return crearVinculo(db, req.body || {});
  }));
  r.put("/vinculos/:id", h((req) => editarVinculo(db, req.params.id, req.body || {})));
  r.delete("/vinculos/:id", h((req) => borrarVinculo(db, req.params.id)));

  // Series
  r.post("/series", h((req, res) => {
    res.status(201);
    return crearSerie(db, req.body, reloj());
  }));

  // Flujos de n8n
  r.get("/flujos", h(() => listarFlujos(db)));
  r.post("/flujos", h((req, res) => {
    res.status(201);
    return crearFlujo(db, req.body);
  }));
  r.put("/flujos/:id", h((req) => editarFlujo(db, req.params.id, req.body)));
  r.delete("/flujos/:id", h((req) => borrarFlujo(db, req.params.id)));

  // Lienzo de nodos: posición de cada caja (acciones y flujos). Solo se guardan ids que existen.
  r.get("/lienzo", h(() => db.datos.lienzo));
  r.put("/lienzo", h((req) => db.cambiar((d) => {
    const ids = new Set([...d.acciones.map((a) => a.id), ...d.flujos.map((f) => f.id)]);
    for (const [id, p] of Object.entries(req.body || {})) {
      if (p === null) delete d.lienzo[id];
      else if (ids.has(id) && Number.isFinite(p?.x) && Number.isFinite(p?.y)) {
        d.lienzo[id] = { x: Math.round(p.x), y: Math.round(p.y) };
      }
    }
    for (const id of Object.keys(d.lienzo)) if (!ids.has(id)) delete d.lienzo[id];
    return d.lienzo;
  })));
  // Todo lo que hay en el lienzo: acciones colocadas o unidas, flujos y uniones.
  r.get("/grafo", h(() => {
    const d = db.datos;
    const enLienzo = new Set(Object.keys(d.lienzo));
    const unidas = new Set(d.vinculos.flatMap((v) => [v.from, v.to]));
    const acciones = d.acciones.filter((a) => enLienzo.has(a.id) || unidas.has(a.id) || a.instruccion);
    return { acciones, vinculos: d.vinculos, flujos: listarFlujos(db), posiciones: d.lienzo };
  }));
  r.get("/buscar", h((req) => {
    const q = String(req.query.q || "").toLowerCase().trim();
    return db.datos.acciones
      .filter((a) => a.estado !== "cancelada" && (!q || a.titulo.toLowerCase().includes(q)))
      .sort((x, y) => y.fecha.localeCompare(x.fecha))
      .slice(0, 30)
      .map(({ id, titulo, fecha, hora, estado }) => ({ id, titulo, fecha, hora, estado }));
  }));

  // Registro de ejecuciones
  r.get("/ejecuciones", h(() => {
    const d = db.datos;
    return d.ejecuciones.slice(-300).reverse().map((e) => ({
      ...e,
      titulo: d.acciones.find((a) => a.id === e.accionId)?.titulo ?? "(acción borrada)",
      fecha: d.acciones.find((a) => a.id === e.accionId)?.fecha ?? null,
      flujo: d.flujos.find((f) => f.id === e.flujoId)?.nombre ?? "(flujo borrado)",
    }));
  }));
  r.post("/ejecuciones/:id/lanzar", h((req) => lanzar(req.params.id)));
  r.post("/acciones/:id/a-lienzo", h((req) => {
    const p = req.body || {};
    return db.cambiar((d) => {
      if (!d.acciones.some((a) => a.id === req.params.id)) throw new ErrorAgenda("No existe esa acción.", 404);
      d.lienzo[req.params.id] = { x: Math.round(Number(p.x) || 0), y: Math.round(Number(p.y) || 0) };
      return d.lienzo[req.params.id];
    });
  }));
  r.post("/ejecuciones/:id/descartar", h((req) => descartarEjecucion(db, req.params.id, reloj())));

  return {
    db,
    router: r,
    lanzar,
    arrancarReloj: (opciones = {}) => arrancarReloj(db, { ejecutar: lanzar, ahora: reloj, ...opciones }),
  };
}
