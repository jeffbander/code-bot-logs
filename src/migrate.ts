import { runMigrations, getPool } from "./db.js";

async function main() {
  console.log("Running database migrations...");
  await runMigrations();
  console.log("Migrations complete.");
  const pool = getPool();
  await pool.end();
  process.exit(0);
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
