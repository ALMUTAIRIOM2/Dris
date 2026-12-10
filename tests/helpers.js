import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync } from 'node:fs';
import { splitStatements } from '../scripts/sql-statements.js';

export async function testDatabase() {
  const db = new PGlite({ extensions: { btree_gist, pgcrypto } });
  const migrate = async () => {
    for (const file of ['schema.sql', 'leaves.sql']) {
      const statements = splitStatements(readFileSync(new URL(`../db/${file}`, import.meta.url), 'utf8'));
      for (const statement of statements) await db.exec(statement);
    }
  };
  await migrate();
  const sql = async (strings, ...values) => {
    const query = strings.reduce((text, part, index) => text + part + (index < values.length ? `$${index + 1}` : ''), '');
    return (await db.query(query, values)).rows;
  };
  return { db, sql, migrate };
}
export async function invoke(handler, user, method = 'GET', body, url = '/api/leaves') {
  const result = { headers: {}, status: 0, body: null };
  const res = {
    setHeader(key, value) { result.headers[key] = value; return this; },
    status(code) { result.status = code; return this; },
    end(text) { result.body = JSON.parse(text); },
  };
  await handler({ method, body, url, headers: {} }, res, user);
  return result;
}
