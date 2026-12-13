import { describe, expect, it } from 'vitest'
import type { A1Certificate } from 'open-nfse'
import { extractCertificateInfo } from '../src/main/nfse/certificate'

const NOW = new Date('2026-06-15T12:00:00.000Z')

function cert(overrides: Partial<A1Certificate> & { subject: string; expiresOn?: Date }): A1Certificate {
  return {
    certPem: '',
    keyPem: '',
    issuedOn: new Date('2025-06-15T12:00:00.000Z'),
    expiresOn: new Date('2027-06-15T12:00:00.000Z'),
    ...overrides
  } as unknown as A1Certificate
}

describe('extractCertificateInfo', () => {
  it('extracts CNPJ and clean name from the ICP-Brasil CN "RAZAO:CNPJ"', () => {
    const info = extractCertificateInfo(cert({ subject: 'CN=EMPRESA TESTE LTDA:11222333000181, O=ICP-Brasil' }), NOW)

    expect(info.document).toBe('11222333000181')
    expect(info.commonName).toBe('EMPRESA TESTE LTDA')
    expect(info.isExpired).toBe(false)
    expect(info.daysRemaining).toBe(365)
  })

  it('extracts CPF from the CN', () => {
    const info = extractCertificateInfo(cert({ subject: 'CN=FULANO DE TAL:52998224725' }), NOW)

    expect(info.document).toBe('52998224725')
    expect(info.commonName).toBe('FULANO DE TAL')
  })

  it('falls back to a bare document found anywhere in the subject', () => {
    const info = extractCertificateInfo(
      cert({ subject: 'CN=EMPRESA SEM SUFIXO, OU=11222333000181, O=ICP-Brasil' }),
      NOW
    )

    expect(info.document).toBe('11222333000181')
    expect(info.commonName).toBe('EMPRESA SEM SUFIXO')
  })

  it('returns no document and keeps the subject as name when nothing matches', () => {
    const info = extractCertificateInfo(cert({ subject: 'CN=TITULAR SEM DOCUMENTO' }), NOW)

    expect(info.document).toBeNull()
    expect(info.commonName).toBe('TITULAR SEM DOCUMENTO')
  })

  it('flags expired certificates with negative days remaining', () => {
    const info = extractCertificateInfo(
      cert({ subject: 'CN=EMPRESA TESTE LTDA:11222333000181', expiresOn: new Date('2026-06-14T12:00:00.000Z') }),
      NOW
    )

    expect(info.isExpired).toBe(true)
    expect(info.daysRemaining).toBe(-1)
  })
})
