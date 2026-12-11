// Estadísticas de cada red, leídas de sus API oficiales con las mismas claves que usa Flow para publicar.
// Cada función devuelve { estado: "ok", cuenta, seguidores, cifras: [{ k, etiqueta, valor }], piezas, avisos }
// o lanza un error legible (las rutas lo convierten en «sin conectar» o «error»).
import { pedir } from "../redes/comun.mjs";

const n = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Math.round(Number(v)));
const cifra = (k, etiqueta, valor) => ({ k, etiqueta, valor: n(valor) });
const segundos = (fecha, finDeDia = false) => Math.floor(Date.parse(`${fecha}T${finDeDia ? "23:59:59" : "00:00:00"}Z`) / 1000);
const DIA = 86400;

/** Parte [desde, hasta] en tramos de como mucho `max` días (Instagram no deja pedir más de 30 de golpe). */
export function tramos(desde, hasta, max = 30) {
  const out = [];
  let ini = segundos(desde);
  const fin = segundos(hasta, true);
  while (ini <= fin) {
    const corte = Math.min(fin, ini + max * DIA - 1);
    out.push([ini, corte]);
    ini = corte + 1;
  }
  return out;
}

const dentro = (iso, desde, hasta) => {
  const d = String(iso || "").slice(0, 10);
  return d >= desde && d <= hasta;
};

// ---------- Instagram (Instagram API with Instagram Login) ----------
// Necesita el permiso instagram_business_manage_insights. Las impresiones ya no existen: ahora son «visualizaciones».
export async function instagram({ red, desde, hasta, detalle, piezasFlow = [], fetchImpl = fetch }) {
  const t = await red.token();
  const API = "https://graph.instagram.com/v23.0";
  const get = async (ruta, q) => (await pedir(`${API}${ruta}?${new URLSearchParams({ ...q, access_token: t })}`, { fetchImpl, timeout: 30000 }, "Instagram")).cuerpo;
  const yo = await get("/me", { fields: "username,followers_count,follows_count,media_count" });

  const metricas = ["reach", "views", "total_interactions", "likes", "comments", "saves", "shares", "profile_links_taps"];
  const suma = Object.fromEntries(metricas.map((m) => [m, null]));
  const fallos = [];
  const partes = tramos(desde, hasta);
  await Promise.all(metricas.map(async (m) => {
    try {
      for (const [since, until] of partes) {
        const r = await get("/me/insights", { metric: m, metric_type: "total_value", period: "day", since, until });
        const v = r.data?.[0]?.total_value?.value;
        if (v !== undefined) suma[m] = (suma[m] || 0) + Number(v);
      }
    } catch (e) {
      fallos.push(e.message);
    }
  }));
  const avisos = [];
  if (fallos.length === metricas.length) {
    avisos.push(/permission|permiso|scope/i.test(fallos[0])
      ? "El token de Instagram no tiene permiso de estadísticas (instagram_business_manage_insights): genera uno nuevo con ese permiso y pégalo en la pestaña de Instagram."
      : `Instagram no ha dado las estadísticas de la cuenta: ${fallos[0]}`);
  }
  if (partes.length > 1) avisos.push("El alcance de Instagram se suma por tramos de 30 días: puede contar dos veces a la misma persona.");

  let piezas = [];
  if (detalle) {
    const media = await get("/me/media", { fields: "id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count,thumbnail_url,media_url", limit: 50 }).catch(() => ({ data: [] }));
    const delPeriodo = (media.data || []).filter((m) => dentro(m.timestamp, desde, hasta)).slice(0, 25);
    piezas = await Promise.all(delPeriodo.map(async (m) => {
      let ins = {};
      for (const lista of ["reach,views,saved,shares,total_interactions", "reach,saved,shares,total_interactions"]) {
        try {
          const r = await get(`/${m.id}/insights`, { metric: lista });
          ins = Object.fromEntries((r.data || []).map((x) => [x.name, x.values?.[0]?.value ?? x.total_value?.value]));
          break;
        } catch {}
      }
      const flow = piezasFlow.find((p) => p.publicado?.id === m.id || (p.publicado?.url && p.publicado.url === m.permalink));
      return {
        red: "instagram", id: m.id, url: m.permalink, fecha: m.timestamp, flowId: flow?.id || null,
        titulo: String(m.caption || "").split("\n")[0].slice(0, 90) || (m.media_product_type === "REELS" ? "Reel" : "Publicación"),
        imagen: m.thumbnail_url || (m.media_type === "IMAGE" ? m.media_url : "") || "",
        cifras: [cifra("vistas", "Visualizaciones", ins.views), cifra("alcance", "Alcance", ins.reach), cifra("me_gusta", "Me gusta", m.like_count),
          cifra("comentarios", "Comentarios", m.comments_count), cifra("guardados", "Guardados", ins.saved), cifra("compartidos", "Compartidos", ins.shares)],
        valor: n(ins.views ?? ins.reach ?? m.like_count) || 0,
      };
    }));
  }

  return {
    estado: "ok",
    cuenta: `@${yo.username}`,
    seguidores: n(yo.followers_count),
    cifras: [
      cifra("vistas", "Visualizaciones", suma.views),
      cifra("alcance", "Alcance", suma.reach),
      cifra("interacciones", "Interacciones", suma.total_interactions),
      cifra("guardados", "Guardados", suma.saves),
      cifra("compartidos", "Compartidos", suma.shares),
      cifra("clics_enlace", "Clics en el enlace del perfil", suma.profile_links_taps),
    ],
    totales: [cifra("publicaciones", "Publicaciones en total", yo.media_count)],
    piezas,
    avisos,
  };
}

// ---------- Pinterest (API v5) ----------
// La analítica solo llega a los últimos 90 días.
export async function pinterest({ red, desde, hasta, detalle, piezasFlow = [], hoy, fetchImpl = fetch }) {
  const t = await red.token();
  const get = async (ruta) => (await pedir(`https://api.pinterest.com/v5${ruta}`, { fetchImpl, timeout: 30000, headers: { Authorization: `Bearer ${t}` } }, "Pinterest")).cuerpo;
  const cuenta = await get("/user_account");
  const limite = sumarDias(hoy, -89);
  const avisos = [];
  if (hasta < limite) {
    return { estado: "ok", cuenta: cuenta.username ? `@${cuenta.username}` : "", seguidores: n(cuenta.follower_count), cifras: [], piezas: [], avisos: ["Pinterest solo da datos de los últimos 90 días."] };
  }
  const inicio = desde < limite ? limite : desde;
  if (inicio !== desde) avisos.push("Pinterest solo da datos de los últimos 90 días: el periodo se ha recortado.");
  const tipos = "IMPRESSION,SAVE,PIN_CLICK,OUTBOUND_CLICK,ENGAGEMENT";
  const a = await get(`/user_account/analytics?start_date=${inicio}&end_date=${hasta}&metric_types=${tipos}`);
  const s = a.all?.summary_metrics || {};

  let piezas = [];
  if (detalle) {
    const pines = piezasFlow.map((p) => ({ p, id: p.publicado?.id || /\/pin\/(\d+)/.exec(p.publicado?.url || "")?.[1] })).filter((x) => x.id).slice(0, 25);
    piezas = await Promise.all(pines.map(async ({ p, id }) => {
      let m = {};
      try {
        const r = await get(`/pins/${id}/analytics?start_date=${inicio}&end_date=${hasta}&metric_types=IMPRESSION,SAVE,PIN_CLICK,OUTBOUND_CLICK`);
        m = r.all?.summary_metrics || r.all?.lifetime_metrics || {};
      } catch {}
      return {
        red: "pinterest", id, url: p.publicado.url, fecha: p.publicado.fecha, flowId: p.id, titulo: p.titulo || "Pin", imagen: p.imagen || "",
        cifras: [cifra("impresiones", "Impresiones", m.IMPRESSION), cifra("guardados", "Guardados", m.SAVE), cifra("clics", "Clics en el pin", m.PIN_CLICK), cifra("clics_web", "Clics a la web", m.OUTBOUND_CLICK)],
        valor: n(m.IMPRESSION) || 0,
      };
    }));
  }

  return {
    estado: "ok",
    cuenta: cuenta.username ? `@${cuenta.username}` : "",
    seguidores: n(cuenta.follower_count),
    cifras: [
      cifra("impresiones", "Impresiones", s.IMPRESSION),
      cifra("interacciones", "Interacciones", s.ENGAGEMENT),
      cifra("guardados", "Guardados", s.SAVE),
      cifra("clics", "Clics en pines", s.PIN_CLICK),
      cifra("clics_web", "Clics a la web", s.OUTBOUND_CLICK),
    ],
    totales: [cifra("vistas_mes", "Visualizaciones mensuales", cuenta.monthly_views), cifra("pines", "Pines en total", cuenta.pin_count)],
    piezas,
    avisos,
  };
}

// ---------- YouTube (Data API v3 + Analytics API v2) ----------
export async function youtube({ red, desde, hasta, detalle, piezasFlow = [], fetchImpl = fetch }) {
  const t = await red.token();
  const h = { fetchImpl, timeout: 30000, headers: { Authorization: `Bearer ${t}` } };
  const get = async (url, nombre = "YouTube") => (await pedir(url, h, nombre)).cuerpo;
  const canal = (await get("https://www.googleapis.com/youtube/v3/channels?part=statistics,snippet,contentDetails&mine=true")).items?.[0];
  if (!canal) throw new Error("YouTube: la cuenta conectada no tiene canal.");
  const avisos = [];
  let x = [];
  try {
    const q = new URLSearchParams({ ids: "channel==MINE", startDate: desde, endDate: hasta, metrics: "views,estimatedMinutesWatched,averageViewDuration,subscribersGained,subscribersLost,likes,comments,shares" });
    x = (await get(`https://youtubeanalytics.googleapis.com/v2/reports?${q}`, "YouTube Analytics")).rows?.[0] || [];
  } catch (e) {
    avisos.push(/has not been used|is disabled|accessNotConfigured|SERVICE_DISABLED/i.test(e.message)
      ? "Para ver visualizaciones, minutos vistos y suscriptores ganados del periodo, activa «YouTube Analytics API» en Google Cloud (el mismo proyecto de la app de Google de Flow)."
      : e.status === 403 || /scope|permission|insufficient/i.test(e.message)
        ? "Para ver visualizaciones, minutos vistos y suscriptores ganados del periodo, vuelve a conectar YouTube (falta el permiso de YouTube Analytics)."
        : `YouTube Analytics no ha respondido: ${e.message}`);
  }
  const st = canal.statistics || {};

  let piezas = [];
  if (detalle) {
    // Los últimos vídeos del canal (cuesta 1 unidad de cuota) más los publicados desde Flow.
    const subidas = canal.contentDetails?.relatedPlaylists?.uploads;
    const ids = new Set();
    if (subidas) {
      const lista = await get(`https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=25&playlistId=${subidas}`).catch(() => ({ items: [] }));
      for (const it of lista.items || []) if (dentro(it.contentDetails?.videoPublishedAt, desde, hasta)) ids.add(it.contentDetails.videoId);
    }
    for (const p of piezasFlow) {
      const id = p.publicado?.id || /[?&]v=([\w-]{6,})/.exec(p.publicado?.url || "")?.[1];
      if (id && dentro(p.publicado.fecha, desde, hasta)) ids.add(id);
    }
    if (ids.size) {
      const v = await get(`https://www.googleapis.com/youtube/v3/videos?part=statistics,snippet&id=${[...ids].slice(0, 50).join(",")}`).catch(() => ({ items: [] }));
      piezas = (v.items || []).map((it) => {
        const flow = piezasFlow.find((p) => p.publicado?.id === it.id || String(p.publicado?.url || "").includes(it.id));
        return {
          red: "youtube", id: it.id, url: `https://www.youtube.com/watch?v=${it.id}`, fecha: it.snippet?.publishedAt, flowId: flow?.id || null,
          titulo: it.snippet?.title || "Vídeo", imagen: it.snippet?.thumbnails?.medium?.url || "",
          cifras: [cifra("vistas", "Visualizaciones", it.statistics?.viewCount), cifra("me_gusta", "Me gusta", it.statistics?.likeCount), cifra("comentarios", "Comentarios", it.statistics?.commentCount)],
          valor: n(it.statistics?.viewCount) || 0,
          nota: "Desde que se publicó",
        };
      });
    }
  }

  return {
    estado: "ok",
    cuenta: canal.snippet?.title || "",
    seguidores: st.hiddenSubscriberCount ? null : n(st.subscriberCount),
    cifras: [
      cifra("vistas", "Visualizaciones", x[0]),
      cifra("minutos", "Minutos vistos", x[1]),
      cifra("duracion_media", "Segundos de media por vista", x[2]),
      cifra("suscriptores_netos", "Suscriptores ganados (netos)", x.length ? Number(x[3] || 0) - Number(x[4] || 0) : null),
      cifra("me_gusta", "Me gusta", x[5]),
      cifra("comentarios", "Comentarios", x[6]),
      cifra("compartidos", "Compartidos", x[7]),
    ],
    totales: [cifra("vistas_total", "Visualizaciones en total", st.viewCount), cifra("videos", "Vídeos", st.videoCount)],
    piezas,
    avisos,
  };
}

export function sumarDias(fecha, dias) {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}
