// n8n dentro de Flow: la pantalla /n8n muestra el n8n de verdad, servido por Flow en /n8n-app/.
// Así n8n queda en la misma dirección que Flow (sin problemas de cookies ni de marcos) y
// solo se llega a él después de entrar con la clave de Flow. n8n tiene además su propio usuario.
//
// En n8n hay que poner N8N_PATH=/n8n-app/ (para que su pantalla pida sus ficheros aquí).
// En Flow, N8N_INTERNO = dirección interna de n8n (en Railway: http://n8n.railway.internal:5678).
import { createProxyMiddleware } from "http-proxy-middleware";

export const RUTA_N8N = "/n8n-app";

export function crearN8n({ destino, sesionValida }) {
  if (!destino) {
    return {
      activo: false,
      middleware: (req, res) => res.status(503).type("text").send("n8n no está conectado a Flow (falta la variable N8N_INTERNO)."),
      upgrade: () => false,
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

  return { activo: true, middleware, upgrade };
}
