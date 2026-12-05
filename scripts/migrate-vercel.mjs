import { readFile } from "node:fs/promises";
import { createClient } from "@libsql/client";

if (process.argv.includes("--production-only") && process.env.VERCEL_ENV !== "production") process.exit(0);

const url = process.env.TURSO_DATABASE_URL;
if (!url) throw new Error("Set TURSO_DATABASE_URL to apply the PHILSA schema.");
const directory = new URL("../drizzle/", import.meta.url);
const { entries } = JSON.parse(await readFile(new URL("meta/_journal.json", directory), "utf8"));
const migrations = await Promise.all(entries.map(async ({ tag }) => {
  const sql = await readFile(new URL(`${tag}.sql`, directory), "utf8");
  return { tag, statements: sql.split("--> statement-breakpoint").map((part) => part.trim()).filter(Boolean) };
}));

const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
try {
  await client.execute("CREATE TABLE IF NOT EXISTS philsa_schema_migrations (tag TEXT PRIMARY KEY NOT NULL)");
  const transaction = await client.transaction("write");
  try {
    const applied = await transaction.execute("SELECT tag FROM philsa_schema_migrations");
    const tags = new Set(applied.rows.map(({ tag }) => tag));
    const pending = migrations.filter(({ tag }) => !tags.has(tag));
    if (pending.length) {
      await transaction.batch(pending.flatMap(({ tag, statements }) => [
        ...statements.map((sql) => ({ sql, args: [] })),
        { sql: "INSERT INTO philsa_schema_migrations (tag) VALUES (?)", args: [tag] },
      ]));
    }
    await transaction.commit();
    console.log(`Applied ${pending.length} PHILSA database migrations.`);
  } finally {
    transaction.close();
  }
} finally {
  client.close();
}
