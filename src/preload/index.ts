import { contextBridge, ipcRenderer } from 'electron'
import type { NotadeskApi, VaultStatus } from '@shared/types'

const api: NotadeskApi = {
  // Vault & App Settings
  getVaultStatus: () => ipcRenderer.invoke('vault:status'),
  unlockVault: (passphrase) => ipcRenderer.invoke('vault:unlock', passphrase),
  lockVault: () => ipcRenderer.invoke('vault:lock'),
  touchVault: () => ipcRenderer.invoke('vault:touch'),
  onVaultLocked: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, status: VaultStatus): void => listener(status)
    ipcRenderer.on('vault:locked', handler)
    return () => {
      ipcRenderer.removeListener('vault:locked', handler)
    }
  },
  enablePassphrase: (passphrase, autoLockMinutes) =>
    ipcRenderer.invoke('vault:enable-passphrase', passphrase, autoLockMinutes),
  disablePassphrase: (currentPassphrase) => ipcRenderer.invoke('vault:disable-passphrase', currentPassphrase),
  recoverUnreadableVault: () => ipcRenderer.invoke('vault:recover-system-key'),
  updateAppSettings: (settings) => ipcRenderer.invoke('app:update-settings', settings),

  // Certificate inspection
  pickCertificateFile: () => ipcRenderer.invoke('cert:pick-file'),
  pickAndInspectCertificate: (password) => ipcRenderer.invoke('cert:pick-and-inspect', password),
  inspectCertificateBase64: (pfxBase64, password) => ipcRenderer.invoke('cert:inspect-base64', pfxBase64, password),

  // Sample note import
  pickAndParseSampleNote: () => ipcRenderer.invoke('sample:pick-and-parse'),
  parseSampleNoteBase64: (base64, fileName) => ipcRenderer.invoke('sample:parse-base64', base64, fileName),

  // Emitters
  listEmitters: () => ipcRenderer.invoke('emitters:list'),
  createEmitter: (input) => ipcRenderer.invoke('emitters:create', input),
  updateEmitter: (input) => ipcRenderer.invoke('emitters:update', input),
  updateEmitterCertificate: (input) => ipcRenderer.invoke('emitters:update-cert', input),
  deleteEmitter: (emitterId) => ipcRenderer.invoke('emitters:delete', emitterId),
  testSefinConnection: (emitterId) => ipcRenderer.invoke('emitters:test-connection', emitterId),

  // Takers
  listTakers: (emitterId) => ipcRenderer.invoke('takers:list', emitterId),
  saveTaker: (input) => ipcRenderer.invoke('takers:save', input),
  deleteTaker: (takerId) => ipcRenderer.invoke('takers:delete', takerId),

  // Service Templates
  listServiceTemplates: (emitterId) => ipcRenderer.invoke('templates:list', emitterId),
  saveServiceTemplate: (input) => ipcRenderer.invoke('templates:save', input),
  deleteServiceTemplate: (templateId) => ipcRenderer.invoke('templates:delete', templateId),

  // Fiscal Notes
  listNotes: (filter) => ipcRenderer.invoke('notes:list', filter),
  getNote: (noteId) => ipcRenderer.invoke('notes:get', noteId),
  onNotesAutoUpdated: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, noteIds: string[]): void => listener(noteIds)
    ipcRenderer.on('notes:auto-updated', handler)
    return () => {
      ipcRenderer.removeListener('notes:auto-updated', handler)
    }
  },
  emitNote: (input) => ipcRenderer.invoke('notes:emit', input),
  reconcileNote: (noteId) => ipcRenderer.invoke('notes:reconcile', noteId),
  cancelNote: (input) => ipcRenderer.invoke('notes:cancel', input),
  downloadNoteXml: (noteId) => ipcRenderer.invoke('notes:download-xml', noteId),
  openNoteDanfse: (noteId) => ipcRenderer.invoke('notes:open-danfse', noteId),
  downloadNoteDanfse: (noteId) => ipcRenderer.invoke('notes:download-danfse', noteId),
  openPublicConsultation: (accessKey, environment) =>
    ipcRenderer.invoke('notes:open-public-consultation', accessKey, environment),
  exportMonthlyZip: (emitterId, month, environment) =>
    ipcRenderer.invoke('notes:export-month', emitterId, month, environment),

  // Database backup & restore
  exportDatabaseBackup: () => ipcRenderer.invoke('db:export-backup'),
  restoreDatabaseBackup: () => ipcRenderer.invoke('db:restore-backup'),

  // Updates
  checkForUpdates: () => ipcRenderer.invoke('app:check-update'),
  openReleasePage: (url) => ipcRenderer.invoke('app:open-release-page', url),

  // Platform
  getPlatform: () => process.platform
}

contextBridge.exposeInMainWorld('notadesk', api)
