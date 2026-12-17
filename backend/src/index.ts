import { createApp } from "./app.ts";
import { env } from "./config/index.ts";
import { createDb, runMigrations } from "./lib/db.ts";
import { createGracefulShutdown } from "./lib/shutdown.ts";
import { ensureSeedData } from "./seed.ts";

try {
  const db = await createDb();
  await runMigrations(db);
  await ensureSeedData(db);

  const app = createApp(db);
  const server = app.listen(env.PORT, () => {
    console.log(
      `Influencer Opportunity Platform API listening on http://localhost:${env.PORT} (db=${db.mode})`,
    );
  });

  const shutdown = createGracefulShutdown({ server, db });

  process.once("SIGINT", () => void shutdown("SIGINT", 0));
  process.once("SIGTERM", () => void shutdown("SIGTERM", 0));
  process.once("uncaughtException", (err) => {
    console.error("Uncaught exception:", err);
    void shutdown("uncaughtException", 1);
  });
  process.once("unhandledRejection", (reason) => {
    console.error("Unhandled rejection:", reason);
    void shutdown("unhandledRejection", 1);
  });
} catch (err) {
  console.error(
    "Fatal startup error:",
    err instanceof Error ? err.message : err,
  );
  process.exit(1);
}
