export type UserRole = "admin" | "influencer";
export type UserStatus = "active" | "suspended";

export interface AuthUser {
  id: number;
  email: string;
  role: UserRole;
  status: UserStatus;
}

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
}

export interface QueryExecutor {
  query<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<QueryResult<T>>;
}

export interface DbClient extends QueryExecutor {
  mode: "postgres" | "pglite";
  exec(sql: string): Promise<unknown>;
  transaction<T>(fn: (tx: QueryExecutor) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

declare module "express-serve-static-core" {
  interface Request {
    user?: AuthUser;
    rawBody?: string;
  }
}
