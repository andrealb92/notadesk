import { describe, expect, it } from 'vitest'
import { classifyEmissionResponse } from '../src/main/nfse/outcome'

describe('classifyEmissionResponse', () => {
  it('classifies HTTP 201 with chaveAcesso as issued', () => {
    const outcome = classifyEmissionResponse(201, {
      chaveAcesso: '35503082211222333000181000000000000126120000000001',
      nfseXmlGZipB64: 'H4sIAAAAAAAAAw=='
    })
    expect(outcome.kind).toBe('issued')
    expect(outcome.accessKey).toBe('35503082211222333000181000000000000126120000000001')
  })

  it('classifies HTTP 400 with E0712 as rejected with helpful PT-BR hint', () => {
    const outcome = classifyEmissionResponse(400, {
      erros: [{ Codigo: 'E0712', Descricao: 'Erro no grupo totTrib' }]
    })
    expect(outcome.kind).toBe('rejected')
    expect(outcome.errorCodes).toContain('E0712')
    expect(outcome.errorMessage).toContain('E0712')
    expect(outcome.errorMessage).toContain('ME/EPP')
  })

  it('classifies HTTP 403 as rejected with mTLS explanation', () => {
    const outcome = classifyEmissionResponse(403, null)
    expect(outcome.kind).toBe('rejected')
    expect(outcome.errorMessage).toContain('mTLS')
  })

  it('classifies HTTP 503 and 429 as unknown to protect against duplicate emission', () => {
    expect(classifyEmissionResponse(503, null).kind).toBe('unknown')
    expect(classifyEmissionResponse(429, null).kind).toBe('unknown')
    expect(classifyEmissionResponse(408, null).kind).toBe('unknown')
  })
})
