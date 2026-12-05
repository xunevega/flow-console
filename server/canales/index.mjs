// Registro de canales. Cada canal tiene un único camino de publicación.
import { blog } from "./blog.mjs";
import { linkedin } from "./linkedin.mjs";
import { pinterest } from "./pinterest.mjs";
import { youtube } from "./youtube.mjs";
import { newsletter } from "./newsletter.mjs";
import { instagram, tiktok, linkedinArticulo } from "./manual.mjs";

export const CANALES = Object.fromEntries(
  [blog, linkedin, linkedinArticulo, instagram, pinterest, youtube, tiktok, newsletter].map((c) => [c.id, c]),
);

export function canal(id) {
  const c = CANALES[id];
  if (!c) throw Object.assign(new Error(`Canal desconocido: ${id}`), { status: 400 });
  return c;
}

export async function estadoCanales() {
  const lista = await Promise.all(
    Object.values(CANALES).map(async (c) => {
      const estado = await c.estado().catch((e) => ({ conectado: false, detalle: e.message }));
      return { id: c.id, nombre: c.nombre, manual: c.manual, abrir: c.abrir || null, ...estado };
    }),
  );
  return lista;
}

export function infoCanales() {
  return Object.values(CANALES).map((c) => ({
    id: c.id,
    nombre: c.nombre,
    manual: c.manual,
    abrir: c.abrir || null,
    necesitaImagen: Boolean(c.necesitaImagen),
    necesitaVideo: Boolean(c.necesitaVideo),
    necesitaTitulo: Boolean(c.necesitaTitulo),
  }));
}
