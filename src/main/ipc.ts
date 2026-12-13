import {
  chmodSync,
  closeSync,
  copyFileSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { basename, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { z } from 'zod'
import type { IpcResult } from '@shared/types'
import type { LocalDatabase } from './db/client'
import { inspectPfxBase64 } from './nfse/certificate'
import { parseSampleNoteBuffer } from './nfse/import-sample'
import { ENDPOINTS } from './nfse/sefin'
import type { NotaDeskService } from './nfse/service'
import type { LocalVault } from './security/vault'
import { checkForUpdate, isReleaseUrl } from './updates'

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
const MAX_BASE64_LEN = Math.ceil((MAX_UPLOAD_BYTES * 4) / 3) + 16
const ALLOWED_RENDERER_URL = pathToFileURL(join(__dirname, '../renderer/index.html')).href

function assertTrustedSender(event: Electron.IpcMainInvokeEvent): void {
  const url = event.senderFrame?.url
  if (!url) {
    throw new Error('Origem IPC não autorizada.')
  }
  const devUrl = !app.isPackaged ? process.env.ELECTRON_RENDERER_URL : undefined
  if (devUrl) {
    try {
      if (new URL(url).origin === new URL(devUrl).origin) {
        return
      }
    } catch {
      // Fall through to packaged renderer URL check
    }
  }
  if (
    url === ALLOWED_RENDERER_URL ||
    url.startsWith(`${ALLOWED_RENDERER_URL}#`) ||
    url.startsWith(`${ALLOWED_RENDERER_URL}?`)
  ) {
    return
  }
  throw new Error('Origem IPC não autorizada.')
}

function handleTrusted(
  channel: string,
  handler: (event: Electron.IpcMainInvokeEvent, ...args: unknown[]) => unknown
): void {
  ipcMain.handle(channel, (event, ...args) => {
    assertTrustedSender(event)
    return handler(event, ...args)
  })
}

const simplesOptionSchema = z.enum(['1', '2', '3'])
const simplesRegimeSchema = z.enum(['1', '2', '3']).nullable().optional()
const environmentSchema = z.enum(['homologation', 'production'])
const themeSchema = z.enum(['light', 'dark'])
const cancelCodeSchema = z.enum(['1', '2', '9'])

const createEmitterSchema = z.object({
  name: z.string().min(2).max(200),
  document: z.string().min(11).max(18),
  cityCode: z.string().min(7).max(10),
  municipalRegistration: z.string().max(40).nullable().optional(),
  serviceItem: z.string().min(6).max(12),
  municipalTaxCode: z.string().max(30).nullable().optional(),
  issRate: z.number().min(0).max(50).nullable().optional(),
  simplesOption: simplesOptionSchema,
  simplesRegime: simplesRegimeSchema,
  dpsSerie: z.string().max(5).optional(),
  nextDpsNumber: z.number().int().min(1).optional(),
  pfxBase64: z.string().min(20).max(MAX_BASE64_LEN),
  pfxPassword: z.string()
})

const updateEmitterSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(2).max(200).optional(),
  cityCode: z.string().min(7).max(10).optional(),
  municipalRegistration: z.string().max(40).nullable().optional(),
  serviceItem: z.string().min(6).max(12).optional(),
  municipalTaxCode: z.string().max(30).nullable().optional(),
  issRate: z.number().min(0).max(50).nullable().optional(),
  simplesOption: simplesOptionSchema.optional(),
  simplesRegime: simplesRegimeSchema,
  dpsSerie: z.string().max(5).optional(),
  nextDpsNumber: z.number().int().min(1).optional(),
  environment: environmentSchema.optional()
})

const updateCertSchema = z.object({
  emitterId: z.string().min(1),
  pfxBase64: z.string().min(20).max(MAX_BASE64_LEN),
  pfxPassword: z.string()
})

const saveTakerSchema = z.object({
  id: z.string().optional(),
  emitterId: z.string().min(1),
  name: z.string().min(2).max(200),
  document: z.string().min(11).max(18),
  email: z.email().or(z.literal('')).nullable().optional()
})

const saveTemplateSchema = z.object({
  id: z.string().optional(),
  emitterId: z.string().min(1),
  title: z.string().min(2).max(120),
  serviceItem: z.string().min(6).max(12),
  municipalTaxCode: z.string().max(30).nullable().optional(),
  description: z.string().min(3).max(2000),
  defaultAmountCents: z.number().int().min(0).nullable().optional()
})

const listNotesSchema = z.object({
  emitterId: z.string().min(1),
  status: z.enum(['all', 'processing', 'issued', 'rejected', 'canceled']).optional(),
  environment: z.enum(['all', 'homologation', 'production']).optional(),
  search: z.string().max(120).optional(),
  month: z.string().max(7).optional()
})

const emitNoteSchema = z.object({
  emitterId: z.string().min(1),
  takerName: z.string().min(2).max(200),
  takerDocument: z.string().min(11).max(18),
  takerEmail: z.email().or(z.literal('')).nullable().optional(),
  saveTaker: z.boolean().optional(),
  serviceItem: z.string().min(6).max(12),
  municipalTaxCode: z.string().max(30).nullable().optional(),
  description: z.string().min(3).max(2000),
  amountCents: z.number().int().positive(),
  competenceDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
})

const cancelNoteSchema = z.object({
  noteId: z.string().min(1),
  justificationCode: cancelCodeSchema,
  reason: z.string().min(15).max(255)
})

async function safeInvoke<T>(fn: () => Promise<T> | T): Promise<IpcResult<T>> {
  try {
    const data = await fn()
    return { ok: true, data }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Ocorreu um erro inesperado.'
    return { ok: false, error: message }
  }
}

export function registerIpcHandlers(deps: {
  getWindow: () => BrowserWindow | null
  database: LocalDatabase
  vault: LocalVault
  service: NotaDeskService
  restartApplication: () => void
}): void {
  const { getWindow, database, vault, service, restartApplication } = deps

  function requireUnlocked(): void {
    if (vault.isLocked()) {
      throw new Error('Cofre bloqueado. Desbloqueie com sua senha mestra para continuar.')
    }
    vault.touch()
  }

  // -------------------- VAULT & SETTINGS --------------------

  handleTrusted('vault:status', () => vault.getStatus())

  handleTrusted('vault:unlock', (_e, passphrase: unknown) =>
    safeInvoke(() => {
      const parsed = z.string().min(1).parse(passphrase)
      return vault.unlock(parsed)
    })
  )

  handleTrusted('vault:lock', () => {
    vault.lock()
    return vault.getStatus()
  })

  handleTrusted('vault:touch', () => {
    if (!vault.isLocked()) {
      vault.touch()
    }
  })

  handleTrusted('vault:enable-passphrase', (_e, passphrase: unknown, autoLockMinutes: unknown) =>
    safeInvoke(() => {
      const pass = z.string().min(8).parse(passphrase)
      const mins = z.number().int().min(1).max(240).parse(autoLockMinutes)
      return vault.enablePassphrase(pass, mins)
    })
  )

  handleTrusted('vault:disable-passphrase', (_e, currentPassphrase: unknown) =>
    safeInvoke(() => {
      const pass = z.string().min(1).parse(currentPassphrase)
      return vault.disablePassphrase(pass)
    })
  )

  handleTrusted('vault:recover-system-key', () => safeInvoke(() => vault.recoverFromUnreadableSystemKey()))

  handleTrusted('app:update-settings', (_e, raw: unknown) => {
    const parsed = z
      .object({
        theme: themeSchema.optional(),
        autoLockMinutes: z.number().int().min(1).max(240).optional()
      })
      .parse(raw)
    if (parsed.autoLockMinutes !== undefined) {
      requireUnlocked()
    }
    return vault.updateSettings(parsed)
  })

  // -------------------- CERTIFICATE --------------------

  handleTrusted('cert:pick-file', () =>
    safeInvoke(async () => {
      requireUnlocked()
      const win = getWindow()
      const dialogOpts: Electron.OpenDialogOptions = {
        title: 'Selecionar Certificado Digital A1 (.pfx / .p12)',
        properties: ['openFile'],
        filters: [{ name: 'Certificado A1 (PKCS#12)', extensions: ['pfx', 'p12'] }]
      }
      const res = win ? await dialog.showOpenDialog(win, dialogOpts) : await dialog.showOpenDialog(dialogOpts)
      if (res.canceled || res.filePaths.length === 0) {
        throw new Error('Seleção cancelada.')
      }
      const filePath = res.filePaths[0]
      if (statSync(filePath).size > MAX_UPLOAD_BYTES) {
        throw new Error('O arquivo selecionado excede o tamanho máximo permitido de 10 MB.')
      }
      const buf = readFileSync(filePath)
      const pfxBase64 = buf.toString('base64')
      buf.fill(0)

      return {
        pfxBase64,
        fileName: basename(filePath)
      }
    })
  )

  handleTrusted('cert:pick-and-inspect', (_e, password: unknown) =>
    safeInvoke(async () => {
      requireUnlocked()
      const pass = z.string().parse(password)
      const win = getWindow()
      const dialogOpts: Electron.OpenDialogOptions = {
        title: 'Selecionar Certificado Digital A1 (.pfx / .p12)',
        properties: ['openFile'],
        filters: [{ name: 'Certificado A1 (PKCS#12)', extensions: ['pfx', 'p12'] }]
      }
      const res = win ? await dialog.showOpenDialog(win, dialogOpts) : await dialog.showOpenDialog(dialogOpts)
      if (res.canceled || res.filePaths.length === 0) {
        throw new Error('Seleção cancelada.')
      }
      const filePath = res.filePaths[0]
      if (statSync(filePath).size > MAX_UPLOAD_BYTES) {
        throw new Error('O arquivo selecionado excede o tamanho máximo permitido de 10 MB.')
      }
      const buf = readFileSync(filePath)
      const pfxBase64 = buf.toString('base64')
      buf.fill(0)

      const info = inspectPfxBase64(pfxBase64, pass)
      return {
        info,
        pfxBase64,
        fileName: basename(filePath)
      }
    })
  )

  handleTrusted('cert:inspect-base64', (_e, pfxBase64: unknown, password: unknown) =>
    safeInvoke(() => {
      requireUnlocked()
      const b64 = z.string().min(20).max(MAX_BASE64_LEN).parse(pfxBase64)
      const pass = z.string().parse(password)
      return inspectPfxBase64(b64, pass)
    })
  )

  // -------------------- SAMPLE NOTE IMPORT --------------------

  handleTrusted('sample:pick-and-parse', () =>
    safeInvoke(async () => {
      requireUnlocked()
      const win = getWindow()
      const dialogOpts: Electron.OpenDialogOptions = {
        title: 'Selecionar Nota Fiscal Recente (PDF ou XML)',
        properties: ['openFile'],
        filters: [{ name: 'NFS-e (PDF ou XML)', extensions: ['pdf', 'xml'] }]
      }
      const res = win ? await dialog.showOpenDialog(win, dialogOpts) : await dialog.showOpenDialog(dialogOpts)
      if (res.canceled || res.filePaths.length === 0) {
        throw new Error('Seleção cancelada.')
      }
      const filePath = res.filePaths[0]
      if (statSync(filePath).size > MAX_UPLOAD_BYTES) {
        throw new Error('O arquivo selecionado excede o tamanho máximo permitido de 10 MB.')
      }
      const buf = readFileSync(filePath)
      const fileName = basename(filePath)
      const parsed = await parseSampleNoteBuffer(buf, fileName)
      return { ...parsed, fileName }
    })
  )

  handleTrusted('sample:parse-base64', (_e, base64: unknown, fileName: unknown) =>
    safeInvoke(async () => {
      requireUnlocked()
      const b64 = z.string().min(10).max(MAX_BASE64_LEN).parse(base64)
      const name = z.string().min(1).parse(fileName)
      const buf = Buffer.from(b64, 'base64')
      const parsed = await parseSampleNoteBuffer(buf, name)
      return { ...parsed, fileName: name }
    })
  )

  // -------------------- EMITTERS --------------------

  handleTrusted('emitters:list', () => {
    requireUnlocked()
    return service.listEmitters()
  })

  handleTrusted('emitters:create', (_e, raw: unknown) =>
    safeInvoke(() => {
      requireUnlocked()
      const input = createEmitterSchema.parse(raw)
      return service.createEmitter(input)
    })
  )

  handleTrusted('emitters:update', (_e, raw: unknown) =>
    safeInvoke(() => {
      requireUnlocked()
      const input = updateEmitterSchema.parse(raw)
      return service.updateEmitter(input)
    })
  )

  handleTrusted('emitters:update-cert', (_e, raw: unknown) =>
    safeInvoke(() => {
      requireUnlocked()
      const input = updateCertSchema.parse(raw)
      return service.updateEmitterCertificate(input)
    })
  )

  handleTrusted('emitters:delete', (_e, emitterId: unknown) =>
    safeInvoke(() => {
      requireUnlocked()
      const id = z.string().min(1).parse(emitterId)
      service.deleteEmitter(id)
    })
  )

  handleTrusted('emitters:test-connection', async (_e, emitterId: unknown) => {
    try {
      requireUnlocked()
      const id = z.string().min(1).parse(emitterId)
      return await service.testSefinConnection(id)
    } catch (err) {
      return {
        ok: false,
        environment: 'homologation' as const,
        latencyMs: 0,
        message: err instanceof Error ? err.message : 'Erro ao testar conexão com a SEFIN.'
      }
    }
  })

  // -------------------- TAKERS --------------------

  handleTrusted('takers:list', (_e, emitterId: unknown) => {
    requireUnlocked()
    const id = z.string().min(1).parse(emitterId)
    return service.listTakers(id)
  })

  handleTrusted('takers:save', (_e, raw: unknown) =>
    safeInvoke(() => {
      requireUnlocked()
      const input = saveTakerSchema.parse(raw)
      return service.saveTaker(input)
    })
  )

  handleTrusted('takers:delete', (_e, takerId: unknown) =>
    safeInvoke(() => {
      requireUnlocked()
      const id = z.string().min(1).parse(takerId)
      service.deleteTaker(id)
    })
  )

  // -------------------- SERVICE TEMPLATES --------------------

  handleTrusted('templates:list', (_e, emitterId: unknown) => {
    requireUnlocked()
    const id = z.string().min(1).parse(emitterId)
    return service.listServiceTemplates(id)
  })

  handleTrusted('templates:save', (_e, raw: unknown) =>
    safeInvoke(() => {
      requireUnlocked()
      const input = saveTemplateSchema.parse(raw)
      return service.saveServiceTemplate(input)
    })
  )

  handleTrusted('templates:delete', (_e, templateId: unknown) =>
    safeInvoke(() => {
      requireUnlocked()
      const id = z.string().min(1).parse(templateId)
      service.deleteServiceTemplate(id)
    })
  )

  // -------------------- FISCAL NOTES --------------------

  handleTrusted('notes:list', (_e, raw: unknown) => {
    requireUnlocked()
    const filter = listNotesSchema.parse(raw)
    return service.listNotes(filter)
  })

  handleTrusted('notes:get', (_e, noteId: unknown) => {
    requireUnlocked()
    const id = z.string().min(1).parse(noteId)
    return service.getNote(id)
  })

  handleTrusted('notes:emit', (_e, raw: unknown) =>
    safeInvoke(() => {
      requireUnlocked()
      const input = emitNoteSchema.parse(raw)
      return service.emitNote(input)
    })
  )

  handleTrusted('notes:reconcile', (_e, noteId: unknown) =>
    safeInvoke(() => {
      requireUnlocked()
      const id = z.string().min(1).parse(noteId)
      return service.reconcileNote(id)
    })
  )

  handleTrusted('notes:cancel', (_e, raw: unknown) =>
    safeInvoke(() => {
      requireUnlocked()
      const input = cancelNoteSchema.parse(raw)
      return service.cancelNote(input)
    })
  )

  handleTrusted('notes:download-xml', (_e, noteId: unknown) =>
    safeInvoke(async () => {
      requireUnlocked()
      const id = z.string().min(1).parse(noteId)
      const { fileName, xml } = service.getNoteXml(id)
      const win = getWindow()
      const saveOpts: Electron.SaveDialogOptions = {
        title: 'Salvar XML da NFS-e',
        defaultPath: fileName,
        filters: [{ name: 'XML Fiscal', extensions: ['xml'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, saveOpts) : await dialog.showSaveDialog(saveOpts)
      if (res.canceled || !res.filePath) {
        return { canceled: true }
      }
      writeFileSync(res.filePath, xml, 'utf8')
      return { filePath: res.filePath }
    })
  )

  handleTrusted('notes:open-danfse', (_e, noteId: unknown) =>
    safeInvoke(async () => {
      requireUnlocked()
      const id = z.string().min(1).parse(noteId)
      const { fileName, pdf } = await service.getOrFetchDanfsePdf(id)
      const tempDir = join(app.getPath('userData'), 'tmp-danfse')
      mkdirSync(tempDir, { recursive: true, mode: 0o700 })
      const target = join(tempDir, fileName)
      writeFileSync(target, pdf, { mode: 0o600 })
      const openErr = await shell.openPath(target)
      if (openErr) {
        throw new Error(`Não foi possível abrir o PDF: ${openErr}`)
      }
      return { filePath: target }
    })
  )

  handleTrusted('notes:download-danfse', (_e, noteId: unknown) =>
    safeInvoke(async () => {
      requireUnlocked()
      const id = z.string().min(1).parse(noteId)
      const { fileName, pdf } = await service.getOrFetchDanfsePdf(id)
      const win = getWindow()
      const saveOpts: Electron.SaveDialogOptions = {
        title: 'Salvar DANFSe (PDF)',
        defaultPath: fileName,
        filters: [{ name: 'PDF', extensions: ['pdf'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, saveOpts) : await dialog.showSaveDialog(saveOpts)
      if (res.canceled || !res.filePath) {
        return { canceled: true }
      }
      writeFileSync(res.filePath, pdf)
      return { filePath: res.filePath }
    })
  )

  handleTrusted('notes:open-public-consultation', (_e, accessKey: unknown, environment?: unknown) =>
    safeInvoke(async () => {
      requireUnlocked()
      const key = z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9]{20,60}$/, 'Chave de acesso inválida.')
        .parse(accessKey)
      const env = environmentSchema.optional().parse(environment) ?? 'production'
      const url = ENDPOINTS[env].publicConsultaUrl(key)
      await shell.openExternal(url)
    })
  )

  handleTrusted('notes:export-month', (_e, emitterId: unknown, month: unknown, environment?: unknown) =>
    safeInvoke(async () => {
      requireUnlocked()
      const id = z.string().min(1).parse(emitterId)
      const m = z
        .string()
        .regex(/^\d{4}-\d{2}$/)
        .parse(month)
      const env = environmentSchema.optional().parse(environment) ?? 'production'
      const { buffer, defaultFileName, noteCount } = await service.generateMonthlyZip(id, m, env)
      const win = getWindow()
      const saveOpts: Electron.SaveDialogOptions = {
        title: 'Exportar Pacote Mensal para Contabilidade (.zip)',
        defaultPath: defaultFileName,
        filters: [{ name: 'Arquivo ZIP', extensions: ['zip'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, saveOpts) : await dialog.showSaveDialog(saveOpts)
      if (res.canceled || !res.filePath) {
        return { canceled: true, noteCount }
      }
      writeFileSync(res.filePath, buffer)
      return { filePath: res.filePath, noteCount }
    })
  )

  // -------------------- DATABASE BACKUP & RESTORE --------------------

  handleTrusted('db:export-backup', () =>
    safeInvoke(async () => {
      requireUnlocked()
      database.checkpoint()
      const dateStamp = new Date().toISOString().slice(0, 10)
      const win = getWindow()
      const saveOpts: Electron.SaveDialogOptions = {
        title: 'Exportar Backup do Banco Local (NotaDesk)',
        defaultPath: `notadesk-backup-${dateStamp}.db`,
        filters: [{ name: 'Banco SQLite', extensions: ['db'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, saveOpts) : await dialog.showSaveDialog(saveOpts)
      if (res.canceled || !res.filePath) {
        return { canceled: true }
      }
      copyFileSync(database.filePath, res.filePath)
      if (process.platform !== 'win32') {
        try {
          chmodSync(res.filePath, 0o600)
        } catch {
          // Ignore permission errors on exotic filesystems
        }
      }
      return { filePath: res.filePath }
    })
  )

  handleTrusted('db:restore-backup', () =>
    safeInvoke(async () => {
      requireUnlocked()
      const win = getWindow()
      const openOpts: Electron.OpenDialogOptions = {
        title: 'Restaurar Backup do Banco Local (NotaDesk)',
        properties: ['openFile'],
        filters: [{ name: 'Banco SQLite', extensions: ['db'] }]
      }
      const res = win ? await dialog.showOpenDialog(win, openOpts) : await dialog.showOpenDialog(openOpts)
      if (res.canceled || res.filePaths.length === 0) {
        return { canceled: true }
      }
      const sourcePath = res.filePaths[0]
      const headerBuf = Buffer.alloc(16)
      const fd = openSync(sourcePath, 'r')
      try {
        readSync(fd, headerBuf, 0, 16, 0)
      } finally {
        closeSync(fd)
      }
      if (!headerBuf.toString('utf8').startsWith('SQLite format 3')) {
        throw new Error('O arquivo selecionado não é um banco SQLite válido.')
      }

      let probeDb: DatabaseSync | null = null
      try {
        probeDb = new DatabaseSync(sourcePath, { readOnly: true })
        const rows = probeDb
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('app_meta', 'emitters', 'fiscal_notes')"
          )
          .all() as Array<{ name: string }>
        const found = new Set(rows.map((r) => r.name))
        if (!found.has('app_meta') || !found.has('emitters') || !found.has('fiscal_notes')) {
          throw new Error('O arquivo selecionado não é um backup válido do NotaDesk.')
        }
      } catch (err) {
        if (err instanceof Error && err.message === 'O arquivo selecionado não é um backup válido do NotaDesk.') {
          throw err
        }
        throw new Error('O arquivo selecionado não é um backup válido do NotaDesk.', { cause: err })
      } finally {
        probeDb?.close()
      }

      // Prepare and verify a copy next to the database before touching the live connection.
      const restoreBackupPath = `${database.filePath}.restore-bak`
      const restoreNewPath = `${database.filePath}.restore-new`
      let closeAttempted = false
      try {
        database.checkpoint()
        copyFileSync(database.filePath, restoreBackupPath)
        copyFileSync(sourcePath, restoreNewPath)
        try {
          const newFd = openSync(restoreNewPath, 'r+')
          try {
            fsyncSync(newFd)
          } finally {
            closeSync(newFd)
          }
        } catch {
          // Best-effort durability: the copy is already on disk.
        }

        closeAttempted = true
        database.close()
        rmSync(`${database.filePath}-wal`, { force: true })
        rmSync(`${database.filePath}-shm`, { force: true })
        renameSync(restoreNewPath, database.filePath)
        if (process.platform !== 'win32') {
          try {
            chmodSync(database.filePath, 0o600)
          } catch {
            // Ignore permission errors on exotic filesystems
          }
        }
      } catch (err) {
        if (!closeAttempted) {
          try {
            rmSync(restoreNewPath, { force: true })
            rmSync(restoreBackupPath, { force: true })
          } catch {
            // Best-effort cleanup; the live database connection is still intact.
          }
          throw err
        }

        try {
          copyFileSync(restoreBackupPath, database.filePath)
          if (process.platform !== 'win32') {
            try {
              chmodSync(database.filePath, 0o600)
            } catch {
              // Ignore permission errors on exotic filesystems
            }
          }
        } catch {
          // Best-effort rollback
        }
        try {
          rmSync(restoreNewPath, { force: true })
          rmSync(restoreBackupPath, { force: true })
        } catch {
          // Best-effort cleanup
        }
        restartApplication()
        throw new Error(
          'A restauração do backup falhou depois de fechar o banco. O NotaDesk será reiniciado com os dados anteriores.',
          { cause: err }
        )
      }

      try {
        rmSync(restoreBackupPath, { force: true })
      } catch {
        // Ignore cleanup errors after a successful restore
      }
      restartApplication()
      return { filePath: sourcePath }
    })
  )

  // -------------------- UPDATES --------------------

  handleTrusted('app:check-update', () =>
    safeInvoke(async () => {
      requireUnlocked()
      return checkForUpdate()
    })
  )

  handleTrusted('app:open-release-page', (_e, url: unknown) =>
    safeInvoke(async () => {
      const parsed = z.url().max(300).parse(url)
      if (!isReleaseUrl(parsed)) {
        throw new Error('Endereço de release inválido.')
      }
      await shell.openExternal(parsed)
    })
  )
}
