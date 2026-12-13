import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { parseNfseXml, validateCnpj, validateCpf, type A1Certificate } from 'open-nfse'
import type {
  AppEnvironment,
  CancelNoteInput,
  ConnectionTestResult,
  CreateEmitterInput,
  EmitNoteInput,
  Emitter,
  FiscalNote,
  ListNotesFilter,
  NoteStatus,
  SaveServiceTemplateInput,
  SaveTakerInput,
  ServiceTemplate,
  SimplesOption,
  SimplesRegime,
  Taker,
  UpdateCertificateInput,
  UpdateEmitterInput
} from '@shared/types'
import type { LocalVault } from '../security/vault'
import { extractCertificateInfo, parseA1Certificate } from './certificate'
import { buildAndSignDps } from './dps'
import { buildAndSignCancelEvent } from './events'
import { buildMonthlyAccountingZip, type ExportableNoteRow } from './export'
import { classifyEmissionResponse, extractSefinErrors, formatSefinErrors } from './outcome'
import { decodeXmlGzipBase64, SefinClient } from './sefin'

const RECONCILE_404_WINDOW_MS = 15 * 60 * 1000

// SQLite não tem noção de fuso horário: os filtros de mês usam uma janela fixa
// de -3 horas assumindo horário de Brasília, sem depender do fuso da máquina.
const BRAZIL_UTC_OFFSET_SQL = '-3 hours'

interface EmitterRow {
  id: string
  name: string
  document: string
  city_code: string
  municipal_registration: string | null
  service_item: string
  municipal_tax_code: string | null
  iss_rate: number | null
  simples_option: SimplesOption
  simples_regime: SimplesRegime | null
  dps_serie: string
  next_dps_number: number
  next_dps_number_homolog: number
  next_dps_number_prod: number
  environment: AppEnvironment
  cert_ciphertext: string | null
  cert_subject: string | null
  cert_valid_until: string | null
  created_at: string
  updated_at: string
}

interface TakerRow {
  id: string
  emitter_id: string
  name: string
  document: string
  email: string | null
  created_at: string
  updated_at: string
}

interface ServiceTemplateRow {
  id: string
  emitter_id: string
  title: string
  service_item: string
  municipal_tax_code: string | null
  description: string
  default_amount_cents: number | null
  created_at: string
  updated_at: string
}

interface FiscalNoteRow {
  id: string
  emitter_id: string
  environment: AppEnvironment
  status: NoteStatus
  dps_id: string
  dps_serie: string
  dps_number: number
  nfse_number: string | null
  access_key: string | null
  amount_cents: number
  description: string
  service_item: string
  municipal_tax_code: string | null
  taker_name: string
  taker_document: string
  taker_email: string | null
  dps_xml: string | null
  nfse_xml: string | null
  cancel_event_xml: string | null
  cancel_reason: string | null
  danfse_pdf: Uint8Array | null
  error_message: string | null
  issued_at: string | null
  canceled_at: string | null
  created_at: string
  updated_at: string
}

function mapEmitter(row: EmitterRow): Emitter {
  return {
    id: row.id,
    name: row.name,
    document: row.document,
    cityCode: row.city_code,
    municipalRegistration: row.municipal_registration,
    serviceItem: row.service_item,
    municipalTaxCode: row.municipal_tax_code,
    issRate: row.iss_rate,
    simplesOption: row.simples_option,
    simplesRegime: row.simples_regime,
    dpsSerie: row.dps_serie,
    nextDpsNumber: row.environment === 'production' ? row.next_dps_number_prod : row.next_dps_number_homolog,
    environment: row.environment,
    certSubject: row.cert_subject,
    certValidUntil: row.cert_valid_until,
    hasCertificate: Boolean(row.cert_ciphertext),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function mapTaker(row: TakerRow): Taker {
  return {
    id: row.id,
    emitterId: row.emitter_id,
    name: row.name,
    document: row.document,
    email: row.email,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function mapTemplate(row: ServiceTemplateRow): ServiceTemplate {
  return {
    id: row.id,
    emitterId: row.emitter_id,
    title: row.title,
    serviceItem: row.service_item,
    municipalTaxCode: row.municipal_tax_code,
    description: row.description,
    defaultAmountCents: row.default_amount_cents,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function mapNote(row: FiscalNoteRow): FiscalNote {
  return {
    id: row.id,
    emitterId: row.emitter_id,
    environment: row.environment,
    status: row.status,
    dpsId: row.dps_id,
    dpsSerie: row.dps_serie,
    dpsNumber: row.dps_number,
    nfseNumber: row.nfse_number,
    accessKey: row.access_key,
    amountCents: row.amount_cents,
    description: row.description,
    serviceItem: row.service_item,
    municipalTaxCode: row.municipal_tax_code,
    takerName: row.taker_name,
    takerDocument: row.taker_document,
    takerEmail: row.taker_email,
    cancelReason: row.cancel_reason,
    hasDpsXml: Boolean(row.dps_xml),
    hasNfseXml: Boolean(row.nfse_xml),
    hasCancelEventXml: Boolean(row.cancel_event_xml),
    hasDanfsePdf: Boolean(row.danfse_pdf && row.danfse_pdf.byteLength > 0),
    errorMessage: row.error_message,
    issuedAt: row.issued_at,
    canceledAt: row.canceled_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function validateDocumentDigits(raw: string, label: string): string {
  const digits = raw.replace(/\D/g, '')
  if (digits.length === 14) {
    try {
      validateCnpj(digits)
    } catch {
      throw new Error(`CNPJ do ${label} inválido.`)
    }
    return digits
  }
  if (digits.length === 11) {
    try {
      validateCpf(digits)
    } catch {
      throw new Error(`CPF do ${label} inválido.`)
    }
    return digits
  }
  throw new Error(`Documento do ${label} deve ser um CPF (11 dígitos) ou CNPJ (14 dígitos).`)
}

function validateCityCodeDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (digits.length !== 7) {
    throw new Error('Código do município (IBGE) deve conter exatamente 7 dígitos.')
  }
  return digits
}

/**
 * E-mail do tomador: `undefined` mantém o valor atual, `null` ou string vazia limpam.
 */
function resolveTakerEmail(email: string | null | undefined, current: string | null): string | null {
  if (email === undefined) return current
  return email?.trim() || null
}

function sanitizeFileToken(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'arquivo'
}

function validateServiceItemDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (digits.length !== 6) {
    throw new Error('Código de tributação nacional (cTribNac) deve conter 6 dígitos (ex: 010701).')
  }
  return digits
}

function extractNfseMetadata(nfseXml: string): { nfseNumber: string | null; accessKey: string | null } {
  try {
    const parsed = parseNfseXml(nfseXml)
    return {
      nfseNumber: parsed.infNFSe.nNFSe || null,
      accessKey: parsed.infNFSe.chaveAcesso || null
    }
  } catch {
    const numMatch = nfseXml.match(/<nNFSe>([^<]+)<\/nNFSe>/)
    const idMatch = nfseXml.match(/Id="NFS([^"]+)"/)
    return {
      nfseNumber: numMatch?.[1] ?? null,
      accessKey: idMatch?.[1] ?? null
    }
  }
}

export class NotaDeskService {
  private readonly db: DatabaseSync
  private readonly vault: LocalVault
  private readonly sefin: SefinClient

  constructor(db: DatabaseSync, vault: LocalVault, sefin: SefinClient = new SefinClient()) {
    this.db = db
    this.vault = vault
    this.sefin = sefin
  }

  // -------------------- EMITTERS --------------------

  public listEmitters(): Emitter[] {
    const rows = this.db.prepare('SELECT * FROM emitters ORDER BY created_at ASC').all() as unknown as EmitterRow[]
    return rows.map(mapEmitter)
  }

  private getEmitterRow(emitterId: string): EmitterRow {
    const row = this.db.prepare('SELECT * FROM emitters WHERE id = ?').get(emitterId) as unknown as
      EmitterRow | undefined
    if (!row) throw new Error('Emissor não encontrado.')
    return row
  }

  private loadEmitterCertificate(emitter: EmitterRow): A1Certificate {
    if (!emitter.cert_ciphertext) {
      throw new Error('Nenhum certificado A1 configurado para este emissor.')
    }
    const secret = this.vault.decryptSecret(emitter.cert_ciphertext)
    return parseA1Certificate(secret.pfxBase64, secret.password)
  }

  public createEmitter(input: CreateEmitterInput): Emitter {
    const cleanDoc = validateDocumentDigits(input.document, 'emissor')
    const cleanCity = validateCityCodeDigits(input.cityCode)
    const cleanService = validateServiceItemDigits(input.serviceItem)

    const cert = parseA1Certificate(input.pfxBase64, input.pfxPassword)
    const info = extractCertificateInfo(cert)
    if (info.isExpired) {
      throw new Error('O certificado A1 informado está expirado.')
    }

    const ciphertext = this.vault.encryptSecret({
      pfxBase64: input.pfxBase64,
      password: input.pfxPassword
    })

    const id = randomUUID()
    const now = new Date().toISOString()
    const initialDps = Math.max(1, Math.round(input.nextDpsNumber ?? 1))

    this.db
      .prepare(
        `INSERT INTO emitters (
          id, name, document, city_code, municipal_registration, service_item,
          municipal_tax_code, iss_rate, simples_option, simples_regime,
          dps_serie, next_dps_number, next_dps_number_homolog, next_dps_number_prod, environment,
          cert_ciphertext, cert_subject, cert_valid_until, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'homologation', ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.name.trim(),
        cleanDoc,
        cleanCity,
        input.municipalRegistration?.trim() || null,
        cleanService,
        input.municipalTaxCode?.trim() || null,
        input.issRate ?? null,
        input.simplesOption,
        input.simplesOption === '3' ? (input.simplesRegime ?? '1') : null,
        (input.dpsSerie?.replace(/\D/g, '') || '2').slice(0, 5),
        initialDps,
        initialDps,
        ciphertext,
        info.subject,
        info.validUntil,
        now,
        now
      )

    return mapEmitter(this.getEmitterRow(id))
  }

  public updateEmitter(input: UpdateEmitterInput): Emitter {
    const current = this.getEmitterRow(input.id)
    const nextEnv = input.environment ?? current.environment
    const nextSimples = input.simplesOption ?? current.simples_option
    const nextRegime =
      nextSimples === '3'
        ? ((input.simplesRegime !== undefined ? input.simplesRegime : current.simples_regime) ?? '1')
        : null
    const nextCity = input.cityCode ? validateCityCodeDigits(input.cityCode) : current.city_code
    const nextService = input.serviceItem ? validateServiceItemDigits(input.serviceItem) : current.service_item

    let nextHomolog = current.next_dps_number_homolog
    let nextProd = current.next_dps_number_prod
    if (input.nextDpsNumber !== undefined) {
      const safeNum = Math.max(1, Math.round(input.nextDpsNumber))
      if (nextEnv === 'production') {
        nextProd = safeNum
      } else {
        nextHomolog = safeNum
      }
    }
    const activeDpsNumber = nextEnv === 'production' ? nextProd : nextHomolog

    this.db
      .prepare(
        `UPDATE emitters
         SET name = ?, city_code = ?, municipal_registration = ?, service_item = ?,
             municipal_tax_code = ?, iss_rate = ?, simples_option = ?, simples_regime = ?,
             dps_serie = ?, next_dps_number = ?, next_dps_number_homolog = ?, next_dps_number_prod = ?,
             environment = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        input.name?.trim() || current.name,
        nextCity,
        input.municipalRegistration !== undefined
          ? input.municipalRegistration?.trim() || null
          : current.municipal_registration,
        nextService,
        input.municipalTaxCode !== undefined ? input.municipalTaxCode?.trim() || null : current.municipal_tax_code,
        input.issRate !== undefined ? input.issRate : current.iss_rate,
        nextSimples,
        nextRegime,
        input.dpsSerie ? input.dpsSerie.replace(/\D/g, '').slice(0, 5) || '2' : current.dps_serie,
        activeDpsNumber,
        nextHomolog,
        nextProd,
        nextEnv,
        new Date().toISOString(),
        current.id
      )

    return mapEmitter(this.getEmitterRow(current.id))
  }

  public updateEmitterCertificate(input: UpdateCertificateInput): Emitter {
    const current = this.getEmitterRow(input.emitterId)
    const cert = parseA1Certificate(input.pfxBase64, input.pfxPassword)
    const info = extractCertificateInfo(cert)
    if (info.isExpired) {
      throw new Error('O certificado A1 informado está expirado.')
    }
    if (info.document && info.document !== current.document) {
      throw new Error('O certificado A1 selecionado pertence a outro CPF/CNPJ e não corresponde ao emissor atual.')
    }

    const ciphertext = this.vault.encryptSecret({
      pfxBase64: input.pfxBase64,
      password: input.pfxPassword
    })

    this.db
      .prepare(
        `UPDATE emitters
         SET cert_ciphertext = ?, cert_subject = ?, cert_valid_until = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(ciphertext, info.subject, info.validUntil, new Date().toISOString(), current.id)

    return mapEmitter(this.getEmitterRow(current.id))
  }

  public deleteEmitter(emitterId: string): void {
    this.db.prepare('DELETE FROM emitters WHERE id = ?').run(emitterId)
  }

  public async testSefinConnection(emitterId: string): Promise<ConnectionTestResult> {
    const emitter = this.getEmitterRow(emitterId)
    const cert = this.loadEmitterCertificate(emitter)
    return this.sefin.testConnection(emitter.environment, cert)
  }

  // -------------------- TAKERS --------------------

  public listTakers(emitterId: string): Taker[] {
    const rows = this.db
      .prepare('SELECT * FROM takers WHERE emitter_id = ? ORDER BY name ASC')
      .all(emitterId) as unknown as TakerRow[]
    return rows.map(mapTaker)
  }

  public saveTaker(input: SaveTakerInput): Taker {
    const now = new Date().toISOString()
    const cleanDoc = validateDocumentDigits(input.document, 'tomador')

    if (input.id) {
      const current = this.db
        .prepare('SELECT * FROM takers WHERE id = ? AND emitter_id = ?')
        .get(input.id, input.emitterId) as unknown as TakerRow | undefined
      if (!current) {
        throw new Error('Tomador não encontrado.')
      }
      this.db
        .prepare(`UPDATE takers SET name = ?, document = ?, email = ?, updated_at = ? WHERE id = ? AND emitter_id = ?`)
        .run(input.name.trim(), cleanDoc, resolveTakerEmail(input.email, current.email), now, input.id, input.emitterId)
      const row = this.db.prepare('SELECT * FROM takers WHERE id = ?').get(input.id) as unknown as TakerRow | undefined
      if (!row) throw new Error('Tomador não encontrado.')
      return mapTaker(row)
    }

    const existing = this.db
      .prepare('SELECT * FROM takers WHERE emitter_id = ? AND document = ?')
      .get(input.emitterId, cleanDoc) as unknown as TakerRow | undefined

    if (existing) {
      this.db
        .prepare('UPDATE takers SET name = ?, email = ?, updated_at = ? WHERE id = ?')
        .run(input.name.trim(), resolveTakerEmail(input.email, existing.email), now, existing.id)
      const updated = this.db.prepare('SELECT * FROM takers WHERE id = ?').get(existing.id) as unknown as TakerRow
      return mapTaker(updated)
    }

    const id = randomUUID()
    this.db
      .prepare(
        `INSERT INTO takers (id, emitter_id, name, document, email, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, input.emitterId, input.name.trim(), cleanDoc, input.email?.trim() || null, now, now)

    const row = this.db.prepare('SELECT * FROM takers WHERE id = ?').get(id) as unknown as TakerRow
    return mapTaker(row)
  }

  public deleteTaker(takerId: string): void {
    this.db.prepare('DELETE FROM takers WHERE id = ?').run(takerId)
  }

  // -------------------- SERVICE TEMPLATES --------------------

  public listServiceTemplates(emitterId: string): ServiceTemplate[] {
    const rows = this.db
      .prepare('SELECT * FROM service_templates WHERE emitter_id = ? ORDER BY title ASC')
      .all(emitterId) as unknown as ServiceTemplateRow[]
    return rows.map(mapTemplate)
  }

  public saveServiceTemplate(input: SaveServiceTemplateInput): ServiceTemplate {
    const now = new Date().toISOString()
    const cleanService = validateServiceItemDigits(input.serviceItem)

    if (input.id) {
      const result = this.db
        .prepare(
          `UPDATE service_templates
           SET title = ?, service_item = ?, municipal_tax_code = ?, description = ?, default_amount_cents = ?, updated_at = ?
           WHERE id = ? AND emitter_id = ?`
        )
        .run(
          input.title.trim(),
          cleanService,
          input.municipalTaxCode?.trim() || null,
          input.description.trim(),
          input.defaultAmountCents ?? null,
          now,
          input.id,
          input.emitterId
        )
      if (result.changes === 0) {
        throw new Error('Modelo de serviço não encontrado.')
      }
      const row = this.db.prepare('SELECT * FROM service_templates WHERE id = ?').get(input.id) as unknown as
        ServiceTemplateRow | undefined
      if (!row) throw new Error('Modelo de serviço não encontrado.')
      return mapTemplate(row)
    }

    const id = randomUUID()
    this.db
      .prepare(
        `INSERT INTO service_templates
         (id, emitter_id, title, service_item, municipal_tax_code, description, default_amount_cents, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.emitterId,
        input.title.trim(),
        cleanService,
        input.municipalTaxCode?.trim() || null,
        input.description.trim(),
        input.defaultAmountCents ?? null,
        now,
        now
      )

    const row = this.db.prepare('SELECT * FROM service_templates WHERE id = ?').get(id) as unknown as ServiceTemplateRow
    return mapTemplate(row)
  }

  public deleteServiceTemplate(templateId: string): void {
    this.db.prepare('DELETE FROM service_templates WHERE id = ?').run(templateId)
  }

  // -------------------- FISCAL NOTES --------------------

  public listNotes(filter: ListNotesFilter): FiscalNote[] {
    const clauses: string[] = ['emitter_id = ?']
    const params: (string | number)[] = [filter.emitterId]

    if (filter.status && filter.status !== 'all') {
      clauses.push('status = ?')
      params.push(filter.status)
    }
    if (filter.environment && filter.environment !== 'all') {
      clauses.push('environment = ?')
      params.push(filter.environment)
    }
    if (filter.month && /^\d{4}-\d{2}$/.test(filter.month)) {
      // Recorte do mês em horário de Brasília (UTC-3 fixo, ver BRAZIL_UTC_OFFSET_SQL).
      clauses.push(`strftime('%Y-%m', datetime(COALESCE(issued_at, created_at), '${BRAZIL_UTC_OFFSET_SQL}')) = ?`)
      params.push(filter.month)
    }
    if (filter.search && filter.search.trim()) {
      const q = `%${filter.search.trim()}%`
      clauses.push(
        '(taker_name LIKE ? OR taker_document LIKE ? OR nfse_number LIKE ? OR description LIKE ? OR access_key LIKE ?)'
      )
      params.push(q, q, q, q, q)
    }

    const sql = `SELECT * FROM fiscal_notes WHERE ${clauses.join(' AND ')} ORDER BY created_at DESC LIMIT 500`
    const rows = this.db.prepare(sql).all(...params) as unknown as FiscalNoteRow[]
    return rows.map(mapNote)
  }

  public getNote(noteId: string): FiscalNote | null {
    const row = this.db.prepare('SELECT * FROM fiscal_notes WHERE id = ?').get(noteId) as unknown as
      FiscalNoteRow | undefined
    return row ? mapNote(row) : null
  }

  /**
   * Notas em `processing` antigas o suficiente para reconciliar em background.
   * Ignora as recém-criadas para não competir com a transmissão em andamento.
   */
  public listPendingReconciliation(maxAgeMs: number, limit = 5): FiscalNote[] {
    const cutoff = new Date(Date.now() - maxAgeMs).toISOString()
    const rows = this.db
      .prepare(
        `SELECT * FROM fiscal_notes WHERE status = 'processing' AND created_at <= ? ORDER BY created_at ASC LIMIT ?`
      )
      .all(cutoff, limit) as unknown as FiscalNoteRow[]
    return rows.map(mapNote)
  }

  private getNoteRow(noteId: string): FiscalNoteRow {
    const row = this.db.prepare('SELECT * FROM fiscal_notes WHERE id = ?').get(noteId) as unknown as
      FiscalNoteRow | undefined
    if (!row) throw new Error('Nota fiscal não encontrada.')
    return row
  }

  /**
   * Emite uma NFS-e de forma segura e anti-duplicidade:
   * 1. Reserva atomicamente o número sequencial nDPS no SQLite.
   * 2. Monta e assina a DPS com o certificado A1 em memória.
   * 3. Persiste a nota em estado `processing` ANTES de transmitir à SEFIN.
   * 4. Transmite via mTLS e classifica deterministicamente o retorno (`issued`, `rejected` ou `processing`).
   */
  public async emitNote(input: EmitNoteInput): Promise<FiscalNote> {
    const emitter = this.getEmitterRow(input.emitterId)
    const certificate = this.loadEmitterCertificate(emitter)

    if (input.saveTaker) {
      try {
        this.saveTaker({
          emitterId: emitter.id,
          name: input.takerName,
          document: input.takerDocument,
          email: input.takerEmail
        })
      } catch {
        // Do not block emission if optional taker save fails
      }
    }

    const competenceDate = input.competenceDate ? new Date(`${input.competenceDate}T12:00:00`) : new Date()
    const noteId = randomUUID()
    const now = new Date().toISOString()

    // Atomically reserve nDPS, build/sign DPS, and persist `processing` note in one transaction.
    // If validation or signing fails, the rollback guarantees no nDPS number is burned.
    let signedXml: string
    let emitEnv: AppEnvironment
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const fresh = this.getEmitterRow(emitter.id)
      emitEnv = fresh.environment
      const isProd = emitEnv === 'production'
      const reservedNumber = isProd ? fresh.next_dps_number_prod : fresh.next_dps_number_homolog

      const built = buildAndSignDps(
        {
          environment: fresh.environment,
          emitterDocument: fresh.document,
          emitterCityCode: fresh.city_code,
          emitterMunicipalRegistration: fresh.municipal_registration,
          simplesOption: fresh.simples_option,
          simplesRegime: fresh.simples_regime,
          issRate: fresh.iss_rate,
          dpsSerie: fresh.dps_serie,
          dpsNumber: reservedNumber,
          takerName: input.takerName,
          takerDocument: input.takerDocument,
          takerEmail: input.takerEmail,
          serviceItem: input.serviceItem,
          municipalTaxCode: input.municipalTaxCode,
          description: input.description,
          amountCents: input.amountCents,
          competenceDate
        },
        certificate
      )
      signedXml = built.signedXml

      const nextNum = reservedNumber + 1
      if (isProd) {
        this.db
          .prepare('UPDATE emitters SET next_dps_number = ?, next_dps_number_prod = ?, updated_at = ? WHERE id = ?')
          .run(nextNum, nextNum, now, emitter.id)
      } else {
        this.db
          .prepare('UPDATE emitters SET next_dps_number = ?, next_dps_number_homolog = ?, updated_at = ? WHERE id = ?')
          .run(nextNum, nextNum, now, emitter.id)
      }

      // Persist in `processing` BEFORE transmitting to SEFIN
      this.db
        .prepare(
          `INSERT INTO fiscal_notes (
            id, emitter_id, environment, status, dps_id, dps_serie, dps_number,
            amount_cents, description, service_item, municipal_tax_code,
            taker_name, taker_document, taker_email, dps_xml, created_at, updated_at
          ) VALUES (?, ?, ?, 'processing', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          noteId,
          fresh.id,
          fresh.environment,
          built.dpsId,
          fresh.dps_serie,
          reservedNumber,
          input.amountCents,
          input.description.trim(),
          input.serviceItem.replace(/\D/g, ''),
          input.municipalTaxCode?.trim() || null,
          input.takerName.trim(),
          input.takerDocument.replace(/\D/g, ''),
          input.takerEmail?.trim() || null,
          signedXml,
          now,
          now
        )

      this.db.exec('COMMIT')
    } catch (err) {
      this.db.exec('ROLLBACK')
      throw err
    }

    try {
      const response = await this.sefin.postDps(emitEnv, signedXml, certificate)
      const outcome = classifyEmissionResponse(response.statusCode, response.json, response.bodyText)

      if (outcome.kind === 'issued') {
        // O XML oficial pode vir corrompido: já temos a autorização (chave), então não
        // podemos classificar isso como falha de comunicação. Marca como `issued` e
        // deixa o download do XML para "Atualizar status".
        let nfseXml: string | null = null
        let meta: { nfseNumber: string | null; accessKey: string | null } = { nfseNumber: null, accessKey: null }
        let xmlDecodeFailed = false

        if (outcome.nfseXmlGZipB64) {
          try {
            nfseXml = decodeXmlGzipBase64(outcome.nfseXmlGZipB64)
            meta = extractNfseMetadata(nfseXml)
          } catch {
            xmlDecodeFailed = true
          }
        }

        const accessKey = outcome.accessKey ?? meta.accessKey
        const issuedNow = new Date().toISOString()
        const issuedError = xmlDecodeFailed
          ? 'Nota autorizada, mas o XML oficial ainda não pôde ser decodificado. Use "Atualizar status" para baixar novamente.'
          : null

        this.db
          .prepare(
            `UPDATE fiscal_notes
             SET status = 'issued', nfse_number = ?, access_key = ?, nfse_xml = ?, error_message = ?,
                 issued_at = ?, updated_at = ?
             WHERE id = ?`
          )
          .run(meta.nfseNumber, accessKey, nfseXml, issuedError, issuedNow, issuedNow, noteId)
      } else if (outcome.kind === 'rejected') {
        this.db
          .prepare(`UPDATE fiscal_notes SET status = 'rejected', error_message = ?, updated_at = ? WHERE id = ?`)
          .run(outcome.errorMessage ?? 'Nota recusada pela SEFIN.', new Date().toISOString(), noteId)
      } else {
        // Unknown / transient: keep in `processing` to block accidental duplicate
        this.db
          .prepare(`UPDATE fiscal_notes SET error_message = ?, updated_at = ? WHERE id = ?`)
          .run(outcome.errorMessage ?? 'Aguardando confirmação da SEFIN.', new Date().toISOString(), noteId)
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? `Falha de comunicação com a SEFIN (${err.message}). A nota permanece em processamento para evitar duplicidade — clique em "Atualizar status".`
          : 'Falha de comunicação com a SEFIN. Clique em "Atualizar status" para reconciliar.'
      this.db
        .prepare(`UPDATE fiscal_notes SET error_message = ?, updated_at = ? WHERE id = ?`)
        .run(message, new Date().toISOString(), noteId)
    }

    return mapNote(this.getNoteRow(noteId))
  }

  /**
   * Reconcilia uma nota em `processing` consultando GET /dps/{dps_id} e GET /nfse/{chave}.
   * Se a SEFIN retornar 404 após a janela de segurança de 15 minutos, marca como `rejected`.
   */
  public async reconcileNote(noteId: string): Promise<FiscalNote> {
    const note = this.getNoteRow(noteId)
    if (note.status !== 'processing') {
      return mapNote(note)
    }

    const emitter = this.getEmitterRow(note.emitter_id)
    const certificate = this.loadEmitterCertificate(emitter)

    const dpsRes = await this.sefin.getDpsStatus(note.environment, note.dps_id, certificate)
    const now = new Date().toISOString()

    if (dpsRes.statusCode >= 200 && dpsRes.statusCode < 300) {
      const body = dpsRes.json as Record<string, unknown> | null
      const accessKey =
        (typeof body?.chaveAcesso === 'string' ? body.chaveAcesso : undefined) ??
        (typeof body?.ChaveAcesso === 'string' ? body.ChaveAcesso : undefined) ??
        note.access_key

      if (accessKey) {
        let nfseXml: string | null = note.nfse_xml
        let nfseNumber: string | null = note.nfse_number

        const nfseRes = await this.sefin.getNfseByKey(note.environment, accessKey, certificate)
        if (nfseRes.statusCode >= 200 && nfseRes.statusCode < 300) {
          const nfseBody = nfseRes.json as Record<string, unknown> | null
          const gzipB64 =
            (typeof nfseBody?.nfseXmlGZipB64 === 'string' ? nfseBody.nfseXmlGZipB64 : undefined) ??
            (typeof nfseBody?.NfseXmlGZipB64 === 'string' ? nfseBody.NfseXmlGZipB64 : undefined)
          if (gzipB64) {
            nfseXml = decodeXmlGzipBase64(gzipB64)
            const meta = extractNfseMetadata(nfseXml)
            nfseNumber = meta.nfseNumber ?? nfseNumber
          }
        }

        this.db
          .prepare(
            `UPDATE fiscal_notes
             SET status = 'issued', nfse_number = ?, access_key = ?, nfse_xml = ?,
                 error_message = NULL, issued_at = COALESCE(issued_at, ?), updated_at = ?
             WHERE id = ?`
          )
          .run(nfseNumber, accessKey, nfseXml, now, now, note.id)

        return mapNote(this.getNoteRow(note.id))
      }
    }

    if (dpsRes.statusCode === 404) {
      const ageMs = Date.now() - new Date(note.created_at).getTime()
      if (ageMs >= RECONCILE_404_WINDOW_MS) {
        this.db
          .prepare(
            `UPDATE fiscal_notes
             SET status = 'rejected',
                 error_message = 'DPS não localizada na SEFIN após a janela de segurança de 15 minutos. Você pode reemitir com segurança.',
                 updated_at = ?
             WHERE id = ?`
          )
          .run(now, note.id)
      } else {
        const remainingMin = Math.ceil((RECONCILE_404_WINDOW_MS - ageMs) / 60_000)
        this.db
          .prepare(`UPDATE fiscal_notes SET error_message = ?, updated_at = ? WHERE id = ?`)
          .run(
            `DPS ainda não localizada na SEFIN. Aguarde até ${remainingMin} min antes de reemitir para evitar duplicidade.`,
            now,
            note.id
          )
      }
      return mapNote(this.getNoteRow(note.id))
    }

    const errors = extractSefinErrors(dpsRes.json)
    const msg = formatSefinErrors(errors, `Consulta na SEFIN retornou HTTP ${dpsRes.statusCode}.`)
    this.db.prepare('UPDATE fiscal_notes SET error_message = ?, updated_at = ? WHERE id = ?').run(msg, now, note.id)
    return mapNote(this.getNoteRow(note.id))
  }

  /**
   * Cancela oficialmente uma NFS-e (evento 101101) com verificação idempotente.
   */
  public async cancelNote(input: CancelNoteInput): Promise<FiscalNote> {
    const note = this.getNoteRow(input.noteId)
    if (note.status === 'canceled') {
      return mapNote(note)
    }
    if (note.status !== 'issued' || !note.access_key) {
      throw new Error('Apenas notas autorizadas com chave de acesso podem ser canceladas.')
    }

    const emitter = this.getEmitterRow(note.emitter_id)
    const certificate = this.loadEmitterCertificate(emitter)

    const signedEventXml = buildAndSignCancelEvent(
      {
        accessKey: note.access_key,
        emitterDocument: emitter.document,
        environment: note.environment,
        justificationCode: input.justificationCode,
        reason: input.reason
      },
      certificate
    )

    const res = await this.sefin.postCancelEvent(note.environment, note.access_key, signedEventXml, certificate)
    const now = new Date().toISOString()

    if (res.statusCode >= 200 && res.statusCode < 300) {
      const body = res.json as Record<string, unknown> | null
      const gzipB64 =
        (typeof body?.eventoXmlGZipB64 === 'string' ? body.eventoXmlGZipB64 : undefined) ??
        (typeof body?.EventoXmlGZipB64 === 'string' ? body.EventoXmlGZipB64 : undefined)
      const eventXml = gzipB64 ? decodeXmlGzipBase64(gzipB64) : signedEventXml

      this.db
        .prepare(
          `UPDATE fiscal_notes
           SET status = 'canceled', cancel_event_xml = ?, cancel_reason = ?, danfse_pdf = NULL, canceled_at = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(eventXml, input.reason.trim(), now, now, note.id)

      return mapNote(this.getNoteRow(note.id))
    }

    // Idempotency check: maybe the cancel event was already registered on SEFIN
    const check = await this.sefin.getCancelEvent(note.environment, note.access_key, certificate)
    if (check.statusCode >= 200 && check.statusCode < 300) {
      const body = check.json as Record<string, unknown> | null
      const gzipB64 =
        (typeof body?.eventoXmlGZipB64 === 'string' ? body.eventoXmlGZipB64 : undefined) ??
        (typeof body?.EventoXmlGZipB64 === 'string' ? body.EventoXmlGZipB64 : undefined)
      const eventXml = gzipB64 ? decodeXmlGzipBase64(gzipB64) : signedEventXml

      this.db
        .prepare(
          `UPDATE fiscal_notes
           SET status = 'canceled', cancel_event_xml = ?, cancel_reason = ?, danfse_pdf = NULL, canceled_at = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(eventXml, input.reason.trim(), now, now, note.id)

      return mapNote(this.getNoteRow(note.id))
    }

    const errors = extractSefinErrors(res.json)
    throw new Error(formatSefinErrors(errors, `Falha ao cancelar nota na SEFIN (HTTP ${res.statusCode}).`))
  }

  public getNoteXml(noteId: string): { fileName: string; xml: string } {
    const note = this.getNoteRow(noteId)
    const xml = note.nfse_xml ?? note.dps_xml
    if (!xml) {
      throw new Error('XML ainda não disponível para esta nota.')
    }
    const fileName = note.nfse_number
      ? `NFSe_${sanitizeFileToken(note.nfse_number)}_${sanitizeFileToken(note.access_key ?? note.id)}.xml`
      : `DPS_${sanitizeFileToken(note.dps_serie)}_${note.dps_number}.xml`
    return { fileName, xml }
  }

  public async getOrFetchDanfsePdf(noteId: string): Promise<{ fileName: string; pdf: Buffer }> {
    const note = this.getNoteRow(noteId)
    if (!note.access_key) {
      throw new Error('Esta nota ainda não possui chave de acesso para gerar o DANFSe.')
    }

    const fileName = note.nfse_number
      ? `DANFSe_${sanitizeFileToken(note.nfse_number)}.pdf`
      : `DANFSe_${sanitizeFileToken(note.access_key)}.pdf`

    if (note.danfse_pdf && note.danfse_pdf.byteLength > 0) {
      return { fileName, pdf: Buffer.from(note.danfse_pdf) }
    }

    const emitter = this.getEmitterRow(note.emitter_id)
    const certificate = this.loadEmitterCertificate(emitter)
    const res = await this.sefin.fetchDanfsePdf(note.environment, note.access_key, certificate)

    if (res.statusCode < 200 || res.statusCode >= 300 || res.bodyBuffer.byteLength === 0) {
      const errors = extractSefinErrors(res.json)
      throw new Error(
        formatSefinErrors(
          errors,
          `Não foi possível baixar o DANFSe no ADN (HTTP ${res.statusCode}). Tente novamente em alguns instantes.`
        )
      )
    }

    if (res.bodyBuffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
      const errors = extractSefinErrors(res.json)
      throw new Error(
        formatSefinErrors(
          errors,
          'O ADN não retornou um arquivo PDF válido para o DANFSe. Tente novamente em alguns instantes.'
        )
      )
    }

    this.db
      .prepare('UPDATE fiscal_notes SET danfse_pdf = ?, updated_at = ? WHERE id = ?')
      .run(res.bodyBuffer, new Date().toISOString(), note.id)

    return { fileName, pdf: res.bodyBuffer }
  }

  public async generateMonthlyZip(
    emitterId: string,
    month: string,
    environment: AppEnvironment = 'production'
  ): Promise<{ buffer: Buffer; defaultFileName: string; noteCount: number }> {
    if (!/^\d{4}-\d{2}$/.test(month)) {
      throw new Error('Mês inválido. Use o formato AAAA-MM.')
    }
    const emitter = this.getEmitterRow(emitterId)
    const rows = this.db
      .prepare(
        `SELECT id, environment, status, dps_serie, dps_number, nfse_number, access_key,
                amount_cents, description, service_item, taker_name, taker_document,
                nfse_xml, cancel_event_xml, issued_at, canceled_at, created_at
         FROM fiscal_notes
         WHERE emitter_id = ?
           AND environment = ?
           AND strftime('%Y-%m', datetime(COALESCE(issued_at, created_at), '${BRAZIL_UTC_OFFSET_SQL}')) = ?
           AND status IN ('issued', 'canceled')
         ORDER BY created_at ASC`
      )
      .all(emitterId, environment, month) as unknown as ExportableNoteRow[]

    const buffer = await buildMonthlyAccountingZip(emitter.name, month, rows)
    const safeName = emitter.name.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32) || 'emissor'
    const envSuffix = environment === 'homologation' ? '_teste' : ''
    return {
      buffer,
      defaultFileName: `NotaDesk_${safeName}_${month}${envSuffix}.zip`,
      noteCount: rows.length
    }
  }
}
