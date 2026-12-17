import { createApp } from "./app.ts";
import { env } from "./config/index.ts";
import { createDb, runMigrations } from "./lib/db.ts";
import { logger } from "./lib/logger.ts";
import { createGracefulShutdown } from "./lib/shutdown.ts";
import { ensureSeedData } from "./seed.ts";

try {
  const db = await createDb();
  await runMigrations(db);
  await ensureSeedData(db);

  const app = createApp(db);
  const server = app.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, dbMode: db.mode },
      "Influencer Opportunity Platform API listening",
    );
  });

  const shutdown = createGracefulShutdown({ server, db });

  process.once("SIGINT", () => void shutdown("SIGINT", 0));
  process.once("SIGTERM", () => void shutdown("SIGTERM", 0));
  process.once("uncaughtException", (err) => {
    logger.fatal({ err }, "Uncaught exception");
    void shutdown("uncaughtException", 1);
  });
  process.once("unhandledRejection", (reason) => {
    logger.fatal({ err: reason }, "Unhandled rejection");
    void shutdown("unhandledRejection", 1);
  });
} catch (err) {
  logger.fatal({ err }, "Fatal startup error");
  process.exit(1);
}
