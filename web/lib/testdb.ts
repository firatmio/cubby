/** Testler için bellekte gerçek Postgres (PGlite) ve göçler. */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { Db } from "./db.js";
import { migrate } from "./migrate.js";

export async function testDb(): Promise<Db> {
  const pg = new PGlite();
  const d: Db = { query: async <T>(text: string, params?: unknown[]) => (await pg.query<T>(text, params as unknown[])).rows };
  const dir = join(import.meta.dir, "..", "db");
  const migrations = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .map((name) => ({ name, sql: readFileSync(join(dir, name), "utf8") }));
  await migrate(d, migrations, async (sql) => void (await pg.exec(sql)));
  return d;
}
