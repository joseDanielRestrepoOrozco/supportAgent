import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { loadDatabaseConfig } from '../src/core/config.js';

const migrationsDir = fileURLToPath(new URL('../db/migrations', import.meta.url));

async function main(): Promise<void> {
  const pool = new Pool({ connectionString: loadDatabaseConfig().url });
  const client = await pool.connect();

  try {
    await client.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
    );
    const appliedRows = await client.query<{ name: string }>('SELECT name FROM schema_migrations');
    const applied = new Set(appliedRows.rows.map((row) => row.name));
    const pendingFiles = readdirSync(migrationsDir)
      .filter((file) => file.endsWith('.sql'))
      .toSorted()
      .filter((file) => !applied.has(file));

    for (const file of pendingFiles) {
      // Migrations must run in order, one transaction at a time.
      // oxlint-disable-next-line no-await-in-loop
      await client.query('BEGIN');
      try {
        // oxlint-disable-next-line no-await-in-loop
        await client.query(readFileSync(join(migrationsDir, file), 'utf8'));
        // oxlint-disable-next-line no-await-in-loop
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
        // oxlint-disable-next-line no-await-in-loop
        await client.query('COMMIT');
        process.stdout.write(`Applied ${file}\n`);
      } catch (error) {
        // oxlint-disable-next-line no-await-in-loop
        await client.query('ROLLBACK');
        throw error;
      }
    }
  } finally {
    client.release();
    await pool.end();
  }
}

if (import.meta.main) {
  await main();
}
