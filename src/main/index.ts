import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, Menu, safeStorage, session } from 'electron'
import { LocalDatabase } from './db/client'
import { registerIpcHandlers } from './ipc'
import { NotaDeskService } from './nfse/service'
import { LocalVault } from './security/vault'

let mainWindow: BrowserWindow | null = null
let database: LocalDatabase | null = null
let vault: LocalVault | null = null
let service: NotaDeskService | null = null

const isDev = !app.isPackaged && Boolean(process.env.ELECTRON_RENDERER_URL)

const AUTO_RECONCILE_INTERVAL_MS = 10 * 60 * 1000
const AUTO_RECONCILE_MIN_AGE_MS = 5 * 60 * 1000

function initializeCore(): void {
  const dbPath = join(app.getPath('userData'), 'notadesk.db')
  database = new LocalDatabase(dbPath)
  vault = new LocalVault(database.db, safeStorage, (status) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('vault:locked', status)
    }
  })
  service = new NotaDeskService(database.db, vault)
}

function setupContentSecurityPolicy(): void {
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false)
  })
  if (typeof session.defaultSession.setPermissionCheckHandler === 'function') {
    session.defaultSession.setPermissionCheckHandler(() => false)
  }
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const csp = isDev
      ? "default-src 'self' http://localhost:* ws://localhost:*; script-src 'self' 'unsafe-inline' http://localhost:*; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; connect-src 'self' http://localhost:* ws://localhost:*;"
      : "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self';"

    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp]
      }
    })
  })
}

function startAutoReconciliation(): void {
  let running = false

  const timer = setInterval(async () => {
    if (running || !service || !vault || vault.isLocked()) return
    running = true
    try {
      const pending = service.listPendingReconciliation(AUTO_RECONCILE_MIN_AGE_MS, 5)
      const changed: string[] = []

      for (const note of pending) {
        if (vault.isLocked()) break
        try {
          const updated = await service.reconcileNote(note.id)
          if (updated.status !== note.status || updated.updatedAt !== note.updatedAt) {
            changed.push(updated.id)
          }
        } catch {
          // Falha transitória na SEFIN: a próxima rodada tenta novamente.
        }
      }

      if (changed.length > 0 && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('notes:auto-updated', changed)
      }
    } finally {
      running = false
    }
  }, AUTO_RECONCILE_INTERVAL_MS)

  timer.unref?.()
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    backgroundColor: '#FFFFFF',
    title: 'NotaDesk',
    ...(process.platform === 'darwin'
      ? {
          titleBarStyle: 'hiddenInset',
          trafficLightPosition: { x: 16, y: 16 }
        }
      : {
          autoHideMenuBar: true
        }),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.maximize()
    mainWindow?.show()
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  // Block unexpected popups and external navigations
  const allowedRendererUrl = pathToFileURL(join(__dirname, '../renderer/index.html')).href
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mainWindow.webContents.on('will-attach-webview', (event) => {
    event.preventDefault()
  })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env.ELECTRON_RENDERER_URL
    let allowedDev = false
    if (isDev && devUrl) {
      try {
        allowedDev = new URL(url).origin === new URL(devUrl).origin
      } catch {
        allowedDev = false
      }
    }
    const allowedProd = url === allowedRendererUrl || url.startsWith(`${allowedRendererUrl}#`)
    if (!allowedDev && !allowedProd) {
      event.preventDefault()
    }
  })

  if (isDev && process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function setupAppMenu(): void {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null)
    return
  }

  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: app.name,
      submenu: [
        { role: 'about', label: 'Sobre o NotaDesk' },
        { type: 'separator' },
        { role: 'hide', label: 'Ocultar NotaDesk' },
        { role: 'hideOthers', label: 'Ocultar Outros' },
        { role: 'unhide', label: 'Mostrar Tudo' },
        { type: 'separator' },
        { role: 'quit', label: 'Sair do NotaDesk' }
      ]
    },
    {
      label: 'Editar',
      submenu: [
        { role: 'undo', label: 'Desfazer' },
        { role: 'redo', label: 'Refazer' },
        { type: 'separator' },
        { role: 'cut', label: 'Recortar' },
        { role: 'copy', label: 'Copiar' },
        { role: 'paste', label: 'Colar' },
        { role: 'selectAll', label: 'Selecionar Tudo' }
      ]
    },
    {
      label: 'Janela',
      submenu: [
        { role: 'minimize', label: 'Minimizar' },
        { role: 'zoom', label: 'Zoom' },
        { role: 'close', label: 'Fechar' }
      ]
    }
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

const gotLock = app.requestSingleInstanceLock()

if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore()
      }
      mainWindow.focus()
    }
  })

  app.whenReady().then(() => {
    app.setName('NotaDesk')
    setupContentSecurityPolicy()
    setupAppMenu()
    initializeCore()

    if (!database || !vault || !service) {
      throw new Error('Falha ao inicializar banco local e cofre.')
    }

    registerIpcHandlers({
      getWindow: () => mainWindow,
      database,
      vault,
      service,
      restartApplication: () => {
        vault?.destroy()
        app.relaunch()
        app.exit(0)
      }
    })

    createWindow()
    startAutoReconciliation()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow()
      }
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })

  app.on('before-quit', () => {
    try {
      rmSync(join(app.getPath('userData'), 'tmp-danfse'), { recursive: true, force: true })
    } catch {
      // Ignore cleanup errors
    }
    vault?.destroy()
    database?.close()
  })
}
