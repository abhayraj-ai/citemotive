import { DatabaseSync } from "node:sqlite";
import { isAbsolute } from "node:path";

export class AdmissionError extends Error {
  constructor(code) { super("Audit execution admission was refused."); this.name = "AdmissionError"; this.code = code; }
}

// Local-prototype storage only. Not a distributed/hosted database decision.
export function openLocalAdmissionStore({ environment, path, dailyLimit = 100, concurrencyLimit = 2 }) {
  if (environment !== "isolated-local" || !isAbsolute(path) || !Number.isInteger(dailyLimit) ||
      dailyLimit < 1 || dailyLimit > 100 || !Number.isInteger(concurrencyLimit) ||
      concurrencyLimit < 1 || concurrencyLimit > 2) throw new AdmissionError("ADMISSION_UNAVAILABLE");
  const db = new DatabaseSync(path, { timeout: 50, allowExtension: false });
  try {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
    if (tables.length && (tables.length !== 3 || tables.some(table => !["audit_execution_meta", "audit_execution_attempts", "audit_execution_days"].includes(table.name)))) throw new AdmissionError("ADMISSION_UNAVAILABLE");
    if (tables.length) {
      const existing = db.prepare("SELECT * FROM audit_execution_meta WHERE singleton=1").get();
      if (existing?.version !== 1 || existing.daily_limit !== dailyLimit || existing.concurrency_limit !== concurrencyLimit) throw new AdmissionError("ADMISSION_UNAVAILABLE");
    }
    db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; BEGIN IMMEDIATE;");
    db.exec(`CREATE TABLE IF NOT EXISTS audit_execution_meta (
      singleton INTEGER PRIMARY KEY CHECK(singleton=1), version INTEGER NOT NULL CHECK(version=1),
      daily_limit INTEGER NOT NULL, concurrency_limit INTEGER NOT NULL, last_seen_ms INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS audit_execution_attempts (
      nonce_hash TEXT PRIMARY KEY, request_hash TEXT NOT NULL UNIQUE,
      admitted_at INTEGER NOT NULL, retain_until INTEGER NOT NULL,
      state TEXT NOT NULL CHECK(state IN ('active','finished'))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS audit_execution_days (day INTEGER PRIMARY KEY, used INTEGER NOT NULL) STRICT;`);
    db.prepare("INSERT OR IGNORE INTO audit_execution_meta VALUES(1,1,?,?,0)").run(dailyLimit, concurrencyLimit);
    const meta = db.prepare("SELECT * FROM audit_execution_meta WHERE singleton=1").get();
    if (meta.version !== 1 || meta.daily_limit !== dailyLimit || meta.concurrency_limit !== concurrencyLimit) throw new AdmissionError("ADMISSION_UNAVAILABLE");
    db.exec("COMMIT");
  } catch (error) {
    try { db.exec("ROLLBACK"); } catch {}
    db.close();
    throw new AdmissionError("ADMISSION_UNAVAILABLE");
  }
  return Object.freeze({
    admit({ nonceHash, requestHash, now }) {
      if (!/^[a-f0-9]{64}$/.test(nonceHash) || !/^[a-f0-9]{64}$/.test(requestHash) ||
          !Number.isSafeInteger(now) || now < 1) throw new AdmissionError("ADMISSION_UNAVAILABLE");
      try {
        db.exec("BEGIN IMMEDIATE");
        const meta = db.prepare("SELECT * FROM audit_execution_meta WHERE singleton=1").get();
        if (now < meta.last_seen_ms) throw new AdmissionError("ADMISSION_UNAVAILABLE");
        db.prepare("DELETE FROM audit_execution_attempts WHERE state='finished' AND retain_until<=?").run(now);
        if (db.prepare("SELECT 1 FROM audit_execution_attempts WHERE nonce_hash=? OR request_hash=?").get(nonceHash, requestHash)) throw new AdmissionError("EXECUTION_REPLAYED");
        if (db.prepare("SELECT count(*) AS n FROM audit_execution_attempts WHERE state='active'").get().n >= meta.concurrency_limit) throw new AdmissionError("EXECUTION_BUSY");
        const day = Math.floor(now / 86400000);
        if ((db.prepare("SELECT used FROM audit_execution_days WHERE day=?").get(day)?.used ?? 0) >= meta.daily_limit) throw new AdmissionError("EXECUTION_QUOTA");
        db.prepare("INSERT INTO audit_execution_attempts VALUES(?,?,?,?,'active')").run(nonceHash, requestHash, now, now + 86400000);
        db.prepare("INSERT INTO audit_execution_days VALUES(?,1) ON CONFLICT(day) DO UPDATE SET used=used+1").run(day);
        db.prepare("UPDATE audit_execution_meta SET last_seen_ms=? WHERE singleton=1").run(now);
        db.prepare("DELETE FROM audit_execution_days WHERE day<?").run(day - 1);
        db.exec("COMMIT");
      } catch (error) {
        try { db.exec("ROLLBACK"); } catch {}
        if (error instanceof AdmissionError) throw error;
        throw new AdmissionError("ADMISSION_UNAVAILABLE");
      }
    },
    finish(nonceHash) {
      try {
        const result = db.prepare("UPDATE audit_execution_attempts SET state='finished' WHERE nonce_hash=? AND state='active'").run(nonceHash);
        if (result.changes !== 1) throw new Error("Missing owned execution");
      } catch { throw new AdmissionError("ADMISSION_UNAVAILABLE"); }
    },
    close() { db.close(); },
  });
}
