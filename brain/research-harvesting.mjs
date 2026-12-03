// Recuperado de editorial-brain; consultas y temas ahora pertenecen a los ajustes de Flow.
import crypto from "node:crypto";

export function createHarvestingTools({
  canonicalText,
  canonicalKey,
  uniqueStrings,
  triageApiKey = "",
  triageModel = "gpt-4o-mini",
  triageEnabled = false,
  githubToken = "",
  externalResearchProvider = null,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (typeof canonicalText !== "function") throw new Error("createHarvestingTools requiere canonicalText");
  if (typeof canonicalKey !== "function") throw new Error("createHarvestingTools requiere canonicalKey");
  if (typeof uniqueStrings !== "function") throw new Error("createHarvestingTools requiere uniqueStrings");
  if (typeof fetchImpl !== "function") throw new Error("createHarvestingTools requiere fetch");

  function normalizeSource(source = "") {
    const text = canonicalKey(source);
    if (/github/.test(text)) return "github";
    if (/reddit/.test(text)) return "reddit";
    if (/hacker news|hackernews|^hn$/.test(text)) return "hacker-news";
    if (/indie hackers|indiehackers/.test(text)) return "indie-hackers";
    if (/quora/.test(text)) return "quora";
    if (/youtube|youtu\.be/.test(text)) return "youtube";
    if (/linkedin/.test(text)) return "linkedin";
    if (/instagram/.test(text)) return "instagram";
    if (/aeternal|blog/.test(text)) return "blog";
    if (/file|archivo|pdf/.test(text)) return "file";
    if (/web|url/.test(text)) return "web";
    if (/manual/.test(text)) return "manual";
    if (/serper|google|claude|n8n|external|internet/.test(text)) return "web";
    return "unknown";
  }

  function researchSources() {
    return [
      {
        id: "hacker-news",
        label: "Hacker News",
        method: "HN Search API",
        difficulty: "facil",
        metadata: ["fuente", "tema", "tipo_contenido", "fecha", "score", "url"],
      },
      {
        id: "github",
        label: "GitHub Issues",
        method: "GitHub Search API",
        difficulty: "facil",
        metadata: ["fuente", "repo", "estado", "tema", "tipo_contenido", "fecha", "url"],
      },
      {
        id: "reddit",
        label: "Reddit",
        method: "Reddit JSON publico",
        difficulty: "medio",
        metadata: ["fuente", "subreddit", "tema", "tipo_contenido", "fecha", "score", "url"],
      },
      {
        id: "indie-hackers",
        label: "Indie Hackers",
        method: "ihrss.io RSS",
        difficulty: "medio",
        metadata: ["fuente", "tema", "tipo_contenido", "fecha", "url"],
      },
      {
        id: "quora",
        label: "Quora",
        method: "Jina Reader sobre busqueda publica",
        difficulty: "medio",
        metadata: ["fuente", "tema", "tipo_contenido", "fecha", "url"],
      },
    ];
  }

  function researchSourceLabel(source) {
    return researchSources().find((item) => item.id === source)?.label || source;
  }

  function cleanResearchQuery(value) {
    return canonicalText(value).slice(0, 300);
  }

  function isPausedResearchTopic() {
    return false; // Sin exclusiones de proyectos codificadas en el recolector.
  }

  function researchTags(query = "", source = "") {
    const text = canonicalKey(query);
    const tags = [source, ...text.split(/\s+/).filter((item) => item.length > 2 && !["para", "como", "con", "los", "las", "una", "uno", "del"].includes(item)).slice(0, 8)];
    return uniqueStrings(tags, 12);
  }

  function researchTechnologies(value = "") {
    const text = canonicalKey(value);
    const pairs = [
      ["node", /\bnode\b|nodejs|node\.js|javascript|typescript|npm/],
      ["python", /python|fastapi|django|flask|pandas/],
      ["react", /react|nextjs|next\.js|vite/],
      ["postgresql", /postgres|postgresql|pgvector|sql/],
      ["api", /\bapi\b|webhook|oauth|graphql|rest/],
      ["ads", /google ads|ads|campana|conversion/],
      ["marketing", /marketing|growth|lanzamiento|validacion|usuarios|clientes/],
    ];
    return pairs.filter(([, pattern]) => pattern.test(text)).map(([tag]) => tag);
  }

  function researchTypeForText(value = "") {
    const text = canonicalKey(value);
    if (/```|function |const |let |class |import |npm |pip |curl |select |insert |update |async |await /.test(text)) return "codigo";
    if (/error|bug|timeout|exception|issue|fix|solucion|resolved|workaround|rate limit|quota|cuota/.test(text)) return "resolucion_bugs";
    if (/\bapi\b|webhook|oauth|graphql|rest|sdk|endpoint|documentacion|docs/.test(text)) return "documentacion_api";
    if (/case study|caso de estudio|growth|usuarios|clientes|revenue|mrr|ventas|conversion|metricas|datos reales/.test(text)) return "caso_de_estudio";
    if (/marketing guerrilla|guerrilla|lanzamiento|launch|primeros usuarios|first users|validacion|validation/.test(text)) return "marketing_guerrilla";
    if (/metodologia|framework|playbook|pasos|step by step|experimento|hipotesis/.test(text)) return "metodologia_validacion";
    return "senal_de_negocio";
  }

  function researchConcretion(item = {}) {
    const text = canonicalKey(`${item.title || ""} ${item.content || ""}`);
    const type = researchTypeForText(text);
    const category = ["codigo", "resolucion_bugs", "documentacion_api"].includes(type) ? "tecnico" : "negocio";
    const isComplaint = /odio|hate|terrible|frustrated|queja|rant|a mi tambien|same here|me too|esto es una mierda|nos van a arruinar/.test(text);
    const isSpam = /(casino|crypto pump|make money fast|subscribe now|onlyfans)|\b[a-z0-9]{30,}\b/.test(text) || text.length < 80;
    const hasCode = /```|function |const |let |class |import |npm |pip |curl |select |insert |update |async |await /.test(text);
    const hasApi = /\bapi\b|endpoint|webhook|oauth|graphql|rest|sdk|documentacion|docs/.test(text);
    const hasBugSolution = /error|bug|timeout|exception|issue|fix|soluci|resolved|workaround|rate limit|quota|cuota|cola|queue|retry|backoff/.test(text);
    const hasBusinessEvidence = /case study|caso de estudio|datos|metricas|mrr|revenue|usuarios|clientes|conversion|pasos|metodologia|validacion|experimento|launch|lanzamiento/.test(text);
    const hasProblem = /problema|error|bug|issue|timeout|fallo|pain|struggle|how|como|ayuda|need|necesit|reto|challenge/.test(text);
    const hasSolution = /soluci|resolved|fix|workaround|aprend|lesson|case|example|ejemplo|pasos|approach|patron|pattern|built|launch|crec|growth|cola|queue|backoff/.test(text);
    const hasEvidence = Number(item.score || 0) >= 5 || Number(item.comments || 0) >= 3 || Number(item.reactions || 0) >= 2;
    const longEnough = canonicalText(item.content || item.title).length >= 180;
    const acceptedByCategory = category === "tecnico"
      ? (hasCode || hasApi || hasBugSolution) && (hasSolution || hasCode || hasApi)
      : hasBusinessEvidence && (hasSolution || hasEvidence);
    const score = [
      hasProblem,
      hasSolution,
      hasEvidence,
      longEnough,
      category === "tecnico" ? (hasCode || hasApi || hasBugSolution) : hasBusinessEvidence,
    ].filter(Boolean).length * 20;
    const keep = !isComplaint && !isSpam && acceptedByCategory && longEnough;
    return {
      keep,
      score,
      category: keep ? category : "descartado",
      contentType: type,
      reason: [
        isComplaint ? "descartado: queja/opinion" : "",
        isSpam ? "descartado: spam/texto roto" : "",
        hasProblem ? "problema real" : "",
        hasSolution ? "apunta a solución/patrón" : "",
        hasCode ? "incluye código" : "",
        hasApi ? "documenta API" : "",
        hasBusinessEvidence ? "caso/metodología con señal" : "",
        hasEvidence ? "tiene señal social" : "",
        longEnough ? "texto suficiente" : "texto débil",
      ].filter(Boolean).join(" · "),
    };
  }

  function inferResearchIntent(query = "") {
    const text = canonicalKey(query);
    const technologies = researchTechnologies(text);
    const technical = /codigo|error|bug|timeout|api|webhook|node|python|react|postgres|rate limit|quota|cuota|sdk|endpoint/.test(text);
    const business = /lanzamiento|validacion|growth|usuarios|clientes|marketing|ventas|caso|estrategia|guerrilla|conversion/.test(text);
    if (technical) {
      return {
        category: "tecnico",
        categories: ["tecnico"],
        types: ["codigo", "resolucion_bugs", "documentacion_api"],
        technologies,
        reason: "pregunta técnica: prioriza código, bugs, APIs y tecnologías detectadas",
      };
    }
    if (business) {
      return {
        category: "negocio",
        categories: ["negocio"],
        types: ["caso_de_estudio", "marketing_guerrilla", "metodologia_validacion", "senal_de_negocio"],
        technologies,
        reason: "pregunta de negocio: prioriza casos, validación, marketing y señales",
      };
    }
    return {
      category: "mixto",
      categories: [],
      types: [],
      technologies,
      reason: "pregunta mixta: no fuerza categoría, solo tecnologías detectadas",
    };
  }

  async function llmResearchTriage(item = {}) {
    if (!triageEnabled) return null;
    const text = canonicalText(`${item.title || ""}\n${item.content || ""}`).slice(0, 6000);
    if (!text) return null;
    try {
      const response = await fetchImpl("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "authorization": `Bearer ${triageApiKey}`,
          "content-type": "application/json",
        },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({
          model: triageModel,
          temperature: 0,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content: "Actua como un filtro estricto de control de calidad para un sistema de desarrollo y negocio. Devuelve solo JSON.",
            },
            {
              role: "user",
              content: `Analiza el siguiente texto extraido de un foro y clasificalo.\n\nTEXTO A ANALIZAR:\n${text}\n\nREGLAS DE ORO PARA ACEPTAR:\n1. Si es tecnico: DEBE contener codigo, la solucion explicita a un error de software, o documentacion de una API.\n2. Si es de negocio: DEBE contener datos reales, pasos de un caso de estudio de crecimiento, o metodologias claras de validacion.\n\nREGLAS PARA DESCARTAR:\n- Simple opinion, debate filosofico o hilo de quejas.\n- Contenido generico, humo o consejos motivacionales vacios.\n- Spam o texto roto debido al scraping.\n\nRESPUESTA JSON: { "aceptado": true/false, "categoria": "tecnico/negocio/descartado", "razon": "breve explicacion" }`,
            },
          ],
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error?.message || `HTTP ${response.status}`);
      const raw = body?.choices?.[0]?.message?.content || "{}";
      const parsed = JSON.parse(raw);
      if (typeof parsed.aceptado !== "boolean") return null;
      return {
        keep: parsed.aceptado,
        category: parsed.aceptado ? canonicalText(parsed.categoria || "negocio") : "descartado",
        reason: canonicalText(parsed.razon || "triaje IA"),
        model: triageModel,
      };
    } catch {
      return null;
    }
  }

  async function applyResearchTriage(item = {}) {
    const heuristic = researchConcretion(item);
    const llm = await llmResearchTriage(item);
    if (!llm) return heuristic;
    return {
      ...heuristic,
      keep: llm.keep,
      category: llm.category === "tecnico" || llm.category === "negocio" ? llm.category : "descartado",
      reason: `${llm.reason} · IA ${llm.model}`,
      score: llm.keep ? Math.max(heuristic.score, 80) : Math.min(heuristic.score, 20),
      llm,
    };
  }

  function cleanResearchItem(item = {}, query = "") {
    const source = normalizeSource(item.source || "web");
    const title = canonicalText(item.title || item.name || "Sin titulo").slice(0, 240);
    const content = canonicalText(item.content || item.body || item.text || item.description || item.summary || title).slice(0, 12000);
    const type = researchTypeForText(`${title} ${content}`);
    const rawDate = item.date || item.createdAt || null;
    const date = rawDate && Number.isFinite(Date.parse(rawDate)) ? new Date(rawDate).toISOString() : null;
    const technologies = uniqueStrings(researchTechnologies(`${query} ${title} ${content}`), 10);
    const tags = uniqueStrings([...researchTags(`${query} ${title}`, source), ...technologies], 12);
    return {
      id: crypto.createHash("sha1").update(`${source}:${item.url || title}:${content.slice(0, 120)}`).digest("hex").slice(0, 18),
      source,
      sourceLabel: researchSourceLabel(source),
      title,
      content,
      url: item.url || "",
      date,
      discoveredAt: item.discoveredAt && Number.isFinite(Date.parse(item.discoveredAt)) ? new Date(item.discoveredAt).toISOString() : new Date().toISOString(),
      score: Number(item.score || 0),
      comments: Number(item.comments || 0),
      type,
      tags,
      metadata: {
        layer: "research",
        source,
        sourceLabel: researchSourceLabel(source),
        technology: technologies,
        topic: query,
        contentType: type,
        category: "pendiente_triaje",
        project: "investigacion",
        date: date ? String(date).slice(0, 10) : null,
        url: item.url || "",
        repo: item.repo || "",
        subreddit: item.subreddit || "",
        score: Number(item.score || 0),
        comments: Number(item.comments || 0),
        provider: item.provider || "",
      },
    };
  }

  function normalizeExternalResearchPayload(payload = {}, query = "") {
    const envelopes = Array.isArray(payload) ? payload : [payload];
    const items = [];
    const parseEmbeddedJson = (value = "") => {
      const text = String(value || "").trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
      if (!text.startsWith("{")) return null;
      try {
        return JSON.parse(text);
      } catch {
        return null;
      }
    };
    for (const envelope of envelopes) {
      if (!envelope || typeof envelope !== "object") continue;
      const embedded = parseEmbeddedJson(envelope.text || envelope.answer || envelope.response || envelope.message || "");
      const sourceEnvelope = embedded && typeof embedded === "object" ? { ...envelope, ...embedded } : envelope;
      const resultItems = Array.isArray(sourceEnvelope.items) ? sourceEnvelope.items
        : Array.isArray(sourceEnvelope.results) ? sourceEnvelope.results
        : Array.isArray(sourceEnvelope.organic) ? sourceEnvelope.organic
        : Array.isArray(envelope.items) ? envelope.items
        : Array.isArray(envelope.results) ? envelope.results
        : Array.isArray(envelope.organic) ? envelope.organic
        : [];
      for (const item of resultItems) {
        if (!item || typeof item !== "object") continue;
        const title = item.title || item.titulo || item.label || item.etiqueta || item.name || item.url || query;
        const content = [
          item.summary || item.resumen || item.snippet || item.description || item.text || "",
          item.content || item.body || "",
        ].filter(Boolean).join("\n");
        items.push({
          source: item.source || item.fuente || item.domain || item.site || envelope.source || "internet",
          provider: sourceEnvelope.provider || item.provider || "n8n",
          title,
          content: content || title,
          url: item.url || item.link || item.href || "",
          date: item.publishedAt || item.published_at || item.date || item.fecha || null,
          discoveredAt: sourceEnvelope.receivedAt || new Date().toISOString(),
          score: Number(item.score || item.position || 0),
          comments: Number(item.comments || 0),
        });
      }
      const text = sourceEnvelope.text || sourceEnvelope.answer || sourceEnvelope.response || sourceEnvelope.message || sourceEnvelope.summary || sourceEnvelope.resumen || "";
      const label = sourceEnvelope.label || sourceEnvelope.etiqueta || sourceEnvelope.title || "";
      if (text || label) {
        items.push({
          source: sourceEnvelope.source || "internet",
          provider: sourceEnvelope.provider || "n8n",
          title: label || `Investigacion externa: ${query}`,
          content: [label, text].filter(Boolean).join("\n"),
          url: sourceEnvelope.url || "",
          date: null,
          discoveredAt: sourceEnvelope.receivedAt || new Date().toISOString(),
          score: 0,
          comments: 0,
        });
      }
    }
    return uniqueStrings(items.map((item) => JSON.stringify(item)), 20).map((item) => JSON.parse(item));
  }

  async function fetchJson(url, options = {}) {
    const response = await fetchImpl(url, {
      ...options,
      headers: {
        "accept": "application/json",
        "user-agent": "cerebro-rag-research/1.0",
        ...(options.headers || {}),
      },
      signal: AbortSignal.timeout(Number(options.timeout || 20000)),
    });
    const text = await response.text();
    let body = {};
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      body = { raw: text.slice(0, 500) };
    }
    if (!response.ok) throw new Error(body?.message || body?.error || `HTTP ${response.status}`);
    return body;
  }

  async function fetchText(url, options = {}) {
    const response = await fetchImpl(url, {
      ...options,
      headers: {
        "accept": "text/plain, text/markdown, text/html, application/rss+xml, application/xml",
        "user-agent": "cerebro-rag-research/1.0",
        ...(options.headers || {}),
      },
      signal: AbortSignal.timeout(Number(options.timeout || 20000)),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${text.slice(0, 180)}`);
    return text;
  }

  function decodeXml(value = "") {
    return String(value || "")
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
  }

  function stripHtml(value = "") {
    return decodeXml(value).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  }

  function parseRssItems(xml = "", limit = 8) {
    const items = [];
    for (const match of String(xml).matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
      const block = match[0];
      const pick = (tag) => decodeXml(block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"))?.[1] || "");
      const title = stripHtml(pick("title"));
      const link = stripHtml(pick("link"));
      const description = stripHtml(pick("description"));
      const pubDate = stripHtml(pick("pubDate"));
      if (title) items.push({ title, link, description, pubDate });
      if (items.length >= limit) break;
    }
    return items;
  }

  async function harvestHackerNews(query, limit) {
    const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=${limit}`;
    const data = await fetchJson(url);
    if (!Array.isArray(data?.hits)) return [];
    return data.hits.map((item) => ({
      source: "hacker-news",
      title: item.title || item.story_title,
      content: [item.title || item.story_title, item.story_text, item.comment_text].filter(Boolean).join("\n"),
      url: item.url || `https://news.ycombinator.com/item?id=${item.objectID}`,
      date: item.created_at ? new Date(item.created_at).toISOString() : null,
      score: Number(item.points || 0),
      comments: Number(item.num_comments || 0),
    }));
  }

  async function harvestGithub(query, limit) {
    const search = `${query} in:title,body is:issue is:closed`;
    const url = `https://api.github.com/search/issues?q=${encodeURIComponent(search)}&sort=updated&order=desc&per_page=${limit}`;
    const body = await fetchJson(url, { headers: githubToken ? { authorization: `Bearer ${githubToken}` } : {} });
    return (body.items || []).map((item) => ({
      source: "github",
      title: item.title,
      content: [item.title, item.body].filter(Boolean).join("\n"),
      url: item.html_url,
      date: item.closed_at || item.updated_at || item.created_at,
      score: item.score,
      comments: item.comments,
      repo: item.repository_url ? item.repository_url.split("/repos/")[1] : "",
    }));
  }

  async function harvestReddit(query, limit, subreddits = []) {
    const targets = subreddits.length ? subreddits : ["SaaS", "solopreneur", "webdev", "nextjs", "Entrepreneur"];
    const results = [];
    for (const subreddit of targets.slice(0, 5)) {
      try {
        const url = `https://www.reddit.com/r/${encodeURIComponent(subreddit)}/search.json?q=${encodeURIComponent(query)}&restrict_sr=1&sort=top&t=year&limit=${Math.max(3, Math.ceil(limit / targets.length))}`;
        const body = await fetchJson(url);
        for (const child of body?.data?.children || []) {
          const item = child.data || {};
          results.push({
            source: "reddit",
            title: item.title,
            content: [item.title, item.selftext].filter(Boolean).join("\n"),
            url: item.permalink ? `https://www.reddit.com${item.permalink}` : item.url,
            date: item.created_utc ? new Date(item.created_utc * 1000).toISOString() : "",
            score: item.score,
            comments: item.num_comments,
            subreddit,
          });
        }
      } catch {
        // Algunos subreddits bloquean JSON publico; se ignoran para no romper la cosecha.
      }
    }
    return results.slice(0, limit);
  }

  async function harvestIndieHackers(query, limit) {
    const feeds = [
      "https://ihrss.io/startups",
      "https://ihrss.io/products",
      "https://ihrss.io/podcasts",
    ];
    const results = [];
    const queryTokens = canonicalKey(query).split(/\s+/).filter((token) => token.length > 2);
    for (const feed of feeds) {
      try {
        const xml = await fetchText(feed);
        const items = parseRssItems(xml, limit * 2);
        for (const item of items) {
          const haystack = canonicalKey(`${item.title} ${item.description}`);
          if (queryTokens.length && !queryTokens.some((token) => haystack.includes(token))) continue;
          results.push({
            source: "indie-hackers",
            title: item.title,
            content: [item.title, item.description].filter(Boolean).join("\n"),
            url: item.link,
            date: item.pubDate ? new Date(item.pubDate).toISOString() : null,
            score: 0,
            comments: 0,
          });
        }
      } catch {
        // RSS externo: si falla un feed, seguimos con los demás.
      }
    }
    if (results.length) return results.slice(0, limit);
    try {
      const readerUrl = `https://r.jina.ai/https://www.indiehackers.com/search?q=${encodeURIComponent(query)}`;
      const markdown = await fetchText(readerUrl, { timeout: 30000 });
      const items = indieHackersItemsFromMarkdown(markdown, query, limit);
      if (items.length) return items;
    } catch {
      // Fallback abajo.
    }
    return [{
      source: "indie-hackers",
      title: `Buscar en Indie Hackers: ${query}`,
      content: "Búsqueda preparada para Indie Hackers. Abre la fuente y elige hilos concretos antes de guardar si la web bloquea el acceso automático.",
      url: `https://www.indiehackers.com/search?q=${encodeURIComponent(query)}`,
      date: null,
      score: 0,
      comments: 0,
    }];
  }

  function quoraItemsFromMarkdown(markdown = "", query = "", limit = 8) {
    const seen = new Set();
    const items = [];
    for (const match of String(markdown).matchAll(/\[([^\]]{8,160})\]\((https?:\/\/(?:www\.)?quora\.com\/[^)]+)\)/gi)) {
      const title = canonicalText(match[1]);
      const url = match[2].split("?")[0];
      const key = canonicalKey(url);
      if (!title || seen.has(key) || /log in|sign up|privacy|terms|image\s+\d+|icon for|logo/i.test(title)) continue;
      seen.add(key);
      items.push({
        source: "quora",
        title,
        content: `${title}\nConsulta relacionada con ${query}. Fuente Quora recuperada por busqueda publica indirecta.`,
        url,
        date: null,
        score: 0,
        comments: 0,
      });
      if (items.length >= limit) break;
    }
    return items;
  }

  function indieHackersItemsFromMarkdown(markdown = "", query = "", limit = 8) {
    const seen = new Set();
    const items = [];
    for (const match of String(markdown).matchAll(/\[([^\]]{8,180})\]\((https?:\/\/(?:www\.)?indiehackers\.com\/[^)]+)\)/gi)) {
      const title = canonicalText(match[1]);
      const url = match[2].split("?")[0];
      const key = canonicalKey(url);
      if (!title || seen.has(key) || /log in|sign up|privacy|terms|image\s+\d+|icon for|logo/i.test(title)) continue;
      seen.add(key);
      items.push({
        source: "indie-hackers",
        title,
        content: `${title}\nHilo o página de Indie Hackers relacionado con ${query}. Revisar para extraer problema, aprendizaje o caso de crecimiento.`,
        url,
        date: null,
        score: 0,
        comments: 0,
      });
      if (items.length >= limit) break;
    }
    return items;
  }

  async function harvestQuora(query, limit) {
    const searchUrl = `https://www.quora.com/search?q=${encodeURIComponent(query)}`;
    const readerUrl = `https://r.jina.ai/https://www.quora.com/search?q=${encodeURIComponent(query)}`;
    try {
      const markdown = await fetchText(readerUrl, { timeout: 30000 });
      const items = quoraItemsFromMarkdown(markdown, query, limit);
      if (items.length) return items;
    } catch {
      // Fallback abajo.
    }
    return [{
      source: "quora",
      title: `Buscar en Quora: ${query}`,
      content: "Búsqueda preparada para Quora. Abre la fuente y elige respuestas concretas antes de guardarlas si Quora bloquea el acceso automático.",
      url: searchUrl,
      date: null,
      score: 0,
      comments: 0,
    }];
  }

  async function gatherResearchData(body = {}) {
    const query = cleanResearchQuery(body.query || body.q || "");
    if (query.length < 3) throw new Error("Escribe una búsqueda concreta");
    const limit = Math.max(3, Math.min(20, Number(body.limit || 8) || 8));
    const defaultSources = ["hacker-news", "github", "reddit", "indie-hackers", "quora"];
    const normalizedSources = Array.isArray(body.sources) && body.sources.length
      ? body.sources.map(normalizeSource).filter((source) => source !== "unknown")
      : defaultSources;
    const requestedSources = normalizedSources.length ? normalizedSources : defaultSources;
    const sourceSet = new Set(requestedSources);
    const raw = [];
    const errors = [];
    const jobs = [];

    if (sourceSet.has("hacker-news")) {
      jobs.push(harvestHackerNews(query, limit).catch((error) => { errors.push(`Hacker News: ${error.message}`); return []; }));
    }
    if (sourceSet.has("github")) {
      jobs.push(harvestGithub(query, limit).catch((error) => { errors.push(`GitHub: ${error.message}`); return []; }));
    }
    if (sourceSet.has("reddit")) {
      jobs.push(harvestReddit(query, limit, body.subreddits || []).catch((error) => { errors.push(`Reddit: ${error.message}`); return []; }));
    }
    if (sourceSet.has("indie-hackers")) {
      jobs.push(harvestIndieHackers(query, limit).catch((error) => { errors.push(`Indie Hackers: ${error.message}`); return []; }));
    }
    if (sourceSet.has("quora")) {
      jobs.push(harvestQuora(query, limit).catch((error) => { errors.push(`Quora: ${error.message}`); return []; }));
    }
    if (sourceSet.has("web") && typeof externalResearchProvider === "function") {
      jobs.push(externalResearchProvider({ query, limit, body })
        .then((payload) => normalizeExternalResearchPayload(payload, query))
        .catch((error) => { errors.push(`Internet: ${error.message}`); return []; }));
    }

    const batches = await Promise.all(jobs);
    for (const batch of batches) {
      if (Array.isArray(batch) && batch.length) raw.push(...batch);
    }

    const candidates = await Promise.all(raw.map(async (item) => {
      const clean = cleanResearchItem(item, query);
      const baseTriage = await applyResearchTriage(clean);
      const externalProvider = clean.source === "web" && clean.metadata?.provider;
      const triage = externalProvider
        ? {
          ...baseTriage,
          keep: canonicalText(`${clean.title} ${clean.content}`).length >= 40,
          category: baseTriage.category === "descartado" ? "mixto" : baseTriage.category,
          reason: `${baseTriage.reason || "triaje"} · fuente externa ${clean.metadata.provider}`,
          score: Math.max(Number(baseTriage.score || 0), 70),
        }
        : baseTriage;
      return {
        ...clean,
        triage,
        type: triage.contentType || clean.type,
        metadata: {
          ...clean.metadata,
          triage,
          category: triage.category,
          contentType: triage.contentType || clean.type,
        },
      };
    }));
    return {
      success: true,
      query,
      limit,
      sources: requestedSources,
      candidates,
      errors,
    };
  }

  return {
    normalizeSource,
    researchSources,
    cleanResearchQuery,
    isPausedResearchTopic,
    inferResearchIntent,
    applyResearchTriage,
    cleanResearchItem,
    gatherResearchData,
  };
}
