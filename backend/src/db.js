import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { PGlite } from "@electric-sql/pglite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATA_DIR = path.resolve(__dirname, "../../data/pgdata");

export async function createDb(options = {}) {
  const databaseUrl = options.databaseUrl ?? process.env.DATABASE_URL;
  if (databaseUrl) {
    const pool = new pg.Pool({ connectionString: databaseUrl });
    return {
      mode: "postgres",
      query: (sql, params = []) => pool.query(sql, params),
      exec: (sql) => pool.query(sql),
      async transaction(fn) {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const result = await fn({ query: (s, p = []) => client.query(s, p) });
          await client.query("COMMIT");
          return result;
        } catch (err) {
          await client.query("ROLLBACK");
          throw err;
        } finally {
          client.release();
        }
      },
      close: () => pool.end(),
    };
  }

  const dataDir = options.dataDir ?? process.env.PGDATA_DIR ?? DEFAULT_DATA_DIR;
  if (dataDir !== "memory://") {
    fs.mkdirSync(path.dirname(dataDir), { recursive: true });
  }
  const pglite = new PGlite(dataDir === "memory://" ? undefined : dataDir);
  await pglite.waitReady;

  return {
    mode: "pglite",
    query: (sql, params = []) => pglite.query(sql, params),
    exec: (sql) => pglite.exec(sql),
    transaction: (fn) => pglite.transaction((tx) => fn({ query: (s, p = []) => tx.query(s, p) })),
    close: () => pglite.close(),
  };
}

export async function runMigrations(db) {
  const sql = fs.readFileSync(path.resolve(__dirname, "../migrations/001_init.sql"), "utf8");
  await db.exec(sql);
}
