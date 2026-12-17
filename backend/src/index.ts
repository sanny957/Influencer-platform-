import { createApp } from "./app.ts";
import { PORT } from "./config/index.ts";
import { createDb, runMigrations } from "./lib/db.ts";
import { ensureSeedData } from "./seed.ts";

const db = await createDb();
await runMigrations(db);
await ensureSeedData(db);

const app = createApp(db);
const server = app.listen(PORT, () => {
  console.log(
    `Influencer Opportunity Platform API listening on http://localhost:${PORT} (db=${db.mode})`,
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
