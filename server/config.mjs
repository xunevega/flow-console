// Configuración leída una vez del entorno. Todo lo demás la importa de aquí.
import path from "node:path";

const env = (name, fallback = "") => String(process.env[name] ?? fallback).trim();
const first = (...names) => names.map((n) => env(n)).find(Boolean) || "";

export const config = {
  port: Number(env("PORT", "3000")),
  production: env("NODE_ENV") === "production",
  dataDirectory: path.resolve(env("DATA_DIRECTORY", "./data")),
  databaseUrl: env("DATABASE_URL"),
  publicUrl: first("FLOW_PUBLIC_URL", "FLOW_CONSOLE_PUBLIC_URL", "PUBLIC_BASE_URL").replace(/\/$/, ""),
  password: env("CONSOLE_PASSWORD"),
  sessionSecret: env("SESSION_SECRET"),
  timezone: "Europe/Madrid",
  sinTemporizadores: env("FLOW_SIN_TEMPORIZADORES") === "true",

  web: env("FLOW_WEB_URL", "https://aeternal-flow.es"),

  blog: {
    url: env("AETERNAL_BLOG_API_URL", "https://aeternal-flow.es/api/publicar.php"),
    token: first("AETERNAL_BLOG_API_TOKEN", "BLOG_API_TOKEN"),
    indexNowKey: env("INDEXNOW_KEY"),
  },

  openai: {
    key: env("OPENAI_API_KEY"),
    textModel: env("OPENAI_TEXT_MODEL", "gpt-4o"),
    imageModel: env("OPENAI_IMAGE_MODEL", "gpt-image-1"),
  },

  linkedin: {
    clientId: env("LINKEDIN_CLIENT_ID"),
    clientSecret: env("LINKEDIN_CLIENT_SECRET"),
    redirectUri: env("LINKEDIN_REDIRECT_URI"),
    apiVersion: env("LINKEDIN_API_VERSION"),
  },

  pinterest: {
    appId: env("PINTEREST_APP_ID"),
    appSecret: env("PINTEREST_APP_SECRET"),
    token: env("PINTEREST_ACCESS_TOKEN"),
    boardId: env("PINTEREST_BOARD_ID"),
    linkUrl: env("PINTEREST_LINK_URL"),
    redirectUri: env("PINTEREST_REDIRECT_URI"),
  },

  google: {
    clientId: first("GOOGLE_CLIENT_ID", "YOUTUBE_CLIENT_ID", "GA4_CLIENT_ID"),
    clientSecret: first("GOOGLE_CLIENT_SECRET", "YOUTUBE_CLIENT_SECRET", "GA4_CLIENT_SECRET"),
    // Se reutiliza la URL de retorno ya registrada para YouTube.
    redirectUri: first("GOOGLE_REDIRECT_URI", "YOUTUBE_REDIRECT_URI"),
    youtubeRefresh: first("YOUTUBE_REFRESH_TOKEN", "GOOGLE_REFRESH_TOKEN"),
    ga4Refresh: first("GA4_REFRESH_TOKEN", "GOOGLE_ANALYTICS_REFRESH_TOKEN"),
    searchConsoleRefresh: first("SEARCH_CONSOLE_REFRESH_TOKEN", "GOOGLE_SEARCH_CONSOLE_REFRESH_TOKEN"),
    ga4PropertyId: first("GA4_PROPERTY_ID", "GOOGLE_ANALYTICS_PROPERTY_ID").replace(/^properties\//, ""),
    searchConsoleSite: first("SEARCH_CONSOLE_SITE_URL", "GOOGLE_SEARCH_CONSOLE_SITE_URL"),
    youtubePrivacy: ["private", "unlisted", "public"].includes(env("YOUTUBE_PRIVACY_STATUS")) ? env("YOUTUBE_PRIVACY_STATUS") : "private",
    youtubeCategory: env("YOUTUBE_CATEGORY_ID", "22"),
  },

  bing: {
    key: env("BING_WEBMASTER_API_KEY"),
    site: first("BING_SITE_URL", "SEARCH_CONSOLE_SITE_URL") || "https://aeternal-flow.es/",
  },

  umami: {
    url: env("UMAMI_URL").replace(/\/$/, ""),
    user: env("UMAMI_USERNAME"),
    password: env("UMAMI_PASSWORD"),
    websiteId: env("UMAMI_WEBSITE_ID"),
  },

  brevo: {
    key: env("BREVO_API_KEY"),
    sender: { name: "Roberto Díaz · Æternal Flow", email: env("NEWSLETTER_REMITENTE", "roberto@aeternal-flow.es") },
    listName: env("BREVO_LIST_NAME", "Newsletter Æternal Flow"),
  },
};

export function publicOrigin(req) {
  if (config.publicUrl) return config.publicUrl;
  if (process.env.RAILWAY_PUBLIC_DOMAIN) return `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`;
  const proto = req?.get?.("x-forwarded-proto")?.split(",")[0] || req?.protocol || "http";
  return `${proto}://${req?.get?.("host") || `localhost:${config.port}`}`;
}
