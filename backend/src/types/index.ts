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
  rowCount?: number | null;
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

export interface SubscriptionRow {
  id: number;
  user_id: number;
  plan_name: string;
  amount_rs: number;
  status: "pending" | "active" | "expired";
  is_simulated: boolean;
  starts_at: string | null;
  expires_at: string | null;
  created_at: string;
}

declare module "express-serve-static-core" {
  interface Request {
    user?: AuthUser;
    rawBody?: string;
  }
}
