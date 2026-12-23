import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mysql, {
  type PoolConnection,
  type ResultSetHeader,
  type RowDataPacket,
} from "mysql2/promise";
import { env } from "../config/index.ts";
import { logger } from "./logger.ts";
import type { DbClient, QueryExecutor, QueryResult } from "../types/index.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

type RawQueryable = {
  query: (sql: string, params?: unknown[]) => Promise<[unknown, unknown]>;
};

const toExecutor = (target: RawQueryable): QueryExecutor => ({
  async query<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<QueryResult<T>> {
    const [result] = await target.query(sql, params);
    if (Array.isArray(result)) {
      const rows = result as RowDataPacket[] as unknown as T[];
      return { rows, rowCount: rows.length };
    }
    const header = result as ResultSetHeader;
    return {
      rows: [] as T[],
      rowCount: header.affectedRows,
      insertId: header.insertId,
    };
  },
});

const mysqlTypeCast: mysql.TypeCast = (field, next) => {
  if (field.type === "TINY" && field.length === 1) {
    const val = field.string();
    return val === null ? null : val === "1";
  }
  return next();
};

export interface CreateDbOptions {
  databaseUrl?: string;
}

function isLoopbackHost(databaseUrl: string): boolean {
  const host = new URL(databaseUrl).hostname.replace(/^\[|\]$/g, "");
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

export async function createDb(
  options: CreateDbOptions = {},
): Promise<DbClient> {
  const databaseUrl = options.databaseUrl ?? env.DATABASE_URL;
  const allowPublicKeyRetrieval = isLoopbackHost(databaseUrl);
  const pool = mysql.createPool({
    uri: databaseUrl,
    connectionLimit: 10,
    decimalNumbers: true,
    typeCast: mysqlTypeCast,
    allowPublicKeyRetrieval,
  });

  pool.on("connection", () => {
    logger.debug("MySQL pool connection initialized");
  });

  const execPool = toExecutor(pool as unknown as RawQueryable);

  return {
    mode: "mysql",
    query: execPool.query,
    async exec(sql: string): Promise<unknown> {
      const conn = await mysql.createConnection({
        uri: databaseUrl,
        multipleStatements: true,
        decimalNumbers: true,
        typeCast: mysqlTypeCast,
        allowPublicKeyRetrieval,
      });
      try {
        return await conn.query(sql);
      } finally {
        await conn.end();
      }
    },
    async transaction<T>(fn: (tx: QueryExecutor) => Promise<T>): Promise<T> {
      const conn: PoolConnection = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const result = await fn(toExecutor(conn as unknown as RawQueryable));
        await conn.commit();
        return result;
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
    },
    close: () => pool.end(),
  };
}

export async function runMigrations(db: DbClient): Promise<void> {
  const sql = fs.readFileSync(
    path.resolve(__dirname, "../../migrations/001_init.sql"),
    "utf8",
  );
  await db.exec(sql);
}
