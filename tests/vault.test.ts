import { describe, expect, it } from 'vitest'
import { LocalDatabase } from '../src/main/db/client'
import { LocalVault, type SafeStorageAdapter } from '../src/main/security/vault'

function createMockSafeStorage(): SafeStorageAdapter {
  return {
    isEncryptionAvailable: () => true,
    encryptString: (plain) => Buffer.from(`enc:${plain}`, 'utf8'),
    decryptString: (buf) => {
      const str = buf.toString('utf8')
      if (!str.startsWith('enc:')) throw new Error('Invalid mock encrypted buffer')
      return str.slice(4)
    }
  }
}

describe('LocalVault', () => {
  it('encrypts and decrypts secrets in default system mode with fresh IV per write', () => {
    const localDb = new LocalDatabase(':memory:')
    const vault = new LocalVault(localDb.db, createMockSafeStorage())

    expect(vault.getStatus().mode).toBe('system')
    expect(vault.getStatus().locked).toBe(false)

    const c1 = vault.encryptSecret({ pfxBase64: 'AAAA', password: 'secret-password' })
    const c2 = vault.encryptSecret({ pfxBase64: 'AAAA', password: 'secret-password' })

    expect(c1).not.toBe(c2)
    expect(c1.startsWith('v1:')).toBe(true)

    const dec = vault.decryptSecret(c1)
    expect(dec).toEqual({ pfxBase64: 'AAAA', password: 'secret-password' })

    vault.destroy()
    localDb.close()
  })

  it('supports enabling passphrase mode, locking, rejecting wrong password, and unlocking', () => {
    const localDb = new LocalDatabase(':memory:')
    const vault = new LocalVault(localDb.db, createMockSafeStorage())

    const encryptedBefore = vault.encryptSecret({ pfxBase64: 'PFXDATA', password: 'p12' })

    const enabled = vault.enablePassphrase('minha-senha-forte', 15)
    expect(enabled.mode).toBe('passphrase')
    expect(enabled.autoLockMinutes).toBe(15)
    expect(enabled.locked).toBe(false)

    vault.lock()
    expect(vault.getStatus().locked).toBe(true)
    expect(() => vault.decryptSecret(encryptedBefore)).toThrow(/Cofre bloqueado/)

    expect(() => vault.unlock('senha-errada')).toThrow(/Senha mestra incorreta/)
    expect(vault.getStatus().locked).toBe(true)

    const unlocked = vault.unlock('minha-senha-forte')
    expect(unlocked.locked).toBe(false)

    // Previously encrypted secret still decrypts cleanly
    expect(vault.decryptSecret(encryptedBefore)).toEqual({ pfxBase64: 'PFXDATA', password: 'p12' })

    // Disable passphrase mode returns to system mode
    const disabled = vault.disablePassphrase('minha-senha-forte')
    expect(disabled.mode).toBe('system')
    expect(disabled.locked).toBe(false)

    vault.destroy()
    localDb.close()
  })

  it('reports plain fallback when OS safeStorage is unavailable and triggers onLocked on auto-lock', () => {
    const localDb = new LocalDatabase(':memory:')
    const unavailableStorage: SafeStorageAdapter = {
      isEncryptionAvailable: () => false,
      encryptString: () => {
        throw new Error('unavailable')
      },
      decryptString: () => {
        throw new Error('unavailable')
      }
    }

    let lockedCallbackFired = false
    const vault = new LocalVault(localDb.db, unavailableStorage, (status) => {
      if (status.locked) lockedCallbackFired = true
    })

    expect(vault.getStatus().usingPlainFallback).toBe(true)
    expect(vault.getStatus().safeStorageAvailable).toBe(false)

    vault.enablePassphrase('senha-forte-123', 1)
    expect(vault.getStatus().usingPlainFallback).toBe(false)

    // Simulate inactivity past autoLockMinutes
    ;(vault as unknown as { lastActivityAt: number }).lastActivityAt = Date.now() - 2 * 60_000
    vault.checkAutoLock()
    expect(vault.getStatus().locked).toBe(true)
    expect(lockedCallbackFired).toBe(true)

    vault.destroy()
    localDb.close()
  })

  it('rejects passphrases shorter than 8 characters in enablePassphrase', () => {
    const localDb = new LocalDatabase(':memory:')
    const vault = new LocalVault(localDb.db, createMockSafeStorage())

    expect(() => vault.enablePassphrase('', 15)).toThrow(/pelo menos 8 caracteres/)
    expect(() => vault.enablePassphrase('1234567', 15)).toThrow(/pelo menos 8 caracteres/)
    expect(vault.getStatus().mode).toBe('system')

    vault.destroy()
    localDb.close()
  })

  it('detects unreadable system key on restored DB and recovers while preserving emitter and fiscal notes', () => {
    const localDb = new LocalDatabase(':memory:')
    const machineAStorage: SafeStorageAdapter = {
      isEncryptionAvailable: () => true,
      encryptString: (plain) => Buffer.from(`machineA:${plain}`, 'utf8'),
      decryptString: (buf) => {
        const str = buf.toString('utf8')
        if (!str.startsWith('machineA:')) throw new Error('Keyring mismatch')
        return str.slice('machineA:'.length)
      }
    }
    const machineBStorage: SafeStorageAdapter = {
      isEncryptionAvailable: () => true,
      encryptString: (plain) => Buffer.from(`machineB:${plain}`, 'utf8'),
      decryptString: (buf) => {
        const str = buf.toString('utf8')
        if (!str.startsWith('machineB:')) throw new Error('Keyring mismatch')
        return str.slice('machineB:'.length)
      }
    }

    const vaultA = new LocalVault(localDb.db, machineAStorage)
    const oldCertCiphertext = vaultA.encryptSecret({ pfxBase64: 'OLD_PFX', password: 'old-password' })
    const now = new Date().toISOString()

    localDb.db
      .prepare(
        `INSERT INTO emitters (
          id, name, document, city_code, service_item, simples_option,
          dps_serie, next_dps_number, next_dps_number_homolog, next_dps_number_prod, environment,
          cert_ciphertext, cert_subject, cert_valid_until, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, '3', '2', 2, 2, 1, 'homologation', ?, 'CN=EMPRESA:11222333000181', ?, ?, ?)`
      )
      .run('emitter-1', 'Empresa Teste LTDA', '11222333000181', '3550308', '010701', oldCertCiphertext, now, now, now)

    localDb.db
      .prepare(
        `INSERT INTO fiscal_notes (
          id, emitter_id, environment, status, dps_id, dps_serie, dps_number,
          nfse_number, access_key, amount_cents, description, service_item,
          taker_name, taker_document, created_at, updated_at
        ) VALUES (?, ?, 'homologation', 'issued', 'DPS1', '2', 1, '1001', 'KEY1', 150000, 'Consultoria', '010701', 'Cliente', '52998224725', ?, ?)`
      )
      .run('note-1', 'emitter-1', now, now)

    vaultA.destroy()

    // Simulate opening the restored database on another machine whose OS keyring cannot decrypt machineA's sys: key
    const vaultB = new LocalVault(localDb.db, machineBStorage)
    const unreadableStatus = vaultB.getStatus()
    expect(unreadableStatus.keyUnreadable).toBe(true)
    expect(unreadableStatus.locked).toBe(false)
    expect(vaultB.isLocked()).toBe(true)

    // Recover by generating a fresh system-wrapped key and clearing unreadable cert ciphertexts
    const recoveredStatus = vaultB.recoverFromUnreadableSystemKey()
    expect(recoveredStatus.keyUnreadable).toBe(false)
    expect(recoveredStatus.locked).toBe(false)
    expect(vaultB.isLocked()).toBe(false)

    // Emitter row and fiscal notes remain intact, while cert_ciphertext is cleared for re-import
    const emitterRow = localDb.db
      .prepare('SELECT id, name, cert_ciphertext, cert_subject, cert_valid_until FROM emitters WHERE id = ?')
      .get('emitter-1') as {
      id: string
      name: string
      cert_ciphertext: string | null
      cert_subject: string | null
      cert_valid_until: string | null
    }
    expect(emitterRow).toBeDefined()
    expect(emitterRow.name).toBe('Empresa Teste LTDA')
    expect(emitterRow.cert_ciphertext).toBeNull()
    expect(emitterRow.cert_subject).toBeNull()
    expect(emitterRow.cert_valid_until).toBeNull()

    const noteRow = localDb.db
      .prepare('SELECT id, nfse_number, amount_cents FROM fiscal_notes WHERE id = ?')
      .get('note-1') as { id: string; nfse_number: string; amount_cents: number } | undefined
    expect(noteRow).toEqual({ id: 'note-1', nfse_number: '1001', amount_cents: 150000 })

    // New secrets encrypt and decrypt cleanly under the recovered key
    const freshCiphertext = vaultB.encryptSecret({ pfxBase64: 'NEW_PFX', password: 'new-password' })
    expect(vaultB.decryptSecret(freshCiphertext)).toEqual({ pfxBase64: 'NEW_PFX', password: 'new-password' })

    vaultB.destroy()
    localDb.close()
  })
})
