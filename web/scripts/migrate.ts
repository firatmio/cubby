/**
 * Veritabanı göçleri: `DATABASE_URL=… bun scripts/migrate.ts`
 * (`vercel env pull` ile gelen `.env.local` bun tarafından kendiliğinden okunur).
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "@neondatabase/serverless";
import { migrate } from "../lib/migrate.js";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL yok");
  process.exit(1);
}
const dir = join(import.meta.dir, "..", "db");
const migrations = readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .map((name) => ({ name, sql: readFileSync(join(dir, name), "utf8") }));

const pool = new Pool({ connectionString: url });
try {
  const applied = await migrate(
    { query: async (text, params) => (await pool.query(text, params as unknown[])).rows },
    migrations,
    async (sql) => void (await pool.query(sql)),
  );
  console.log(applied.length ? `uygulandı: ${applied.join(", ")}` : "güncel");
} finally {
  await pool.end();
}
