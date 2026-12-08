/** `db/*.sql` göçleri sırayla, bir kez uygulanır (`schema_migrations`). */

import type { Db } from "./db.js";

export interface Migration {
  name: string;
  sql: string;
}

export async function migrate(d: Db, migrations: Migration[], exec: (sql: string) => Promise<void>): Promise<string[]> {
  await exec("create table if not exists schema_migrations (name text primary key, at timestamptz not null default now())");
  const done = new Set((await d.query<{ name: string }>("select name from schema_migrations")).map((r) => r.name));
  const applied: string[] = [];
  for (const m of [...migrations].sort((a, b) => a.name.localeCompare(b.name))) {
    if (done.has(m.name)) continue;
    await exec(`begin;\n${m.sql}\ninsert into schema_migrations(name) values ('${m.name.replace(/'/g, "''")}');\ncommit;`);
    applied.push(m.name);
  }
  return applied;
}
