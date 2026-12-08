import type { NoteStatus, SimplesOption, SimplesRegime } from '@shared/types'

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, '')
}

export function formatCpfCnpj(raw: string): string {
  const digits = digitsOnly(raw)
  if (digits.length === 11) {
    return digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
  }
  if (digits.length === 14) {
    return digits.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5')
  }
  return raw
}

export function maskCpfCnpjInput(raw: string): string {
  const digits = digitsOnly(raw).slice(0, 14)
  if (digits.length <= 11) {
    return digits
      .replace(/^(\d{3})(\d)/, '$1.$2')
      .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/\.(\d{3})(\d)/, '.$1-$2')
  }
  return digits
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2')
}

export function formatCurrencyBrl(cents: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  }).format(cents / 100)
}

export function parseCurrencyToCents(raw: string): number {
  const digits = raw.replace(/\D/g, '')
  if (!digits) return 0
  return parseInt(digits, 10)
}

export function formatCentsToInput(cents: number): string {
  if (!cents) return ''
  return (cents / 100).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date)
}

export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  }).format(date)
}

export function daysUntil(iso: string | null | undefined): number | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return Math.floor((date.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
}

export function formatServiceCode(raw: string): string {
  const d = digitsOnly(raw)
  if (d.length === 6) {
    return `${d.slice(0, 2)}.${d.slice(2, 4)}.${d.slice(4, 6)}`
  }
  return raw
}

export function currentMonthIso(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

export function todayDateIso(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function simplesOptionLabel(opt: SimplesOption): string {
  switch (opt) {
    case '1':
      return 'Não Optante (Lucro Presumido / Real / PF)'
    case '2':
      return 'MEI (Microempreendedor Individual)'
    case '3':
      return 'Simples Nacional (ME / EPP)'
  }
}

export function simplesRegimeLabel(regime: SimplesRegime | null): string {
  switch (regime) {
    case '1':
      return 'Federais e Municipal pelo Simples (DAS)'
    case '2':
      return 'Federais pelo Simples, ISSQN fora do SN'
    case '3':
      return 'Federais e Municipal fora do SN'
    default:
      return '—'
  }
}

export function noteStatusMeta(status: NoteStatus): { label: string; className: string } {
  switch (status) {
    case 'issued':
      return {
        label: 'Autorizada',
        className: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20'
      }
    case 'processing':
      return {
        label: 'Processando',
        className: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20'
      }
    case 'rejected':
      return {
        label: 'Recusada',
        className: 'bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/20'
      }
    case 'canceled':
      return {
        label: 'Cancelada',
        className: 'bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/20'
      }
  }
}
