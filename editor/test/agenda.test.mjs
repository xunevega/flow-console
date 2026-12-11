// Pruebas de la agenda: las del plan (fechas, acciones, disparadores, vínculos, series,
// reloj, n8n, API y pantalla), adaptadas a node:test y al almacén JSON.
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sumarMinutos, normalizarFecha, ahoraLocal, recortarIso } from "../agenda/fechas.mjs";
import { crearAlmacen } from "../agenda/almacen.mjs";
import {
  crearAccion, obtenerAccion, listarAcciones, resolverAccion, moverAccion,
  cancelarAccion, reabrirAccion, editarAccion, ejecucionDe,
} from "../agenda/acciones.mjs";
import { calcularProgramadaPara } from "../agenda/disparadores.mjs";
import { crearVinculo } from "../agenda/vinculos.mjs";
import { crearSerie } from "../agenda/series.mjs";
import { crearFlujo, urlDe } from "../agenda/flujos.mjs";
import { vencidas, marcarPerdidas, tick } from "../agenda/scheduler.mjs";
import { ejecutar, construirPayload, descartarEjecucion } from "../agenda/executor.mjs";
import { crearApp } from "../server.mjs";
import {
  colorDe, insigniaDe, agruparPorSemana, accionesDelPanel, rastroDe, COLOR_AREA, COLOR_ESTADO,
  colocarEnDia, diasVisibles, textoHoras,
} from "../public/agenda-derivar.js";
import { editarVinculo } from "../agenda/vinculos.mjs";

const relativo = (offsetMinutos) => ({ tipo: "relativo", offsetMinutos });

describe("fechas en hora de pared", () => {
  test("suma minutos cruzando medianoche", () => {
    assert.equal(sumarMinutos("2026-12-15T23:30", 60), "2026-12-16T00:30");
  });
  test("resta un día cruzando de mes", () => {
    assert.equal(sumarMinutos("2026-12-01T09:00", -1440), "2026-11-30T09:00");
  });
  test("atraviesa el cambio de hora sin desplazarse", () => {
    assert.equal(sumarMinutos("2026-10-25T01:30", 120), "2026-10-25T03:30");
    assert.equal(sumarMinutos("2027-03-28T01:30", 120), "2027-03-28T03:30");
  });
  test("normaliza fecha sin hora a las 09:00", () => {
    assert.equal(normalizarFecha("2026-12-15", null), "2026-12-15T09:00");
    assert.equal(normalizarFecha("2026-12-15", "14:00"), "2026-12-15T14:00");
  });
  test("la hora de ahora es la de Madrid aunque el servidor esté en UTC", () => {
    assert.equal(ahoraLocal("Europe/Madrid", new Date("2026-12-15T08:00:00Z")), "2026-12-15T09:00");
    assert.equal(ahoraLocal("Europe/Madrid", new Date("2026-07-15T08:00:00Z")), "2026-07-15T10:00");
  });
  test("recorta la hora que devuelve n8n a hora de pared", () => {
    assert.equal(recortarIso("2026-12-15T09:07:00+01:00"), "2026-12-15T09:07");
    assert.equal(recortarIso("basura"), null);
  });
});

describe("almacén", () => {
  test("guarda en disco y lo vuelve a leer", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "agenda-"));
    const ruta = path.join(dir, "agenda.json");
    const db = crearAlmacen(ruta);
    const a = crearAccion(db, { titulo: "X", fecha: "2026-12-15" });
    assert.equal(obtenerAccion(crearAlmacen(ruta), a.id).titulo, "X");
  });
  test("un error deja los datos como estaban", () => {
    const db = crearAlmacen();
    const a = crearAccion(db, { titulo: "X", fecha: "2026-12-15" });
    cancelarAccion(db, a.id, "2026-12-10T10:00");
    assert.throws(() => resolverAccion(db, a.id, "2026-12-10T10:00"), /cancelada/);
    assert.equal(obtenerAccion(db, a.id).estado, "cancelada");
  });
});

describe("acciones", () => {
  let db;
  beforeEach(() => {
    db = crearAlmacen();
  });
  test("crea una acción pendiente con planeado igual a fecha+hora", () => {
    const a = crearAccion(db, { titulo: "Publicar en LinkedIn", fecha: "2026-12-15" });
    assert.equal(a.estado, "pendiente");
    assert.equal(a.planeado, "2026-12-15T09:00");
    assert.equal(a.resueltoEl, null);
  });
  test("dos lecturas: por planeado la semana del 14; por resuelto no salen pendientes", () => {
    crearAccion(db, { titulo: "Publicar en LinkedIn", fecha: "2026-12-15" });
    assert.equal(listarAcciones(db, { desde: "2026-12-14", hasta: "2026-12-20", lectura: "planeado" }).length, 1);
    assert.equal(listarAcciones(db, { desde: "2026-12-07", hasta: "2026-12-13", lectura: "resuelto" }).length, 0);
  });
  test("rechaza fechas y títulos malos", () => {
    assert.throws(() => crearAccion(db, { titulo: "", fecha: "2026-12-15" }), /título/);
    assert.throws(() => crearAccion(db, { titulo: "x", fecha: "2026-02-30" }), /fecha/);
    assert.throws(() => crearAccion(db, { titulo: "x", fecha: "2026-12-15", hora: "25:00" }), /hora/);
    assert.throws(() => crearAccion(db, { titulo: "x", fecha: "2026-12-15", area: "rojo" }), /Área/);
  });
});

describe("disparadores y resolución", () => {
  test("dia-destino, T-2h y T-1d", () => {
    assert.equal(calcularProgramadaPara("2026-12-15", null, { tipo: "dia-destino" }), "2026-12-15T09:00");
    assert.equal(calcularProgramadaPara("2026-12-15", "14:00", { tipo: "dia-destino", hora: "18:30" }), "2026-12-15T18:30");
    assert.equal(calcularProgramadaPara("2026-12-15", "14:00", relativo(-120)), "2026-12-15T12:00");
    assert.equal(calcularProgramadaPara("2026-12-16", "14:00", relativo(-1440)), "2026-12-15T14:00");
    assert.equal(calcularProgramadaPara("2026-12-01", "14:00", relativo(-1440)), "2026-11-30T14:00");
  });
  test("T-1d atraviesa los dos cambios de hora sin desplazarse", () => {
    assert.equal(calcularProgramadaPara("2026-10-25", "09:00", relativo(-1440)), "2026-10-24T09:00");
    assert.equal(calcularProgramadaPara("2026-10-26", "09:00", relativo(-1440)), "2026-10-25T09:00");
    assert.equal(calcularProgramadaPara("2027-03-29", "09:00", relativo(-1440)), "2027-03-28T09:00");
    assert.equal(calcularProgramadaPara("2027-03-28", "09:00", relativo(-1440)), "2027-03-27T09:00");
  });
  test("manual no tiene programadaPara", () => {
    assert.throws(() => calcularProgramadaPara("2026-12-15", null, { tipo: "manual" }), /manual/);
  });

  test("al resolver se lee en la semana en que se trabajó; idempotente", () => {
    const db = crearAlmacen();
    const f = crearFlujo(db, { nombre: "publicar-linkedin", webhookUrl: "https://n8n.test/webhook/x" });
    const a = crearAccion(db, {
      titulo: "Publicar", fecha: "2026-12-15",
      instruccion: { flujoId: f.id, payload: {}, disparador: { tipo: "dia-destino" } },
    });
    const r1 = resolverAccion(db, a.id, "2026-12-11T18:00");
    assert.equal(r1.ejecuciones.length, 1);
    assert.equal(r1.ejecuciones[0].programadaPara, "2026-12-15T09:00");
    assert.equal(listarAcciones(db, { desde: "2026-12-07", hasta: "2026-12-13", lectura: "resuelto" }).length, 1);
    assert.equal(a.estado, "pendiente"); // la instancia devuelta no se muta
    const r2 = resolverAccion(db, a.id, "2026-12-11T19:00");
    assert.equal(r2.ejecuciones.length, 0);
    assert.equal(db.datos.ejecuciones.length, 1);
    assert.notEqual(ejecucionDe(db, a.id), null);
    assert.equal(obtenerAccion(db, a.id).planeado, "2026-12-15T09:00");
  });
  test("nunca se pasa a resuelto sin pedirlo", () => {
    const db = crearAlmacen();
    const a = crearAccion(db, { titulo: "X", fecha: "2026-12-15" });
    marcarPerdidas(db, "2026-12-20T00:00");
    assert.equal(obtenerAccion(db, a.id).estado, "pendiente");
  });
});

describe("vínculos", () => {
  let db, a, b, f;
  beforeEach(() => {
    db = crearAlmacen();
    f = crearFlujo(db, { nombre: "publicar-linkedin", webhookUrl: "https://n8n.test/webhook/x" });
    a = crearAccion(db, { titulo: "A", fecha: "2026-12-16" });
    b = crearAccion(db, {
      titulo: "B", fecha: "2026-12-17",
      instruccion: { flujoId: f.id, payload: {}, disparador: { tipo: "dia-destino" } },
    });
    crearVinculo(db, { from: a.id, to: b.id, tipo: "depende-de" });
  });
  test("mover A desplaza B el mismo desfase; planeado no se toca", () => {
    const { movidas } = moverAccion(db, a.id, "2026-12-17", null, "2026-12-09T10:00");
    assert.deepEqual(movidas.map((m) => m.id).sort(), [a.id, b.id].sort());
    assert.equal(obtenerAccion(db, b.id).fecha, "2026-12-18");
    assert.equal(obtenerAccion(db, b.id).planeado, "2026-12-17T09:00");
  });
  test("no entra en bucle con un ciclo", () => {
    crearVinculo(db, { from: b.id, to: a.id, tipo: "depende-de" });
    assert.doesNotThrow(() => moverAccion(db, a.id, "2026-12-20", null, "2026-12-09T10:00"));
    assert.equal(obtenerAccion(db, b.id).fecha, "2026-12-21");
  });
  test("recalcula la ejecución armada del destino", () => {
    resolverAccion(db, b.id, "2026-12-09T10:00");
    moverAccion(db, b.id, "2026-12-22", null, "2026-12-09T11:00");
    assert.equal(ejecucionDe(db, b.id).programadaPara, "2026-12-22T09:00");
    assert.equal(obtenerAccion(db, b.id).programadaPara, "2026-12-22T09:00");
  });
  test("mover el origen arrastra la ejecución del dependiente", () => {
    resolverAccion(db, b.id, "2026-12-09T10:00");
    moverAccion(db, a.id, "2026-12-19", null, "2026-12-09T11:00");
    assert.equal(ejecucionDe(db, b.id).programadaPara, "2026-12-20T09:00");
  });
  test("resolver el viernes propaga al martes por una unión flujo; cancelar la desarma", () => {
    const viernes = crearAccion(db, { titulo: "Escribir el texto", fecha: "2026-12-11" });
    const martes = crearAccion(db, { titulo: "Publicar en LinkedIn", fecha: "2026-12-15" });
    crearVinculo(db, {
      from: viernes.id, to: martes.id, tipo: "flujo",
      instruccion: { flujoId: f.id, payload: { origen: "~/Docs/t.md" }, disparador: { tipo: "dia-destino" } },
    });
    const { resueltas, ejecuciones } = resolverAccion(db, viernes.id, "2026-12-11T18:00");
    assert.deepEqual(resueltas.map((r) => r.id).sort(), [viernes.id, martes.id].sort());
    assert.equal(ejecuciones[0].programadaPara, "2026-12-15T09:00");
    assert.equal(ejecuciones[0].desdeId, viernes.id);
    cancelarAccion(db, martes.id, "2026-12-14T08:00");
    assert.equal(ejecucionDe(db, martes.id).estado, "cancelada");
    assert.equal(vencidas(db, "2026-12-15T10:00").length, 0);
  });
  test("caso D: tres uniones a tres martes con su foto cada una", () => {
    const viernes = crearAccion(db, { titulo: "Fotos", fecha: "2026-12-11" });
    const martes = ["2026-12-15", "2026-12-22", "2026-12-29"].map((fecha) => crearAccion(db, { titulo: "Foto", fecha }));
    martes.forEach((m, i) => crearVinculo(db, {
      from: viernes.id, to: m.id, tipo: "flujo",
      instruccion: { flujoId: f.id, payload: { ref: `${i + 1}.jpg` }, disparador: { tipo: "dia-destino" } },
    }));
    const { ejecuciones } = resolverAccion(db, viernes.id, "2026-12-11T18:00");
    assert.deepEqual(ejecuciones.map((e) => [e.programadaPara, e.instruccion.payload.ref]), [
      ["2026-12-15T09:00", "1.jpg"], ["2026-12-22T09:00", "2.jpg"], ["2026-12-29T09:00", "3.jpg"],
    ]);
  });
  test("reabrir una cancelada la deja pendiente", () => {
    cancelarAccion(db, a.id, "2026-12-10T10:00");
    assert.equal(reabrirAccion(db, a.id).estado, "pendiente");
  });
  test("cambiar la instrucción de una resuelta la vuelve a armar", () => {
    resolverAccion(db, b.id, "2026-12-09T10:00");
    editarAccion(db, b.id, { instruccion: { flujoId: f.id, payload: {}, disparador: relativo(-120) } }, "2026-12-09T11:00");
    const programadas = db.datos.ejecuciones.filter((e) => e.accionId === b.id && e.estado === "programada");
    assert.equal(programadas.length, 1);
    assert.equal(programadas[0].programadaPara, "2026-12-17T07:00");
  });
});

describe("series", () => {
  test("genera cuatro miércoles con params por tramo", () => {
    const db = crearAlmacen();
    const { acciones } = crearSerie(db, {
      titulo: "Comer con el jefe", regla: "FREQ=WEEKLY;BYDAY=WE;COUNT=4", inicio: "2026-12-16",
      tramos: [{ desde: 1, hasta: 2, params: { sitio: "A" } }, { desde: 3, hasta: 4, params: { sitio: "B" } }],
    });
    assert.deepEqual(acciones.map((a) => a.fecha), ["2026-12-16", "2026-12-23", "2026-12-30", "2027-01-06"]);
    assert.deepEqual(acciones.map((a) => a.params.sitio), ["A", "A", "B", "B"]);
  });
  test("una serie del 31 no inventa días", () => {
    const db = crearAlmacen();
    const { acciones } = crearSerie(db, { titulo: "Cierre", regla: "FREQ=DAILY;COUNT=3", inicio: "2027-01-31", tramos: [] });
    assert.deepEqual(acciones.map((a) => a.fecha), ["2027-01-31", "2027-02-01", "2027-02-02"]);
  });
  test("serie del 31 con T-1d: un disparo por día, sin saltos ni dobles", () => {
    const db = crearAlmacen();
    const f = crearFlujo(db, { nombre: "x", webhookUrl: "https://n8n.test/x" });
    const { acciones } = crearSerie(db, {
      titulo: "Cierre", regla: "FREQ=DAILY;COUNT=3", inicio: "2026-03-31", hora: "14:00", tramos: [],
      instruccion: { flujoId: f.id, payload: {}, disparador: relativo(-1440) },
    });
    const pp = acciones.map((a) => resolverAccion(db, a.id, "2026-03-20T10:00").ejecuciones[0].programadaPara);
    assert.deepEqual(pp, ["2026-03-30T14:00", "2026-03-31T14:00", "2026-04-01T14:00"]);
  });
  test("cada dos semanas lunes y jueves, hasta una fecha", () => {
    const db = crearAlmacen();
    const { acciones } = crearSerie(db, { titulo: "x", regla: "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH", inicio: "2026-12-14", fin: "2027-01-10" });
    assert.deepEqual(acciones.map((a) => a.fecha), ["2026-12-14", "2026-12-17", "2026-12-28", "2026-12-31"]);
  });
  test("rechaza reglas que no entiende", () => {
    const db = crearAlmacen();
    assert.throws(() => crearSerie(db, { titulo: "x", regla: "FREQ=YEARLY", inicio: "2026-12-16", tramos: [] }), /regla no soportada/);
    assert.throws(() => crearSerie(db, { titulo: "x", regla: "FREQ=WEEKLY", inicio: "2026-12-16", tramos: [] }), /COUNT/);
    assert.equal(db.datos.acciones.length, 0);
  });
});

function escenario() {
  const db = crearAlmacen();
  const flujo = crearFlujo(db, { nombre: "publicar-linkedin", webhookUrl: "https://n8n.test/webhook/publicar", token: "tok" });
  const viernes = crearAccion(db, { titulo: "Escribir el texto", fecha: "2026-12-11" });
  const martes = crearAccion(db, { titulo: "Publicar en LinkedIn", fecha: "2026-12-15" });
  crearVinculo(db, {
    from: viernes.id, to: martes.id, tipo: "flujo",
    instruccion: { flujoId: flujo.id, payload: { origen: "~/Docs/texto-linkedin.md" }, disparador: { tipo: "dia-destino" } },
  });
  const { ejecuciones } = resolverAccion(db, viernes.id, "2026-12-11T18:00");
  return { db, flujo, viernes, martes, ejecucion: ejecuciones[0] };
}
const respuesta = (json, status = 200) => async () => new Response(typeof json === "string" ? json : JSON.stringify(json), { status });
const reloj = () => "2026-12-15T09:00";

describe("reloj", () => {
  test("no vence a las 08:59 y sí a las 09:00", () => {
    const { db } = escenario();
    assert.equal(vencidas(db, "2026-12-15T08:59").length, 0);
    assert.equal(vencidas(db, "2026-12-15T09:00").length, 1);
  });
  test("al arrancar, lo vencido se marca perdida y no se lanza", async () => {
    const { db, martes } = escenario();
    const lanzadas = [];
    const perdidas = marcarPerdidas(db, "2026-12-15T12:00");
    await tick(db, "2026-12-15T12:00", async (id) => { lanzadas.push(id); });
    assert.equal(perdidas.length, 1);
    assert.equal(perdidas[0].estado, "perdida");
    assert.equal(lanzadas.length, 0);
    assert.equal(obtenerAccion(db, martes.id).estado, "fallida");
  });
  test("un reinicio de un par de minutos no pierde lo que acaba de vencer", async () => {
    const { db } = escenario();
    assert.equal(marcarPerdidas(db, "2026-12-15T09:02", 5).length, 0);
    const lanzadas = [];
    await tick(db, "2026-12-15T09:02", async (id) => { lanzadas.push(id); });
    assert.equal(lanzadas.length, 1);
  });
  test("una perdida se puede descartar (queda hecha) o lanzar", async () => {
    const { db, martes, ejecucion } = escenario();
    marcarPerdidas(db, "2026-12-15T12:00");
    descartarEjecucion(db, ejecucion.id, "2026-12-15T12:05");
    assert.equal(obtenerAccion(db, martes.id).estado, "resuelto");
    assert.equal(ejecucionDe(db, martes.id).estado, "cancelada");
  });
});

describe("n8n", () => {
  test("el payload sigue el contrato", () => {
    const { db, ejecucion, martes, viernes } = escenario();
    const p = construirPayload(db, ejecucion.id);
    assert.equal(p.flujo, "publicar-linkedin");
    assert.deepEqual(p.instruccion, { origen: "~/Docs/texto-linkedin.md" });
    assert.deepEqual(p.destino, { taskId: martes.id, titulo: "Publicar en LinkedIn", fecha: "2026-12-15", hora: null, params: {} });
    assert.deepEqual(p.desde, { taskId: viernes.id, titulo: "Escribir el texto", resueltoEl: "2026-12-11" });
    assert.match(p.runId, /^r_20261215_0900_/);
  });
  test("un ok marca ejecutadoEl y deja el estado en resuelto; manda el token", async () => {
    const { db, ejecucion, martes } = escenario();
    let cabeceras;
    const fetchFalso = async (url, op) => {
      cabeceras = op.headers;
      return new Response(JSON.stringify({ results: [{ taskId: martes.id, estado: "resuelto", ejecutadoEl: "2026-12-15T09:07:00+01:00" }] }));
    };
    const ej = await ejecutar(db, ejecucion.id, { fetchImpl: fetchFalso, ahora: reloj });
    assert.equal(ej.estado, "ok");
    assert.equal(cabeceras["x-agenda-token"], "tok");
    const a = obtenerAccion(db, martes.id);
    assert.equal(a.estado, "resuelto");
    assert.equal(a.ejecutadoEl, "2026-12-15T09:07");
    assert.equal(a.programadaPara, null);
    assert.equal(insigniaDe(a), "✓");
  });
  test("un 500 deja la acción fallida y no la marca resuelta", async () => {
    const { db, ejecucion, martes } = escenario();
    const ej = await ejecutar(db, ejecucion.id, { fetchImpl: respuesta("boom", 500), ahora: reloj });
    assert.equal(ej.estado, "error");
    assert.match(ej.error, /500/);
    const a = obtenerAccion(db, martes.id);
    assert.equal(a.estado, "fallida");
    assert.equal(a.ejecutadoEl, null);
    assert.equal(a.resueltoEl, "2026-12-11T18:00"); // el trabajo sí estaba hecho
  });
  test("ignora un taskId desconocido sin romper la ejecución", async () => {
    const { db, ejecucion, martes } = escenario();
    const ej = await ejecutar(db, ejecucion.id, { fetchImpl: respuesta({ results: [{ taskId: "no-existe", estado: "resuelto" }] }), ahora: reloj });
    assert.equal(ej.estado, "parcial");
    assert.match(ej.error, /desconocido/);
    const a = obtenerAccion(db, martes.id);
    assert.equal(a.estado, "resuelto");
    assert.equal(a.programadaPara, "2026-12-15T09:00");
  });
  test("un taskId repetido no duplica nada", async () => {
    const { db, ejecucion, martes } = escenario();
    const r = { taskId: martes.id, estado: "resuelto", ejecutadoEl: "2026-12-15T09:07" };
    const ej = await ejecutar(db, ejecucion.id, { fetchImpl: respuesta({ results: [r, { ...r, estado: "fallida" }] }), ahora: reloj });
    assert.equal(ej.estado, "ok");
    assert.match(ej.error, /repetido/);
    assert.equal(obtenerAccion(db, martes.id).estado, "resuelto");
  });
  test("timeout: la acción falla y se puede reintentar", async () => {
    const { db, ejecucion, martes, flujo } = escenario();
    db.cambiar((d) => { d.flujos.find((f) => f.id === flujo.id).timeoutMs = 1000; });
    // AbortSignal.timeout no mantiene vivo el proceso: un temporizador normal lo sostiene en la prueba.
    const lento = (url, op) => new Promise((_, no) => {
      const vivo = setTimeout(() => {}, 5000);
      op.signal.addEventListener("abort", () => { clearTimeout(vivo); no(op.signal.reason); });
    });
    const ej = await ejecutar(db, ejecucion.id, { fetchImpl: lento, ahora: reloj });
    assert.equal(ej.estado, "timeout");
    assert.equal(obtenerAccion(db, martes.id).estado, "fallida");
    const otra = await ejecutar(db, ejecucion.id, {
      fetchImpl: respuesta({ results: [{ taskId: martes.id, estado: "resuelto" }] }), ahora: reloj,
    });
    assert.equal(otra.estado, "ok");
    assert.equal(otra.intentos, 2);
    assert.equal(obtenerAccion(db, martes.id).estado, "resuelto");
  });
  test("sin n8n: la agenda sigue y el registro lo dice", async () => {
    const db = crearAlmacen();
    const flujo = crearFlujo(db, { nombre: "publicar", webhookUrl: "/webhook/publicar" });
    const a = crearAccion(db, { titulo: "X", fecha: "2026-12-15", instruccion: { flujoId: flujo.id, payload: {}, disparador: { tipo: "dia-destino" } } });
    const { ejecuciones } = resolverAccion(db, a.id, "2026-12-11T10:00");
    let llamado = false;
    const ej = await ejecutar(db, ejecuciones[0].id, { fetchImpl: async () => { llamado = true; }, ahora: reloj, n8nUrl: "" });
    assert.equal(llamado, false);
    assert.equal(ej.estado, "error");
    assert.match(ej.error, /No hay n8n/);
    assert.equal(obtenerAccion(db, a.id).estado, "fallida");
    assert.deepEqual(urlDe({ nombre: "p", webhookUrl: "/webhook/p" }, "https://n8n.x/"), { url: "https://n8n.x/webhook/p" });
  });
  test("no se lanza dos veces a la vez", async () => {
    const { db, ejecucion } = escenario();
    let soltar;
    const parado = () => new Promise((ok) => { soltar = () => ok(new Response("{}")); });
    const primera = ejecutar(db, ejecucion.id, { fetchImpl: parado, ahora: reloj });
    await assert.rejects(ejecutar(db, ejecucion.id, { fetchImpl: parado, ahora: reloj }), /ya se está lanzando/);
    soltar();
    await primera;
  });
});

describe("API", () => {
  async function arrancar(opciones = {}) {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-agenda-"));
    const app = crearApp({ clave: "secreta", dataDir, agenda: { ahora: () => "2026-12-11T18:00", ...opciones } });
    const srv = await new Promise((ok) => { const s = app.listen(0, () => ok(s)); });
    const base = `http://127.0.0.1:${srv.address().port}`;
    const r = await fetch(base + "/api/entrar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clave: "secreta" }) });
    const cookie = r.headers.get("set-cookie").split(";")[0];
    const pedir = async (metodo, ruta, cuerpo) => {
      const res = await fetch(base + "/api/agenda" + ruta, {
        method: metodo, headers: { cookie, "content-type": "application/json" },
        body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      });
      return { status: res.status, json: await res.json() };
    };
    return { base, dataDir, pedir, cerrar: () => srv.close() };
  }

  test("sin clave no se entra; la pantalla /agenda existe", async () => {
    const { base, cerrar } = await arrancar();
    try {
      assert.equal((await fetch(base + "/api/agenda/acciones?desde=2026-12-01&hasta=2026-12-31")).status, 401);
      const pagina = await fetch(base + "/agenda");
      assert.equal(pagina.status, 200);
      assert.match(await pagina.text(), /Agenda/);
    } finally { cerrar(); }
  });

  test("crea, lista, resuelve con ejecución y la cancela; errores en 409", async () => {
    const { pedir, dataDir, cerrar } = await arrancar();
    try {
      const flujo = await pedir("POST", "/flujos", { nombre: "publicar-linkedin", webhookUrl: "https://n8n.test/x", token: "t" });
      assert.equal(flujo.status, 201);
      assert.equal(flujo.json.tieneToken, true);
      assert.equal(flujo.json.token, undefined);
      const alta = await pedir("POST", "/acciones", {
        titulo: "Publicar", fecha: "2026-12-15",
        instruccion: { flujoId: flujo.json.id, payload: {}, disparador: { tipo: "dia-destino" } },
      });
      assert.equal(alta.status, 201);
      const lista = await pedir("GET", "/acciones?desde=2026-12-14&hasta=2026-12-20&lectura=planeado");
      assert.equal(lista.json.length, 1);
      const r = await pedir("POST", `/acciones/${alta.json.id}/resolver`);
      assert.equal(r.status, 200);
      assert.equal(r.json.ejecuciones.length, 1);
      const detalle = await pedir("GET", `/acciones/${alta.json.id}`);
      assert.equal(detalle.json.lanzable, r.json.ejecuciones[0].id);
      assert.equal((await pedir("GET", "/ejecuciones")).json[0].titulo, "Publicar");
      await pedir("POST", `/acciones/${alta.json.id}/cancelar`);
      const otra = await pedir("POST", `/acciones/${alta.json.id}/resolver`);
      assert.equal(otra.status, 409);
      assert.match(otra.json.error, /cancelada/);
      assert.equal((await pedir("POST", "/acciones", { titulo: "x", fecha: "mal" })).status, 400);
      assert.equal((await pedir("GET", "/acciones/no-existe")).status, 404);
      assert.ok(fs.existsSync(path.join(dataDir, "agenda.json")));
    } finally { cerrar(); }
  });

  test("ejecutar ahora contra un n8n de prueba", async () => {
    const llamadas = [];
    const fetchImpl = async (url, op) => {
      const p = JSON.parse(op.body);
      llamadas.push({ url, p });
      return new Response(JSON.stringify({ results: [{ taskId: p.destino.taskId, estado: "resuelto", ejecutadoEl: "2026-12-11T18:01" }] }));
    };
    const { pedir, cerrar } = await arrancar({ fetchImpl, n8nUrl: "https://n8n.test" });
    try {
      const flujo = (await pedir("POST", "/flujos", { nombre: "confirmar-comida", webhookUrl: "/webhook/comida" })).json;
      const a = (await pedir("POST", "/acciones", {
        titulo: "Comida con el jefe", fecha: "2026-12-15", hora: "14:00",
        instruccion: { flujoId: flujo.id, payload: { accion: "confirmar" }, disparador: { tipo: "relativo", offsetMinutos: -120 } },
      })).json;
      const r = (await pedir("POST", `/acciones/${a.id}/resolver`)).json;
      assert.equal(r.ejecuciones[0].programadaPara, "2026-12-15T12:00");
      const ej = await pedir("POST", `/acciones/${a.id}/ejecutar`);
      assert.equal(ej.json.estado, "ok");
      assert.equal(llamadas[0].url, "https://n8n.test/webhook/comida");
      assert.equal(llamadas[0].p.instruccion.accion, "confirmar");
      assert.equal((await pedir("POST", `/acciones/${a.id}/ejecutar`)).status, 409);
    } finally { cerrar(); }
  });
});

describe("pantalla", () => {
  const base = { id: "t", titulo: "x", fecha: "2026-12-15", hora: null, estado: "resuelto", programadaPara: null, ejecutadoEl: null };
  test("el color depende solo del estado; las áreas nunca son rojo ni verde", () => {
    assert.equal(colorDe("pendiente"), "#C5221F");
    assert.equal(colorDe("resuelto"), "#1E8E3E");
    assert.equal(colorDe("fallida"), "#F29900");
    assert.equal(colorDe("cancelada"), "#9AA0A6");
    for (const c of Object.values(COLOR_AREA)) assert.ok(!Object.values(COLOR_ESTADO).includes(c));
  });
  test("insignias", () => {
    assert.equal(insigniaDe({ ...base, programadaPara: "2026-12-15T09:00" }), "⚙︎ mar 09:00");
    assert.equal(insigniaDe({ ...base, programadaPara: null, ejecutadoEl: "2026-12-15T09:07" }), "✓");
    assert.equal(insigniaDe({ ...base, estado: "fallida" }), "⚠");
    assert.equal(insigniaDe({ ...base, estado: "pendiente" }), null);
  });
  test("reparte en semanas de lunes a domingo", () => {
    const semanas = agruparPorSemana([{ ...base, fecha: "2026-12-15" }, { ...base, fecha: "2026-12-16" }]);
    assert.equal(semanas.length, 1);
    assert.equal(semanas[0].inicio, "2026-12-14");
    assert.equal(semanas[0].dias.flat().length, 2);
    assert.equal(semanas[0].dias[1].length, 1); // martes
    const porResuelto = agruparPorSemana([{ ...base, resueltoEl: "2026-12-11T18:00" }], "resueltoEl");
    assert.equal(porResuelto[0].inicio, "2026-12-07");
  });
  test("el panel ofrece Resolver solo a las pendientes (y a las fallidas, para cerrarlas a mano)", () => {
    assert.ok(accionesDelPanel("pendiente").includes("Resolver"));
    assert.ok(!accionesDelPanel("resuelto").includes("Resolver"));
    assert.ok(accionesDelPanel("resuelto").includes("Ejecutar ahora"));
    assert.deepEqual(accionesDelPanel("cancelada"), ["Reabrir"]);
  });
  test("rastro movida-desde", () => {
    assert.deepEqual(rastroDe({ resueltoEl: "2026-12-11T18:00", planeado: "2026-12-15T09:00" }), { resueltaEl: "2026-12-11", tocaba: "2026-12-15" });
    assert.equal(rastroDe({ resueltoEl: "2026-12-15T18:00", planeado: "2026-12-15T09:00" }), null);
  });
  test("bloques solapados se reparten en columnas, como en un calendario", () => {
    const b = colocarEnDia([
      { hora: "09:00", duracionMin: 60 }, { hora: "09:30", duracionMin: 60 }, { hora: "10:30" }, { hora: null },
    ]);
    assert.deepEqual(b.map((x) => [x.inicio, x.col, x.cols]), [[540, 0, 2], [570, 1, 2], [630, 0, 1]]);
  });
  test("días visibles: día, semana de lunes y mes de 6 semanas", () => {
    assert.deepEqual(diasVisibles("dia", "2026-12-09"), ["2026-12-09"]);
    assert.equal(diasVisibles("semana", "2026-12-09")[0], "2026-12-07");
    const mes = diasVisibles("mes", "2026-12-20");
    assert.equal(mes.length, 42);
    assert.equal(mes[0], "2026-11-30");
  });
  test("texto de horas del bloque", () => {
    assert.equal(textoHoras({ hora: "09:00", duracionMin: 90 }), "09:00 – 10:30");
    assert.equal(textoHoras({ hora: null }), "Todo el día");
  });
});

describe("calendario y lienzo", () => {
  test("la duración del bloque va de 15 en 15 y por defecto es una hora", () => {
    const db = crearAlmacen();
    assert.equal(crearAccion(db, { titulo: "x", fecha: "2026-12-15", hora: "09:00" }).duracionMin, 60);
    const a = crearAccion(db, { titulo: "x", fecha: "2026-12-15", hora: "09:00", duracionMin: 50 });
    assert.equal(a.duracionMin, 45);
    assert.equal(editarAccion(db, a.id, { duracionMin: 120 }, "2026-12-09T10:00").duracionMin, 120);
  });
  test("cambiar la instrucción de una unión rearma el flujo del destino", () => {
    const db = crearAlmacen();
    const f = crearFlujo(db, { nombre: "x", webhookUrl: "https://n8n.test/x" });
    const a = crearAccion(db, { titulo: "A", fecha: "2026-12-11" });
    const b = crearAccion(db, { titulo: "B", fecha: "2026-12-15", hora: "14:00" });
    const v = crearVinculo(db, { from: a.id, to: b.id, tipo: "flujo", instruccion: { flujoId: f.id, payload: {}, disparador: { tipo: "dia-destino" } } });
    resolverAccion(db, a.id, "2026-12-11T18:00");
    editarVinculo(db, v.id, { instruccion: { flujoId: f.id, payload: { ref: "1.jpg" }, disparador: relativo(-120) } });
    const ej = ejecucionDe(db, b.id);
    assert.equal(ej.programadaPara, "2026-12-15T12:00");
    assert.equal(ej.instruccion.payload.ref, "1.jpg");
    assert.equal(obtenerAccion(db, b.id).programadaPara, "2026-12-15T12:00");
  });
  test("API del lienzo: grafo, posiciones y buscar", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-lienzo-"));
    const app = crearApp({ clave: "secreta", dataDir, agenda: { ahora: () => "2026-12-11T18:00" } });
    const srv = await new Promise((ok) => { const s = app.listen(0, () => ok(s)); });
    const base = `http://127.0.0.1:${srv.address().port}/api`;
    try {
      const r = await fetch(base + "/entrar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clave: "secreta" }) });
      const hd = { cookie: r.headers.get("set-cookie").split(";")[0], "content-type": "application/json" };
      const pedir = async (m, ruta, cuerpo) => (await fetch(base + "/agenda" + ruta, { method: m, headers: hd, body: cuerpo && JSON.stringify(cuerpo) })).json();
      const sola = await pedir("POST", "/acciones", { titulo: "Suelta", fecha: "2026-12-15" });
      const f = await pedir("POST", "/flujos", { nombre: "publicar", webhookUrl: "https://n8n.test/p" });
      assert.equal((await pedir("GET", "/grafo")).acciones.length, 0);
      assert.equal((await pedir("GET", "/buscar?q=suel")).length, 1);
      await pedir("POST", `/acciones/${sola.id}/a-lienzo`, { x: 100, y: 50 });
      await pedir("PUT", "/lienzo", { [f.id]: { x: 500, y: 50 }, inventado: { x: 1, y: 1 } });
      const g = await pedir("GET", "/grafo");
      assert.equal(g.acciones.length, 1);
      assert.deepEqual(g.posiciones, { [sola.id]: { x: 100, y: 50 }, [f.id]: { x: 500, y: 50 } });
      await pedir("PUT", "/lienzo", { [sola.id]: null });
      assert.equal((await pedir("GET", "/grafo")).acciones.length, 0);
    } finally { srv.close(); }
  });
});
