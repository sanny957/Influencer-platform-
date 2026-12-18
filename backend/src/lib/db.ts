import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { PGlite } from "@electric-sql/pglite";
import { env } from "../config/index.ts";
import { logger } from "./logger.ts";
import type { DbClient, QueryExecutor, QueryResult } from "../types/index.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATA_DIR = path.resolve(__dirname, "../../../data/pgdata");

type RawQueryable = {
  query: (
    sql: string,
    params?: unknown[],
  ) => Promise<{ rows: unknown[]; rowCount?: number | null }>;
};

const toExecutor = (target: RawQueryable): QueryExecutor => ({
  async query<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<QueryResult<T>> {
    const res = await target.query(sql, params);
    return { rows: res.rows as T[], rowCount: res.rowCount };
  },
});

export interface CreateDbOptions {
  databaseUrl?: string;
  dataDir?: string;
}

export async function createDb(
  options: CreateDbOptions = {},
): Promise<DbClient> {
  const databaseUrl = options.databaseUrl ?? env.DATABASE_URL;
  if (databaseUrl) {
    const pool = new pg.Pool({ connectionString: databaseUrl });
    pool.on("error", (err) => {
      logger.error({ err }, "Unexpected PostgreSQL pool error");
    });
    const execPool = toExecutor(pool);
    return {
      mode: "postgres",
      query: execPool.query,
      exec: (sql: string) => pool.query(sql),
      async transaction<T>(fn: (tx: QueryExecutor) => Promise<T>): Promise<T> {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const result = await fn(toExecutor(client));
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

  const dataDir = options.dataDir ?? env.PGDATA_DIR ?? DEFAULT_DATA_DIR;
  if (dataDir !== "memory://") {
    fs.mkdirSync(path.dirname(dataDir), { recursive: true });
  }
  const pglite = new PGlite(dataDir === "memory://" ? undefined : dataDir);
  await pglite.waitReady;

  const execLite = toExecutor(pglite);
  return {
    mode: "pglite",
    query: execLite.query,
    exec: (sql: string) => pglite.exec(sql),
    transaction: <T>(fn: (tx: QueryExecutor) => Promise<T>): Promise<T> =>
      pglite.transaction((tx) => fn(toExecutor(tx))),
    close: () => pglite.close(),
  };
}

export async function runMigrations(db: DbClient): Promise<void> {
  const sql = fs.readFileSync(
    path.resolve(__dirname, "../../migrations/001_init.sql"),
    "utf8",
  );
  await db.exec(sql);
}
