import React, { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, KeyRound, RefreshCw } from 'lucide-react'
import type { Emitter, FiscalNote, VaultStatus } from '@shared/types'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/primitives'
import { AppShell, type NavTab } from '@/components/layout/AppShell'
import { EmitPage, type EmitDraftPrefill } from '@/pages/EmitPage'
import { LockScreen } from '@/pages/LockScreen'
import { NotesPage } from '@/pages/NotesPage'
import { Onboarding } from '@/pages/Onboarding'
import { ServicesPage } from '@/pages/ServicesPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { TakersPage } from '@/pages/TakersPage'

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean; message: string }> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, message: '' }
  }

  static getDerivedStateFromError(error: Error): { hasError: boolean; message: string } {
    return { hasError: true, message: error?.message || 'Erro inesperado na interface.' }
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="h-full w-full flex flex-col items-center justify-center bg-[var(--bg)] text-[var(--fg)] px-6 text-center gap-3">
          <h1 className="text-[18px] font-semibold">Algo deu errado</h1>
          <p className="text-[13px] text-[var(--fg-muted)] max-w-md">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-2 h-9 px-4 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] text-[13px] font-medium cursor-pointer"
          >
            Recarregar aplicativo
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

function AppInner(): React.ReactElement {
  const [vaultStatus, setVaultStatus] = useState<VaultStatus | null>(null)
  const [emitters, setEmitters] = useState<Emitter[]>([])
  const [activeEmitterId, setActiveEmitterId] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<NavTab>('emit')
  const [addingEmitter, setAddingEmitter] = useState(false)
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null)
  const [emitPrefill, setEmitPrefill] = useState<EmitDraftPrefill | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [recovering, setRecovering] = useState(false)
  const [recoverError, setRecoverError] = useState<string | null>(null)

  const platform = typeof window !== 'undefined' && window.notadesk ? window.notadesk.getPlatform() : 'darwin'

  const loadAppState = useCallback(async () => {
    setLoadError(null)
    setLoading(true)
    try {
      const status = await api.getVaultStatus()
      setVaultStatus(status)
      document.documentElement.classList.toggle('dark', status.theme === 'dark')

      if (!status.locked && !status.keyUnreadable) {
        const list = await api.listEmitters()
        setEmitters(list)
        setActiveEmitterId((prev) => {
          if (prev && list.some((e) => e.id === prev)) return prev
          return list[0]?.id ?? null
        })
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Não foi possível inicializar o NotaDesk.')
    } finally {
      setLoading(false)
    }
  }, [])

  const handleRecoverVault = useCallback(async () => {
    setRecovering(true)
    setRecoverError(null)
    try {
      const res = await api.recoverUnreadableVault()
      if (!res.ok) {
        setRecoverError(res.error ?? 'Não foi possível reinicializar o cofre local.')
        return
      }
      await loadAppState()
    } catch (err) {
      setRecoverError(err instanceof Error ? err.message : 'Erro inesperado ao reinicializar o cofre local.')
    } finally {
      setRecovering(false)
    }
  }, [loadAppState])

  const lastTouchRef = useRef(0)

  useEffect(() => {
    loadAppState()
  }, [loadAppState])

  useEffect(() => {
    const unsubscribe = api.onVaultLocked((status) => {
      setVaultStatus(status)
    })
    return unsubscribe
  }, [])

  const vaultMode = vaultStatus?.mode
  const vaultLocked = vaultStatus?.locked

  useEffect(() => {
    if (vaultMode !== 'passphrase' || vaultLocked) return
    const handleActivity = (): void => {
      const now = Date.now()
      if (now - lastTouchRef.current >= 15_000) {
        lastTouchRef.current = now
        api.touchVault().catch(() => {})
      }
    }
    window.addEventListener('pointerdown', handleActivity, { passive: true })
    window.addEventListener('keydown', handleActivity, { passive: true })
    return () => {
      window.removeEventListener('pointerdown', handleActivity)
      window.removeEventListener('keydown', handleActivity)
    }
  }, [vaultMode, vaultLocked])

  useEffect(() => {
    if (vaultStatus) {
      document.documentElement.classList.toggle('dark', vaultStatus.theme === 'dark')
    }
  }, [vaultStatus])

  if (loading) {
    return (
      <div className="h-full w-full flex items-center justify-center bg-[var(--bg)] text-[13px] text-[var(--fg-muted)]">
        Carregando NotaDesk...
      </div>
    )
  }

  if (loadError || !vaultStatus) {
    return (
      <div className="h-full w-full flex flex-col items-center justify-center bg-[var(--bg)] px-6 app-drag">
        <div className="w-full max-w-[420px] flex flex-col items-center text-center app-no-drag">
          <div className="w-12 h-12 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 flex items-center justify-center mb-4">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <h1 className="text-[19px] font-semibold text-[var(--fg)]">Não foi possível abrir o NotaDesk</h1>
          <p className="text-[13px] text-[var(--fg-muted)] mt-2 leading-relaxed">
            {loadError ?? 'Falha ao carregar o estado local do aplicativo.'}
          </p>
          <Button size="lg" className="mt-6" onClick={() => void loadAppState()}>
            <RefreshCw className="w-4 h-4" />
            Tentar novamente
          </Button>
        </div>
      </div>
    )
  }

  if (vaultStatus.keyUnreadable) {
    return (
      <div className="h-full w-full flex flex-col items-center justify-center bg-[var(--bg)] px-6 app-drag">
        <div className="w-full max-w-[460px] flex flex-col items-center text-center app-no-drag">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center mb-4">
            <KeyRound className="w-5 h-5" />
          </div>
          <h1 className="text-[20px] font-semibold text-[var(--fg)]">Chave do cofre indisponível</h1>
          <p className="text-[13px] text-[var(--fg-secondary)] mt-2.5 leading-relaxed">
            O banco local foi restaurado de outro computador ou a chave do cofre do sistema operacional não pôde ser
            lida.
          </p>
          <div className="mt-4 w-full p-3.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-[12px] text-[var(--fg-muted)] leading-relaxed text-left">
            Suas notas fiscais, tomadores e modelos estão preservados; ao reinicializar o cofre local, será necessário
            apenas reimportar seu certificado digital A1 nas Configurações.
          </div>

          {recoverError && <p className="mt-3 text-[12px] text-red-600 dark:text-red-400">{recoverError}</p>}

          <Button size="lg" className="mt-6 w-full" disabled={recovering} onClick={() => void handleRecoverVault()}>
            {recovering ? 'Reinicializando cofre local...' : 'Reinicializar cofre local'}
          </Button>
        </div>
      </div>
    )
  }

  if (vaultStatus.locked) {
    return (
      <LockScreen
        onUnlocked={(status) => {
          setVaultStatus(status)
          loadAppState()
        }}
      />
    )
  }

  const activeEmitter = emitters.find((e) => e.id === activeEmitterId) ?? emitters[0] ?? null

  if (!activeEmitter || addingEmitter) {
    return (
      <Onboarding
        isFirstRun={emitters.length === 0}
        platform={platform}
        onCancel={emitters.length > 0 ? () => setAddingEmitter(false) : undefined}
        onCreated={(created) => {
          setEmitters((prev) => [...prev, created])
          setActiveEmitterId(created.id)
          setAddingEmitter(false)
          setActiveTab('emit')
        }}
      />
    )
  }

  function handleEmitted(note: FiscalNote): void {
    setSelectedNoteId(note.id)
    setActiveTab('notes')
  }

  function handleCloneNote(note: FiscalNote): void {
    setEmitPrefill({
      takerName: note.takerName,
      takerDocument: note.takerDocument,
      takerEmail: note.takerEmail,
      serviceItem: note.serviceItem,
      municipalTaxCode: note.municipalTaxCode,
      description: note.description,
      amountCents: note.amountCents
    })
    setActiveTab('emit')
  }

  async function refreshEmitters(): Promise<void> {
    const list = await api.listEmitters()
    setEmitters(list)
    if (!list.some((e) => e.id === activeEmitterId)) {
      setActiveEmitterId(list[0]?.id ?? null)
    }
  }

  return (
    <AppShell
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      emitters={emitters}
      activeEmitter={activeEmitter}
      onSelectEmitter={(id) => {
        setActiveEmitterId(id)
        setSelectedNoteId(null)
      }}
      onAddEmitter={() => setAddingEmitter(true)}
      vaultStatus={vaultStatus}
      onLockVault={async () => {
        const status = await api.lockVault()
        setVaultStatus(status)
      }}
      platform={platform}
    >
      {activeTab === 'emit' && (
        <EmitPage
          emitter={activeEmitter}
          prefill={emitPrefill}
          onClearPrefill={() => setEmitPrefill(null)}
          onEmitted={handleEmitted}
          onEmitterChanged={refreshEmitters}
        />
      )}
      {activeTab === 'notes' && (
        <NotesPage
          emitter={activeEmitter}
          initialSelectedNoteId={selectedNoteId}
          onClearInitialSelected={() => setSelectedNoteId(null)}
          onCloneNote={handleCloneNote}
        />
      )}
      {activeTab === 'takers' && <TakersPage emitter={activeEmitter} />}
      {activeTab === 'services' && <ServicesPage emitter={activeEmitter} />}
      {activeTab === 'settings' && (
        <SettingsPage
          emitter={activeEmitter}
          vaultStatus={vaultStatus}
          onEmitterUpdated={(updated) => {
            setEmitters((prev) => prev.map((e) => (e.id === updated.id ? updated : e)))
          }}
          onEmitterDeleted={refreshEmitters}
          onVaultStatusChanged={setVaultStatus}
        />
      )}
    </AppShell>
  )
}

export function App(): React.ReactElement {
  return (
    <AppErrorBoundary>
      <AppInner />
    </AppErrorBoundary>
  )
}
