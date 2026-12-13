import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { AppTheme, VaultMode, VaultStatus } from '@shared/types'

export interface SafeStorageAdapter {
  isEncryptionAvailable: () => boolean
  encryptString: (plainText: string) => Buffer
  decryptString: (encrypted: Buffer) => string
}

export interface CertificateSecret {
  pfxBase64: string
  password: string
}

interface AppMetaRow {
  id: number
  vault_mode: VaultMode
  salt: string | null
  verifier: string | null
  wrapped_key: string | null
  auto_lock_minutes: number
  theme: AppTheme
  updated_at: string
}

const SCRYPT_PARAMS_V1 = { N: 16384, r: 8, p: 1 } as const
const SCRYPT_PARAMS_V2 = { N: 65536, r: 8, p: 1, maxmem: 128 * 1024 * 1024 } as const
const SALT_V2_PREFIX = 'v2:'
const CIPHER_PREFIX = 'v1'

function aesGcmEncrypt(key: Buffer, plaintext: Buffer): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${CIPHER_PREFIX}:${iv.toString('base64')}:${tag.toString('base64')}:${ciphertext.toString('base64')}`
}

function aesGcmDecrypt(key: Buffer, payload: string): Buffer {
  const parts = payload.split(':')
  if (parts.length !== 4 || parts[0] !== CIPHER_PREFIX) {
    throw new Error('Formato de dado cifrado inválido.')
  }
  const iv = Buffer.from(parts[1], 'base64')
  const tag = Buffer.from(parts[2], 'base64')
  const ciphertext = Buffer.from(parts[3], 'base64')
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()])
}

function derivePassphraseKey(passphrase: string, storedSalt: string): Buffer {
  if (storedSalt.startsWith(SALT_V2_PREFIX)) {
    const salt = Buffer.from(storedSalt.slice(SALT_V2_PREFIX.length), 'base64')
    return scryptSync(passphrase, salt, 32, SCRYPT_PARAMS_V2)
  }
  const salt = Buffer.from(storedSalt, 'base64')
  return scryptSync(passphrase, salt, 32, SCRYPT_PARAMS_V1)
}

/**
 * Verificador da Senha Mestra: hash do **output do KDF** (scrypt), não da senha.
 * Todo o custo de força bruta está no scrypt (N=65536); este SHA-256 apenas permite
 * comparar a chave derivada em tempo constante antes de decifrar a chave mestra.
 * (O alerta CodeQL js/insufficient-password-hash é falso positivo — ver advisory.)
 */
function computeVerifier(derivedKey: Buffer): string {
  return createHash('sha256').update(derivedKey).update('notadesk-vault-verifier-v1').digest('base64')
}

export class LocalVault {
  private readonly db: DatabaseSync
  private readonly safeStorage: SafeStorageAdapter
  private readonly onLocked?: (status: VaultStatus) => void
  private masterKey: Buffer | null = null
  private lastActivityAt = Date.now()
  private autoLockTimer: NodeJS.Timeout | null = null

  constructor(db: DatabaseSync, safeStorage: SafeStorageAdapter, onLocked?: (status: VaultStatus) => void) {
    this.db = db
    this.safeStorage = safeStorage
    this.onLocked = onLocked
    this.initialize()
  }

  private getMeta(): AppMetaRow {
    const row = this.db.prepare('SELECT * FROM app_meta WHERE id = 1').get() as AppMetaRow | undefined
    if (row) return row

    const now = new Date().toISOString()
    const freshKey = randomBytes(32)
    const wrapped = this.wrapKeyWithSystem(freshKey)

    this.db
      .prepare(
        `INSERT INTO app_meta (id, vault_mode, salt, verifier, wrapped_key, auto_lock_minutes, theme, updated_at)
         VALUES (1, 'system', NULL, NULL, ?, 30, 'light', ?)`
      )
      .run(wrapped, now)

    freshKey.fill(0)
    return this.db.prepare('SELECT * FROM app_meta WHERE id = 1').get() as unknown as AppMetaRow
  }

  private wrapKeyWithSystem(key: Buffer): string {
    const b64 = key.toString('base64')
    if (this.safeStorage.isEncryptionAvailable()) {
      const encrypted = this.safeStorage.encryptString(b64)
      return `sys:${encrypted.toString('base64')}`
    }
    // FALLBACK INSEGURO: sem `safeStorage` (ex.: Linux headless sem libsecret/keyring), a chave
    // mestra vai para o SQLite em texto claro sob o prefixo `plain:`. Qualquer cópia/backup do
    // `.db` permite extrair e decifrar o certificado A1. Mantido para não quebrar esses ambientes;
    // o status sinaliza `usingPlainFallback` para a UI alertar e recomendar a Senha Mestra.
    return `plain:${b64}`
  }

  private unwrapKeyWithSystem(wrapped: string): Buffer {
    if (wrapped.startsWith('sys:')) {
      const buf = Buffer.from(wrapped.slice(4), 'base64')
      const b64 = this.safeStorage.decryptString(buf)
      return Buffer.from(b64, 'base64')
    }
    if (wrapped.startsWith('plain:')) {
      return Buffer.from(wrapped.slice(6), 'base64')
    }
    throw new Error('Formato de chave do cofre não reconhecido.')
  }

  private initialize(): void {
    const meta = this.getMeta()
    if (meta.vault_mode === 'system' && meta.wrapped_key) {
      try {
        this.masterKey = this.unwrapKeyWithSystem(meta.wrapped_key)
        this.touch()
      } catch {
        // Backup restored from another machine/OS keyring — keep masterKey null instead of crashing startup
        this.masterKey = null
      }
    } else {
      // Passphrase mode starts locked
      this.masterKey = null
    }
    this.startAutoLockWatcher()
  }

  private startAutoLockWatcher(): void {
    if (this.autoLockTimer) clearInterval(this.autoLockTimer)
    this.autoLockTimer = setInterval(() => {
      this.checkAutoLock()
    }, 30_000)
    this.autoLockTimer.unref?.()
  }

  public checkAutoLock(): void {
    const meta = this.getMeta()
    if (meta.vault_mode !== 'passphrase' || !this.masterKey) return
    const limitMs = Math.max(1, meta.auto_lock_minutes) * 60_000
    if (Date.now() - this.lastActivityAt >= limitMs) {
      this.lock()
      this.onLocked?.(this.getStatus())
    }
  }

  public touch(): void {
    this.lastActivityAt = Date.now()
  }

  public getStatus(): VaultStatus {
    this.checkAutoLock()
    const meta = this.getMeta()
    const safeStorageAvailable = this.safeStorage.isEncryptionAvailable()
    return {
      mode: meta.vault_mode,
      locked: meta.vault_mode === 'passphrase' && this.masterKey === null,
      keyUnreadable: meta.vault_mode === 'system' && this.masterKey === null,
      autoLockMinutes: meta.auto_lock_minutes,
      theme: meta.theme,
      safeStorageAvailable,
      usingPlainFallback: meta.vault_mode === 'system' && Boolean(meta.wrapped_key?.startsWith('plain:'))
    }
  }

  public isLocked(): boolean {
    this.checkAutoLock()
    return this.masterKey === null
  }

  public lock(): void {
    const meta = this.getMeta()
    if (meta.vault_mode !== 'passphrase') return
    if (this.masterKey) {
      this.masterKey.fill(0)
      this.masterKey = null
    }
  }

  public unlock(passphrase: string): VaultStatus {
    const meta = this.getMeta()
    if (meta.vault_mode === 'system') {
      if (!this.masterKey && meta.wrapped_key) {
        this.masterKey = this.unwrapKeyWithSystem(meta.wrapped_key)
      }
      this.touch()
      return this.getStatus()
    }

    if (!meta.salt || !meta.verifier || !meta.wrapped_key) {
      throw new Error('Configuração do cofre corrompida.')
    }

    const derived = derivePassphraseKey(passphrase, meta.salt)
    try {
      const expected = Buffer.from(meta.verifier, 'base64')
      const actual = Buffer.from(computeVerifier(derived), 'base64')
      if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
        throw new Error('Senha mestra incorreta.')
      }

      const unwrapped = aesGcmDecrypt(derived, meta.wrapped_key)
      if (this.masterKey) this.masterKey.fill(0)
      this.masterKey = unwrapped
      this.touch()
      return this.getStatus()
    } finally {
      derived.fill(0)
    }
  }

  public enablePassphrase(passphrase: string, autoLockMinutes: number): VaultStatus {
    if (!passphrase || passphrase.length < 8) {
      throw new Error('A senha mestra deve ter pelo menos 8 caracteres.')
    }
    const key = this.requireMasterKey()
    const storedSalt = `${SALT_V2_PREFIX}${randomBytes(32).toString('base64')}`
    const derived = derivePassphraseKey(passphrase, storedSalt)

    try {
      const wrapped = aesGcmEncrypt(derived, key)
      const verifier = computeVerifier(derived)
      const safeMinutes = Math.min(240, Math.max(1, Math.round(autoLockMinutes || 30)))

      this.db
        .prepare(
          `UPDATE app_meta
           SET vault_mode = 'passphrase', salt = ?, verifier = ?, wrapped_key = ?, auto_lock_minutes = ?, updated_at = ?
           WHERE id = 1`
        )
        .run(storedSalt, verifier, wrapped, safeMinutes, new Date().toISOString())

      this.touch()
      return this.getStatus()
    } finally {
      derived.fill(0)
    }
  }

  public disablePassphrase(currentPassphrase: string): VaultStatus {
    const meta = this.getMeta()
    if (meta.vault_mode === 'system') return this.getStatus()

    // Verify current passphrase first
    this.unlock(currentPassphrase)
    const key = this.requireMasterKey()
    const wrapped = this.wrapKeyWithSystem(key)

    this.db
      .prepare(
        `UPDATE app_meta
         SET vault_mode = 'system', salt = NULL, verifier = NULL, wrapped_key = ?, updated_at = ?
         WHERE id = 1`
      )
      .run(wrapped, new Date().toISOString())

    this.touch()
    return this.getStatus()
  }

  public recoverFromUnreadableSystemKey(): VaultStatus {
    const meta = this.getMeta()
    if (meta.vault_mode !== 'system' || this.masterKey !== null) {
      return this.getStatus()
    }

    const freshKey = randomBytes(32)
    try {
      const now = new Date().toISOString()
      const wrapped = this.wrapKeyWithSystem(freshKey)

      this.db.exec('BEGIN IMMEDIATE')
      try {
        this.db.prepare('UPDATE app_meta SET wrapped_key = ?, updated_at = ? WHERE id = 1').run(wrapped, now)
        this.db
          .prepare(
            'UPDATE emitters SET cert_ciphertext = NULL, cert_subject = NULL, cert_valid_until = NULL, updated_at = ?'
          )
          .run(now)
        this.db.exec('COMMIT')
      } catch (err) {
        this.db.exec('ROLLBACK')
        throw err
      }

      this.masterKey = Buffer.from(freshKey)
      this.touch()
      return this.getStatus()
    } finally {
      freshKey.fill(0)
    }
  }

  public updateSettings(settings: { theme?: AppTheme; autoLockMinutes?: number }): VaultStatus {
    const meta = this.getMeta()
    const theme = settings.theme ?? meta.theme
    const autoLockMinutes =
      settings.autoLockMinutes !== undefined
        ? Math.min(240, Math.max(1, Math.round(settings.autoLockMinutes)))
        : meta.auto_lock_minutes

    this.db
      .prepare(`UPDATE app_meta SET theme = ?, auto_lock_minutes = ?, updated_at = ? WHERE id = 1`)
      .run(theme, autoLockMinutes, new Date().toISOString())

    return this.getStatus()
  }

  private requireMasterKey(): Buffer {
    this.checkAutoLock()
    if (!this.masterKey) {
      throw new Error('Cofre bloqueado. Desbloqueie com sua senha mestra para continuar.')
    }
    this.touch()
    return this.masterKey
  }

  public encryptSecret(secret: CertificateSecret): string {
    const key = this.requireMasterKey()
    const plain = Buffer.from(JSON.stringify(secret), 'utf8')
    try {
      return aesGcmEncrypt(key, plain)
    } finally {
      plain.fill(0)
    }
  }

  public decryptSecret(ciphertext: string): CertificateSecret {
    const key = this.requireMasterKey()
    const plain = aesGcmDecrypt(key, ciphertext)
    try {
      return JSON.parse(plain.toString('utf8')) as CertificateSecret
    } finally {
      plain.fill(0)
    }
  }

  public destroy(): void {
    if (this.autoLockTimer) {
      clearInterval(this.autoLockTimer)
      this.autoLockTimer = null
    }
    if (this.masterKey) {
      this.masterKey.fill(0)
      this.masterKey = null
    }
  }
}
