import { createDb, runMigrations } from "./db.js";

const db = await createDb();
await runMigrations(db);
console.log(`Migrations applied (${db.mode})`);
await db.close();
