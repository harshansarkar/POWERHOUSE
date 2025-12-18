// Simple sqlite helper using better-sqlite3
const Database = require('better-sqlite3')
const path = require('path')
const dbFile = path.join(__dirname, 'data.db')
const db = new Database(dbFile)

// init tables and migrations
db.pragma('journal_mode = WAL')

// users table with plan info
db.prepare(`CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE,
  password TEXT,
  plan TEXT DEFAULT 'free',
  plan_expires INTEGER
)`).run()

// tournaments table with owner and created_at
db.prepare(`CREATE TABLE IF NOT EXISTS tournaments (
  id TEXT PRIMARY KEY,
  name TEXT,
  type TEXT,
  payload TEXT,
  owner_id INTEGER,
  created_at INTEGER
)`).run()

// If old tables exist without new columns, try to add missing columns (safe no-op with try/catch)
try{ db.prepare("ALTER TABLE users ADD COLUMN plan TEXT DEFAULT 'free'").run() }catch(e){}
try{ db.prepare('ALTER TABLE users ADD COLUMN plan_expires INTEGER').run() }catch(e){}
try{ db.prepare('ALTER TABLE tournaments ADD COLUMN owner_id INTEGER').run() }catch(e){}
try{ db.prepare('ALTER TABLE tournaments ADD COLUMN created_at INTEGER').run() }catch(e){}

module.exports = db