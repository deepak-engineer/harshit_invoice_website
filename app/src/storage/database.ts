import * as SQLite from 'expo-sqlite';

export type OutboxKind = 'CHECK_IN' | 'CHECK_OUT' | 'LOCATION_BATCH' | 'EXPENSE_CREATE';
export type OutboxStatus = 'PENDING' | 'FAILED_PERMANENT' | 'SYNCED';

export interface OutboxRecord {
  id: number;
  kind: OutboxKind;
  client_uuid: string;
  captured_at: string;
  payload_json: string;
  attempts: number;
  next_retry_at: number;
  status: OutboxStatus;
  last_error: string | null;
  created_at: number;
}

export interface TrackingStateRow {
  active_attendance_id: number | null;
  started_at_ms: number;
  last_ping_lat: number | null;
  last_ping_lng: number | null;
  last_ping_at_ms: number;
  last_batch_flush_ms: number;
}

export interface LocationBufferRow {
  id: number;
  attendance_id: number;
  lat: number;
  lng: number;
  accuracy_m: number;
  speed: number | null;
  is_mock: number;
  captured_at: string;
  client_uuid: string;
}

let dbInstance: SQLite.SQLiteDatabase | null = null;

export function getDb(): SQLite.SQLiteDatabase {
  if (dbInstance) {
    return dbInstance;
  }
  const db = SQLite.openDatabaseSync('crons_workforce.db');
  db.execSync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS outbox (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL,
      client_uuid TEXT NOT NULL UNIQUE,
      captured_at TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      next_retry_at INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'PENDING',
      last_error TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_outbox_pending ON outbox (status, next_retry_at, id);

    CREATE TABLE IF NOT EXISTS kv_cache (
      cache_key TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tracking_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      active_attendance_id INTEGER,
      started_at_ms INTEGER NOT NULL DEFAULT 0,
      last_ping_lat REAL,
      last_ping_lng REAL,
      last_ping_at_ms INTEGER NOT NULL DEFAULT 0,
      last_batch_flush_ms INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS location_buffer (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      attendance_id INTEGER NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      accuracy_m REAL NOT NULL,
      speed REAL,
      is_mock INTEGER NOT NULL DEFAULT 0,
      captured_at TEXT NOT NULL,
      client_uuid TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS consent_flags (
      flag_key TEXT PRIMARY KEY,
      granted INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
  `);
  dbInstance = db;
  return db;
}

export function enqueueOutboxItem(
  kind: OutboxKind,
  clientUuid: string,
  capturedAt: string,
  payload: unknown
): number {
  const db = getDb();
  const res = db.runSync(
    `INSERT OR IGNORE INTO outbox (kind, client_uuid, captured_at, payload_json, attempts, next_retry_at, status, created_at)
     VALUES (?, ?, ?, ?, 0, 0, 'PENDING', ?)`,
    [kind, clientUuid, capturedAt, JSON.stringify(payload), Date.now()]
  );
  return res.lastInsertRowId;
}

export function listDueOutboxItems(nowMs = Date.now()): OutboxRecord[] {
  const db = getDb();
  return db.getAllSync<OutboxRecord>(
    `SELECT * FROM outbox WHERE status = 'PENDING' AND next_retry_at <= ? ORDER BY id ASC LIMIT 25`,
    [nowMs]
  );
}

export function listAllOutboxItems(): OutboxRecord[] {
  const db = getDb();
  return db.getAllSync<OutboxRecord>(
    `SELECT * FROM outbox WHERE status != 'SYNCED' ORDER BY id DESC LIMIT 50`
  );
}

export function countPendingOutboxItems(): number {
  const db = getDb();
  const row = db.getFirstSync<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM outbox WHERE status = 'PENDING'`
  );
  return row?.cnt ?? 0;
}

export function markOutboxSynced(id: number): void {
  const db = getDb();
  db.runSync(`DELETE FROM outbox WHERE id = ?`, [id]);
}

export function markOutboxRetry(
  id: number,
  nextAttempts: number,
  nextRetryAtMs: number,
  lastError: string
): void {
  const db = getDb();
  db.runSync(
    `UPDATE outbox SET attempts = ?, next_retry_at = ?, last_error = ? WHERE id = ?`,
    [nextAttempts, nextRetryAtMs, lastError.slice(0, 500), id]
  );
}

export function markOutboxPermanentFailure(id: number, lastError: string): void {
  const db = getDb();
  db.runSync(
    `UPDATE outbox SET status = 'FAILED_PERMANENT', last_error = ? WHERE id = ?`,
    [lastError.slice(0, 500), id]
  );
}

export function writeCache<T>(key: string, data: T): void {
  const db = getDb();
  db.runSync(
    `INSERT INTO kv_cache (cache_key, payload_json, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(cache_key) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`,
    [key, JSON.stringify(data), new Date().toISOString()]
  );
}

export function readCache<T>(key: string): { data: T; updatedAt: string } | null {
  const db = getDb();
  const row = db.getFirstSync<{ payload_json: string; updated_at: string }>(
    `SELECT payload_json, updated_at FROM kv_cache WHERE cache_key = ?`,
    [key]
  );
  if (!row) return null;
  try {
    return {
      data: JSON.parse(row.payload_json) as T,
      updatedAt: row.updated_at,
    };
  } catch {
    return null;
  }
}

export function getTrackingState(): TrackingStateRow | null {
  const db = getDb();
  return db.getFirstSync<TrackingStateRow>(`SELECT * FROM tracking_state WHERE id = 1`);
}

export function setTrackingState(state: TrackingStateRow): void {
  const db = getDb();
  db.runSync(
    `INSERT INTO tracking_state (id, active_attendance_id, started_at_ms, last_ping_lat, last_ping_lng, last_ping_at_ms, last_batch_flush_ms)
     VALUES (1, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       active_attendance_id = excluded.active_attendance_id,
       started_at_ms = excluded.started_at_ms,
       last_ping_lat = excluded.last_ping_lat,
       last_ping_lng = excluded.last_ping_lng,
       last_ping_at_ms = excluded.last_ping_at_ms,
       last_batch_flush_ms = excluded.last_batch_flush_ms`,
    [
      state.active_attendance_id,
      state.started_at_ms,
      state.last_ping_lat,
      state.last_ping_lng,
      state.last_ping_at_ms,
      state.last_batch_flush_ms,
    ]
  );
}

export function clearTrackingState(): void {
  const db = getDb();
  db.runSync(`DELETE FROM tracking_state WHERE id = 1`);
  db.runSync(`DELETE FROM location_buffer`);
}

export function hasLocationConsent(): boolean {
  const db = getDb();
  const row = db.getFirstSync<{ granted: number }>(
    `SELECT granted FROM consent_flags WHERE flag_key = 'foreground_location'`
  );
  return row?.granted === 1;
}

export function setLocationConsent(granted: boolean): void {
  const db = getDb();
  db.runSync(
    `INSERT INTO consent_flags (flag_key, granted, updated_at)
     VALUES ('foreground_location', ?, ?)
     ON CONFLICT(flag_key) DO UPDATE SET granted = excluded.granted, updated_at = excluded.updated_at`,
    [granted ? 1 : 0, new Date().toISOString()]
  );
}

export function clearAllUserLocalData(): void {
  const db = getDb();
  db.withTransactionSync(() => {
    db.runSync(`DELETE FROM outbox`);
    db.runSync(`DELETE FROM kv_cache`);
    db.runSync(`DELETE FROM tracking_state`);
    db.runSync(`DELETE FROM location_buffer`);
  });
}
