import { createDb, runMigrations } from "./db.ts";
import { ensureSeedData } from "./seed.ts";
import { createApp } from "./app.ts";

const PORT = Number(process.env.PORT || 4000);

const db = await createDb();
await runMigrations(db);
await ensureSeedData(db);

const app = createApp(db);
const server = app.listen(PORT, () => {
  console.log(
    `Influencer Opportunity Platform API listening on http://localhost:${PORT} (db=${db.mode})`,
  );
});

process.on("SIGINT", async () => {
  server.close();
  await db.close();
  process.exit(0);
});
