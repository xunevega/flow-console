// Altas públicas a la newsletter con doble confirmación: el formulario guarda la solicitud y manda
// un correo; al pulsar el enlace, el contacto se añade a la lista de Brevo.
import crypto from "node:crypto";
import express from "express";
import path from "node:path";
import { config, publicOrigin } from "./config.mjs";
import { one, q } from "./db.mjs";
import { brevo, listaId } from "./canales/newsletter.mjs";
import { escapar } from "./canales/comun.mjs";

const EMAIL = /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[a-z]{2,24}$/i;
const intentos = new Map();

function limitado(ip) {
  const ahora = Date.now();
  const lista = (intentos.get(ip) || []).filter((t) => ahora - t < 3600 * 1000);
  lista.push(ahora);
  intentos.set(ip, lista);
  return lista.length > 8;
}

function correoConfirmacion(enlace) {
  return `<!doctype html><html lang="es"><body style="margin:0;background:#f4f2ec;padding:24px 12px;font-family:Georgia,serif;color:#242a27">
<div style="max-width:560px;margin:0 auto;background:#fffef9;border:1px solid #d8ded7;border-radius:10px;padding:28px 26px;font-size:17px;line-height:1.6">
<p>Hola:</p><p>Has pedido recibir la carta de Æternal Flow. Para confirmarlo, pulsa este botón:</p>
<p style="margin:26px 0"><a href="${escapar(enlace)}" style="display:inline-block;background:#315e4d;color:#fff;text-decoration:none;padding:13px 20px;border-radius:7px;font:600 15px Helvetica,Arial,sans-serif">Confirmar suscripción</a></p>
<p style="font-size:14px;color:#616963">Si no has sido tú, ignora este correo y no recibirás nada más.</p><p>Roberto</p>
</div></body></html>`;
}

export function montarNewsletterPublico(app) {
  const pagina = path.resolve("public/newsletter.html");
  app.get("/newsletter", (_req, res) => res.sendFile(pagina));

  app.post("/newsletter/alta", express.urlencoded({ extended: false, limit: "10kb" }), async (req, res) => {
    const volver = (estado) => res.redirect(303, `/newsletter?suscripcion=${estado}#newsletter`);
    try {
      if (req.body?.web) return volver("pendiente"); // trampa para robots
      const email = String(req.body?.email || "").trim().toLowerCase();
      if (!EMAIL.test(email)) return volver("correo");
      if (limitado(req.ip || "")) return volver("error");
      const reciente = await one("SELECT 1 FROM newsletter_altas WHERE email = $1 AND creada > now() - interval '10 minutes'", [email]);
      if (reciente) return volver("pendiente");
      const token = crypto.randomBytes(24).toString("base64url");
      await q("INSERT INTO newsletter_altas (token, email) VALUES ($1, $2)", [token, email]);
      const enlace = `${publicOrigin(req)}/newsletter/confirmar?t=${token}`;
      try {
        await brevo("POST", "/smtp/email", { sender: config.brevo.sender, to: [{ email }], subject: "Confirma tu suscripción a la carta de Æternal Flow", htmlContent: correoConfirmacion(enlace) });
      } catch (error) {
        await q("UPDATE newsletter_altas SET error = $2 WHERE token = $1", [token, error.message.slice(0, 300)]);
        console.error("Newsletter alta:", error.message);
        return volver("error");
      }
      return volver("pendiente");
    } catch (error) {
      console.error("Newsletter alta:", error.message);
      return volver("error");
    }
  });

  app.get("/newsletter/confirmar", async (req, res) => {
    const volver = (estado) => res.redirect(303, `/newsletter?suscripcion=${estado}#newsletter`);
    try {
      const alta = await one(
        "SELECT * FROM newsletter_altas WHERE token = $1 AND confirmada_en IS NULL AND creada > now() - interval '30 days'",
        [String(req.query.t || "")],
      );
      if (!alta) return volver("caducado");
      const lista = await listaId({ crear: true });
      await brevo("POST", "/contacts", { email: alta.email, listIds: [lista], updateEnabled: true, attributes: { ORIGEN: "web" } }).catch(async (error) => {
        // Si el atributo ORIGEN no existe en Brevo, se reintenta sin él.
        if (!/attribute/i.test(error.message)) throw error;
        await brevo("POST", "/contacts", { email: alta.email, listIds: [lista], updateEnabled: true });
      });
      await q("UPDATE newsletter_altas SET confirmada_en = now(), error = NULL WHERE token = $1", [alta.token]);
      return volver("ok");
    } catch (error) {
      console.error("Newsletter confirmar:", error.message);
      return volver("error");
    }
  });
}

export async function limpiarAltasCaducadas() {
  const { rowCount } = await q("DELETE FROM newsletter_altas WHERE confirmada_en IS NULL AND creada < now() - interval '30 days'");
  return rowCount;
}
