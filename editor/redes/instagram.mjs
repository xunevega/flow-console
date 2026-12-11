// Instagram: publica por la API oficial (Instagram API with Instagram Login), como la versión 1.
// Necesita una cuenta profesional (de empresa o de creador) y un token de larga duración (IGAA…),
// que se pega una vez en Flow o en la variable INSTAGRAM_ACCESS_TOKEN. Dura 60 días y Flow lo renueva solo.
import { pedir, ficheroJson, esperar } from "./comun.mjs";

const API = "https://graph.instagram.com/v23.0";
const RENOVAR_CADA_MS = 7 * 24 * 3600 * 1000;

export function crearInstagram({ dataDir, tokenVariable = "", fetchImpl = fetch }) {
  const almacen = ficheroJson(dataDir, "instagram-token.json");
  const llamar = async (metodo, ruta, parametros = {}) => {
    const url = new URL(`${API}${ruta}`);
    const op = { method: metodo, fetchImpl };
    if (metodo === "GET") for (const [k, v] of Object.entries(parametros)) url.searchParams.set(k, v);
    else {
      op.headers = { "Content-Type": "application/x-www-form-urlencoded" };
      op.body = new URLSearchParams(parametros).toString();
    }
    return (await pedir(url, op, "Instagram")).cuerpo;
  };

  async function token() {
    const g = await almacen.leer();
    const t = g?.token || String(tokenVariable || "").trim();
    if (!t) throw new Error("Instagram no está conectado: pega el token en la pestaña de Instagram.");
    const edad = g?.renovadoEn ? Date.now() - Date.parse(g.renovadoEn) : Infinity;
    if (edad < RENOVAR_CADA_MS) return t;
    try {
      const nuevo = await llamar("GET", "/refresh_access_token", { grant_type: "ig_refresh_token", access_token: t });
      if (nuevo.access_token) {
        await almacen.guardar({ ...(g || {}), token: nuevo.access_token, renovadoEn: new Date().toISOString(), caducaEn: new Date(Date.now() + Number(nuevo.expires_in || 0) * 1000).toISOString() });
        return nuevo.access_token;
      }
    } catch {
      // Si no se puede renovar (menos de 24 h, por ejemplo) se sigue con el actual.
    }
    return t;
  }

  async function esperarContenedor(id, t, maxMs) {
    const inicio = Date.now();
    while (Date.now() - inicio < maxMs) {
      const e = await llamar("GET", `/${id}`, { fields: "status_code,status", access_token: t });
      if (e.status_code === "FINISHED") return;
      if (e.status_code === "ERROR" || e.status_code === "EXPIRED") throw new Error(`Instagram no pudo procesar el archivo${e.status ? `: ${e.status}` : ""}.`);
      await esperar(4000);
    }
    throw new Error("Instagram tarda demasiado en procesar el archivo; prueba otra vez en unos minutos.");
  }

  return {
    token, // también lo usan las estadísticas
    async estado() {
      try {
        const t = await token();
        const yo = await llamar("GET", "/me", { fields: "username,account_type", access_token: t });
        return { conectado: true, detalle: `Conectado como @${yo.username}.` };
      } catch (e) {
        return { conectado: false, detalle: e.message, pideToken: true };
      }
    },
    async guardarToken(t) {
      const limpio = String(t || "").trim();
      if (!/^[A-Za-z0-9_\-|.]{40,}$/.test(limpio)) throw new Error("Eso no parece un token de Instagram (suele empezar por IGAA y es largo).");
      const yo = await llamar("GET", "/me", { fields: "username,account_type", access_token: limpio });
      await almacen.guardar({ token: limpio, renovadoEn: null, usuario: yo.username });
      return { conectado: true, detalle: `Conectado como @${yo.username}.` };
    },
    // p = { texto, imagenUrl (https pública) | videoUrl (https pública) }
    async publicar({ texto, imagenUrl, videoUrl }) {
      if (!imagenUrl && !videoUrl) throw new Error("Instagram necesita una foto o un vídeo.");
      if ([...String(texto || "")].length > 2200) throw new Error("El texto de Instagram no puede pasar de 2200 caracteres.");
      const t = await token();
      const c = await llamar("POST", "/me/media", videoUrl
        ? { media_type: "REELS", video_url: videoUrl, caption: texto, access_token: t }
        : { image_url: imagenUrl, caption: texto, access_token: t });
      await esperarContenedor(c.id, t, videoUrl ? 300000 : 90000);
      const pub = await llamar("POST", "/me/media_publish", { creation_id: c.id, access_token: t });
      let url = "";
      try {
        url = (await llamar("GET", `/${pub.id}`, { fields: "permalink", access_token: t })).permalink || "";
      } catch {}
      return { id: pub.id, url };
    },
  };
}
