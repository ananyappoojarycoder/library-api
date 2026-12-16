'use strict';

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

/** SQL expression producing an ISO-8601 UTC timestamp, e.g. 2026-12-15T12:30:45.123Z */
const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS authors (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  bio        TEXT,
  birth_year INTEGER,
  created_at TEXT    NOT NULL DEFAULT (${NOW}),
  updated_at TEXT    NOT NULL DEFAULT (${NOW})
);

CREATE TABLE IF NOT EXISTS books (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  title          TEXT    NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  isbn           TEXT    UNIQUE,
  published_year INTEGER,
  genre          TEXT,
  price          REAL    CHECK (price IS NULL OR price >= 0),
  author_id      INTEGER NOT NULL REFERENCES authors(id) ON DELETE RESTRICT,
  created_at     TEXT    NOT NULL DEFAULT (${NOW}),
  updated_at     TEXT    NOT NULL DEFAULT (${NOW})
);

CREATE INDEX IF NOT EXISTS idx_books_author ON books(author_id);
CREATE INDEX IF NOT EXISTS idx_books_genre  ON books(genre COLLATE NOCASE);
`;

/**
 * Open (and if needed create) the SQLite database.
 * Pass ":memory:" for an isolated throw-away database (used by the tests).
 */
function createDb(file = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'library.db')) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON'); // SQLite leaves FK enforcement off unless asked
  db.exec(SCHEMA);
  return db;
}

module.exports = { createDb, NOW };
