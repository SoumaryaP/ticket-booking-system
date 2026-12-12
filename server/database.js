import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export function openDatabase(path) {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin'))
    );
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
      venue TEXT NOT NULL, category TEXT NOT NULL, date_time TEXT NOT NULL,
      price_cents INTEGER NOT NULL CHECK(price_cents >= 0),
      seats_available INTEGER NOT NULL CHECK(seats_available >= 0)
    );
    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
      event_id TEXT NOT NULL REFERENCES events(id), tickets INTEGER NOT NULL CHECK(tickets > 0),
      total_cents INTEGER NOT NULL, booked_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'confirmed' CHECK(status IN ('confirmed','cancelled'))
    );
    CREATE INDEX IF NOT EXISTS bookings_user ON bookings(user_id);
    CREATE INDEX IF NOT EXISTS events_date ON events(date_time);
  `);
  return db;
}

// BEGIN IMMEDIATE serializes inventory changes across processes, not only requests.
export function transaction(db, operation) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = operation();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
