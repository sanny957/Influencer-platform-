import { createDb, runMigrations } from "./lib/db.ts";

const db = await createDb();
await runMigrations(db);
console.log(`Migrations applied (${db.mode})`);
await db.close();
