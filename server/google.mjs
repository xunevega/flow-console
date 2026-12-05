// Una sola conexión con Google para YouTube, GA4 y Search Console.
// Si no se ha conectado desde Flow, se usan los refresh tokens que ya hay en las variables.
import { config, publicOrigin } from "./config.mjs";
import { guardarDoc, leerDoc } from "./db.mjs";
import { estadoOauth, estadoOauthValido } from "./auth.mjs";
import { pedir } from "./http.mjs";

const DOC = "token:google";
export const SCOPES = {
  youtube: ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly", "https://www.googleapis.com/auth/yt-analytics.readonly"],
  ga4: ["https://www.googleapis.com/auth/analytics.readonly"],
  searchConsole: ["https://www.googleapis.com/auth/webmasters.readonly"],
};

const redirectUri = (req) => config.google.redirectUri || `${publicOrigin(req)}/oauth/youtube/callback`;
const cache = new Map();

async function refreshPara(servicio) {
  const doc = await leerDoc(DOC);
  if (doc?.refreshToken && SCOPES[servicio].every((s) => String(doc.scope || "").includes(s.split("/").pop()))) return doc.refreshToken;
  const legado = await leerDoc("token:google-legado");
  if (servicio === "youtube") return legado?.youtube || config.google.youtubeRefresh;
  if (servicio === "ga4") return config.google.ga4Refresh;
  return config.google.searchConsoleRefresh;
}

export async function googleConectado(servicio) {
  return Boolean(config.google.clientId && config.google.clientSecret && (await refreshPara(servicio)));
}

export async function tokenGoogle(servicio) {
  const refresh = await refreshPara(servicio);
  if (!config.google.clientId || !refresh) throw new Error(`Google (${servicio}) no está conectado: conéctalo en Ajustes.`);
  const guardado = cache.get(refresh);
  if (guardado && guardado.hasta > Date.now() + 60000) return guardado.token;
  const { cuerpo } = await pedir("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: config.google.clientId, client_secret: config.google.clientSecret, refresh_token: refresh, grant_type: "refresh_token" }),
    timeout: 30000,
  }, "Google");
  cache.set(refresh, { token: cuerpo.access_token, hasta: Date.now() + Number(cuerpo.expires_in || 3000) * 1000 });
  return cuerpo.access_token;
}

export function montarOauthGoogle(app, requiereSesion) {
  app.get("/oauth/google/start", requiereSesion, (req, res) => {
    if (!config.google.clientId || !config.google.clientSecret) return res.status(503).send("Faltan GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET.");
    const params = new URLSearchParams({
      client_id: config.google.clientId,
      redirect_uri: redirectUri(req),
      response_type: "code",
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "true",
      scope: Object.values(SCOPES).flat().join(" "),
      state: estadoOauth("google"),
    });
    res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
  });

  // Se reutiliza la ruta ya registrada en Google Cloud para YouTube.
  app.get("/oauth/youtube/callback", async (req, res) => {
    try {
      if (!estadoOauthValido(req.query.state, "google")) throw new Error("La autorización caducó.");
      if (req.query.error) throw new Error(String(req.query.error));
      const { cuerpo } = await pedir("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: config.google.clientId, client_secret: config.google.clientSecret, code: String(req.query.code || ""), redirect_uri: redirectUri(req), grant_type: "authorization_code" }),
      }, "Google");
      if (!cuerpo.refresh_token) throw new Error("Google no devolvió un refresh token. Quita el acceso de la app en tu cuenta de Google y vuelve a conectar.");
      await guardarDoc(DOC, { refreshToken: cuerpo.refresh_token, scope: cuerpo.scope || "", guardado: new Date().toISOString() });
      cache.clear();
      res.redirect("/ajustes?conectado=google");
    } catch (error) {
      res.status(400).send(`No se pudo conectar Google: ${String(error.message).replace(/[<>&]/g, "")}. <a href="/ajustes">Volver</a>`);
    }
  });
}
