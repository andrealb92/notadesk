import { chmodSync, existsSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { runMigrations } from './migrations'

export class LocalDatabase {
  public readonly db: DatabaseSync
  public readonly filePath: string

  constructor(filePath: string) {
    this.filePath = filePath
    if (filePath !== ':memory:') {
      const dir = dirname(filePath)
      if (!existsSync(dir)) {
        mkdirSync(dir, { recursive: true, mode: 0o700 })
      }
    }

    this.db = new DatabaseSync(filePath)
    this.db.exec('PRAGMA journal_mode = WAL;')
    this.db.exec('PRAGMA foreign_keys = ON;')
    this.db.exec('PRAGMA busy_timeout = 5000;')

    runMigrations(this.db)
    this.enforcePermissions()
  }

  public enforcePermissions(): void {
    if (this.filePath === ':memory:' || process.platform === 'win32') return
    for (const target of [this.filePath, `${this.filePath}-wal`, `${this.filePath}-shm`]) {
      if (!existsSync(target)) continue
      try {
        chmodSync(target, 0o600)
      } catch {
        // Ignore permission errors on exotic filesystems
      }
    }
  }

  public checkpoint(): void {
    try {
      this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);')
      this.enforcePermissions()
    } catch {
      // Ignore if in-memory
    }
  }

  public close(): void {
    this.checkpoint()
    this.db.close()
  }
}
