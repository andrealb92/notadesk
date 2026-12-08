import React, { useState } from 'react'
import {
  Briefcase,
  ChevronDown,
  FilePlus2,
  FileText,
  Lock,
  Plus,
  Settings,
  ShieldCheck,
  Users
} from 'lucide-react'
import type { Emitter, VaultStatus } from '@shared/types'
import { APP_VERSION } from '@shared/version'
import { daysUntil, formatCpfCnpj } from '@/lib/format'
import { cn } from '@/components/ui/primitives'

export type NavTab = 'emit' | 'notes' | 'takers' | 'services' | 'settings'

interface AppShellProps {
  activeTab: NavTab
  onSelectTab: (tab: NavTab) => void
  emitters: Emitter[]
  activeEmitter: Emitter
  onSelectEmitter: (id: string) => void
  onAddEmitter: () => void
  vaultStatus: VaultStatus
  onLockVault: () => void
  platform: string
  children: React.ReactNode
}

const NAV_ITEMS: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'emit', label: 'Emitir', icon: FilePlus2 },
  { id: 'notes', label: 'Notas', icon: FileText },
  { id: 'takers', label: 'Tomadores', icon: Users },
  { id: 'services', label: 'Serviços', icon: Briefcase },
  { id: 'settings', label: 'Configurações', icon: Settings }
]

export function AppShell({
  activeTab,
  onSelectTab,
  emitters,
  activeEmitter,
  onSelectEmitter,
  onAddEmitter,
  vaultStatus,
  onLockVault,
  platform,
  children
}: AppShellProps): React.ReactElement {
  const [switcherOpen, setSwitcherOpen] = useState(false)
  const isMac = platform === 'darwin'
  const certDays = daysUntil(activeEmitter.certValidUntil)

  const certLabel =
    certDays === null
      ? 'Sem certificado'
      : certDays < 0
        ? 'A1 expirado'
        : `A1 válido • ${certDays} ${certDays === 1 ? 'dia' : 'dias'}`

  const certAlert = certDays === null || certDays <= 30

  return (
    <div className="flex h-full w-full bg-[var(--bg)] text-[var(--fg)] overflow-hidden">
      {/* Sidebar */}
      <aside className="w-[240px] shrink-0 border-r border-[var(--border)] bg-[var(--bg-subtle)] flex flex-col">
        {/* Titlebar safe drag area */}
        <div className={cn('app-drag px-4 flex items-center justify-between', isMac ? 'pt-11 pb-3' : 'pt-4 pb-3')}>
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md bg-[var(--primary)] text-[var(--primary-fg)] flex items-center justify-center text-[12px] font-semibold tracking-tight">
              N
            </div>
            <span className="text-[14px] font-semibold tracking-[-0.025em]">NotaDesk</span>
          </div>
        </div>

        {/* Emitter Switcher */}
        <div className="px-3 pb-3 relative">
          <button
            type="button"
            onClick={() => setSwitcherOpen((v) => !v)}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)] transition-colors text-left cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-[12px] font-medium text-[var(--fg)] truncate">{activeEmitter.name}</p>
              <p className="text-[11px] text-[var(--fg-muted)] tabular-nums truncate">
                {formatCpfCnpj(activeEmitter.document)}
              </p>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-[var(--fg-muted)] shrink-0" />
          </button>

          {switcherOpen && (
            <>
              <div className="fixed inset-0 z-20" onClick={() => setSwitcherOpen(false)} />
              <div className="absolute left-3 right-3 top-[calc(100%-4px)] z-30 rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] shadow-xl p-1.5 space-y-0.5">
                {emitters.map((em) => (
                  <button
                    key={em.id}
                    type="button"
                    onClick={() => {
                      onSelectEmitter(em.id)
                      setSwitcherOpen(false)
                    }}
                    className={cn(
                      'w-full text-left px-2.5 py-2 rounded-lg transition-colors cursor-pointer',
                      em.id === activeEmitter.id
                        ? 'bg-[var(--bg-muted)] text-[var(--fg)]'
                        : 'hover:bg-[var(--bg-subtle)] text-[var(--fg-secondary)]'
                    )}
                  >
                    <p className="text-[12px] font-medium truncate">{em.name}</p>
                    <p className="text-[11px] text-[var(--fg-muted)] tabular-nums">
                      {formatCpfCnpj(em.document)}
                    </p>
                  </button>
                ))}
                <div className="pt-1 mt-1 border-t border-[var(--border)]">
                  <button
                    type="button"
                    onClick={() => {
                      setSwitcherOpen(false)
                      onAddEmitter()
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-[12px] font-medium text-[var(--fg-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--fg)] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar emissor
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-3 py-1 space-y-0.5 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const active = activeTab === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={cn(
                  'w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition-colors cursor-pointer',
                  active
                    ? 'bg-[var(--bg)] text-[var(--fg)] font-medium shadow-[0_1px_2px_rgba(0,0,0,0.04)] border border-[var(--border)]'
                    : 'text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--bg-muted)]/60 border border-transparent'
                )}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            )
          })}
        </nav>

        {/* Bottom footer: Lock button if passphrase active */}
        <div className="p-3 border-t border-[var(--border)] space-y-2">
          {vaultStatus.mode === 'passphrase' && (
            <button
              type="button"
              onClick={onLockVault}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-[12px] font-medium text-[var(--fg-secondary)] border border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--bg-muted)] transition-colors cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              Trancar cofre
            </button>
          )}
          <div className="px-1 flex items-center justify-between text-[11px] text-[var(--fg-muted)]">
            <span>Local-first</span>
            <span className="tabular-nums">v{APP_VERSION}</span>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar */}
        <header className="app-drag h-12 shrink-0 border-b border-[var(--border)] px-6 flex items-center justify-between bg-[var(--bg)]">
          <div className="text-[13px] font-medium text-[var(--fg-muted)]">
            {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
          </div>

          <div className="app-no-drag flex items-center gap-2.5">
            {/* Certificate status pill */}
            <button
              type="button"
              onClick={() => onSelectTab('settings')}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer tabular-nums',
                certAlert
                  ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20'
                  : 'bg-[var(--bg-subtle)] text-[var(--fg-secondary)] border-[var(--border)] hover:border-[var(--border-strong)]'
              )}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {certLabel}
            </button>

            {/* Environment pill */}
            <button
              type="button"
              onClick={() => onSelectTab('settings')}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer',
                activeEmitter.environment === 'production'
                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20'
                  : 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20'
              )}
            >
              <span
                className={cn(
                  'w-1.5 h-1.5 rounded-full',
                  activeEmitter.environment === 'production' ? 'bg-emerald-500' : 'bg-amber-500'
                )}
              />
              {activeEmitter.environment === 'production' ? 'Produção' : 'Modo Teste'}
            </button>
          </div>
        </header>

        {/* Page body */}
        <main className="flex-1 overflow-y-auto bg-[var(--bg)]">{children}</main>
      </div>
    </div>
  )
}
