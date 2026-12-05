import { test } from "node:test";
import assert from "node:assert/strict";
import { instanteMadrid, sumarMeses } from "../server/tiempo.mjs";
import { fechasSerie } from "../server/modulos/tareas.mjs";
import { huella, conUtm } from "../server/canales/comun.mjs";

test("hora de Madrid con cambio de horario", () => {
  assert.equal(instanteMadrid("2027-01-15", "09:00").toISOString(), "2027-01-15T08:00:00.000Z");
  assert.equal(instanteMadrid("2027-07-15", "09:00").toISOString(), "2027-07-15T07:00:00.000Z");
});

test("sumar meses respeta fin de mes", () => {
  assert.equal(sumarMeses("2027-01-31", 1), "2027-02-28");
});

test("serie mensual", () => {
  assert.deepEqual(fechasSerie("2027-01-31", { cada: "mes", intervalo: 1, hasta: "2027-04-30" }), ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
});

test("la huella cambia con el contenido y no con el estado", () => {
  const v = { canal: "blog", titulo: "a", texto: "b", imagen_url: "", video_url: "", opciones: {} };
  assert.equal(huella(v), huella({ ...v, estado: "programada" }));
  assert.notEqual(huella(v), huella({ ...v, texto: "c" }));
});

test("UTM por versión", () => {
  const u = new URL(conUtm("https://aeternal-flow.es/blog.php?post=x", "linkedin", "abcdef12-3456"));
  assert.equal(u.searchParams.get("utm_campaign"), "flow");
  assert.equal(u.searchParams.get("utm_content"), "abcdef12");
});
