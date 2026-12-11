// n8n dentro de Flow: la pantalla /n8n muestra el n8n de verdad, servido por Flow en /n8n-app/.
// Así n8n queda en la misma dirección que Flow (sin problemas de cookies ni de marcos) y
// solo se llega a él después de entrar con la clave de Flow. n8n tiene además su propio usuario.
//
// En Flow, N8N_INTERNO = dirección interna de n8n (en Railway: http://n8n.railway.internal:5678).
//
// Desde n8n 3.5.6 la pantalla de n8n ya no hace caso de N8N_PATH: pide sus ficheros en la raíz
// (/assets/... y /static/...) y cree que vive en "/". Por eso Flow:
//   - pasa también /assets/* y /static/* a n8n (Flow no usa esas rutas para nada suyo), y
//   - contesta él /static/base-path.js diciendo que n8n vive en /n8n-app/, para que sus
//     direcciones internas, sus llamadas a /rest y su conexión en directo vayan por aquí.
// Si una versión futura vuelve a respetar N8N_PATH, esto no estorba.
import { createProxyMiddleware } from "http-proxy-middleware";

export const RUTA_N8N = "/n8n-app";
const RUTAS_RAIZ = /^\/(assets|static)\//;
const BASE_PATH_JS = `window.BASE_PATH = '${RUTA_N8N}/';\n`;

export function crearN8n({ destino, sesionValida }) {
  if (!destino) {
    return {
      activo: false,
      middleware: (req, res) => res.status(503).type("text").send("n8n no está conectado a Flow (falta la variable N8N_INTERNO)."),
      upgrade: () => false,
      raiz: (req, res, next) => next(),
    };
  }

  const proxy = createProxyMiddleware({
    target: destino,
    changeOrigin: false, // n8n tiene que ver la dirección de Flow (comprueba el origen de su conexión en directo)
    xfwd: true,
    ws: false, // las conexiones en directo se pasan a mano en upgrade(), tras comprobar la sesión
    proxyTimeout: 0,
    on: {
      error(err, req, res) {
        console.error("[n8n]", err.message);
        if (res && typeof res.writeHead === "function" && !res.headersSent) {
          res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
          res.end("n8n no responde ahora mismo. Prueba en un minuto.");
        } else if (res && typeof res.destroy === "function") {
          res.destroy();
        }
      },
    },
  });

  // Peticiones normales: Express ya ha quitado /n8n-app de req.url.
  const middleware = (req, res, next) => {
    if (!sesionValida(req)) {
      if (req.method === "GET" && (req.headers.accept || "").includes("text/html")) return res.redirect("/");
      return res.status(401).type("text").send("Hay que entrar con la clave de Flow.");
    }
    return proxy(req, res, next);
  };

  // Ficheros de la pantalla de n8n que piden su dirección desde la raíz (ver arriba).
  const raiz = (req, res, next) => {
    if (!RUTAS_RAIZ.test(req.path)) return next();
    if (!sesionValida(req)) return res.status(401).type("text").send("Hay que entrar con la clave de Flow.");
    if (req.path === "/static/base-path.js") {
      return res.set("Cache-Control", "no-cache").type("text/javascript").send(BASE_PATH_JS);
    }
    return proxy(req, res, next);
  };

  // Conexión en directo de n8n (websocket): llega fuera de Express.
  const upgrade = (req, socket, head) => {
    const url = req.url || "";
    if (url !== RUTA_N8N && !url.startsWith(RUTA_N8N + "/")) return false;
    if (!sesionValida(req)) {
      socket.end("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
      return true;
    }
    req.url = url.slice(RUTA_N8N.length) || "/";
    proxy.upgrade(req, socket, head);
    return true;
  };

  return { activo: true, middleware, upgrade, raiz };
}
