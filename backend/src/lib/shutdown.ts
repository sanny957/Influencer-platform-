import type { Server } from "node:http";
import type { DbClient } from "../types/index.ts";
import { logger } from "./logger.ts";

export interface ShutdownOptions {
  server: Pick<
    Server,
    "close" | "closeIdleConnections" | "closeAllConnections"
  >;
  db: Pick<DbClient, "close">;
  timeoutMs?: number;
  onExit?: (code: number) => void;
}

export function createGracefulShutdown({
  server,
  db,
  timeoutMs = 10_000,
  onExit = (code) => process.exit(code),
}: ShutdownOptions) {
  let shuttingDown = false;

  return async function shutdown(signal: string, exitCode = 0): Promise<void> {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "Shutting down gracefully");

    const forceTimer = setTimeout(() => {
      logger.error({ timeoutMs }, "Graceful shutdown timed out; forcing exit");
      server.closeAllConnections?.();
      onExit(1);
    }, timeoutMs);
    forceTimer.unref();

    try {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
        server.closeIdleConnections?.();
      });
      await db.close();
      clearTimeout(forceTimer);
      onExit(exitCode);
    } catch (err) {
      clearTimeout(forceTimer);
      logger.error({ err }, "Error during graceful shutdown");
      onExit(1);
    }
  };
}
