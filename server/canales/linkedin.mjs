// LinkedIn: posts por la API oficial (Posts API). Los artículos largos no tienen API pública:
// van por el canal manual "linkedin_articulo".
import { config, publicOrigin } from "../config.mjs";
import { guardarDoc, leerDoc } from "../db.mjs";
import { estadoOauth, estadoOauthValido } from "../auth.mjs";
import { leerMedia } from "../media.mjs";
import { markdownATexto, marcarEnlaces } from "./comun.mjs";

export const LINKEDIN_MAX = 3000;
const DOC = "token:linkedin";
const SCOPES = "openid profile w_member_social";

const configurada = () => Boolean(config.linkedin.clientId && config.linkedin.clientSecret);
const redirectUri = (req) => config.linkedin.redirectUri || `${publicOrigin(req)}/oauth/linkedin/callback`;

async function pedirToken(body) {
  const r = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...body, client_id: config.linkedin.clientId, client_secret: config.linkedin.clientSecret }),
    signal: AbortSignal.timeout(30000),
  });
  const res = await r.json().catch(() => ({}));
  if (!r.ok || !res.access_token) throw new Error(res.error_description || res.error || `LinkedIn OAuth respondió ${r.status}`);
  return res;
}

function registro(res, previo = {}) {
  const ahora = Date.now();
  return {
    ...previo,
    accessToken: res.access_token,
    expiresAt: ahora + Number(res.expires_in || 0) * 1000,
    refreshToken: res.refresh_token || previo.refreshToken || "",
    refreshExpiresAt: res.refresh_token_expires_in ? ahora + Number(res.refresh_token_expires_in) * 1000 : previo.refreshExpiresAt || 0,
    scope: res.scope || previo.scope || "",
    updatedAt: new Date(ahora).toISOString(),
  };
}

async function token() {
  const t = await leerDoc(DOC);
  if (!t?.accessToken) throw new Error("LinkedIn no está conectado: conéctalo en Ajustes.");
  if (t.expiresAt > Date.now() + 60000) return t;
  if (t.refreshToken && (!t.refreshExpiresAt || t.refreshExpiresAt > Date.now())) {
    return guardarDoc(DOC, registro(await pedirToken({ grant_type: "refresh_token", refresh_token: t.refreshToken }), t));
  }
  throw new Error("La conexión con LinkedIn ha caducado: vuelve a conectarla en Ajustes.");
}

// LinkedIn interpreta el texto como "little text": hay que escapar estos caracteres o corta el post.
export function littleText(texto) {
  const reservados = /[\\|{}@[\]()<>#*_~]/g;
  const partes = [];
  let ultimo = 0;
  for (const m of String(texto).matchAll(/(^|[^\p{L}\p{N}_])#([\p{L}\p{N}_]+)/gu)) {
    const inicio = m.index + m[1].length;
    partes.push(String(texto).slice(ultimo, inicio).replace(reservados, "\\$&"));
    partes.push(`{hashtag|\\#|${m[2]}}`);
    ultimo = inicio + 1 + m[2].length;
  }
  partes.push(String(texto).slice(ultimo).replace(reservados, "\\$&"));
  return partes.join("");
}

function versiones() {
  if (config.linkedin.apiVersion) return [config.linkedin.apiVersion];
  const hoy = new Date();
  return [1, 2, 3, 4].map((atras) => {
    const d = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - atras, 1));
    return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

async function rest(t, ruta, body) {
  let ultimo = null;
  for (const version of versiones()) {
    const r = await fetch(`https://api.linkedin.com/rest${ruta}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${t.accessToken}`,
        "Content-Type": "application/json",
        "LinkedIn-Version": version,
        "X-Restli-Protocol-Version": "2.0.0",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60000),
    });
    const crudo = await r.text();
    let res = {};
    try {
      res = crudo ? JSON.parse(crudo) : {};
    } catch {
      res = { message: crudo };
    }
    if (r.ok) return { r, res };
    const mensaje = res.message || `respondió ${r.status}`;
    ultimo = new Error(`LinkedIn: ${mensaje}`);
    if (!(r.status === 426 || /NONEXISTENT_VERSION|version/i.test(String(res.code || mensaje)))) break;
  }
  throw ultimo;
}

async function subirImagen(t, url) {
  const { bytes, tipo } = await leerMedia(url);
  if (!/^image\/(jpeg|png|gif)$/.test(tipo)) throw new Error("LinkedIn solo acepta imágenes JPG, PNG o GIF.");
  const { res } = await rest(t, "/images?action=initializeUpload", { initializeUploadRequest: { owner: t.personUrn } });
  const destino = res?.value?.uploadUrl;
  const imagen = res?.value?.image;
  if (!destino || !imagen) throw new Error("LinkedIn no devolvió dónde subir la imagen.");
  const put = await fetch(destino, { method: "PUT", headers: { Authorization: `Bearer ${t.accessToken}`, "Content-Type": tipo }, body: bytes, signal: AbortSignal.timeout(120000) });
  if (!put.ok) throw new Error(`LinkedIn no aceptó la imagen (${put.status}).`);
  return imagen;
}

export const linkedin = {
  id: "linkedin",
  nombre: "LinkedIn",
  manual: false,
  async estado() {
    if (!configurada()) return { conectado: false, detalle: "Faltan LINKEDIN_CLIENT_ID y LINKEDIN_CLIENT_SECRET." };
    const t = await leerDoc(DOC);
    const ahora = Date.now();
    const renovable = Boolean(t?.refreshToken && (!t.refreshExpiresAt || t.refreshExpiresAt > ahora));
    const conectado = Boolean(t?.accessToken && (t.expiresAt > ahora || renovable));
    const hasta = renovable ? t.refreshExpiresAt : t?.expiresAt;
    const dias = hasta ? Math.floor((hasta - ahora) / 86400000) : null;
    return {
      conectado,
      conectar: "/oauth/linkedin/start",
      detalle: conectado ? `Conectado${t.name ? ` como ${t.name}` : ""}${dias !== null ? `, caduca en ${dias} días` : ""}.` : "Sin conectar o caducado.",
      aviso: conectado && dias !== null && dias < 10,
    };
  },
  comprobar(v) {
    const texto = markdownATexto(v.texto);
    const errores = [];
    if (!texto) errores.push("El post está vacío.");
    if (texto.length > LINKEDIN_MAX) errores.push(`El post tiene ${texto.length} caracteres y LinkedIn admite ${LINKEDIN_MAX}. Acórtalo o usa «LinkedIn artículo».`);
    return errores;
  },
  async enviar(v) {
    const t = await token();
    const body = {
      author: t.personUrn,
      commentary: littleText(marcarEnlaces(markdownATexto(v.texto), "linkedin", v.id)),
      visibility: "PUBLIC",
      distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    };
    if (v.imagen_url) body.content = { media: { id: await subirImagen(t, v.imagen_url) } };
    const { r, res } = await rest(t, "/posts", body);
    const urn = r.headers.get("x-restli-id") || res?.id || "";
    return { url: urn ? `https://www.linkedin.com/feed/update/${urn}/` : "", resultado: { urn } };
  },
};

export function montarOauthLinkedin(app, requiereSesion) {
  app.get("/oauth/linkedin/start", requiereSesion, (req, res) => {
    if (!configurada()) return res.status(503).send("Faltan LINKEDIN_CLIENT_ID y LINKEDIN_CLIENT_SECRET.");
    const params = new URLSearchParams({
      response_type: "code",
      client_id: config.linkedin.clientId,
      redirect_uri: redirectUri(req),
      scope: SCOPES,
      state: estadoOauth("linkedin"),
    });
    res.redirect(`https://www.linkedin.com/oauth/v2/authorization?${params}`);
  });

  app.get("/oauth/linkedin/callback", async (req, res) => {
    try {
      if (!estadoOauthValido(req.query.state, "linkedin")) throw new Error("La autorización caducó. Vuelve a intentarlo desde Ajustes.");
      if (req.query.error) throw new Error(String(req.query.error_description || req.query.error));
      const result = await pedirToken({ grant_type: "authorization_code", code: String(req.query.code || ""), redirect_uri: redirectUri(req) });
      const me = await fetch("https://api.linkedin.com/v2/userinfo", { headers: { Authorization: `Bearer ${result.access_token}` }, signal: AbortSignal.timeout(30000) })
        .then((r) => r.json());
      if (!me?.sub) throw new Error("LinkedIn no devolvió el perfil.");
      await guardarDoc(DOC, registro(result, { personUrn: `urn:li:person:${me.sub}`, name: me.name || "" }));
      res.redirect("/ajustes?conectado=linkedin");
    } catch (error) {
      res.status(400).send(`No se pudo conectar LinkedIn: ${String(error.message).replace(/[<>&]/g, "")}. <a href="/ajustes">Volver</a>`);
    }
  });
}
