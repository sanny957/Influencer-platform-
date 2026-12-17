import "./config/index.ts";
import { createDb, runMigrations } from "./lib/db.ts";

try {
  const db = await createDb();
  await runMigrations(db);
  console.log(`Migrations applied (${db.mode})`);
  await db.close();
} catch (err) {
  console.error("Migration failed:", err instanceof Error ? err.message : err);
  process.exit(1);
}
