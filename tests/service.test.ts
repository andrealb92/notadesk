import { gzipSync } from 'node:zlib'
import JSZip from 'jszip'
import forge from 'node-forge'
import { describe, expect, it, vi } from 'vitest'
import { LocalDatabase } from '../src/main/db/client'
import { decodeXmlGzipBase64, SefinClient, type HttpResponse } from '../src/main/nfse/sefin'
import { NotaDeskService } from '../src/main/nfse/service'
import { LocalVault, type SafeStorageAdapter } from '../src/main/security/vault'

const VALID_CNPJ = '11222333000181'
const VALID_CPF = '52998224725'
const TEST_ACCESS_KEY = '35503082211222333000181000000000000126120000000001'

function generateTestPfx(commonName: string, password = 'test-password'): { pfx: Buffer; password: string } {
  const keys = forge.pki.rsa.generateKeyPair(2048)
  const cert = forge.pki.createCertificate()
  cert.publicKey = keys.publicKey
  cert.serialNumber = '01'
  cert.validity.notBefore = new Date(Date.now() - 86400_000)
  cert.validity.notAfter = new Date(Date.now() + 365 * 86400_000)
  const attrs = [{ name: 'commonName', value: commonName }]
  cert.setSubject(attrs)
  cert.setIssuer(attrs)
  cert.sign(keys.privateKey, forge.md.sha256.create())

  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], password, {
    algorithm: '3des'
  })
  const p12Der = forge.asn1.toDer(p12Asn1).getBytes()
  return {
    pfx: Buffer.from(p12Der, 'binary'),
    password
  }
}

function createMockSafeStorage(): SafeStorageAdapter {
  return {
    isEncryptionAvailable: () => true,
    encryptString: (plain) => Buffer.from(plain, 'utf8'),
    decryptString: (buf) => buf.toString('utf8')
  }
}

function makeResponse(statusCode: number, json: unknown): HttpResponse {
  const text = json ? JSON.stringify(json) : ''
  return {
    statusCode,
    headers: {},
    bodyBuffer: Buffer.from(text, 'utf8'),
    bodyText: text,
    json
  }
}

function createFakeNfseXml(nfseNumber: string, accessKey: string): string {
  return `<NFSe versao="1.01"><infNFSe Id="NFS${accessKey}"><nNFSe>${nfseNumber}</nNFSe></infNFSe></NFSe>`
}

describe('NotaDeskService end-to-end fiscal workflow', () => {
  it('creates emitter, reserves nDPS atomically, handles transient 503 + reconciliation, cancels, and exports zip', async () => {
    const localDb = new LocalDatabase(':memory:')
    const vault = new LocalVault(localDb.db, createMockSafeStorage())
    const sefin = new SefinClient()

    const { pfx, password } = generateTestPfx(`EMPRESA TESTE LTDA:${VALID_CNPJ}`)

    const service = new NotaDeskService(localDb.db, vault, sefin)

    const emitter = service.createEmitter({
      name: 'Empresa Teste LTDA',
      document: VALID_CNPJ,
      cityCode: '3550308',
      serviceItem: '010701',
      simplesOption: '3',
      simplesRegime: '1',
      issRate: 6,
      pfxBase64: pfx.toString('base64'),
      pfxPassword: password
    })

    expect(emitter.environment).toBe('homologation')
    expect(emitter.nextDpsNumber).toBe(1)

    // Simulate transient 503 on POST /nfse -> note stays in `processing`
    vi.spyOn(sefin, 'postDps').mockResolvedValueOnce(makeResponse(503, null))

    const pendingNote = await service.emitNote({
      emitterId: emitter.id,
      takerName: 'Maria Silva',
      takerDocument: VALID_CPF,
      saveTaker: true,
      serviceItem: '010701',
      description: 'Desenvolvimento de aplicativo desktop',
      amountCents: 250000
    })

    expect(pendingNote.status).toBe('processing')
    expect(pendingNote.dpsNumber).toBe(1)
    expect(service.listEmitters()[0].nextDpsNumber).toBe(2)
    expect(service.listTakers(emitter.id)).toHaveLength(1)

    // Reconcile: SEFIN confirms DPS exists and returns official NFS-e XML
    const fakeXml = createFakeNfseXml('1001', TEST_ACCESS_KEY)
    const fakeXmlGzip = gzipSync(Buffer.from(fakeXml, 'utf8')).toString('base64')

    vi.spyOn(sefin, 'getDpsStatus').mockResolvedValueOnce(makeResponse(200, { chaveAcesso: TEST_ACCESS_KEY }))
    vi.spyOn(sefin, 'getNfseByKey').mockResolvedValueOnce(makeResponse(200, { nfseXmlGZipB64: fakeXmlGzip }))

    const issuedNote = await service.reconcileNote(pendingNote.id)
    expect(issuedNote.status).toBe('issued')
    expect(issuedNote.nfseNumber).toBe('1001')
    expect(issuedNote.accessKey).toBe(TEST_ACCESS_KEY)
    expect(issuedNote.hasNfseXml).toBe(true)

    // Export monthly accounting ZIP for homologation
    const month = issuedNote.createdAt.slice(0, 7)
    const exported = await service.generateMonthlyZip(emitter.id, month, 'homologation')
    expect(exported.noteCount).toBe(1)

    // Production ZIP must NOT include homologation notes
    const prodExported = await service.generateMonthlyZip(emitter.id, month, 'production')
    expect(prodExported.noteCount).toBe(0)

    const zip = await JSZip.loadAsync(exported.buffer)
    const fileNames = Object.keys(zip.files)
    expect(fileNames.some((f) => f.endsWith('.csv'))).toBe(true)
    expect(fileNames.some((f) => f.startsWith('xml/') && f.endsWith('.xml'))).toBe(true)

    // Cancel note (evento 101101)
    vi.spyOn(sefin, 'postCancelEvent').mockResolvedValueOnce(makeResponse(200, {}))
    const canceled = await service.cancelNote({
      noteId: issuedNote.id,
      justificationCode: '1',
      reason: 'Cancelamento de teste por erro no valor informado.'
    })
    expect(canceled.status).toBe('canceled')
    expect(canceled.canceledAt).toBeTruthy()

    vault.destroy()
    localDb.close()
  })

  it('does not burn nDPS on validation failure and keeps homologation/production sequences isolated', async () => {
    const localDb = new LocalDatabase(':memory:')
    const vault = new LocalVault(localDb.db, createMockSafeStorage())
    const sefin = new SefinClient()
    const { pfx, password } = generateTestPfx(`EMPRESA TESTE LTDA:${VALID_CNPJ}`)
    const service = new NotaDeskService(localDb.db, vault, sefin)

    const emitter = service.createEmitter({
      name: 'Empresa Teste LTDA',
      document: VALID_CNPJ,
      cityCode: '3550308',
      serviceItem: '010701',
      simplesOption: '3',
      simplesRegime: '1',
      issRate: 6,
      pfxBase64: pfx.toString('base64'),
      pfxPassword: password
    })

    // Invalid taker CPF must fail without burning nDPS #1
    await expect(
      service.emitNote({
        emitterId: emitter.id,
        takerName: 'Tomador Inválido',
        takerDocument: '11111111111',
        serviceItem: '010701',
        description: 'Serviço teste validação',
        amountCents: 10000
      })
    ).rejects.toThrow(/CPF/)
    expect(service.listEmitters()[0].nextDpsNumber).toBe(1)

    // Emit DPS #1 in homologation
    const fakeXml = createFakeNfseXml('1', TEST_ACCESS_KEY)
    const fakeXmlGzip = gzipSync(Buffer.from(fakeXml, 'utf8')).toString('base64')
    vi.spyOn(sefin, 'postDps').mockResolvedValue(
      makeResponse(200, { chaveAcesso: TEST_ACCESS_KEY, nfseXmlGZipB64: fakeXmlGzip })
    )

    const homologNote = await service.emitNote({
      emitterId: emitter.id,
      takerName: '=CMD|calc',
      takerDocument: VALID_CPF,
      serviceItem: '010701',
      description: 'Teste em homologação',
      amountCents: 10000
    })
    expect(homologNote.dpsNumber).toBe(1)
    expect(service.listEmitters()[0].nextDpsNumber).toBe(2)

    // Switch to production: independent sequence starts at #1 and does not collide with homologation dps_id
    const prodEmitter = service.updateEmitter({ id: emitter.id, environment: 'production' })
    expect(prodEmitter.nextDpsNumber).toBe(1)

    const prodNote = await service.emitNote({
      emitterId: emitter.id,
      takerName: '=SUM(A1:A2)',
      takerDocument: VALID_CPF,
      serviceItem: '010701',
      description: 'Serviço em produção',
      amountCents: 50000
    })
    expect(prodNote.dpsNumber).toBe(1)
    expect(prodNote.environment).toBe('production')
    expect(service.listEmitters()[0].nextDpsNumber).toBe(2)

    // Export production ZIP: only production note included, CSV formula neutralized
    const month = prodNote.createdAt.slice(0, 7)
    const prodZip = await service.generateMonthlyZip(emitter.id, month, 'production')
    expect(prodZip.noteCount).toBe(1)
    const zip = await JSZip.loadAsync(prodZip.buffer)
    const csvName = Object.keys(zip.files).find((f) => f.endsWith('.csv'))!
    const csvText = await zip.files[csvName].async('string')
    expect(csvText).toContain("'=SUM(A1:A2)")
    expect(csvText).not.toContain('=CMD|calc')

    vault.destroy()
    localDb.close()
  })

  it('validates DANFSe PDF header, invalidates cache on cancel, and enforces 15-min reconcile 404 window', async () => {
    const localDb = new LocalDatabase(':memory:')
    const vault = new LocalVault(localDb.db, createMockSafeStorage())
    const sefin = new SefinClient()
    const { pfx, password } = generateTestPfx(`EMPRESA TESTE LTDA:${VALID_CNPJ}`)
    const service = new NotaDeskService(localDb.db, vault, sefin)

    const emitter = service.createEmitter({
      name: 'Empresa Teste LTDA',
      document: VALID_CNPJ,
      cityCode: '3550308',
      serviceItem: '010701',
      simplesOption: '3',
      pfxBase64: pfx.toString('base64'),
      pfxPassword: password
    })

    // 1. Reconcile 404 before and after 15-min window
    vi.spyOn(sefin, 'postDps').mockResolvedValueOnce(makeResponse(503, null))
    const pending = await service.emitNote({
      emitterId: emitter.id,
      takerName: 'Cliente Teste',
      takerDocument: VALID_CPF,
      serviceItem: '010701',
      description: 'Serviço pendente',
      amountCents: 10000
    })

    vi.spyOn(sefin, 'getDpsStatus').mockResolvedValueOnce(makeResponse(404, null))
    const stillProcessing = await service.reconcileNote(pending.id)
    expect(stillProcessing.status).toBe('processing')

    // Backdate created_at by 20 minutes -> 404 now rejects safely
    const twentyMinAgo = new Date(Date.now() - 20 * 60_000).toISOString()
    localDb.db.prepare('UPDATE fiscal_notes SET created_at = ? WHERE id = ?').run(twentyMinAgo, pending.id)
    vi.spyOn(sefin, 'getDpsStatus').mockResolvedValueOnce(makeResponse(404, null))
    const rejectedAfterWindow = await service.reconcileNote(pending.id)
    expect(rejectedAfterWindow.status).toBe('rejected')

    // 2. DANFSe PDF validation + cache invalidation on cancel
    const fakeXml = createFakeNfseXml('42', TEST_ACCESS_KEY)
    const fakeXmlGzip = gzipSync(Buffer.from(fakeXml, 'utf8')).toString('base64')
    vi.spyOn(sefin, 'postDps').mockResolvedValueOnce(
      makeResponse(200, { chaveAcesso: TEST_ACCESS_KEY, nfseXmlGZipB64: fakeXmlGzip })
    )
    const issued = await service.emitNote({
      emitterId: emitter.id,
      takerName: 'Cliente PDF',
      takerDocument: VALID_CPF,
      serviceItem: '010701',
      description: 'Serviço com DANFSe',
      amountCents: 20000
    })

    // Non-PDF 200 response must be rejected and NOT cached
    vi.spyOn(sefin, 'fetchDanfsePdf').mockResolvedValueOnce({
      statusCode: 200,
      headers: {},
      bodyBuffer: Buffer.from('<html>erro</html>', 'utf8'),
      bodyText: '<html>erro</html>',
      json: null
    })
    await expect(service.getOrFetchDanfsePdf(issued.id)).rejects.toThrow(/PDF válido/)
    expect(service.getNote(issued.id)?.hasDanfsePdf).toBe(false)

    // Valid PDF response is cached
    const validPdf = Buffer.from('%PDF-1.4 mock pdf content', 'ascii')
    vi.spyOn(sefin, 'fetchDanfsePdf').mockResolvedValueOnce({
      statusCode: 200,
      headers: {},
      bodyBuffer: validPdf,
      bodyText: validPdf.toString('utf8'),
      json: null
    })
    const fetched = await service.getOrFetchDanfsePdf(issued.id)
    expect(fetched.pdf.equals(validPdf)).toBe(true)
    expect(service.getNote(issued.id)?.hasDanfsePdf).toBe(true)

    // Idempotent cancel (POST fails 409, GET /eventos/101101/1 returns 200) clears cached DANFSe
    vi.spyOn(sefin, 'postCancelEvent').mockResolvedValueOnce(makeResponse(409, {}))
    vi.spyOn(sefin, 'getCancelEvent').mockResolvedValueOnce(makeResponse(200, {}))
    const canceled = await service.cancelNote({
      noteId: issued.id,
      justificationCode: '1',
      reason: 'Cancelamento idempotente com invalidação do PDF em cache.'
    })
    expect(canceled.status).toBe('canceled')
    expect(canceled.hasDanfsePdf).toBe(false)

    vault.destroy()
    localDb.close()
  })

  it('rejects certificate replacement when CN encodes a different CNPJ/CPF and accepts matching CNPJ', () => {
    const localDb = new LocalDatabase(':memory:')
    const vault = new LocalVault(localDb.db, createMockSafeStorage())
    const sefin = new SefinClient()
    const initialPfx = generateTestPfx(`EMPRESA TESTE LTDA:${VALID_CNPJ}`)
    const service = new NotaDeskService(localDb.db, vault, sefin)

    const emitter = service.createEmitter({
      name: 'Empresa Teste LTDA',
      document: VALID_CNPJ,
      cityCode: '3550308',
      serviceItem: '010701',
      simplesOption: '3',
      pfxBase64: initialPfx.pfx.toString('base64'),
      pfxPassword: initialPfx.password
    })

    const wrongCnpjPfx = generateTestPfx('OUTRA EMPRESA LTDA:11444777000161')
    expect(() =>
      service.updateEmitterCertificate({
        emitterId: emitter.id,
        pfxBase64: wrongCnpjPfx.pfx.toString('base64'),
        pfxPassword: wrongCnpjPfx.password
      })
    ).toThrow(/outro CPF\/CNPJ/)

    const wrongCpfPfx = generateTestPfx(`PESSOA FISICA:${VALID_CPF}`)
    expect(() =>
      service.updateEmitterCertificate({
        emitterId: emitter.id,
        pfxBase64: wrongCpfPfx.pfx.toString('base64'),
        pfxPassword: wrongCpfPfx.password
      })
    ).toThrow(/outro CPF\/CNPJ/)

    const renewedPfx = generateTestPfx(`EMPRESA TESTE RENOVADA LTDA:${VALID_CNPJ}`)
    const updated = service.updateEmitterCertificate({
      emitterId: emitter.id,
      pfxBase64: renewedPfx.pfx.toString('base64'),
      pfxPassword: renewedPfx.password
    })
    expect(updated.hasCertificate).toBe(true)
    expect(updated.certSubject).toContain('EMPRESA TESTE RENOVADA LTDA')

    vault.destroy()
    localDb.close()
  })

  it('sanitizes path-traversal characters in getNoteXml, getOrFetchDanfsePdf, and generateMonthlyZip', async () => {
    const localDb = new LocalDatabase(':memory:')
    const vault = new LocalVault(localDb.db, createMockSafeStorage())
    const sefin = new SefinClient()
    const { pfx, password } = generateTestPfx(`EMPRESA TESTE LTDA:${VALID_CNPJ}`)
    const service = new NotaDeskService(localDb.db, vault, sefin)

    const emitter = service.createEmitter({
      name: '../../etc/passwd\\evil',
      document: VALID_CNPJ,
      cityCode: '3550308',
      serviceItem: '010701',
      simplesOption: '3',
      pfxBase64: pfx.toString('base64'),
      pfxPassword: password
    })

    const now = '2026-06-15T15:00:00.000Z'
    const month = '2026-06'
    const noteId = 'note-traversal-1'
    const validPdf = Buffer.from('%PDF-1.4 mock pdf content', 'ascii')

    localDb.db
      .prepare(
        `INSERT INTO fiscal_notes (
          id, emitter_id, environment, status, dps_id, dps_serie, dps_number,
          nfse_number, access_key, amount_cents, description, service_item,
          taker_name, taker_document, nfse_xml, cancel_event_xml, danfse_pdf,
          issued_at, created_at, updated_at
        ) VALUES (?, ?, 'homologation', 'issued', 'DPS1', '../2', 1, ?, ?, 10000, 'Servico', '010701', 'Cliente', ?, '<NFSe/>', '<evento/>', ?, ?, ?, ?)`
      )
      .run(noteId, emitter.id, '../../etc/passwd', '..\\..\\windows\\system32/evil', VALID_CPF, validPdf, now, now, now)

    const assertSafeFileName = (name: string): void => {
      expect(name).not.toContain('..')
      expect(name).not.toContain('/')
      expect(name).not.toContain('\\')
    }

    const xmlOut = service.getNoteXml(noteId)
    assertSafeFileName(xmlOut.fileName)
    expect(xmlOut.fileName.endsWith('.xml')).toBe(true)

    const pdfOut = await service.getOrFetchDanfsePdf(noteId)
    assertSafeFileName(pdfOut.fileName)
    expect(pdfOut.fileName.endsWith('.pdf')).toBe(true)

    // Also verify fallback to access_key when nfse_number is null
    localDb.db.prepare('UPDATE fiscal_notes SET nfse_number = NULL WHERE id = ?').run(noteId)
    const pdfFallbackOut = await service.getOrFetchDanfsePdf(noteId)
    assertSafeFileName(pdfFallbackOut.fileName)
    expect(pdfFallbackOut.fileName.endsWith('.pdf')).toBe(true)

    // Restore malicious nfse_number for ZIP export test
    localDb.db.prepare('UPDATE fiscal_notes SET nfse_number = ? WHERE id = ?').run('../../etc/passwd', noteId)

    const exported = await service.generateMonthlyZip(emitter.id, month, 'homologation')
    assertSafeFileName(exported.defaultFileName)
    expect(exported.noteCount).toBe(1)

    const zip = await JSZip.loadAsync(exported.buffer)
    const entries = Object.keys(zip.files).filter((name) => !zip.files[name].dir)
    expect(entries.length).toBeGreaterThanOrEqual(3)
    for (const entry of entries) {
      expect(entry).not.toContain('..')
      expect(entry).not.toContain('\\')
      const base = entry.startsWith('xml/') ? entry.slice('xml/'.length) : entry
      expect(base).not.toContain('/')
    }

    vault.destroy()
    localDb.close()
  })

  it('clears taker email with null/empty and preserves it when the field is omitted', () => {
    const localDb = new LocalDatabase(':memory:')
    const vault = new LocalVault(localDb.db, createMockSafeStorage())
    const sefin = new SefinClient()
    const { pfx, password } = generateTestPfx(`EMPRESA TESTE LTDA:${VALID_CNPJ}`)
    const service = new NotaDeskService(localDb.db, vault, sefin)

    const emitter = service.createEmitter({
      name: 'Empresa Teste LTDA',
      document: VALID_CNPJ,
      cityCode: '3550308',
      serviceItem: '010701',
      simplesOption: '3',
      pfxBase64: pfx.toString('base64'),
      pfxPassword: password
    })

    const created = service.saveTaker({
      emitterId: emitter.id,
      name: 'Maria Silva',
      document: VALID_CPF,
      email: 'maria@example.com'
    })
    expect(created.email).toBe('maria@example.com')

    const cleared = service.saveTaker({
      id: created.id,
      emitterId: emitter.id,
      name: 'Maria Silva',
      document: VALID_CPF,
      email: null
    })
    expect(cleared.email).toBeNull()

    const restored = service.saveTaker({
      id: created.id,
      emitterId: emitter.id,
      name: 'Maria Silva',
      document: VALID_CPF,
      email: 'maria2@example.com'
    })
    expect(restored.email).toBe('maria2@example.com')

    // undefined keeps the current email
    const preserved = service.saveTaker({
      id: created.id,
      emitterId: emitter.id,
      name: 'Maria Silva Atualizada',
      document: VALID_CPF
    })
    expect(preserved.name).toBe('Maria Silva Atualizada')
    expect(preserved.email).toBe('maria2@example.com')

    // empty string also clears
    const clearedByEmpty = service.saveTaker({
      id: created.id,
      emitterId: emitter.id,
      name: 'Maria Silva Atualizada',
      document: VALID_CPF,
      email: ''
    })
    expect(clearedByEmpty.email).toBeNull()

    // upsert by document follows the same contract
    const upsertCleared = service.saveTaker({
      emitterId: emitter.id,
      name: 'Maria Silva',
      document: VALID_CPF,
      email: 'maria3@example.com'
    })
    expect(upsertCleared.id).toBe(created.id)
    const upsertPreserved = service.saveTaker({
      emitterId: emitter.id,
      name: 'Maria Silva',
      document: VALID_CPF
    })
    expect(upsertPreserved.email).toBe('maria3@example.com')

    // creation without email stays null
    const withoutEmail = service.saveTaker({
      emitterId: emitter.id,
      name: 'Joao Souza',
      document: '11144477735'
    })
    expect(withoutEmail.email).toBeNull()

    vault.destroy()
    localDb.close()
  })

  it('marks note as issued when the official XML cannot be decoded and reconciles a processing note later', async () => {
    const localDb = new LocalDatabase(':memory:')
    const vault = new LocalVault(localDb.db, createMockSafeStorage())
    const sefin = new SefinClient()
    const { pfx, password } = generateTestPfx(`EMPRESA TESTE LTDA:${VALID_CNPJ}`)
    const service = new NotaDeskService(localDb.db, vault, sefin)

    const emitter = service.createEmitter({
      name: 'Empresa Teste LTDA',
      document: VALID_CNPJ,
      cityCode: '3550308',
      serviceItem: '010701',
      simplesOption: '3',
      pfxBase64: pfx.toString('base64'),
      pfxPassword: password
    })

    // Authorized response with an undecodable gzip payload: must NOT look like a communication failure
    vi.spyOn(sefin, 'postDps').mockResolvedValueOnce(
      makeResponse(200, { chaveAcesso: TEST_ACCESS_KEY, nfseXmlGZipB64: 'nao-e-gzip-valido' })
    )
    const issuedWithoutXml = await service.emitNote({
      emitterId: emitter.id,
      takerName: 'Cliente Sem XML',
      takerDocument: VALID_CPF,
      serviceItem: '010701',
      description: 'Serviço autorizado sem XML decodificável',
      amountCents: 12345
    })

    expect(issuedWithoutXml.status).toBe('issued')
    expect(issuedWithoutXml.accessKey).toBe(TEST_ACCESS_KEY)
    expect(issuedWithoutXml.hasNfseXml).toBe(false)
    expect(issuedWithoutXml.issuedAt).toBeTruthy()
    expect(issuedWithoutXml.errorMessage).toContain('XML')
    expect(issuedWithoutXml.errorMessage).not.toContain('Falha de comunicação')

    // reconcileNote returns early for `issued` notes, so the XML is not re-fetched here
    const unchanged = await service.reconcileNote(issuedWithoutXml.id)
    expect(unchanged.status).toBe('issued')
    expect(unchanged.hasNfseXml).toBe(false)

    // A transient 503 keeps the note in `processing` and reconciliation fills XML/number
    vi.spyOn(sefin, 'postDps').mockResolvedValueOnce(makeResponse(503, null))
    const pending = await service.emitNote({
      emitterId: emitter.id,
      takerName: 'Cliente Pendente',
      takerDocument: VALID_CPF,
      serviceItem: '010701',
      description: 'Serviço pendente para reconciliar',
      amountCents: 54321
    })
    expect(pending.status).toBe('processing')

    const fakeXml = createFakeNfseXml('2002', TEST_ACCESS_KEY)
    const fakeXmlGzip = gzipSync(Buffer.from(fakeXml, 'utf8')).toString('base64')
    vi.spyOn(sefin, 'getDpsStatus').mockResolvedValueOnce(makeResponse(200, { chaveAcesso: TEST_ACCESS_KEY }))
    vi.spyOn(sefin, 'getNfseByKey').mockResolvedValueOnce(makeResponse(200, { nfseXmlGZipB64: fakeXmlGzip }))

    const reconciled = await service.reconcileNote(pending.id)
    expect(reconciled.status).toBe('issued')
    expect(reconciled.accessKey).toBe(TEST_ACCESS_KEY)
    expect(reconciled.hasNfseXml).toBe(true)
    expect(reconciled.nfseNumber).toBe('2002')
    expect(reconciled.errorMessage).toBeNull()

    vault.destroy()
    localDb.close()
  })

  it('selects only old processing notes for background reconciliation, oldest first and limited', () => {
    const localDb = new LocalDatabase(':memory:')
    const vault = new LocalVault(localDb.db, createMockSafeStorage())
    const { pfx, password } = generateTestPfx(`EMPRESA TESTE LTDA:${VALID_CNPJ}`)
    const service = new NotaDeskService(localDb.db, vault, new SefinClient())

    const emitter = service.createEmitter({
      name: 'Empresa Teste LTDA',
      document: VALID_CNPJ,
      cityCode: '3550308',
      serviceItem: '010701',
      simplesOption: '3',
      pfxBase64: pfx.toString('base64'),
      pfxPassword: password
    })

    const insert = localDb.db.prepare(
      `INSERT INTO fiscal_notes (
        id, emitter_id, environment, status, dps_id, dps_serie, dps_number,
        amount_cents, description, service_item, taker_name, taker_document, created_at, updated_at
      ) VALUES (?, ?, 'homologation', ?, ?, '2', ?, 10000, 'Serviço', '010701', 'Cliente', ?, ?, ?)`
    )
    const now = Date.now()
    const old = new Date(now - 10 * 60_000).toISOString()
    const older = new Date(now - 20 * 60_000).toISOString()
    const fresh = new Date(now - 60_000).toISOString()

    insert.run('n-old', emitter.id, 'processing', 'DPS-OLD', 1, VALID_CPF, old, old)
    insert.run('n-older', emitter.id, 'processing', 'DPS-OLDER', 2, VALID_CPF, older, older)
    insert.run('n-fresh', emitter.id, 'processing', 'DPS-FRESH', 3, VALID_CPF, fresh, fresh)
    insert.run('n-issued', emitter.id, 'issued', 'DPS-ISSUED', 4, VALID_CPF, older, older)

    const pending = service.listPendingReconciliation(5 * 60_000, 5)
    expect(pending.map((note) => note.id)).toEqual(['n-older', 'n-old'])
    expect(service.listPendingReconciliation(5 * 60_000, 1).map((note) => note.id)).toEqual(['n-older'])

    vault.destroy()
    localDb.close()
  })

  it('rejects oversized decompressed payloads (> 10 MiB) in decodeXmlGzipBase64', () => {
    const validXml = '<NFSe><infNFSe><nNFSe>123</nNFSe></infNFSe></NFSe>'
    const validGzipB64 = gzipSync(Buffer.from(validXml, 'utf8')).toString('base64')
    expect(decodeXmlGzipBase64(validGzipB64)).toBe(validXml)

    // 10 MiB + 1 KiB of repeated bytes compresses to a tiny gzip bomb
    const oversizedPayload = Buffer.alloc(10 * 1024 * 1024 + 1024, 'A')
    const oversizedGzipB64 = gzipSync(oversizedPayload).toString('base64')
    expect(() => decodeXmlGzipBase64(oversizedGzipB64)).toThrow()
  })
})
