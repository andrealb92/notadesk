import type { DatabaseSync } from 'node:sqlite'

interface Migration {
  version: number
  up: (db: DatabaseSync) => void
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS app_meta (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          vault_mode TEXT NOT NULL DEFAULT 'system' CHECK (vault_mode IN ('system', 'passphrase')),
          salt TEXT,
          verifier TEXT,
          wrapped_key TEXT,
          auto_lock_minutes INTEGER NOT NULL DEFAULT 30,
          theme TEXT NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark')),
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS emitters (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          document TEXT NOT NULL,
          city_code TEXT NOT NULL,
          municipal_registration TEXT,
          service_item TEXT NOT NULL,
          municipal_tax_code TEXT,
          iss_rate REAL,
          simples_option TEXT NOT NULL DEFAULT '3' CHECK (simples_option IN ('1', '2', '3')),
          simples_regime TEXT CHECK (simples_regime IS NULL OR simples_regime IN ('1', '2', '3')),
          dps_serie TEXT NOT NULL DEFAULT '2',
          next_dps_number INTEGER NOT NULL DEFAULT 1,
          environment TEXT NOT NULL DEFAULT 'homologation' CHECK (environment IN ('homologation', 'production')),
          cert_ciphertext TEXT,
          cert_subject TEXT,
          cert_valid_until TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS takers (
          id TEXT PRIMARY KEY,
          emitter_id TEXT NOT NULL REFERENCES emitters(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          document TEXT NOT NULL,
          email TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          UNIQUE(emitter_id, document)
        );

        CREATE TABLE IF NOT EXISTS service_templates (
          id TEXT PRIMARY KEY,
          emitter_id TEXT NOT NULL REFERENCES emitters(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          service_item TEXT NOT NULL,
          municipal_tax_code TEXT,
          description TEXT NOT NULL,
          default_amount_cents INTEGER,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS fiscal_notes (
          id TEXT PRIMARY KEY,
          emitter_id TEXT NOT NULL REFERENCES emitters(id) ON DELETE CASCADE,
          environment TEXT NOT NULL CHECK (environment IN ('homologation', 'production')),
          status TEXT NOT NULL CHECK (status IN ('processing', 'issued', 'rejected', 'canceled')),
          dps_id TEXT NOT NULL UNIQUE,
          dps_serie TEXT NOT NULL,
          dps_number INTEGER NOT NULL,
          nfse_number TEXT,
          access_key TEXT,
          amount_cents INTEGER NOT NULL,
          description TEXT NOT NULL,
          service_item TEXT NOT NULL,
          municipal_tax_code TEXT,
          taker_name TEXT NOT NULL,
          taker_document TEXT NOT NULL,
          taker_email TEXT,
          dps_xml TEXT,
          nfse_xml TEXT,
          cancel_event_xml TEXT,
          cancel_reason TEXT,
          danfse_pdf BLOB,
          error_message TEXT,
          issued_at TEXT,
          canceled_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_fiscal_notes_emitter_created
          ON fiscal_notes(emitter_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_fiscal_notes_status
          ON fiscal_notes(emitter_id, status);
        CREATE INDEX IF NOT EXISTS idx_takers_emitter
          ON takers(emitter_id, name);
        CREATE INDEX IF NOT EXISTS idx_service_templates_emitter
          ON service_templates(emitter_id, title);
      `)
    }
  },
  {
    version: 2,
    up: (db) => {
      // 1. Separate DPS sequential counters per environment (homologation vs production)
      db.exec(`
        ALTER TABLE emitters ADD COLUMN next_dps_number_homolog INTEGER NOT NULL DEFAULT 1;
        ALTER TABLE emitters ADD COLUMN next_dps_number_prod INTEGER NOT NULL DEFAULT 1;

        UPDATE emitters
        SET next_dps_number_homolog = CASE WHEN environment = 'homologation' THEN next_dps_number ELSE 1 END,
            next_dps_number_prod = CASE WHEN environment = 'production' THEN next_dps_number ELSE 1 END;
      `)

      // 2. Replace global UNIQUE(dps_id) with UNIQUE(environment, dps_id) so homologation and production don't collide
      db.exec(`
        CREATE TABLE fiscal_notes_v2 (
          id TEXT PRIMARY KEY,
          emitter_id TEXT NOT NULL REFERENCES emitters(id) ON DELETE CASCADE,
          environment TEXT NOT NULL CHECK (environment IN ('homologation', 'production')),
          status TEXT NOT NULL CHECK (status IN ('processing', 'issued', 'rejected', 'canceled')),
          dps_id TEXT NOT NULL,
          dps_serie TEXT NOT NULL,
          dps_number INTEGER NOT NULL,
          nfse_number TEXT,
          access_key TEXT,
          amount_cents INTEGER NOT NULL,
          description TEXT NOT NULL,
          service_item TEXT NOT NULL,
          municipal_tax_code TEXT,
          taker_name TEXT NOT NULL,
          taker_document TEXT NOT NULL,
          taker_email TEXT,
          dps_xml TEXT,
          nfse_xml TEXT,
          cancel_event_xml TEXT,
          cancel_reason TEXT,
          danfse_pdf BLOB,
          error_message TEXT,
          issued_at TEXT,
          canceled_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          UNIQUE(environment, dps_id)
        );

        INSERT INTO fiscal_notes_v2 (
          id, emitter_id, environment, status, dps_id, dps_serie, dps_number,
          nfse_number, access_key, amount_cents, description, service_item, municipal_tax_code,
          taker_name, taker_document, taker_email, dps_xml, nfse_xml, cancel_event_xml,
          cancel_reason, danfse_pdf, error_message, issued_at, canceled_at, created_at, updated_at
        )
        SELECT
          id, emitter_id, environment, status, dps_id, dps_serie, dps_number,
          nfse_number, access_key, amount_cents, description, service_item, municipal_tax_code,
          taker_name, taker_document, taker_email, dps_xml, nfse_xml, cancel_event_xml,
          cancel_reason, danfse_pdf, error_message, issued_at, canceled_at, created_at, updated_at
        FROM fiscal_notes;

        DROP TABLE fiscal_notes;
        ALTER TABLE fiscal_notes_v2 RENAME TO fiscal_notes;

        CREATE INDEX IF NOT EXISTS idx_fiscal_notes_emitter_created
          ON fiscal_notes(emitter_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_fiscal_notes_status
          ON fiscal_notes(emitter_id, status);
      `)
    }
  }
]

export function runMigrations(db: DatabaseSync): void {
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number }
  const currentVersion = row?.user_version ?? 0

  for (const migration of MIGRATIONS) {
    if (migration.version > currentVersion) {
      db.exec('BEGIN IMMEDIATE')
      try {
        migration.up(db)
        db.exec(`PRAGMA user_version = ${migration.version}`)
        db.exec('COMMIT')
      } catch (err) {
        db.exec('ROLLBACK')
        throw err
      }
    }
  }
}
