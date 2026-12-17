import { createDb, runMigrations } from "./db.js";
import { ensureSeedData } from "./seed.js";
import { createApp } from "./app.js";

const PORT = Number(process.env.PORT || 4000);

const db = await createDb();
await runMigrations(db);
await ensureSeedData(db);

const app = createApp(db);
const server = app.listen(PORT, () => {
  console.log(`Influencer Opportunity Platform API listening on http://localhost:${PORT} (db=${db.mode})`);
});

process.on("SIGINT", async () => {
  server.close();
  await db.close();
  process.exit(0);
});
