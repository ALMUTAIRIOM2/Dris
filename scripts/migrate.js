// Applies schema additions atomically. Does not seed users or reset existing data.
import { neon } from '@neondatabase/serverless';
import { readFileSync } from 'node:fs';
import { splitStatements } from './sql-statements.js';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Provide it through your deployment environment.');
  process.exit(1);
}
const sql = neon(process.env.DATABASE_URL);
const statements = ['schema.sql', 'leaves.sql'].flatMap(file =>
  splitStatements(readFileSync(new URL(`../db/${file}`, import.meta.url), 'utf8')));
try {
  await sql.transaction(statements.map(statement => sql(statement, [])));
  console.log(`Migration complete: ${statements.length} statements. No sample data added.`);
} catch (error) {
  console.error('Migration failed; transaction rolled back.', error.message);
  process.exit(1);
}
