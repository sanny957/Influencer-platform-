import "./config/index.ts";
import { createDb, runMigrations } from "./lib/db.ts";
import { logger } from "./lib/logger.ts";

try {
  const db = await createDb();
  await runMigrations(db);
  logger.info({ dbMode: db.mode }, "Migrations applied");
  await db.close();
} catch (err) {
  logger.fatal({ err }, "Migration failed");
  process.exit(1);
}
