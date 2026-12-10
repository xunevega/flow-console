// YouTube: sube el vídeo por la Data API v3 (subida reanudable, sin cargarlo entero en memoria).
// Usa las credenciales de Google del Flow anterior (GOOGLE_CLIENT_ID/SECRET y YOUTUBE_REFRESH_TOKEN)
// o las que se consigan con «Conectar YouTube».
import fs from "node:fs";
import { pedir, ficheroJson } from "./comun.mjs";

// yt-analytics.readonly: para las estadísticas (minutos vistos, suscriptores ganados…).
const SCOPES = ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly", "https://www.googleapis.com/auth/yt-analytics.readonly"];

export function crearYoutube({ dataDir, clientId, clientSecret, refreshVariable, categoria = "22", fetchImpl = fetch }) {
  const almacen = ficheroJson(dataDir, "youtube-token.json");
  let cache = null;

  async function token() {
    const g = await almacen.leer();
    const refresh = g?.refreshToken || refreshVariable;
    if (!clientId || !clientSecret || !refresh) throw new Error("YouTube no está conectado: pulsa «Conectar YouTube».");
    if (cache && cache.refresh === refresh && cache.hasta > Date.now() + 60000) return cache.token;
    const { cuerpo } = await pedir("https://oauth2.googleapis.com/token", {
      method: "POST",
      fetchImpl,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refresh, grant_type: "refresh_token" }),
    }, "YouTube");
    cache = { refresh, token: cuerpo.access_token, hasta: Date.now() + Number(cuerpo.expires_in || 3000) * 1000 };
    return cache.token;
  }

  return {
    token, // también lo usan las estadísticas
    puedeConectar: Boolean(clientId && clientSecret),
    async estado() {
      try {
        const t = await token();
        const { cuerpo } = await pedir("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", { fetchImpl, headers: { Authorization: `Bearer ${t}` } }, "YouTube");
        const canal = cuerpo.items?.[0]?.snippet?.title;
        return { conectado: true, detalle: canal ? `Canal: ${canal}.` : "Conectado." };
      } catch (e) {
        return { conectado: false, detalle: e.message, puedeConectar: Boolean(clientId && clientSecret) };
      }
    },
    urlConectar(redirectUri, state) {
      const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: "code", access_type: "offline", prompt: "consent", scope: SCOPES.join(" "), state });
      return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
    },
    async completarConexion(code, redirectUri) {
      const { cuerpo } = await pedir("https://oauth2.googleapis.com/token", {
        method: "POST",
        fetchImpl,
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, code, redirect_uri: redirectUri, grant_type: "authorization_code" }),
      }, "YouTube");
      if (!cuerpo.refresh_token) throw new Error("Google no devolvió permiso permanente. Quita el acceso de la app en tu cuenta de Google y vuelve a conectar.");
      await almacen.guardar({ refreshToken: cuerpo.refresh_token, guardado: new Date().toISOString() });
      cache = null;
    },
    // p = { titulo, texto, etiquetas[], privacidad, video: {ruta, tipo}, miniatura: {ruta, tipo} | null }
    async publicar({ titulo, texto, etiquetas = [], privacidad = "public", video, miniatura }) {
      if (!video) throw new Error("YouTube necesita un vídeo.");
      if (!titulo?.trim()) throw new Error("El vídeo necesita título.");
      if ([...titulo].length > 100) throw new Error("El título de YouTube no puede pasar de 100 caracteres.");
      if ([...String(texto || "")].length > 5000) throw new Error("La descripción de YouTube no puede pasar de 5000 caracteres.");
      const t = await token();
      const metadata = {
        snippet: { title: titulo.trim(), description: texto || "", tags: etiquetas.slice(0, 30), categoryId: categoria },
        status: { privacyStatus: ["public", "unlisted", "private"].includes(privacidad) ? privacidad : "public", selfDeclaredMadeForKids: false },
      };
      const tam = fs.statSync(video.ruta).size;
      const { respuesta } = await pedir("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
        method: "POST",
        fetchImpl,
        headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Length": String(tam), "X-Upload-Content-Type": video.tipo },
        body: JSON.stringify(metadata),
      }, "YouTube");
      const destino = respuesta.headers.get("location");
      if (!destino) throw new Error("YouTube no devolvió dónde subir el vídeo.");
      const { cuerpo } = await pedir(destino, {
        method: "PUT",
        fetchImpl,
        headers: { "Content-Type": video.tipo, "Content-Length": String(tam) },
        body: fs.createReadStream(video.ruta),
        duplex: "half",
        timeout: 60 * 60 * 1000,
      }, "YouTube");
      if (!cuerpo.id) throw new Error("YouTube no devolvió el vídeo subido.");
      let aviso = "";
      if (miniatura) {
        try {
          await pedir(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${cuerpo.id}`, {
            method: "POST",
            fetchImpl,
            headers: { Authorization: `Bearer ${t}`, "Content-Type": miniatura.tipo },
            body: fs.readFileSync(miniatura.ruta),
          }, "YouTube");
        } catch (e) {
          aviso = `El vídeo está subido, pero la miniatura no (${e.message}). YouTube solo deja poner miniaturas a canales verificados.`;
        }
      }
      const estadoFinal = cuerpo.status?.privacyStatus;
      if (estadoFinal && estadoFinal !== metadata.status.privacyStatus) {
        aviso += ` YouTube lo ha dejado como «${estadoFinal}».`;
      }
      return { id: cuerpo.id, url: `https://www.youtube.com/watch?v=${cuerpo.id}`, aviso: aviso.trim() };
    },
  };
}
