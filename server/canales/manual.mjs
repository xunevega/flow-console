// Canales sin API fiable: Flow prepara el texto y la imagen, Roberto publica y lo marca.
import { markdownATexto } from "./comun.mjs";

function manual(id, nombre, { abrir, max, necesitaImagen = false, necesitaVideo = false, necesitaTitulo = false }) {
  return {
    id,
    nombre,
    manual: true,
    abrir,
    necesitaImagen,
    necesitaVideo,
    necesitaTitulo,
    async estado() {
      return { conectado: true, detalle: "Manual asistido: Flow lo prepara y tú lo publicas." };
    },
    comprobar(v) {
      const errores = [];
      const texto = markdownATexto(v.texto);
      if (!texto) errores.push("El texto está vacío.");
      if (max && texto.length > max) errores.push(`${nombre} admite ${max} caracteres y el texto tiene ${texto.length}.`);
      if (necesitaImagen && !v.imagen_url && !v.video_url) errores.push(`${nombre} necesita una imagen o un vídeo.`);
      if (necesitaVideo && !v.video_url) errores.push(`${nombre} necesita un vídeo.`);
      if (necesitaTitulo && !v.titulo?.trim()) errores.push("Falta el título.");
      return errores;
    },
  };
}

export const instagram = manual("instagram", "Instagram", { abrir: "https://www.instagram.com/", max: 2200, necesitaImagen: true });
export const tiktok = manual("tiktok", "TikTok", { abrir: "https://www.tiktok.com/upload", max: 2200, necesitaVideo: true });
export const linkedinArticulo = manual("linkedin_articulo", "LinkedIn artículo", { abrir: "https://www.linkedin.com/article/new/", necesitaTitulo: true });
