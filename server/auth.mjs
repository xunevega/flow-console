// Sesión privada con una sola contraseña. Cookie firmada con HMAC, sin estado en servidor.
import crypto from "node:crypto";
import { config } from "./config.mjs";
import { fallo } from "./http.mjs";

const COOKIE = "flow_sesion";
const DURACION_MS = 30 * 24 * 3600 * 1000;

function secreto() {
  if (config.sessionSecret) return config.sessionSecret;
  if (config.production) throw new Error("Falta SESSION_SECRET.");
  return "solo-desarrollo";
}

const firmar = (valor) => crypto.createHmac("sha256", secreto()).update(valor).digest("base64url");

function iguales(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function leerCookie(req) {
  const raw = String(req.headers.cookie || "");
  for (const parte of raw.split(";")) {
    const [k, ...v] = parte.trim().split("=");
    if (k === COOKIE) return decodeURIComponent(v.join("="));
  }
  return "";
}

export function sesionValida(req) {
  const valor = leerCookie(req);
  const [expira, firma] = valor.split(".");
  if (!expira || !firma || !iguales(firma, firmar(expira))) return false;
  return Number(expira) > Date.now();
}

const intentos = new Map();
function demasiados(ip) {
  const ahora = Date.now();
  const lista = (intentos.get(ip) || []).filter((t) => ahora - t < 15 * 60 * 1000);
  lista.push(ahora);
  intentos.set(ip, lista);
  return lista.length > 10;
}

export function login(req, res) {
  if (!config.password) throw fallo(503, "Falta CONSOLE_PASSWORD en el servidor.");
  if (demasiados(req.ip || "")) throw fallo(429, "Demasiados intentos. Espera unos minutos.");
  if (!iguales(String(req.body?.password || ""), config.password)) throw fallo(401, "Contraseña incorrecta.");
  const expira = String(Date.now() + DURACION_MS);
  res.cookie(COOKIE, `${expira}.${firmar(expira)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.production,
    maxAge: DURACION_MS,
    path: "/",
  });
  return { ok: true };
}

export function logout(_req, res) {
  res.clearCookie(COOKIE, { path: "/" });
  return { ok: true };
}

export function requiereSesion(req, res, next) {
  if (sesionValida(req)) return next();
  res.status(401).json({ error: "Inicia sesión." });
}

// Estado firmado para los flujos OAuth (evita CSRF en los callbacks).
export function estadoOauth(proposito) {
  const valor = `${proposito}.${Date.now()}.${crypto.randomBytes(8).toString("hex")}`;
  return `${valor}.${firmar(valor)}`;
}

export function estadoOauthValido(estado, proposito) {
  const partes = String(estado || "").split(".");
  if (partes.length !== 4) return false;
  const [p, ts, nonce, firma] = partes;
  return p === proposito && Date.now() - Number(ts) < 15 * 60 * 1000 && iguales(firma, firmar(`${p}.${ts}.${nonce}`));
}
