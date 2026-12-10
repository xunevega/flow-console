// n8n: cuántos flujos hay activos y cómo han ido sus ejecuciones (todas, no solo las que lanza la Agenda).
// Usa la API pública de n8n, que pide una clave: en n8n, Ajustes → n8n API → crear clave. Se pega una vez en
// la pantalla de Estadísticas (se guarda en DATA_DIR/n8n-api.json) o se pone en la variable N8N_API_KEY.
import { pedir, ficheroJson } from "../redes/comun.mjs";

export function crearN8nEstadisticas({ dataDir, entorno = {}, fetchImpl = fetch }) {
  const almacen = dataDir ? ficheroJson(dataDir, "n8n-api.json") : null;
  let clave = String(entorno.N8N_API_KEY || "").trim();
  const cargada = (async () => {
    const g = await almacen?.leer();
    if (g?.clave) clave = g.clave;
  })();
  const bases = [entorno.N8N_INTERNO, entorno.N8N_URL].map((x) => String(x || "").trim().replace(/\/+$/, "")).filter(Boolean);
  let base = null; // la primera dirección que responde

  async function get(ruta, conClave = clave) {
    const candidatas = base ? [base] : bases.flatMap((b) => [`${b}/api/v1`, `${b}/n8n-app/api/v1`]);
    let ultimo;
    for (const c of candidatas) {
      try {
        const { cuerpo } = await pedir(`${c}${ruta}`, { fetchImpl, timeout: 20000, headers: { "X-N8N-API-KEY": conClave, Accept: "application/json" } }, "n8n");
        base = c;
        return cuerpo;
      } catch (e) {
        ultimo = e;
        if (e.status === 401 || e.status === 403) break;
      }
    }
    throw ultimo;
  }

  return {
    get configurado() { return Boolean(clave && bases.length); },
    cargada,
    /** Comprueba la clave contra n8n y, si vale, la guarda. */
    async guardarClave(nueva) {
      const limpia = String(nueva || "").trim();
      if (limpia.length < 20 || /\s/.test(limpia)) throw new Error("Eso no parece una clave de la API de n8n (es un texto largo, sin espacios).");
      if (!bases.length) throw new Error("Flow no sabe dónde está n8n (falta N8N_INTERNO).");
      try {
        await get("/workflows?limit=1", limpia);
      } catch (e) {
        throw new Error(e.status === 401 || e.status === 403 ? "n8n no acepta esa clave. Revisa que la has copiado entera." : e.message);
      }
      await almacen?.guardar({ clave: limpia, guardada: new Date().toISOString() });
      clave = limpia;
    },
    async resumen({ desde, hasta }) {
      await cargada;
      if (!clave || !bases.length) throw Object.assign(new Error("Para ver todas las ejecuciones de n8n hace falta una clave de su API: pégala aquí abajo."), { sinConectar: true, pideClave: bases.length > 0 });
      const flujos = [];
      let cursor = "";
      for (let i = 0; i < 5; i++) {
        const r = await get(`/workflows?limit=250${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
        flujos.push(...(r.data || []));
        if (!r.nextCursor) break;
        cursor = r.nextCursor;
      }
      const nombre = new Map(flujos.map((f) => [String(f.id), f.name]));
      // Las ejecuciones vienen de la más nueva a la más vieja: se para al pasar el inicio del periodo.
      const ejecuciones = [];
      cursor = "";
      for (let i = 0; i < 10; i++) {
        const r = await get(`/executions?limit=250&includeData=false${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
        const lote = r.data || [];
        ejecuciones.push(...lote);
        const masVieja = lote[lote.length - 1]?.startedAt || "";
        if (!r.nextCursor || masVieja.slice(0, 10) < desde) break;
        cursor = r.nextCursor;
      }
      const del = ejecuciones.filter((e) => { const d = String(e.startedAt || "").slice(0, 10); return d >= desde && d <= hasta; });
      const estado = (e) => e.status || (e.finished ? "success" : "error");
      const cuenta = (s) => del.filter((e) => s.includes(estado(e))).length;
      const fallos = del.filter((e) => ["error", "crashed"].includes(estado(e)));
      const porFlujo = new Map();
      for (const e of fallos) porFlujo.set(String(e.workflowId), (porFlujo.get(String(e.workflowId)) || 0) + 1);
      return {
        estado: "ok",
        flujosActivos: flujos.filter((f) => f.active).length,
        flujosTotal: flujos.length,
        ejecuciones: del.length,
        bien: cuenta(["success"]),
        mal: fallos.length,
        enCurso: cuenta(["running", "waiting", "new"]),
        ultimosFallos: fallos.slice(0, 5).map((e) => ({ flujo: nombre.get(String(e.workflowId)) || `Flujo ${e.workflowId}`, cuando: e.startedAt })),
        fallosPorFlujo: [...porFlujo].map(([id, veces]) => ({ flujo: nombre.get(id) || `Flujo ${id}`, veces })).sort((a, b) => b.veces - a.veces).slice(0, 5),
      };
    },
  };
}
