// Fichas de proyecto: lo que Flow sabe de cada cosa que Roberto hace. La IA solo puede afirmar
// hechos que estén aquí, para no inventar.
import { many, one, q } from "../db.mjs";
import { fallo, ruta, texto, urlSegura } from "../http.mjs";
import { slugify } from "../canales/comun.mjs";

export const cargarProyecto = (id) => (id ? one("SELECT * FROM proyectos WHERE id = $1", [id]) : null);

export function contextoProyecto(p) {
  if (!p) return "";
  return [
    `Proyecto: ${p.nombre}`,
    p.url && `Web: ${p.url}`,
    p.demo && `Demo: ${p.demo}`,
    p.para && `Para quién es: ${p.para}`,
    p.hechos && `Hechos verificados (no afirmes nada que no esté aquí):\n${p.hechos}`,
  ].filter(Boolean).join("\n");
}

const campos = (b, previo = {}) => ({
  nombre: b.nombre !== undefined ? texto(b.nombre, 120) : previo.nombre,
  url: b.url !== undefined ? urlSegura(b.url) : previo.url || "",
  demo: b.demo !== undefined ? urlSegura(b.demo) : previo.demo || "",
  para: b.para !== undefined ? texto(b.para, 2000) : previo.para || "",
  hechos: b.hechos !== undefined ? texto(b.hechos, 8000) : previo.hechos || "",
  activo: b.activo !== undefined ? Boolean(b.activo) : previo.activo ?? true,
  orden: b.orden !== undefined ? Number(b.orden) || 0 : previo.orden || 0,
});

export function montarProyectos(app) {
  app.get("/api/proyectos", ruta(async () => ({ proyectos: await many("SELECT * FROM proyectos ORDER BY activo DESC, orden, nombre") })));

  app.post("/api/proyectos", ruta(async (req) => {
    const c = campos(req.body || {});
    if (!c.nombre) throw fallo(400, "Ponle nombre al proyecto.");
    let id = slugify(c.nombre).slice(0, 40) || "proyecto";
    if (await cargarProyecto(id)) id = `${id}-${Date.now().toString(36)}`;
    return one(
      "INSERT INTO proyectos (id, nombre, url, demo, para, hechos, activo, orden) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
      [id, c.nombre, c.url, c.demo, c.para, c.hechos, c.activo, c.orden],
    );
  }));

  app.patch("/api/proyectos/:id", ruta(async (req) => {
    const previo = await cargarProyecto(req.params.id);
    if (!previo) throw fallo(404, "Proyecto no encontrado.");
    const c = campos(req.body || {}, previo);
    if (!c.nombre) throw fallo(400, "Ponle nombre al proyecto.");
    return one(
      "UPDATE proyectos SET nombre=$2, url=$3, demo=$4, para=$5, hechos=$6, activo=$7, orden=$8, actualizado=now() WHERE id=$1 RETURNING *",
      [previo.id, c.nombre, c.url, c.demo, c.para, c.hechos, c.activo, c.orden],
    );
  }));

  app.delete("/api/proyectos/:id", ruta(async (req) => {
    const usado = await one("SELECT count(*)::int AS n FROM piezas WHERE proyecto_id = $1", [req.params.id]);
    if (usado?.n) {
      await q("UPDATE proyectos SET activo = false, actualizado = now() WHERE id = $1", [req.params.id]);
      return { ok: true, desactivado: true };
    }
    await q("DELETE FROM proyectos WHERE id = $1", [req.params.id]);
    return { ok: true };
  }));
}
