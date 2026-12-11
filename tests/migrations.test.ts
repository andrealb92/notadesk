import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, it } from 'vitest'
import { LocalDatabase } from '../src/main/db/client'
import { MIGRATIONS } from '../src/main/db/migrations'

const tempDirs: string[] = []

function createTempDbPath(): string {
  const dir = mkdtempSync(join(tmpdir(), 'notadesk-migrations-'))
  tempDirs.push(dir)
  return join(dir, 'notadesk.db')
}

function seedVersion1Database(filePath: string): void {
  const db = new DatabaseSync(filePath)
  try {
    db.exec('PRAGMA journal_mode = WAL;')
    db.exec('PRAGMA foreign_keys = ON;')
    db.exec('BEGIN IMMEDIATE')
    MIGRATIONS.find((m) => m.version === 1)!.up(db)
    db.exec('PRAGMA user_version = 1')
    db.exec('COMMIT')

    const now = '2026-01-10T12:00:00.000Z'
    // Legacy rows: single counter + notes sharing the same dps_id across environments
    db.prepare(
      `INSERT INTO emitters (
        id, name, document, city_code, service_item, simples_option,
        dps_serie, next_dps_number, environment, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, '3', '2', ?, ?, ?, ?)`
    ).run('emit-prod', 'Produtora LTDA', '11222333000181', '3550308', '010701', 7, 'production', now, now)
    db.prepare(
      `INSERT INTO emitters (
        id, name, document, city_code, service_item, simples_option,
        dps_serie, next_dps_number, environment, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, '3', '2', ?, ?, ?, ?)`
    ).run('emit-homolog', 'Homologação ME', '11444777000161', '3550308', '010701', 3, 'homologation', now, now)

    const insertNote = db.prepare(
      `INSERT INTO fiscal_notes (
        id, emitter_id, environment, status, dps_id, dps_serie, dps_number,
        nfse_number, access_key, amount_cents, description, service_item,
        taker_name, taker_document, nfse_xml, created_at, updated_at
      ) VALUES (?, 'emit-prod', ?, 'issued', ?, '2', 7,
        '1001', 'KEY1', 150000, 'Consultoria', '010701', 'Cliente A', '52998224725', '<NFSe/>', ?, ?)`
    )
    insertNote.run('note-prod', 'production', 'DPS355030821122233300018100002000000000000007', now, now)
    // v1 enforced a global UNIQUE(dps_id), so the legacy row uses a distinct id
    insertNote.run('note-homolog', 'homologation', 'DPS355030821122233300018100002000000000000099', now, now)
  } finally {
    db.close()
  }
}

describe('migrations', () => {
  afterEach(() => {
    while (tempDirs.length > 0) {
      rmSync(tempDirs.pop()!, { recursive: true, force: true })
    }
  })

  it('runs every migration on a fresh database and ends at the latest version', () => {
    const filePath = createTempDbPath()
    const localDb = new LocalDatabase(filePath)
    try {
      const row = localDb.db.prepare('PRAGMA user_version').get() as { user_version: number }
      expect(row.user_version).toBe(Math.max(...MIGRATIONS.map((m) => m.version)))

      const columns = localDb.db.prepare('PRAGMA table_info(emitters)').all() as Array<{ name: string }>
      const names = columns.map((c) => c.name)
      expect(names).toContain('next_dps_number_homolog')
      expect(names).toContain('next_dps_number_prod')
    } finally {
      localDb.close()
    }
  })

  it('upgrades a v1 database preserving emitters and notes, splitting counters per environment', () => {
    const filePath = createTempDbPath()
    seedVersion1Database(filePath)

    const localDb = new LocalDatabase(filePath)
    try {
      const version = localDb.db.prepare('PRAGMA user_version').get() as { user_version: number }
      expect(version.user_version).toBe(2)

      const emitters = localDb.db
        .prepare(
          'SELECT id, next_dps_number, next_dps_number_homolog, next_dps_number_prod FROM emitters ORDER BY id ASC'
        )
        .all() as Array<{
        id: string
        next_dps_number: number
        next_dps_number_homolog: number
        next_dps_number_prod: number
      }>

      expect(emitters).toEqual([
        { id: 'emit-homolog', next_dps_number: 3, next_dps_number_homolog: 3, next_dps_number_prod: 1 },
        { id: 'emit-prod', next_dps_number: 7, next_dps_number_homolog: 1, next_dps_number_prod: 7 }
      ])

      const notes = localDb.db
        .prepare('SELECT id, environment, nfse_xml FROM fiscal_notes ORDER BY id ASC')
        .all() as Array<{ id: string; environment: string; nfse_xml: string | null }>
      expect(notes).toEqual([
        { id: 'note-homolog', environment: 'homologation', nfse_xml: '<NFSe/>' },
        { id: 'note-prod', environment: 'production', nfse_xml: '<NFSe/>' }
      ])
    } finally {
      localDb.close()
    }
  })

  it('enforces unique dps_id per environment (not globally) after the upgrade', () => {
    const filePath = createTempDbPath()
    const localDb = new LocalDatabase(filePath)
    const now = new Date().toISOString()
    try {
      localDb.db
        .prepare(
          `INSERT INTO emitters (
            id, name, document, city_code, service_item, simples_option,
            dps_serie, next_dps_number, next_dps_number_homolog, next_dps_number_prod,
            environment, created_at, updated_at
          ) VALUES ('emit-1', 'Empresa', '11222333000181', '3550308', '010701', '3', '2', 1, 1, 1, 'homologation', ?, ?)`
        )
        .run(now, now)

      const insertNote = (id: string, environment: string): void => {
        localDb.db
          .prepare(
            `INSERT INTO fiscal_notes (
              id, emitter_id, environment, status, dps_id, dps_serie, dps_number,
              amount_cents, description, service_item, taker_name, taker_document, created_at, updated_at
            ) VALUES (?, 'emit-1', ?, 'issued', 'DPS-SAME', '2', 1, 10000, 'Serviço', '010701', 'Cliente', '52998224725', ?, ?)`
          )
          .run(id, environment, now, now)
      }

      insertNote('note-a', 'homologation')
      insertNote('note-b', 'production')
      expect(() => insertNote('note-c', 'production')).toThrow()
    } finally {
      localDb.close()
    }
  })
})
