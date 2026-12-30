import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { config } from './config.js';

mkdirSync(config.dataDir, { recursive: true, mode: 0o700 });
export const db = new DatabaseSync(join(config.dataDir, 'office.db'));
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS activity (id INTEGER PRIMARY KEY, at TEXT NOT NULL, who TEXT NOT NULL, text TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS approvals (
  id INTEGER PRIMARY KEY, at TEXT NOT NULL, who TEXT NOT NULL, type TEXT NOT NULL, payload TEXT NOT NULL,
  summary TEXT NOT NULL, speech TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', result TEXT, decided_at TEXT);
CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY, day TEXT NOT NULL, category TEXT NOT NULL, amount REAL NOT NULL, note TEXT NOT NULL DEFAULT '', voided INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, owner TEXT NOT NULL, due TEXT, done INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS routines (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, at TEXT NOT NULL, days TEXT NOT NULL DEFAULT '', day TEXT NOT NULL DEFAULT '', owner TEXT NOT NULL,
  brief TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'kaam', last TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS memory (id INTEGER PRIMARY KEY, at TEXT NOT NULL, text TEXT NOT NULL);
`);

// Purane database ko naye roop mein lana
const cols = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
if (!cols('tasks').includes('status')) db.exec("ALTER TABLE tasks ADD COLUMN status TEXT NOT NULL DEFAULT 'open'; ALTER TABLE tasks ADD COLUMN brief TEXT; ALTER TABLE tasks ADD COLUMN result TEXT; ALTER TABLE tasks ADD COLUMN giver TEXT; ALTER TABLE tasks ADD COLUMN approval INTEGER; ALTER TABLE tasks ADD COLUMN told INTEGER NOT NULL DEFAULT 1; UPDATE tasks SET status = 'done' WHERE done = 1;");
db.exec('CREATE TABLE IF NOT EXISTS meetings (id INTEGER PRIMARY KEY, at TEXT NOT NULL, title TEXT NOT NULL, minutes TEXT NOT NULL)');
for (const [a, b] of [['arjun', 'prerna'], ['priya', 'wasim'], ['rajesh', 'varun'], ['neha', 'pratham'], ['kabir', 'saloni']])
  for (const [t, c] of [['activity', 'who'], ['approvals', 'who'], ['tasks', 'owner']]) db.prepare(`UPDATE ${t} SET ${c} = ? WHERE lower(${c}) = ?`).run(b, a);

const now = () => new Date().toISOString();
const cache = new Map();
const q = (sql) => cache.get(sql) ?? (cache.set(sql, db.prepare(sql)), cache.get(sql));
export const all = (sql, ...a) => q(sql).all(...a);
export const get = (sql, ...a) => q(sql).get(...a);
export const run = (sql, ...a) => q(sql).run(...a);

export function kvGet(k) {
  const r = get('SELECT v, at FROM kv WHERE k = ?', k);
  return r ? { value: JSON.parse(r.v), at: r.at } : null;
}
export function kvSet(k, value, at = now()) {
  run('INSERT INTO kv VALUES (?,?,?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, at = excluded.at', k, JSON.stringify(value), at);
}
export function prune() {
  run('DELETE FROM activity WHERE id < (SELECT MAX(id) - 2000 FROM activity)');
  run('DELETE FROM sessions WHERE expires < ?', Date.now());
}
