// Pinterest: pines por la API v5, como el Flow anterior. Usa el token de las variables o el que se
// consiga con «Conectar Pinterest» (OAuth), que se renueva solo.
import { pedir, ficheroJson } from "./comun.mjs";

export function crearPinterest({ dataDir, appId, appSecret, tokenVariable, tableroVariable, enlaceVariable, fetchImpl = fetch }) {
  const almacen = ficheroJson(dataDir, "pinterest-token.json");
  const basic = () => `Basic ${Buffer.from(`${appId}:${appSecret}`).toString("base64")}`;
  const api = (ruta, op = {}) => pedir(`https://api.pinterest.com/v5${ruta}`, { fetchImpl, ...op }, "Pinterest");

  async function token() {
    const g = await almacen.leer();
    if (g?.refresh_token && appId && Date.now() - Date.parse(g.renovadoEn || 0) > 7 * 864e5) {
      try {
        const { cuerpo } = await api("/oauth/token", {
          method: "POST",
          headers: { Authorization: basic(), "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: g.refresh_token, continuous_refresh: "true" }),
        });
        const nuevo = { access_token: cuerpo.access_token, refresh_token: cuerpo.refresh_token || g.refresh_token, renovadoEn: new Date().toISOString() };
        await almacen.guardar(nuevo);
        return nuevo.access_token;
      } catch {}
    }
    const t = g?.access_token || tokenVariable;
    if (!t) throw new Error("Pinterest no está conectado: pulsa «Conectar Pinterest».");
    return t;
  }

  return {
    token, // también lo usan las estadísticas
    puedeConectar: Boolean(appId && appSecret),
    async estado() {
      try {
        const t = await token();
        const { cuerpo } = await api("/boards?page_size=100", { headers: { Authorization: `Bearer ${t}` } });
        const tableros = (cuerpo.items || []).map((b) => ({ id: b.id, nombre: b.name }));
        return { conectado: true, detalle: `${tableros.length} tableros.`, tableros, tableroPorDefecto: tableroVariable || tableros[0]?.id || "" };
      } catch (e) {
        return { conectado: false, detalle: e.message, puedeConectar: Boolean(appId && appSecret) };
      }
    },
    urlConectar(redirectUri, state) {
      const q = new URLSearchParams({ client_id: appId, redirect_uri: redirectUri, response_type: "code", scope: "boards:read,boards:write,pins:read,pins:write,user_accounts:read", state });
      return `https://www.pinterest.com/oauth/?${q}`;
    },
    async completarConexion(code, redirectUri) {
      const { cuerpo } = await api("/oauth/token", {
        method: "POST",
        headers: { Authorization: basic(), "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirectUri, continuous_refresh: "true" }),
      });
      await almacen.guardar({ access_token: cuerpo.access_token, refresh_token: cuerpo.refresh_token, renovadoEn: new Date().toISOString() });
    },
    // p = { titulo, texto, imagenUrl (https pública), enlace, tablero }
    async publicar({ titulo, texto, imagenUrl, enlace, tablero }) {
      if (!imagenUrl) throw new Error("Pinterest necesita una imagen.");
      if ([...String(titulo || "")].length > 100) throw new Error("El título del pin no puede pasar de 100 caracteres.");
      if ([...String(texto || "")].length > 500) throw new Error("La descripción del pin no puede pasar de 500 caracteres.");
      const board = tablero || tableroVariable;
      if (!board) throw new Error("Elige el tablero donde va el pin.");
      const t = await token();
      const body = { board_id: board, title: titulo || undefined, description: texto || undefined, media_source: { source_type: "image_url", url: imagenUrl } };
      const link = enlace || enlaceVariable;
      if (link) body.link = link;
      const { cuerpo } = await api("/pins", {
        method: "POST",
        headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!cuerpo.id) throw new Error("Pinterest no devolvió el pin creado.");
      return { id: cuerpo.id, url: `https://www.pinterest.com/pin/${cuerpo.id}/` };
    },
  };
}
