import "reflect-metadata";
import { db, url } from "./persistence/database";
/** Controlled schema step: runs once per release, before any replica starts. */
async function run() {
  if (!url) throw new Error("DATABASE_URL is required");
  await db.initialize();
  if (process.argv.includes("--revert")) await db.undoLastMigration();
  else {
    const done = await db.runMigrations({ transaction: "all" });
    console.log(
      JSON.stringify({ migrations: done.map((m) => m.name), ok: true }),
    );
  }
  await db.destroy();
}
run().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
