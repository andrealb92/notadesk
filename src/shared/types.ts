export type AppEnvironment = 'homologation' | 'production'
export type VaultMode = 'system' | 'passphrase'
export type AppTheme = 'light' | 'dark'

/**
 * Situação perante o Simples Nacional (opSimpNac):
 * '1' = Não Optante
 * '2' = Optante - Microempreendedor Individual (MEI)
 * '3' = Optante - Microempresa ou Empresa de Pequeno Porte (ME/EPP)
 */
export type SimplesOption = '1' | '2' | '3'

/**
 * Regime de Apuração Tributária pelo Simples Nacional (regApTribSN):
 * '1' = Regime de apuração dos tributos federais e municipal pelo SN
 * '2' = Regime de apuração dos tributos federais pelo SN e ISSQN pela NFS-e
 * '3' = Regime de apuração dos tributos federais e municipal pela NFS-e
 */
export type SimplesRegime = '1' | '2' | '3'

export type NoteStatus = 'processing' | 'issued' | 'rejected' | 'canceled'

/**
 * Código de justificativa de cancelamento (evento 101101):
 * '1' = Erro na emissão
 * '2' = Serviço não prestado
 * '9' = Outros
 */
export type CancelJustificationCode = '1' | '2' | '9'

export interface VaultStatus {
  mode: VaultMode
  locked: boolean
  keyUnreadable: boolean
  autoLockMinutes: number
  theme: AppTheme
  safeStorageAvailable: boolean
  usingPlainFallback: boolean
}

export interface CertificateInfo {
  subject: string
  commonName: string
  document: string | null
  validFrom: string
  validUntil: string
  daysRemaining: number
  isExpired: boolean
}

export interface Emitter {
  id: string
  name: string
  document: string
  cityCode: string
  municipalRegistration: string | null
  serviceItem: string
  municipalTaxCode: string | null
  issRate: number | null
  simplesOption: SimplesOption
  simplesRegime: SimplesRegime | null
  dpsSerie: string
  nextDpsNumber: number
  environment: AppEnvironment
  certSubject: string | null
  certValidUntil: string | null
  hasCertificate: boolean
  createdAt: string
  updatedAt: string
}

export interface CreateEmitterInput {
  name: string
  document: string
  cityCode: string
  municipalRegistration?: string | null
  serviceItem: string
  municipalTaxCode?: string | null
  issRate?: number | null
  simplesOption: SimplesOption
  simplesRegime?: SimplesRegime | null
  dpsSerie?: string
  nextDpsNumber?: number
  pfxBase64: string
  pfxPassword: string
}

export interface UpdateEmitterInput {
  id: string
  name?: string
  cityCode?: string
  municipalRegistration?: string | null
  serviceItem?: string
  municipalTaxCode?: string | null
  issRate?: number | null
  simplesOption?: SimplesOption
  simplesRegime?: SimplesRegime | null
  dpsSerie?: string
  nextDpsNumber?: number
  environment?: AppEnvironment
}

export interface UpdateCertificateInput {
  emitterId: string
  pfxBase64: string
  pfxPassword: string
}

export interface Taker {
  id: string
  emitterId: string
  name: string
  document: string
  email: string | null
  createdAt: string
  updatedAt: string
}

export interface SaveTakerInput {
  id?: string
  emitterId: string
  name: string
  document: string
  email?: string | null
}

export interface ServiceTemplate {
  id: string
  emitterId: string
  title: string
  serviceItem: string
  municipalTaxCode: string | null
  description: string
  defaultAmountCents: number | null
  createdAt: string
  updatedAt: string
}

export interface SaveServiceTemplateInput {
  id?: string
  emitterId: string
  title: string
  serviceItem: string
  municipalTaxCode?: string | null
  description: string
  defaultAmountCents?: number | null
}

export interface FiscalNote {
  id: string
  emitterId: string
  environment: AppEnvironment
  status: NoteStatus
  dpsId: string
  dpsSerie: string
  dpsNumber: number
  nfseNumber: string | null
  accessKey: string | null
  amountCents: number
  description: string
  serviceItem: string
  municipalTaxCode: string | null
  takerName: string
  takerDocument: string
  takerEmail: string | null
  cancelReason: string | null
  hasDpsXml: boolean
  hasNfseXml: boolean
  hasCancelEventXml: boolean
  hasDanfsePdf: boolean
  errorMessage: string | null
  issuedAt: string | null
  canceledAt: string | null
  createdAt: string
  updatedAt: string
}

export interface EmitNoteInput {
  emitterId: string
  takerName: string
  takerDocument: string
  takerEmail?: string | null
  saveTaker?: boolean
  serviceItem: string
  municipalTaxCode?: string | null
  description: string
  amountCents: number
  competenceDate?: string // YYYY-MM-DD
}

export interface CancelNoteInput {
  noteId: string
  justificationCode: CancelJustificationCode
  reason: string
}

export interface ListNotesFilter {
  emitterId: string
  status?: NoteStatus | 'all'
  environment?: AppEnvironment | 'all'
  search?: string
  month?: string // YYYY-MM
}

export interface ConnectionTestResult {
  ok: boolean
  environment: AppEnvironment
  statusCode?: number
  latencyMs: number
  message: string
}

export interface ExportMonthResult {
  canceled?: boolean
  filePath?: string
  noteCount: number
}

export interface BackupResult {
  canceled?: boolean
  filePath?: string
}

export interface PickedCertificateFile {
  pfxBase64: string
  fileName: string
}

export interface ImportedEmitterSample {
  sourceType: 'pdf' | 'xml'
  fileName?: string
  name: string | null
  document: string | null
  cityCode: string | null
  municipalRegistration: string | null
  simplesOption: SimplesOption | null
  simplesRegime: SimplesRegime | null
  serviceItem: string | null
  municipalTaxCode: string | null
  issRate: number | null
  fieldsFound: number
}

export interface InspectCertificateResult {
  info: CertificateInfo
  pfxBase64: string
  fileName: string
}

export interface IpcResult<T> {
  ok: boolean
  data?: T
  error?: string
}

export interface UpdateCheckResult {
  currentVersion: string
  latestVersion: string
  available: boolean
  releaseUrl: string
}

export interface NotadeskApi {
  // Vault & App Settings
  getVaultStatus: () => Promise<VaultStatus>
  unlockVault: (passphrase: string) => Promise<IpcResult<VaultStatus>>
  lockVault: () => Promise<VaultStatus>
  touchVault: () => Promise<void>
  onVaultLocked: (listener: (status: VaultStatus) => void) => () => void
  enablePassphrase: (passphrase: string, autoLockMinutes: number) => Promise<IpcResult<VaultStatus>>
  disablePassphrase: (currentPassphrase: string) => Promise<IpcResult<VaultStatus>>
  recoverUnreadableVault: () => Promise<IpcResult<VaultStatus>>
  updateAppSettings: (settings: { theme?: AppTheme; autoLockMinutes?: number }) => Promise<VaultStatus>

  // Certificate inspection
  pickCertificateFile: () => Promise<IpcResult<PickedCertificateFile>>
  pickAndInspectCertificate: (password: string) => Promise<IpcResult<InspectCertificateResult>>
  inspectCertificateBase64: (pfxBase64: string, password: string) => Promise<IpcResult<CertificateInfo>>

  // Import sample note (PDF DANFSe or XML) for onboarding auto-fill
  pickAndParseSampleNote: () => Promise<IpcResult<ImportedEmitterSample>>
  parseSampleNoteBase64: (base64: string, fileName: string) => Promise<IpcResult<ImportedEmitterSample>>

  // Emitters
  listEmitters: () => Promise<Emitter[]>
  createEmitter: (input: CreateEmitterInput) => Promise<IpcResult<Emitter>>
  updateEmitter: (input: UpdateEmitterInput) => Promise<IpcResult<Emitter>>
  updateEmitterCertificate: (input: UpdateCertificateInput) => Promise<IpcResult<Emitter>>
  deleteEmitter: (emitterId: string) => Promise<IpcResult<void>>
  testSefinConnection: (emitterId: string) => Promise<ConnectionTestResult>

  // Takers
  listTakers: (emitterId: string) => Promise<Taker[]>
  saveTaker: (input: SaveTakerInput) => Promise<IpcResult<Taker>>
  deleteTaker: (takerId: string) => Promise<IpcResult<void>>

  // Service Templates
  listServiceTemplates: (emitterId: string) => Promise<ServiceTemplate[]>
  saveServiceTemplate: (input: SaveServiceTemplateInput) => Promise<IpcResult<ServiceTemplate>>
  deleteServiceTemplate: (templateId: string) => Promise<IpcResult<void>>

  // Fiscal Notes
  listNotes: (filter: ListNotesFilter) => Promise<FiscalNote[]>
  getNote: (noteId: string) => Promise<FiscalNote | null>
  onNotesAutoUpdated: (listener: (noteIds: string[]) => void) => () => void
  emitNote: (input: EmitNoteInput) => Promise<IpcResult<FiscalNote>>
  reconcileNote: (noteId: string) => Promise<IpcResult<FiscalNote>>
  cancelNote: (input: CancelNoteInput) => Promise<IpcResult<FiscalNote>>
  downloadNoteXml: (noteId: string) => Promise<IpcResult<BackupResult>>
  openNoteDanfse: (noteId: string) => Promise<IpcResult<{ filePath: string }>>
  downloadNoteDanfse: (noteId: string) => Promise<IpcResult<BackupResult>>
  openPublicConsultation: (accessKey: string, environment?: AppEnvironment) => Promise<IpcResult<void>>
  exportMonthlyZip: (
    emitterId: string,
    month: string,
    environment?: AppEnvironment
  ) => Promise<IpcResult<ExportMonthResult>>

  // Database backup & restore
  exportDatabaseBackup: () => Promise<IpcResult<BackupResult>>
  restoreDatabaseBackup: () => Promise<IpcResult<BackupResult>>

  // Updates
  checkForUpdates: () => Promise<IpcResult<UpdateCheckResult>>
  openReleasePage: (url: string) => Promise<IpcResult<void>>

  // Platform info
  getPlatform: () => string
}
