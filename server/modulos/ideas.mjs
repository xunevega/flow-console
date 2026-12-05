// Libreta: bandeja de ideas. Una idea se puede convertir en pieza con un clic.
import { many, one, q, tx } from "../db.mjs";
import { fallo, ruta, texto } from "../http.mjs";
import { crearPieza } from "./piezas.mjs";

const imagenesValidas = (lista) => (Array.isArray(lista) ? lista : [])
  .map((x) => String(x || ""))
  .filter((x) => /^\/media\/[A-Za-z0-9/_.-]+$/.test(x) || /^https:\/\//.test(x))
  .slice(0, 20);

const etiquetasValidas = (lista) => [...new Set((Array.isArray(lista) ? lista : String(lista || "").split(","))
  .map((x) => texto(x, 40).replace(/^#/, "").toLowerCase()).filter(Boolean))].slice(0, 20);

export function montarIdeas(app) {
  app.get("/api/ideas", ruta(async (req) => {
    const papelera = req.query.papelera === "1";
    const buscar = texto(req.query.q, 200);
    const ideas = await many(
      `SELECT * FROM ideas
       WHERE (borrada_en IS NOT NULL) = $1
         AND ($2::text IS NULL OR cuaderno = $2)
         AND ($3::text IS NULL OR titulo ILIKE '%' || $3 || '%' OR cuerpo ILIKE '%' || $3 || '%' OR $3 = ANY(etiquetas))
       ORDER BY fijada DESC, actualizada DESC LIMIT 500`,
      [papelera, texto(req.query.cuaderno, 80) || null, buscar || null],
    );
    const cuadernos = await many("SELECT cuaderno, count(*)::int AS n FROM ideas WHERE borrada_en IS NULL GROUP BY cuaderno ORDER BY cuaderno");
    return { ideas, cuadernos };
  }));

  app.post("/api/ideas", ruta(async (req) => {
    const b = req.body || {};
    const titulo = texto(b.titulo, 300);
    const cuerpo = texto(b.cuerpo, 50000);
    if (!titulo && !cuerpo) throw fallo(400, "La idea está vacía.");
    return one(
      "INSERT INTO ideas (titulo, cuerpo, cuaderno, etiquetas, fijada, imagenes) VALUES ($1,$2,$3,$4,$5,$6::jsonb) RETURNING *",
      [titulo, cuerpo, texto(b.cuaderno, 80) || "General", etiquetasValidas(b.etiquetas), Boolean(b.fijada), JSON.stringify(imagenesValidas(b.imagenes))],
    );
  }));

  app.patch("/api/ideas/:id", ruta(async (req) => {
    const i = await one("SELECT * FROM ideas WHERE id = $1", [req.params.id]);
    if (!i) throw fallo(404, "Idea no encontrada.");
    const b = req.body || {};
    return one(
      `UPDATE ideas SET titulo=$2, cuerpo=$3, cuaderno=$4, etiquetas=$5, fijada=$6, imagenes=$7::jsonb,
         borrada_en = CASE WHEN $8 THEN NULL ELSE borrada_en END, actualizada=now() WHERE id=$1 RETURNING *`,
      [
        i.id,
        b.titulo !== undefined ? texto(b.titulo, 300) : i.titulo,
        b.cuerpo !== undefined ? texto(b.cuerpo, 50000) : i.cuerpo,
        b.cuaderno !== undefined ? texto(b.cuaderno, 80) || "General" : i.cuaderno,
        b.etiquetas !== undefined ? etiquetasValidas(b.etiquetas) : i.etiquetas,
        b.fijada !== undefined ? Boolean(b.fijada) : i.fijada,
        JSON.stringify(b.imagenes !== undefined ? imagenesValidas(b.imagenes) : i.imagenes),
        b.restaurar === true,
      ],
    );
  }));

  app.delete("/api/ideas/:id", ruta(async (req) => {
    if (req.query.definitivo === "1") {
      await q("DELETE FROM ideas WHERE id = $1 AND borrada_en IS NOT NULL", [req.params.id]);
      return { ok: true, borrada: true };
    }
    await q("UPDATE ideas SET borrada_en = now() WHERE id = $1", [req.params.id]);
    return { ok: true, papelera: true };
  }));

  app.post("/api/ideas/:id/pieza", ruta(async (req) => {
    const i = await one("SELECT * FROM ideas WHERE id = $1", [req.params.id]);
    if (!i) throw fallo(404, "Idea no encontrada.");
    if (i.pieza_id && (await one("SELECT 1 FROM piezas WHERE id = $1", [i.pieza_id]))) return { pieza_id: i.pieza_id, existente: true };
    const canales = Array.isArray(req.body?.canales) ? req.body.canales : ["blog", "linkedin"];
    const pieza = await tx(async (c) => {
      const p = await crearPieza({
        titulo: i.titulo,
        idea: i.cuerpo || i.titulo,
        imagen_url: i.imagenes?.[0] || "",
        proyecto_id: req.body?.proyecto_id || null,
        canales,
        origen: "idea",
        origen_id: i.id,
      }, c);
      await c.query("UPDATE ideas SET pieza_id = $2, actualizada = now() WHERE id = $1", [i.id, p.id]);
      return p;
    });
    return { pieza_id: pieza.id };
  }));
}
