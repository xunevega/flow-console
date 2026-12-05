// YouTube: subida de vídeo por la Data API v3.
import crypto from "node:crypto";
import { config } from "../config.mjs";
import { googleConectado, tokenGoogle } from "../google.mjs";
import { leerMedia } from "../media.mjs";
import { markdownATexto, marcarEnlaces } from "./comun.mjs";

export const youtube = {
  id: "youtube",
  nombre: "YouTube",
  manual: false,
  necesitaVideo: true,
  async estado() {
    return (await googleConectado("youtube"))
      ? { conectado: true, detalle: `Subida en modo ${config.google.youtubePrivacy}.`, conectar: "/oauth/google/start" }
      : { conectado: false, detalle: "Conecta Google en Ajustes.", conectar: config.google.clientId ? "/oauth/google/start" : null };
  },
  comprobar(v) {
    const errores = [];
    if (!v.video_url) errores.push("YouTube necesita un vídeo.");
    if (!v.titulo?.trim()) errores.push("El vídeo necesita título.");
    if ((v.titulo || "").length > 100) errores.push("El título de YouTube no puede pasar de 100 caracteres.");
    return errores;
  },
  async enviar(v) {
    const token = await tokenGoogle("youtube");
    const media = await leerMedia(v.video_url);
    if (!media.tipo.startsWith("video/")) throw new Error("El archivo no parece un vídeo.");
    const metadata = {
      snippet: {
        title: v.titulo.slice(0, 100),
        description: marcarEnlaces(markdownATexto(v.texto), "youtube", v.id).slice(0, 5000),
        categoryId: config.google.youtubeCategory,
      },
      status: { privacyStatus: v.opciones?.privacidad || config.google.youtubePrivacy, selfDeclaredMadeForKids: false },
    };
    const boundary = `flow-${crypto.randomUUID()}`;
    const cabeza = Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${media.tipo}\r\n\r\n`);
    const cola = Buffer.from(`\r\n--${boundary}--\r\n`);
    const body = Buffer.concat([cabeza, media.bytes, cola]);
    const r = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?part=snippet,status&uploadType=multipart", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": `multipart/related; boundary=${boundary}`, "Content-Length": String(body.length) },
      body,
      signal: AbortSignal.timeout(600000),
    });
    const res = await r.json().catch(() => ({}));
    if (!r.ok || !res.id) throw new Error(`YouTube: ${res?.error?.message || `respondió ${r.status}`}`);
    return { url: `https://www.youtube.com/watch?v=${res.id}`, resultado: { videoId: res.id, privacidad: res.status?.privacyStatus } };
  },
};
