// La web y el blog de aeternal-flow.es: visitas (Umami, o Google Analytics si no hay Umami)
// y búsquedas en Google (Search Console). Mismas variables que usaba Flow 2.
import { pedir } from "../redes/comun.mjs";

const n = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Math.round(Number(v)));
// menosEsMejor: si baja es buena noticia (el % de rebote, la posición en Google).
const cifra = (k, etiqueta, valor) => ({ k, etiqueta, valor: n(valor), ...(k === "rebote" ? { menosEsMejor: true } : {}) });
const primero = (e, ...nombres) => nombres.map((x) => String(e[x] || "").trim()).find(Boolean) || "";

/** Instante (ms) de una fecha y hora de pared en una zona horaria. */
export function instante(fecha, hora = "00:00", zona = "Europe/Madrid") {
  const guess = Date.parse(`${fecha}T${hora}:00Z`);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(guess).map((x) => [x.type, x.value]));
  const visto = Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`);
  return guess - (visto - guess);
}

/** Páginas vistas de cada entrada del blog publicada desde Flow, buscando su dirección entre las páginas de la web. */
export function piezasBlog(entradas, paginas) {
  const porRuta = new Map();
  for (const x of paginas) {
    const clave = x.nombre.replace(/^https?:\/\/[^/]+/, "");
    porRuta.set(clave, (porRuta.get(clave) || 0) + (x.valor || 0));
  }
  return entradas.map((p) => {
    const u = new URL(p.publicado.url, "https://aeternal-flow.es");
    // Si la dirección lleva «?post=…», solo vale la coincidencia exacta (si no, todas las entradas sumarían lo mismo).
    const vistas = porRuta.get(u.pathname + u.search) ?? (u.search ? null : porRuta.get(u.pathname) ?? 0);
    return { red: "blog", id: p.id, flowId: p.id, url: p.publicado.url, fecha: p.publicado.fecha, titulo: p.titulo || "Entrada", imagen: p.imagen || "", cifras: [cifra("paginas", "Páginas vistas", vistas)], valor: vistas || 0 };
  });
}

export function crearWeb({ entorno = {}, fetchImpl = fetch }) {
  const umamiConf = {
    url: primero(entorno, "UMAMI_URL").replace(/\/$/, ""),
    usuario: primero(entorno, "UMAMI_USERNAME", "UMAMI_USER"),
    clave: primero(entorno, "UMAMI_PASSWORD"),
    web: primero(entorno, "UMAMI_WEBSITE_ID"),
    token: primero(entorno, "UMAMI_API_KEY"), // Umami Cloud
  };
  const google = {
    id: primero(entorno, "GOOGLE_CLIENT_ID", "GA4_CLIENT_ID"),
    secreto: primero(entorno, "GOOGLE_CLIENT_SECRET", "GA4_CLIENT_SECRET"),
    ga4Refresh: primero(entorno, "GA4_REFRESH_TOKEN", "GOOGLE_ANALYTICS_REFRESH_TOKEN"),
    scRefresh: primero(entorno, "SEARCH_CONSOLE_REFRESH_TOKEN", "GOOGLE_SEARCH_CONSOLE_REFRESH_TOKEN"),
    ga4Propiedad: primero(entorno, "GA4_PROPERTY_ID", "GOOGLE_ANALYTICS_PROPERTY_ID").replace(/^properties\//, ""),
    sitio: primero(entorno, "SEARCH_CONSOLE_SITE_URL", "GOOGLE_SEARCH_CONSOLE_SITE_URL"),
  };
  const umamiListo = Boolean(umamiConf.url && umamiConf.web && (umamiConf.token || (umamiConf.usuario && umamiConf.clave)));
  const ga4Listo = Boolean(google.id && google.secreto && google.ga4Refresh && google.ga4Propiedad);
  const scListo = Boolean(google.id && google.secreto && google.scRefresh && google.sitio);

  // ---------- Umami ----------
  let sesion = { token: "", hasta: 0 };
  async function cabeceraUmami() {
    if (umamiConf.token) return { "x-umami-api-key": umamiConf.token };
    if (!sesion.token || sesion.hasta < Date.now()) {
      const { cuerpo } = await pedir(`${umamiConf.url}/api/auth/login`, {
        method: "POST", fetchImpl, timeout: 20000, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: umamiConf.usuario, password: umamiConf.clave }),
      }, "Umami");
      sesion = { token: cuerpo.token, hasta: Date.now() + 6 * 3600 * 1000 };
    }
    return { Authorization: `Bearer ${sesion.token}` };
  }
  async function umami(ruta, desde, hasta, extra = {}) {
    const q = new URLSearchParams({ startAt: instante(desde), endAt: Math.min(Date.now(), instante(hasta, "23:59") + 59999), ...extra });
    const headers = await cabeceraUmami();
    return (await pedir(`${umamiConf.url}/api/websites/${umamiConf.web}${ruta}?${q}`, { fetchImpl, timeout: 20000, headers }, "Umami")).cuerpo;
  }
  const valor = (v) => n(v && typeof v === "object" ? v.value : v);
  const filas = (r) => (Array.isArray(r) ? r : r?.data || []);
  // Umami 2 llama «url» a lo que Umami 3 llama «path».
  async function metricasUmami(desde, hasta, tipo, limite) {
    const tipos = tipo === "path" ? ["path", "url"] : [tipo];
    for (const t of tipos) {
      try {
        return filas(await umami("/metrics", desde, hasta, { type: t, limit: limite }));
      } catch (e) {
        if (t === tipos[tipos.length - 1]) throw e;
      }
    }
    return [];
  }

  // ---------- Google ----------
  const tokens = new Map();
  async function tokenGoogle(refresh) {
    const c = tokens.get(refresh);
    if (c && c.hasta > Date.now() + 60000) return c.token;
    const { cuerpo } = await pedir("https://oauth2.googleapis.com/token", {
      method: "POST", fetchImpl, timeout: 20000, headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: google.id, client_secret: google.secreto, refresh_token: refresh, grant_type: "refresh_token" }),
    }, "Google");
    tokens.set(refresh, { token: cuerpo.access_token, hasta: Date.now() + Number(cuerpo.expires_in || 3000) * 1000 });
    return cuerpo.access_token;
  }
  async function ga4(cuerpo) {
    const t = await tokenGoogle(google.ga4Refresh);
    return (await pedir(`https://analyticsdata.googleapis.com/v1beta/properties/${google.ga4Propiedad}:runReport`, {
      method: "POST", fetchImpl, timeout: 30000, headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" }, body: JSON.stringify(cuerpo),
    }, "Google Analytics")).cuerpo;
  }
  async function searchConsole(cuerpo) {
    const t = await tokenGoogle(google.scRefresh);
    return (await pedir(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(google.sitio)}/searchAnalytics/query`, {
      method: "POST", fetchImpl, timeout: 30000, headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" }, body: JSON.stringify(cuerpo),
    }, "Search Console")).cuerpo;
  }

  return {
    configurado: { umami: umamiListo, ga4: ga4Listo, searchConsole: scListo },

    /** Visitas a la web (y a cada entrada del blog publicada desde Flow). */
    async visitas({ desde, hasta, detalle, entradas = [] }) {
      if (umamiListo) {
        const s = await umami("/stats", desde, hasta);
        const out = {
          estado: "ok", fuente: "Umami",
          cifras: [
            cifra("visitas", "Visitas", valor(s.visits) ?? valor(s.sessions)),
            cifra("personas", "Personas", valor(s.visitors)),
            cifra("paginas", "Páginas vistas", valor(s.pageviews)),
            cifra("rebote", "% que se va sin ver más", valor(s.visits) ? (valor(s.bounces) / valor(s.visits)) * 100 : null),
            cifra("tiempo", "Segundos de media por visita", valor(s.visits) ? valor(s.totaltime) / valor(s.visits) : null),
          ],
          avisos: [],
        };
        if (detalle) {
          const [paginas, origenes, serie] = await Promise.all([
            metricasUmami(desde, hasta, "path", 500).catch(() => []),
            metricasUmami(desde, hasta, "referrer", 10).catch(() => []),
            umami("/pageviews", desde, hasta, { unit: "day", timezone: "Europe/Madrid" }).catch(() => ({})),
          ]);
          out.paginas = paginas.slice(0, 10).map((x) => ({ nombre: x.x || "/", valor: n(x.y) }));
          out.origenes = origenes.map((x) => ({ nombre: x.x || "Directo (sin origen)", valor: n(x.y) }));
          const visitasDia = serie.sessions || serie.visits || serie.pageviews || [];
          out.diario = visitasDia.map((p) => ({ fecha: String(p.x || p.t || "").slice(0, 10), valor: n(p.y) })).filter((p) => p.fecha);
          out.serieEtiqueta = serie.sessions || serie.visits ? "Visitas" : "Páginas vistas";
          out.piezas = piezasBlog(entradas, paginas.map((x) => ({ nombre: String(x.x || ""), valor: n(x.y) })));
        }
        return out;
      }
      if (ga4Listo) {
        const metricas = [{ name: "sessions" }, { name: "activeUsers" }, { name: "screenPageViews" }, { name: "bounceRate" }, { name: "averageSessionDuration" }];
        const tot = await ga4({ dateRanges: [{ startDate: desde, endDate: hasta }], metrics: metricas });
        const v = tot.rows?.[0]?.metricValues || [];
        const out = {
          estado: "ok", fuente: "Google Analytics",
          cifras: [cifra("visitas", "Visitas", v[0]?.value), cifra("personas", "Personas", v[1]?.value), cifra("paginas", "Páginas vistas", v[2]?.value),
            cifra("rebote", "% que se va sin ver más", v[3] ? Number(v[3].value) * 100 : null), cifra("tiempo", "Segundos de media por visita", v[4]?.value)],
          avisos: [],
        };
        if (detalle) {
          const rango = [{ startDate: desde, endDate: hasta }];
          const [pag, ori, dia] = await Promise.all([
            ga4({ dateRanges: rango, dimensions: [{ name: "pagePath" }], metrics: [{ name: "screenPageViews" }], orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }], limit: 500 }),
            ga4({ dateRanges: rango, dimensions: [{ name: "sessionDefaultChannelGroup" }], metrics: [{ name: "sessions" }], limit: 10 }),
            ga4({ dateRanges: rango, dimensions: [{ name: "date" }], metrics: [{ name: "sessions" }], orderBys: [{ dimension: { dimensionName: "date" } }], limit: 400 }),
          ]);
          const paginas = (pag.rows || []).map((r) => ({ nombre: r.dimensionValues[0].value, valor: n(r.metricValues[0].value) }));
          out.paginas = paginas.slice(0, 10);
          out.origenes = (ori.rows || []).map((r) => ({ nombre: r.dimensionValues[0].value, valor: n(r.metricValues[0].value) }));
          out.diario = (dia.rows || []).map((r) => { const f = r.dimensionValues[0].value; return { fecha: `${f.slice(0, 4)}-${f.slice(4, 6)}-${f.slice(6, 8)}`, valor: n(r.metricValues[0].value) }; });
          out.serieEtiqueta = "Visitas";
          out.piezas = piezasBlog(entradas, paginas);
        }
        return out;
      }
      throw Object.assign(new Error("Faltan las claves de Umami (UMAMI_URL, UMAMI_USERNAME, UMAMI_PASSWORD, UMAMI_WEBSITE_ID) o de Google Analytics."), { sinConectar: true });
    },

    /** Cómo te encuentran en Google. */
    async busquedas({ desde, hasta, detalle }) {
      if (!scListo) throw Object.assign(new Error("Faltan SEARCH_CONSOLE_SITE_URL y SEARCH_CONSOLE_REFRESH_TOKEN (y las claves de Google)."), { sinConectar: true });
      const tot = await searchConsole({ startDate: desde, endDate: hasta });
      const x = tot.rows?.[0] || {};
      const out = {
        estado: "ok", fuente: "Search Console",
        cifras: [cifra("clics", "Clics desde Google", x.clicks), cifra("impresiones", "Veces que sales en Google", x.impressions),
          { k: "posicion", etiqueta: "Posición media", valor: x.position ? Math.round(x.position * 10) / 10 : null, menosEsMejor: true }],
        avisos: ["Google tarda 2 o 3 días en dar los datos definitivos."],
      };
      if (detalle) {
        const q = await searchConsole({ startDate: desde, endDate: hasta, dimensions: ["query"], rowLimit: 10 }).catch(() => ({}));
        out.consultas = (q.rows || []).map((r) => ({ nombre: r.keys[0], clics: n(r.clicks), impresiones: n(r.impressions), posicion: Math.round(r.position * 10) / 10 }));
      }
      return out;
    },
  };
}
