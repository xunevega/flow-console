// Mi voz: reglas fijas, ejemplos de textos reales y lecciones que salen de las correcciones.
// Cada vez que Roberto aprueba un texto distinto del que propuso la IA, se guarda la corrección y
// se extraen lecciones cortas que pasan a formar parte de las instrucciones de escritura.
import { leerDoc, guardarDoc, many, one, q } from "../db.mjs";
import { fallo, ruta, texto, urlSegura } from "../http.mjs";
import { chatJson, iaDisponible } from "../openai.mjs";

const DOC_REGLAS = "voz:reglas";
const MAX_LECCIONES = 40;

export async function leerReglas() {
  const r = await leerDoc(DOC_REGLAS, []);
  return Array.isArray(r) ? r : [];
}

// Bloque de instrucciones de voz para cualquier generación de texto.
export async function instruccionVoz() {
  const [reglas, lecciones, ejemplos] = await Promise.all([
    leerReglas(),
    many("SELECT texto FROM voz_lecciones WHERE activa ORDER BY creada DESC LIMIT $1", [MAX_LECCIONES]),
    many("SELECT texto, donde FROM voz_ejemplos ORDER BY creado DESC LIMIT 5"),
  ]);
  const partes = [
    "Escribes como Roberto Díaz, de Æternal Flow: español de España, primera persona, directo, concreto, sin frases hechas de marketing ni promesas vacías.",
  ];
  if (reglas.length) partes.push(`Reglas de Roberto (obligatorias):\n${reglas.map((r) => `- ${r}`).join("\n")}`);
  if (lecciones.length) partes.push(`Lecciones aprendidas de sus correcciones:\n${lecciones.map((l) => `- ${l.texto}`).join("\n")}`);
  if (ejemplos.length) {
    partes.push(`Ejemplos de textos suyos (imita el tono, no el contenido):\n${ejemplos.map((e, i) => `[${i + 1}${e.donde ? ` · ${e.donde}` : ""}]\n${e.texto.slice(0, 1500)}`).join("\n\n")}`);
  }
  return partes.join("\n\n");
}

async function extraerLecciones(id) {
  const c = await one("SELECT * FROM correcciones WHERE id = $1", [id]);
  if (!c || c.procesada) return [];
  const existentes = await many("SELECT texto FROM voz_lecciones WHERE activa ORDER BY creada DESC LIMIT $1", [MAX_LECCIONES]);
  const r = await chatJson(
    "Analizas cómo un autor corrige textos que le propuso una IA. Devuelves JSON {\"lecciones\": [\"...\"]} con 0 a 3 lecciones de estilo cortas (máximo 160 caracteres), generales y reutilizables, en imperativo. No repitas lecciones que ya existen. Si el cambio es solo de contenido o de datos, devuelve una lista vacía.",
    `Canal: ${c.canal}\n\nLecciones que ya existen:\n${existentes.map((l) => `- ${l.texto}`).join("\n") || "(ninguna)"}\n\nTEXTO PROPUESTO:\n${c.antes.slice(0, 6000)}\n\nTEXTO QUE APROBÓ:\n${c.despues.slice(0, 6000)}`,
    { temperatura: 0.2, maxTokens: 600 },
  );
  const lecciones = (Array.isArray(r.lecciones) ? r.lecciones : []).map((l) => texto(l, 200)).filter(Boolean).slice(0, 3);
  for (const l of lecciones) await q("INSERT INTO voz_lecciones (texto, origen) VALUES ($1, $2)", [l, `corrección en ${c.canal}`]);
  await q("UPDATE correcciones SET procesada = true, lecciones = $2::jsonb WHERE id = $1", [c.id, JSON.stringify(lecciones)]);
  return lecciones;
}

export async function registrarCorreccion({ versionId = null, canal = "", antes, despues }) {
  if (!String(antes || "").trim() || !String(despues || "").trim()) return null;
  const c = await one(
    "INSERT INTO correcciones (version_id, canal, antes, despues) VALUES ($1, $2, $3, $4) RETURNING id",
    [versionId, canal, String(antes).slice(0, 20000), String(despues).slice(0, 20000)],
  );
  if (iaDisponible()) extraerLecciones(c.id).catch((e) => console.error("Lecciones:", e.message));
  return c;
}

export function montarVoz(app) {
  app.get("/api/voz", ruta(async () => ({
    reglas: await leerReglas(),
    ejemplos: await many("SELECT * FROM voz_ejemplos ORDER BY creado DESC"),
    lecciones: await many("SELECT * FROM voz_lecciones ORDER BY activa DESC, creada DESC"),
    correcciones: await many("SELECT id, canal, procesada, lecciones, creada FROM correcciones ORDER BY creada DESC LIMIT 30"),
  })));

  app.put("/api/voz/reglas", ruta(async (req) => {
    const reglas = (Array.isArray(req.body?.reglas) ? req.body.reglas : []).map((r) => texto(r, 400)).filter(Boolean).slice(0, 60);
    return { reglas: await guardarDoc(DOC_REGLAS, reglas) };
  }));

  app.post("/api/voz/ejemplos", ruta(async (req) => {
    const t = texto(req.body?.texto, 8000);
    if (!t) throw fallo(400, "Pega el texto del ejemplo.");
    return one("INSERT INTO voz_ejemplos (texto, donde, url) VALUES ($1, $2, $3) RETURNING *", [t, texto(req.body?.donde, 80), urlSegura(req.body?.url)]);
  }));

  app.delete("/api/voz/ejemplos/:id", ruta(async (req) => {
    await q("DELETE FROM voz_ejemplos WHERE id = $1", [req.params.id]);
    return { ok: true };
  }));

  app.post("/api/voz/lecciones", ruta(async (req) => {
    const t = texto(req.body?.texto, 200);
    if (!t) throw fallo(400, "Escribe la lección.");
    return one("INSERT INTO voz_lecciones (texto, origen) VALUES ($1, 'a mano') RETURNING *", [t]);
  }));

  app.patch("/api/voz/lecciones/:id", ruta(async (req) => {
    const l = await one(
      "UPDATE voz_lecciones SET texto = COALESCE($2, texto), activa = COALESCE($3, activa) WHERE id = $1 RETURNING *",
      [req.params.id, req.body?.texto !== undefined ? texto(req.body.texto, 200) : null, req.body?.activa !== undefined ? Boolean(req.body.activa) : null],
    );
    if (!l) throw fallo(404, "Lección no encontrada.");
    return l;
  }));

  app.delete("/api/voz/lecciones/:id", ruta(async (req) => {
    await q("DELETE FROM voz_lecciones WHERE id = $1", [req.params.id]);
    return { ok: true };
  }));
}
