import { parsePfx, type A1Certificate } from 'open-nfse'
import type { CertificateInfo } from '@shared/types'

export function parseA1Certificate(pfxBase64: string, password: string): A1Certificate {
  const pfx = Buffer.from(pfxBase64, 'base64')
  try {
    return parsePfx(pfx, password)
  } finally {
    pfx.fill(0)
  }
}

export function extractCertificateInfo(cert: A1Certificate, now = new Date()): CertificateInfo {
  const subject = cert.subject || ''
  const cnMatch = subject.match(/CN=([^,/]+)/i)
  const rawCn = cnMatch ? cnMatch[1].trim() : subject.trim()

  // ICP-Brasil A1 certificates commonly encode CN as "RAZAO SOCIAL:12345678000199" or "NOME:12345678901"
  let commonName = rawCn
  let document: string | null = null

  const colonIdx = rawCn.lastIndexOf(':')
  if (colonIdx !== -1) {
    const maybeDoc = rawCn.slice(colonIdx + 1).replace(/\D/g, '')
    if (maybeDoc.length === 14 || maybeDoc.length === 11) {
      document = maybeDoc
      commonName = rawCn.slice(0, colonIdx).trim()
    }
  }

  if (!document) {
    const cnpjMatch = subject.match(/\b(\d{14})\b/)
    const cpfMatch = subject.match(/\b(\d{11})\b/)
    document = cnpjMatch?.[1] ?? cpfMatch?.[1] ?? null
  }

  const diffMs = cert.expiresOn.getTime() - now.getTime()
  const daysRemaining = Math.floor(diffMs / (1000 * 60 * 60 * 24))

  return {
    subject,
    commonName: commonName || 'Titular do Certificado',
    document,
    validFrom: cert.issuedOn.toISOString(),
    validUntil: cert.expiresOn.toISOString(),
    daysRemaining,
    isExpired: diffMs <= 0
  }
}

export function inspectPfxBase64(pfxBase64: string, password: string): CertificateInfo {
  const cert = parseA1Certificate(pfxBase64, password)
  return extractCertificateInfo(cert)
}
