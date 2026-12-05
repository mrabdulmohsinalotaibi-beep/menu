CREATE TABLE IF NOT EXISTS otp (email TEXT PRIMARY KEY, digest TEXT NOT NULL, expires INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, sent INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS rate (k TEXT PRIMARY KEY, n INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, email TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS shops (id TEXT PRIMARY KEY, owner TEXT UNIQUE NOT NULL, slug TEXT UNIQUE NOT NULL, draft TEXT NOT NULL, live TEXT, suspended INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, shop_id TEXT NOT NULL, suspended INTEGER NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS platform_staff (email TEXT PRIMARY KEY, role TEXT NOT NULL CHECK(role IN ('operator','reader')), added_by TEXT NOT NULL, updated INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS platform_events (id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT NOT NULL, operation TEXT NOT NULL, target TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS verified_accounts (email TEXT PRIMARY KEY, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS platform_events_by_time ON platform_events(at);
CREATE TABLE IF NOT EXISTS platform_full (email TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS recycle_bin (
 id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('store','account','product','staff')), subject TEXT NOT NULL, owner_email TEXT NOT NULL,
 shop_id TEXT, label TEXT NOT NULL, data TEXT, actor TEXT NOT NULL, at INTEGER NOT NULL, UNIQUE(kind,subject)
);
CREATE INDEX IF NOT EXISTS recycle_by_owner ON recycle_bin(owner_email,id);
CREATE INDEX IF NOT EXISTS recycle_by_shop ON recycle_bin(shop_id,kind);

CREATE TABLE IF NOT EXISTS managed_imports (slug TEXT PRIMARY KEY, shop_id TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS saddah_intake_lock (slot INTEGER PRIMARY KEY CHECK(slot=1), job TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS pickup_replies (token_hash TEXT PRIMARY KEY, shop_id TEXT NOT NULL, ref TEXT NOT NULL, snapshot TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','confirmed','cancelled')), replied INTEGER);
CREATE INDEX IF NOT EXISTS pickup_replies_for_shop ON pickup_replies(shop_id,created);
CREATE INDEX IF NOT EXISTS pickup_replies_expiry ON pickup_replies(created);
