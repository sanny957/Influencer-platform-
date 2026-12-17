import { createApp } from "./app.ts";
import { env } from "./config/index.ts";
import { createDb, runMigrations } from "./lib/db.ts";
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

  let shuttingDown = false;
  async function shutdown(): Promise<void> {
    if (shuttingDown) return;
    shuttingDown = true;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
    process.exit(0);
  }

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
} catch (err) {
  console.error(
    "Fatal startup error:",
    err instanceof Error ? err.message : err,
  );
  process.exit(1);
}
