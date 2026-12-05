// Postgres es la única fuente de verdad. Las migraciones van aquí, en orden, y no se reescriben.
import pg from "pg";
import { config } from "./config.mjs";

// Las fechas de calendario (date) se tratan como texto YYYY-MM-DD, sin zona horaria.
pg.types.setTypeParser(1082, (v) => v);

let pool = null;
export const ESQUEMA = /^[a-z_][a-z0-9_]*$/.test(process.env.FLOW_DB_SCHEMA || "") ? process.env.FLOW_DB_SCHEMA : "flow";

export function db() {
  if (!pool) {
    if (!config.databaseUrl) throw new Error("Falta DATABASE_URL.");
    const local = /\.railway\.internal|localhost|127\.0\.0\.1/.test(config.databaseUrl);
    pool = new pg.Pool({
      connectionString: config.databaseUrl,
      max: 6,
      connectionTimeoutMillis: 10000,
      ssl: local ? false : { rejectUnauthorized: false },
    });
    // Las tablas de Flow viven en su propio esquema, separadas de lo que haya en la misma base
    // (n8n, umami o la consola anterior siguen en «public»).
    pool.on("connect", (c) => c.query(`SET search_path TO ${ESQUEMA}, public`).catch(() => {}));
  }
  return pool;
}

export const q = (text, params = []) => db().query(text, params);
export const one = async (text, params = []) => (await q(text, params)).rows[0] || null;
export const many = async (text, params = []) => (await q(text, params)).rows;

export async function tx(fn) {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

// Documentos clave-valor: tokens, estado de integraciones y cachés pequeñas.
export async function leerDoc(nombre, vacio = null) {
  const row = await one("SELECT valor FROM documentos WHERE nombre = $1", [nombre]);
  return row ? row.valor : vacio;
}

export async function guardarDoc(nombre, valor) {
  await q(
    `INSERT INTO documentos (nombre, valor) VALUES ($1, $2::jsonb)
     ON CONFLICT (nombre) DO UPDATE SET valor = excluded.valor, actualizado = now()`,
    [nombre, JSON.stringify(valor)],
  );
  return valor;
}

const MIGRACIONES = [
  [
    "001-base",
    `
    CREATE TABLE IF NOT EXISTS documentos (
      nombre text PRIMARY KEY,
      valor jsonb NOT NULL,
      actualizado timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS proyectos (
      id text PRIMARY KEY,
      nombre text NOT NULL,
      url text NOT NULL DEFAULT '',
      demo text NOT NULL DEFAULT '',
      para text NOT NULL DEFAULT '',
      hechos text NOT NULL DEFAULT '',
      activo boolean NOT NULL DEFAULT true,
      orden int NOT NULL DEFAULT 0,
      actualizado timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS piezas (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      titulo text NOT NULL DEFAULT '',
      idea text NOT NULL DEFAULT '',
      texto text NOT NULL DEFAULT '',
      proyecto_id text,
      imagen_url text NOT NULL DEFAULT '',
      archivada boolean NOT NULL DEFAULT false,
      origen text NOT NULL DEFAULT 'manual',
      origen_id text,
      creada timestamptz NOT NULL DEFAULT now(),
      actualizada timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS versiones (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      pieza_id uuid NOT NULL REFERENCES piezas(id) ON DELETE CASCADE,
      canal text NOT NULL,
      titulo text NOT NULL DEFAULT '',
      texto text NOT NULL DEFAULT '',
      texto_generado text NOT NULL DEFAULT '',
      imagen_url text NOT NULL DEFAULT '',
      video_url text NOT NULL DEFAULT '',
      opciones jsonb NOT NULL DEFAULT '{}'::jsonb,
      estado text NOT NULL DEFAULT 'borrador',
      programada_para timestamptz,
      aprobada_en timestamptz,
      aprobada_huella text,
      enviada_en timestamptz,
      url_publica text NOT NULL DEFAULT '',
      resultado jsonb,
      error text,
      intentos int NOT NULL DEFAULT 0,
      creada timestamptz NOT NULL DEFAULT now(),
      actualizada timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS versiones_pieza ON versiones (pieza_id);
    CREATE INDEX IF NOT EXISTS versiones_cola ON versiones (estado, programada_para);

    CREATE TABLE IF NOT EXISTS envios (
      id bigserial PRIMARY KEY,
      version_id uuid NOT NULL REFERENCES versiones(id) ON DELETE CASCADE,
      inicio timestamptz NOT NULL DEFAULT now(),
      fin timestamptz,
      ok boolean,
      resultado jsonb,
      error text
    );

    CREATE TABLE IF NOT EXISTS tareas (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      titulo text NOT NULL,
      notas text NOT NULL DEFAULT '',
      fecha date NOT NULL,
      hora text NOT NULL DEFAULT '',
      duracion int NOT NULL DEFAULT 60,
      hecha boolean NOT NULL DEFAULT false,
      serie_id uuid,
      repeticion jsonb,
      pieza_id uuid REFERENCES piezas(id) ON DELETE SET NULL,
      creada timestamptz NOT NULL DEFAULT now(),
      actualizada timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS tareas_fecha ON tareas (fecha);

    CREATE TABLE IF NOT EXISTS ideas (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      titulo text NOT NULL DEFAULT '',
      cuerpo text NOT NULL DEFAULT '',
      cuaderno text NOT NULL DEFAULT 'General',
      etiquetas text[] NOT NULL DEFAULT '{}',
      fijada boolean NOT NULL DEFAULT false,
      imagenes jsonb NOT NULL DEFAULT '[]'::jsonb,
      borrada_en timestamptz,
      pieza_id uuid REFERENCES piezas(id) ON DELETE SET NULL,
      creada timestamptz NOT NULL DEFAULT now(),
      actualizada timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS oportunidades (
      id text PRIMARY KEY,
      tipo text NOT NULL,
      titulo text NOT NULL,
      detalle text NOT NULL DEFAULT '',
      datos jsonb NOT NULL DEFAULT '{}'::jsonb,
      estado text NOT NULL DEFAULT 'nueva',
      pieza_id uuid REFERENCES piezas(id) ON DELETE SET NULL,
      detectada timestamptz NOT NULL DEFAULT now(),
      actualizada timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS voz_ejemplos (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      texto text NOT NULL,
      donde text NOT NULL DEFAULT '',
      url text NOT NULL DEFAULT '',
      creado timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS voz_lecciones (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      texto text NOT NULL,
      origen text NOT NULL DEFAULT 'a mano',
      activa boolean NOT NULL DEFAULT true,
      creada timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS correcciones (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      version_id uuid REFERENCES versiones(id) ON DELETE SET NULL,
      canal text NOT NULL DEFAULT '',
      antes text NOT NULL,
      despues text NOT NULL,
      procesada boolean NOT NULL DEFAULT false,
      lecciones jsonb NOT NULL DEFAULT '[]'::jsonb,
      creada timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS metricas_manual (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      canal text NOT NULL,
      mes text NOT NULL,
      publicaciones int,
      impresiones int,
      interacciones int,
      clics int,
      seguidores int,
      nota text NOT NULL DEFAULT '',
      actualizado timestamptz NOT NULL DEFAULT now(),
      UNIQUE (canal, mes)
    );

    CREATE TABLE IF NOT EXISTS newsletter_altas (
      token text PRIMARY KEY,
      email text NOT NULL,
      creada timestamptz NOT NULL DEFAULT now(),
      confirmada_en timestamptz,
      error text
    );
    `,
  ],
];

export async function migrar() {
  await q(`CREATE SCHEMA IF NOT EXISTS ${ESQUEMA}`);
  await q("CREATE TABLE IF NOT EXISTS migraciones (nombre text PRIMARY KEY, aplicada timestamptz NOT NULL DEFAULT now())");
  for (const [nombre, sql] of MIGRACIONES) {
    const hecha = await one("SELECT 1 FROM migraciones WHERE nombre = $1", [nombre]);
    if (hecha) continue;
    await tx(async (c) => {
      await c.query(sql);
      await c.query("INSERT INTO migraciones (nombre) VALUES ($1)", [nombre]);
    });
    console.log(`Migración aplicada: ${nombre}`);
  }
}

export async function cerrarDb() {
  if (pool) await pool.end();
  pool = null;
}
