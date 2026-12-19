import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { db } from '../core/db.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

// Custom source: migration names are stored WITHOUT extension, so the same
// history works with .ts files in dev (tsx) and compiled .js in production.
const migrationSource = {
  async getMigrations() {
    return fs.readdirSync(dir).filter((f) => /\.(ts|js)$/.test(f) && !f.endsWith('.d.ts')).sort();
  },
  getMigrationName(file: string) {
    return file.replace(/\.(ts|js)$/, '');
  },
  async getMigration(file: string) {
    return import(pathToFileURL(path.join(dir, file)).href);
  },
};

const command = process.argv[2] ?? 'latest';
if (command === 'rollback') {
  const [batch, files] = await db.migrate.rollback({ migrationSource });
  console.log(files.length ? `Rolled back batch ${batch}: ${files.join(', ')}` : 'Nothing to roll back');
} else {
  const [batch, files] = await db.migrate.latest({ migrationSource });
  console.log(files.length ? `Batch ${batch}: ${files.join(', ')}` : 'Already up to date');
}
await db.destroy();
