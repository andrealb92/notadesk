import React, { useState } from 'react'
import { Lock } from 'lucide-react'
import type { VaultStatus } from '@shared/types'
import { api } from '@/lib/api'
import { Button, Input } from '@/components/ui/primitives'

interface LockScreenProps {
  onUnlocked: (status: VaultStatus) => void
}

export function LockScreen({ onUnlocked }: LockScreenProps): React.ReactElement {
  const [passphrase, setPassphrase] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    if (!passphrase) return
    setLoading(true)
    setError(null)
    try {
      const res = await api.unlockVault(passphrase)
      if (!res.ok || !res.data) {
        setError(res.error ?? 'Senha mestra incorreta.')
      } else {
        setPassphrase('')
        onUnlocked(res.data)
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="h-full w-full flex flex-col items-center justify-center bg-[var(--bg)] px-6 app-drag">
      <div className="w-full max-w-[360px] app-no-drag">
        <div className="flex flex-col items-center text-center mb-8">
          <div className="w-12 h-12 rounded-2xl bg-[var(--primary)] text-[var(--primary-fg)] flex items-center justify-center mb-4">
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="text-[20px] font-semibold text-[var(--fg)]">Cofre bloqueado</h1>
          <p className="text-[13px] text-[var(--fg-muted)] mt-1.5">
            Digite sua senha mestra para desbloquear os certificados A1 e emitir notas.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            type="password"
            autoFocus
            placeholder="Senha mestra"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            className="h-10"
          />

          {error && <p className="text-[12px] text-red-600 dark:text-red-400 text-center">{error}</p>}

          <Button type="submit" size="lg" className="w-full" disabled={loading || !passphrase}>
            {loading ? 'Desbloqueando...' : 'Desbloquear NotaDesk'}
          </Button>
        </form>
      </div>
    </div>
  )
}
