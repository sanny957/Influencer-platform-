import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { PGlite } from "@electric-sql/pglite";
import type { DbClient, QueryExecutor, QueryResult } from "./types.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATA_DIR = path.resolve(__dirname, "../../data/pgdata");

export interface CreateDbOptions {
  databaseUrl?: string;
  dataDir?: string;
}

export async function createDb(
  options: CreateDbOptions = {},
): Promise<DbClient> {
  const databaseUrl = options.databaseUrl ?? process.env.DATABASE_URL;
  if (databaseUrl) {
    const pool = new pg.Pool({ connectionString: databaseUrl });
    return {
      mode: "postgres",
      query: async <T = Record<string, unknown>>(
        sql: string,
        params: unknown[] = [],
      ): Promise<QueryResult<T>> => {
        const res = await pool.query(sql, params);
        return { rows: res.rows as T[] };
      },
      exec: (sql: string) => pool.query(sql),
      async transaction<T>(fn: (tx: QueryExecutor) => Promise<T>): Promise<T> {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const tx: QueryExecutor = {
            query: async <R = Record<string, unknown>>(
              s: string,
              p: unknown[] = [],
            ): Promise<QueryResult<R>> => {
              const res = await client.query(s, p);
              return { rows: res.rows as R[] };
            },
          };
          const result = await fn(tx);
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
    query: <T = Record<string, unknown>>(
      sql: string,
      params: unknown[] = [],
    ): Promise<QueryResult<T>> => pglite.query<T>(sql, params),
    exec: (sql: string) => pglite.exec(sql),
    transaction: <T>(fn: (tx: QueryExecutor) => Promise<T>): Promise<T> =>
      pglite.transaction((tx) =>
        fn({
          query: <R = Record<string, unknown>>(
            s: string,
            p: unknown[] = [],
          ): Promise<QueryResult<R>> => tx.query<R>(s, p),
        }),
      ),
    close: () => pglite.close(),
  };
}

export async function runMigrations(db: DbClient): Promise<void> {
  const sql = fs.readFileSync(
    path.resolve(__dirname, "../migrations/001_init.sql"),
    "utf8",
  );
  await db.exec(sql);
}
