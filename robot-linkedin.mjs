// Cola de artículos de LinkedIn para el robot del Mac (robot-redes/robot.mjs --publicar).
//
// La API oficial de LinkedIn no publica artículos ni posts de más de 3.000 caracteres.
// Flow los deja en cola ("robot_queued"); el robot del Mac, con el Chrome y la sesión de
// Roberto, los recoge, los publica en «Escribir artículo» y avisa aquí del resultado.
// Flow no puede llamar al Mac: es el robot quien pregunta, con ESTADISTICAS_ROBOT_TOKEN.
// Si el robot falla, el artículo vuelve a "pendiente de confirmar" para hacerlo a mano.

import crypto from "node:crypto";

export const ROBOT_QUEUED = "robot_queued";
const ROBOT_WORKING = "robot_publishing";
const ROBOT_DONE = "published_by_mac_robot";

function robotAutorizado(req) {
  const esperado = String(process.env.ESTADISTICAS_ROBOT_TOKEN || "");
  const recibido = String(req.get("x-robot-token") || "");
  if (esperado.length < 24 || recibido.length !== esperado.length) return false;
  return crypto.timingSafeEqual(Buffer.from(recibido), Buffer.from(esperado));
}

// Título: la primera línea; si es muy larga, su primera frase.
export function tituloYCuerpo(caption) {
  const texto = String(caption || "").replace(/\r/g, "").trim();
  const lineas = texto.split("\n");
  let titulo = (lineas.shift() || "").trim();
  let resto = lineas.join("\n").trim();
  if (titulo.length > 150) {
    const frase = titulo.match(/^(.{10,150}?[.?!])\s/);
    const corte = frase ? frase[1] : titulo.slice(0, 150).replace(/\s+\S*$/, "");
    resto = `${titulo.slice(corte.length).trim()}${resto ? `\n${resto}` : ""}`;
    titulo = corte.trim();
  }
  return { titulo, cuerpo: resto };
}

function sinImagenesIncrustadas(html) {
  return String(html || "").replace(/<img[^>]+src=["']data:[^>]*>/gi, "");
}

const textoPlano = (html) => String(html || "").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

// El título va en su campo: se quita del HTML el bloque (de los 3 primeros) donde empieza.
export function htmlSinTitulo(html, titulo) {
  const limpio = sinImagenesIncrustadas(html);
  const t = textoPlano(titulo);
  if (!limpio || !t) return limpio;
  const bloques = /<(p|h[1-6]|div)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  for (let i = 0, m; i < 3 && (m = bloques.exec(limpio)); i += 1) {
    const texto = textoPlano(m[2]);
    if (!texto) { i -= 1; continue; }
    if (!texto.startsWith(t)) continue;
    const resto = texto.slice(t.length).trim();
    return limpio.slice(0, m.index) + (resto ? `<p>${resto.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>` : "") + limpio.slice(m.index + m[0].length);
  }
  return limpio;
}

// Lo que vio el robot cuando falló (dirección, botones y campos visibles), recortado.
function diagnostico(valor) {
  if (!valor || typeof valor !== "object") return null;
  const lista = (x, n) => (Array.isArray(x) ? x : []).slice(0, n).map((t) => String(t).slice(0, 80));
  return { url: String(valor.url || "").slice(0, 300), botones: lista(valor.botones, 40), campos: lista(valor.campos, 20), at: new Date().toISOString() };
}

export function montarRobotLinkedin(app, { readPublicationPosts, writePublicationPosts, alPublicar, publicOrigin, outbound, onStalled }) {
  const approvalError = () => Object.assign(new Error("Falta una autorización humana vigente para este artículo."), {status:403});
  const requireOutbound = () => { if (!outbound) throw approvalError(); return outbound; };
  const stalled = async (id, error, observation = false) => {
    if (onStalled) await onStalled({key:`robot-linkedin:${id}`, operation:"publication.publish", resourceId:id,
      code:error.code || "ROBOT_STOPPED", reason:error.message, source:"robot-linkedin", observation,
      actionRequired:"Revisar el resultado y el contenido. Resolver el atasco no autoriza ni repite la publicación."}).catch(() => {});
  };
  const readJob = async id => {
    const posts = await readPublicationPosts();
    const post = posts.find(value => value.id === id && (value.target?.id || value.targetId) === "linkedin");
    if (!post) throw Object.assign(new Error("Publicación no encontrada"), {status:404});
    return post;
  };
  // El token del robot identifica al Mac; nunca autoriza una publicación por sí solo.
  app.get("/api/publications/posts-robot/linkedin", async (req, res) => {
    if (!robotAutorizado(req)) return res.status(401).json({ error: "No autorizado" });
    if (req.get("x-flow-worker-protocol") !== "approval-v1") return res.status(409).json({error:"Actualiza el robot del Mac: esta cola exige permisos de un solo uso (approval-v1)."});
    try {
      const posts = await readPublicationPosts();
      const candidates = posts.filter(post => (post.target?.id || post.targetId) === "linkedin" && post.status === ROBOT_QUEUED);
      const allowed = await Promise.all(candidates.map(async post => {
        const valid = await requireOutbound().canDispatch(post);
        if (!valid) await stalled(post.id, approvalError(), true);
        return valid;
      }));
      const pendientes = candidates.filter((_, index) => allowed[index]);
      res.json({
        ok: true,
        articulos: pendientes.map((post) => {
          const { titulo, cuerpo } = tituloYCuerpo(post.caption);
          let imagen = String(post.imageUrl || "");
          if (imagen.startsWith("/")) imagen = `${publicOrigin(req)}${imagen}`;
          return {
            id: post.id,
            approvalId: post.approvalId,
            jobHash: post.jobHash,
            titulo,
            cuerpo,
            html: htmlSinTitulo(post.captionHtml, titulo),
            imagen,
            intentos: Number(post.robotIntentos || 0),
          };
        }),
      });
    } catch (error) {
      res.status(error.status || 500).json({ error: `No se pudo leer la cola: ${error.message}` });
    }
  });

  for (const action of ["claim", "commit"]) app.post(`/api/outbound/jobs/:id/${action}`, async (req, res) => {
    if (!robotAutorizado(req)) return res.status(401).json({error:"No autorizado"});
    try {
      const post = await readJob(req.params.id);
      if (action === "claim" && post.status !== ROBOT_QUEUED) throw Object.assign(new Error("El artículo ya no está en cola. No se repite el envío."), {status:409});
      if (action === "commit" && post.status !== ROBOT_WORKING) throw Object.assign(new Error("El artículo no está en un intento autorizado de publicación."), {status:409});
      const receipt = action === "claim"
        ? await requireOutbound().claimJob(post, req.body?.jobHash)
        : await requireOutbound().commitJob(post, {jobHash:req.body?.jobHash, leaseToken:req.body?.leaseToken});
      res.json(receipt);
    } catch (error) { await stalled(req.params.id, error); res.status(error.status || 500).json({error:error.message, code:error.code}); }
  });

  // El robot cuenta cómo le ha ido: publicando | publicado (con url) | fallo (con error).
  app.post("/api/publications/posts-robot/linkedin/:id", async (req, res) => {
    if (!robotAutorizado(req)) return res.status(401).json({ error: "No autorizado" });
    try {
      const posts = await readPublicationPosts();
      const index = posts.findIndex((post) => post.id === req.params.id);
      if (index === -1) return res.status(404).json({ error: "Publicación no encontrada" });
      const estado = String(req.body?.estado || "");
      if (!["publicando", "publicado", "fallo"].includes(estado)) return res.status(400).json({error:"Estado no válido"});
      if ((posts[index].target?.id || posts[index].targetId) !== "linkedin") return res.status(400).json({error:"Destino no válido"});
      if (estado === "publicando" ? posts[index].status !== ROBOT_QUEUED : ![ROBOT_QUEUED, ROBOT_WORKING].includes(posts[index].status)) {
        return res.status(409).json({error:"El estado del artículo cambió. No se repite el envío."});
      }
      await requireOutbound().verifyJobReport(posts[index], {estado, jobHash:req.body?.jobHash, leaseToken:req.body?.leaseToken});
      const now = new Date().toISOString();
      const post = { ...posts[index], updatedAt: now };
      if (estado === "publicando") {
        post.status = ROBOT_WORKING;
        post.robotIntentos = Number(post.robotIntentos || 0) + 1;
      } else if (estado === "publicado") {
        const url = /^https:\/\/www\.linkedin\.com\//.test(String(req.body?.url || "")) ? String(req.body.url) : "";
        Object.assign(post, {
          action: "publish",
          status: ROBOT_DONE,
          publishedAt: now,
          finalUrl: url,
          publicUrl: url,
          lastError: req.body?.aviso ? `Publicado por el robot del Mac (${String(req.body.aviso).slice(0, 200)}).` : null,
          result: { ...(post.result || {}), ok: true, status: ROBOT_DONE, deliveryMode: "robot_mac", url, publicUrl: url },
        });
      } else if (estado === "fallo") {
        Object.assign(post, {
          robotDiagnostico: diagnostico(req.body?.diagnostico),
          status: "pending_confirmation",
          deliveryMode: "a mano",
          lastError: `El robot del Mac se detuvo (${String(req.body?.error || "sin detalle").slice(0, 300)}). Comprueba el resultado antes de autorizar un nuevo intento.`,
        });
      } else {
        return res.status(400).json({ error: "Estado no válido" });
      }
      posts[index] = post;
      await writePublicationPosts(posts);
      if (estado === "fallo") await stalled(post.id, new Error(post.lastError));
      if (estado === "publicado") await alPublicar(post).catch(() => {});
      res.json({ ok: true, status: post.status });
    } catch (error) {
      res.status(error.status || 500).json({ error: `No se pudo guardar: ${error.message}`, code:error.code });
    }
  });
}
