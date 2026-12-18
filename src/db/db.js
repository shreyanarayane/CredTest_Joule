/**
 * src/db/db.js
 * Purpose: Singleton better-sqlite3 connection.
 * All modules import this instance — there is exactly one open file handle to the SQLite DB.
 * On first import, all DDL files in src/db/schema/ are executed to create tables
 * (IF NOT EXISTS, so it is safe to run on every startup).
 */

'use strict';

const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

// DB_PATH must be set in .env (e.g. DB_PATH=./data/creditrewardiq.db)
const dbPath = process.env.DB_PATH;
if (!dbPath) {
  throw new Error('[db] DB_PATH environment variable is required but not set.');
}

// Ensure the directory for the DB file exists
const dbDir = path.dirname(path.resolve(dbPath));
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

// Open (or create) the SQLite database file
const db = new Database(path.resolve(dbPath));

// Enable WAL mode for better concurrent read performance
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Run every .sql file in src/db/schema/ to initialise tables
const schemaDir = path.join(__dirname, 'schema');
const sqlFiles = fs.readdirSync(schemaDir).filter(f => f.endsWith('.sql')).sort();

for (const file of sqlFiles) {
  const sql = fs.readFileSync(path.join(schemaDir, file), 'utf8');
  db.exec(sql);
}

console.log(`[db] Connected to SQLite at ${path.resolve(dbPath)} (${sqlFiles.length} schema files applied)`);

module.exports = db;
