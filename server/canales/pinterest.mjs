// Pinterest: pines por la API v5. El token se renueva solo si se conectó por OAuth.
import { config, publicOrigin } from "../config.mjs";
import { guardarDoc, leerDoc } from "../db.mjs";
import { estadoOauth, estadoOauthValido } from "../auth.mjs";
import { pedir } from "../http.mjs";
import { urlPublica } from "../media.mjs";
import { conUtm, markdownATexto } from "./comun.mjs";

const DOC = "token:pinterest";
const redirectUri = (req) => config.pinterest.redirectUri || `${publicOrigin(req)}/oauth/pinterest/callback`;
const basic = () => `Basic ${Buffer.from(`${config.pinterest.appId}:${config.pinterest.appSecret}`).toString("base64")}`;

export async function tokenPinterest() {
  const t = await leerDoc(DOC);
  if (t?.refresh_token && config.pinterest.appId && Date.now() - Date.parse(t.renovadoEn || 0) > 7 * 864e5) {
    try {
      const { cuerpo } = await pedir("https://api.pinterest.com/v5/oauth/token", {
        method: "POST",
        headers: { Authorization: basic(), "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: t.refresh_token, continuous_refresh: "true" }),
      }, "Pinterest");
      const nuevo = { access_token: cuerpo.access_token, refresh_token: cuerpo.refresh_token || t.refresh_token, scope: cuerpo.scope || t.scope, renovadoEn: new Date().toISOString() };
      await guardarDoc(DOC, nuevo);
      return nuevo.access_token;
    } catch (error) {
      console.error("Pinterest: no se pudo renovar el token:", error.message);
    }
  }
  return t?.access_token || config.pinterest.token;
}

export const pinterest = {
  id: "pinterest",
  nombre: "Pinterest",
  manual: false,
  necesitaImagen: true,
  async estado() {
    const t = await tokenPinterest();
    if (!t) return { conectado: false, detalle: "Sin token de Pinterest.", conectar: config.pinterest.appId ? "/oauth/pinterest/start" : null };
    if (!config.pinterest.boardId) return { conectado: false, detalle: "Falta PINTEREST_BOARD_ID (el tablero donde se publica)." };
    return { conectado: true, detalle: "Token y tablero configurados.", conectar: config.pinterest.appId ? "/oauth/pinterest/start" : null };
  },
  comprobar(v) {
    const errores = [];
    if (!v.imagen_url) errores.push("Pinterest necesita una imagen.");
    if ((v.titulo || "").length > 100) errores.push("El título del pin no puede pasar de 100 caracteres.");
    if (markdownATexto(v.texto).length > 500) errores.push("La descripción del pin no puede pasar de 500 caracteres.");
    return errores;
  },
  async enviar(v) {
    const t = await tokenPinterest();
    if (!t || !config.pinterest.boardId) throw new Error("Pinterest no está configurado.");
    const descripcion = markdownATexto(v.texto);
    const body = {
      board_id: config.pinterest.boardId,
      title: v.titulo || descripcion.split("\n")[0].slice(0, 100) || "Æternal Flow",
      description: descripcion,
      media_source: { source_type: "image_url", url: urlPublica(v.imagen_url) },
    };
    const enlace = v.opciones?.enlace || config.pinterest.linkUrl;
    if (enlace) body.link = conUtm(enlace, "pinterest", v.id);
    const { cuerpo } = await pedir("https://api.pinterest.com/v5/pins", {
      method: "POST",
      headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      timeout: 60000,
    }, "Pinterest");
    if (!cuerpo.id) throw new Error("Pinterest no devolvió el pin creado.");
    return { url: `https://www.pinterest.com/pin/${cuerpo.id}/`, resultado: { pinId: cuerpo.id } };
  },
};

export function montarOauthPinterest(app, requiereSesion) {
  app.get("/oauth/pinterest/start", requiereSesion, (req, res) => {
    if (!config.pinterest.appId || !config.pinterest.appSecret) return res.status(503).send("Faltan PINTEREST_APP_ID y PINTEREST_APP_SECRET.");
    const params = new URLSearchParams({
      client_id: config.pinterest.appId,
      redirect_uri: redirectUri(req),
      response_type: "code",
      scope: "boards:read,boards:write,pins:read,pins:write,user_accounts:read",
      state: estadoOauth("pinterest"),
    });
    res.redirect(`https://www.pinterest.com/oauth/?${params}`);
  });

  app.get("/oauth/pinterest/callback", async (req, res) => {
    try {
      if (!estadoOauthValido(req.query.state, "pinterest")) throw new Error("La autorización caducó.");
      if (req.query.error) throw new Error(String(req.query.error_description || req.query.error));
      const { cuerpo } = await pedir("https://api.pinterest.com/v5/oauth/token", {
        method: "POST",
        headers: { Authorization: basic(), "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "authorization_code", code: String(req.query.code || ""), redirect_uri: redirectUri(req), continuous_refresh: "true" }),
      }, "Pinterest");
      await guardarDoc(DOC, { access_token: cuerpo.access_token, refresh_token: cuerpo.refresh_token, scope: cuerpo.scope, renovadoEn: new Date().toISOString() });
      res.redirect("/ajustes?conectado=pinterest");
    } catch (error) {
      res.status(400).send(`No se pudo conectar Pinterest: ${String(error.message).replace(/[<>&]/g, "")}. <a href="/ajustes">Volver</a>`);
    }
  });
}
