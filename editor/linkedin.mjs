// Publicar posts en LinkedIn con la API oficial (Posts API).
// Los artículos largos no tienen API pública: esos se pegan a mano en «Escribir artículo».
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export const LINKEDIN_MAX = 3000;
const SCOPES = "openid profile w_member_social";

// LinkedIn lee el texto como "little text": hay que escapar estos caracteres o corta el post.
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

export function crearLinkedin({ clientId, clientSecret, redirectUri, apiVersion, dataDir, secreto, fetchImpl = fetch }) {
  const fichero = path.join(dataDir, "linkedin.json");
  const configurada = Boolean(clientId && clientSecret);

  async function leer() {
    try {
      return JSON.parse(await fs.readFile(fichero, "utf8"));
    } catch {
      return null;
    }
  }
  async function guardar(t) {
    await fs.writeFile(fichero + ".tmp", JSON.stringify(t));
    await fs.rename(fichero + ".tmp", fichero);
    return t;
  }

  async function pedirToken(body) {
    const r = await fetchImpl("https://www.linkedin.com/oauth/v2/accessToken", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ ...body, client_id: clientId, client_secret: clientSecret }),
      signal: AbortSignal.timeout(30000),
    });
    const res = await r.json().catch(() => ({}));
    if (!r.ok || !res.access_token) throw new Error(res.error_description || res.error || `LinkedIn respondió ${r.status}`);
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
      actualizado: new Date(ahora).toISOString(),
    };
  }

  async function token() {
    const t = await leer();
    if (!t?.accessToken) throw new Error("LinkedIn no está conectado. Pulsa «Conectar LinkedIn».");
    if (t.expiresAt > Date.now() + 60000) return t;
    if (t.refreshToken && (!t.refreshExpiresAt || t.refreshExpiresAt > Date.now())) {
      return guardar(registro(await pedirToken({ grant_type: "refresh_token", refresh_token: t.refreshToken }), t));
    }
    throw new Error("La conexión con LinkedIn ha caducado. Pulsa «Conectar LinkedIn» otra vez.");
  }

  // LinkedIn pide la versión de la API (AAAAMM). Si una ya no existe, se prueba la anterior.
  function versiones() {
    if (apiVersion) return [apiVersion];
    const hoy = new Date();
    return [1, 2, 3, 4].map((atras) => {
      const d = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - atras, 1));
      return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    });
  }

  async function rest(t, ruta, body) {
    let ultimo = null;
    for (const version of versiones()) {
      const r = await fetchImpl(`https://api.linkedin.com/rest${ruta}`, {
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

  async function subirImagen(t, rutaFichero) {
    const ext = path.extname(rutaFichero).toLowerCase();
    const tipo = { ".jpg": "image/jpeg", ".png": "image/png", ".gif": "image/gif" }[ext];
    if (!tipo) throw new Error("LinkedIn solo acepta imágenes JPG, PNG o GIF.");
    const bytes = await fs.readFile(rutaFichero);
    const { res } = await rest(t, "/images?action=initializeUpload", { initializeUploadRequest: { owner: t.personUrn } });
    const destino = res?.value?.uploadUrl;
    const imagen = res?.value?.image;
    if (!destino || !imagen) throw new Error("LinkedIn no devolvió dónde subir la imagen.");
    const put = await fetchImpl(destino, {
      method: "PUT",
      headers: { Authorization: `Bearer ${t.accessToken}`, "Content-Type": tipo },
      body: bytes,
      signal: AbortSignal.timeout(120000),
    });
    if (!put.ok) throw new Error(`LinkedIn no aceptó la imagen (${put.status}).`);
    return imagen;
  }

  // El "state" de OAuth va firmado con la clave de Flow y caduca a los 10 minutos.
  const firmarEstado = (t) => `${t}.${crypto.createHmac("sha256", secreto).update("oauth:" + t).digest("base64url")}`;
  const estadoValido = (s) => {
    const [t] = String(s || "").split(".");
    return Boolean(t) && firmarEstado(t) === s && Date.now() - Number(t) < 10 * 60 * 1000;
  };
  const destinoVuelta = (req) => redirectUri || `${req.protocol}://${req.get("host")}/oauth/linkedin/callback`;

  return {
    async estado() {
      if (!configurada) return { configurada: false, conectado: false };
      const t = await leer();
      const ahora = Date.now();
      const renovable = Boolean(t?.refreshToken && (!t.refreshExpiresAt || t.refreshExpiresAt > ahora));
      const conectado = Boolean(t?.accessToken && (t.expiresAt > ahora || renovable));
      const hasta = renovable ? t.refreshExpiresAt : t?.expiresAt;
      return {
        configurada: true,
        conectado,
        nombre: conectado ? t.nombre || "" : "",
        dias: conectado && hasta ? Math.floor((hasta - ahora) / 86400000) : null,
      };
    },

    urlConectar(req) {
      const params = new URLSearchParams({
        response_type: "code",
        client_id: clientId,
        redirect_uri: destinoVuelta(req),
        scope: SCOPES,
        state: firmarEstado(Date.now()),
      });
      return `https://www.linkedin.com/oauth/v2/authorization?${params}`;
    },

    async completarConexion(req) {
      if (!estadoValido(req.query.state)) throw new Error("La autorización ha caducado. Vuelve a pulsar «Conectar LinkedIn».");
      if (req.query.error) throw new Error(String(req.query.error_description || req.query.error));
      const res = await pedirToken({ grant_type: "authorization_code", code: String(req.query.code || ""), redirect_uri: destinoVuelta(req) });
      const me = await fetchImpl("https://api.linkedin.com/v2/userinfo", {
        headers: { Authorization: `Bearer ${res.access_token}` },
        signal: AbortSignal.timeout(30000),
      }).then((r) => r.json());
      if (!me?.sub) throw new Error("LinkedIn no devolvió tu perfil.");
      await guardar(registro(res, { personUrn: `urn:li:person:${me.sub}`, nombre: me.name || "" }));
    },

    async desconectar() {
      await fs.rm(fichero, { force: true });
    },

    // texto: el post ya preparado. imagen: ruta de un fichero local (opcional).
    async publicar({ texto, imagen }) {
      const limpio = String(texto || "").trim();
      if (!limpio) throw new Error("El post está vacío.");
      if ([...limpio].length > LINKEDIN_MAX) throw new Error(`El post tiene ${[...limpio].length} caracteres y LinkedIn admite ${LINKEDIN_MAX}.`);
      const t = await token();
      const body = {
        author: t.personUrn,
        commentary: littleText(limpio),
        visibility: "PUBLIC",
        distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
        lifecycleState: "PUBLISHED",
        isReshareDisabledByAuthor: false,
      };
      if (imagen) body.content = { media: { id: await subirImagen(t, imagen) } };
      const { r, res } = await rest(t, "/posts", body);
      const urn = r.headers.get("x-restli-id") || res?.id || "";
      return { urn, url: urn ? `https://www.linkedin.com/feed/update/${urn}/` : "" };
    },
  };
}
