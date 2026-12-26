// Brings a Postgres database (Neon or any Postgres) up to date: runs the migrations in db/migrations that it has not run yet,
// then db/seed.sql. Safe to repeat: a database that is already current is left alone, and the seed is skipped when the shop already has data.
//
//   DATABASE_URL=postgres://user:pass@host/db node scripts/pg-apply.mjs
//
// This is the same as: node scripts/seed.mjs && node scripts/pg-apply.mjs
// It reads db/seed.sql, so choose the kind of store first by running seed.mjs yourself (see its --help), for example
//   node scripts/seed.mjs --empty --preset=electronics && DATABASE_URL=... node scripts/pg-apply.mjs
// To only update the tables (no seed), for example after a new version of Moonloom: node scripts/migrate.mjs up --pg
// Environment variables
//   DATABASE_URL      Postgres connection string (required)
import { readFileSync } from 'node:fs';
import { helpIfAsked } from './lib/help.mjs';
import * as migrations from './lib/migrations.mjs';
import { connect } from './lib/subscription-core.mjs';

helpIfAsked(import.meta.url);

if (!process.env.DATABASE_URL) {
  console.error('Set DATABASE_URL first.');
  process.exit(1);
}
const db = await connect({ driver: 'pg', databaseUrl: process.env.DATABASE_URL });
try {
  const ran = await migrations.migrate(db, { log: (match) => console.log(match) });
  console.log(
    `migrations: ${ran.length ? `${ran.length} applied (${ran.join(', ')})` : 'already up to date'}`,
  );
  const statements = readFileSync(new URL('../db/seed.sql', import.meta.url), 'utf8')
    .split(/;\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean);
  await db.exec(statements.join(';\n'));
  console.log(`seed.sql: ${statements.length} statements applied`);
} finally {
  await db.close();
}
