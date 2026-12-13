import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  Archive,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  RefreshCw,
  RotateCcw,
  Search,
  XCircle
} from 'lucide-react'
import type { AppEnvironment, CancelJustificationCode, Emitter, FiscalNote, NoteStatus } from '@shared/types'
import { api } from '@/lib/api'
import { formatCpfCnpj, formatCurrencyBrl, formatDateTime, formatServiceCode, noteStatusMeta } from '@/lib/format'
import {
  Badge,
  Button,
  Card,
  Drawer,
  EmptyState,
  Field,
  Input,
  Modal,
  Select,
  Textarea
} from '@/components/ui/primitives'

interface NotesPageProps {
  emitter: Emitter
  initialSelectedNoteId?: string | null
  onClearInitialSelected?: () => void
  onCloneNote: (note: FiscalNote) => void
}

const STATUS_FILTERS: { id: NoteStatus | 'all'; label: string }[] = [
  { id: 'all', label: 'Todas' },
  { id: 'issued', label: 'Autorizadas' },
  { id: 'processing', label: 'Processando' },
  { id: 'rejected', label: 'Recusadas' },
  { id: 'canceled', label: 'Canceladas' }
]

export function NotesPage({
  emitter,
  initialSelectedNoteId,
  onClearInitialSelected,
  onCloneNote
}: NotesPageProps): React.ReactElement {
  const [notes, setNotes] = useState<FiscalNote[]>([])
  const [status, setStatus] = useState<NoteStatus | 'all'>('all')
  const [envFilter, setEnvFilter] = useState<AppEnvironment | 'all'>(emitter.environment)
  const [month, setMonth] = useState<string>('')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)

  const [selectedNote, setSelectedNote] = useState<FiscalNote | null>(null)
  const [copiedKey, setCopiedKey] = useState(false)
  const [actionBusy, setActionBusy] = useState<string | null>(null)
  const [actionMessage, setActionMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [pageMessage, setPageMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  useEffect(() => {
    setEnvFilter(emitter.environment)
  }, [emitter.id, emitter.environment])

  // Cancel modal
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelCode, setCancelCode] = useState<CancelJustificationCode>('1')
  const [cancelReason, setCancelReason] = useState('')
  const [cancelError, setCancelError] = useState<string | null>(null)

  const loadNotes = useCallback(async () => {
    setLoading(true)
    try {
      const list = await api.listNotes({
        emitterId: emitter.id,
        status,
        environment: envFilter,
        month: month || undefined,
        search: search.trim() || undefined
      })
      setNotes(list)
      setPageMessage((prev) => (prev?.type === 'err' ? null : prev))
    } catch (err) {
      setNotes([])
      setPageMessage({
        type: 'err',
        text:
          err instanceof Error
            ? `Não foi possível carregar as notas: ${err.message}`
            : 'Não foi possível carregar as notas. Tente novamente.'
      })
    } finally {
      setLoading(false)
    }
  }, [emitter.id, status, envFilter, month, search])

  useEffect(() => {
    loadNotes()
  }, [loadNotes])

  // Reconciliação automática em background (processo principal) avisa quando o status mudou.
  const selectedNoteIdRef = useRef<string | null>(null)
  useEffect(() => {
    selectedNoteIdRef.current = selectedNote?.id ?? null
  }, [selectedNote?.id])

  useEffect(() => {
    return api.onNotesAutoUpdated((noteIds) => {
      void loadNotes()
      const currentId = selectedNoteIdRef.current
      if (currentId && noteIds.includes(currentId)) {
        api
          .getNote(currentId)
          .then((found) => {
            if (found) setSelectedNote(found)
          })
          .catch(() => {})
      }
    })
  }, [loadNotes])

  useEffect(() => {
    if (!initialSelectedNoteId) return
    api
      .getNote(initialSelectedNoteId)
      .then((found) => {
        if (found) setSelectedNote(found)
      })
      .catch((err: unknown) => {
        setPageMessage({
          type: 'err',
          text:
            err instanceof Error
              ? `Não foi possível abrir a nota: ${err.message}`
              : 'Não foi possível abrir a nota selecionada.'
        })
      })
      .finally(() => {
        onClearInitialSelected?.()
      })
  }, [initialSelectedNoteId, onClearInitialSelected])

  function copyAccessKey(key: string): void {
    void navigator.clipboard
      .writeText(key)
      .then(() => {
        setCopiedKey(true)
        setTimeout(() => setCopiedKey(false), 1800)
      })
      .catch(() => {
        setActionMessage({ type: 'err', text: 'Não foi possível copiar a chave.' })
      })
  }

  async function handleReconcile(note: FiscalNote): Promise<void> {
    setActionBusy('reconcile')
    setActionMessage(null)
    try {
      const res = await api.reconcileNote(note.id)
      if (!res.ok || !res.data) {
        setActionMessage({ type: 'err', text: res.error ?? 'Falha ao consultar status na SEFIN.' })
      } else {
        setSelectedNote(res.data)
        await loadNotes()
        setActionMessage({
          type: 'ok',
          text:
            res.data.status === 'issued'
              ? 'Nota confirmada e autorizada pela SEFIN Nacional.'
              : (res.data.errorMessage ?? 'Status atualizado.')
        })
      }
    } catch (err) {
      setActionMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Não foi possível consultar a SEFIN agora. Tente novamente.'
      })
    } finally {
      setActionBusy(null)
    }
  }

  async function handleOpenDanfse(note: FiscalNote): Promise<void> {
    setActionBusy('danfse')
    setActionMessage(null)
    try {
      const res = await api.openNoteDanfse(note.id)
      if (!res.ok) {
        setActionMessage({ type: 'err', text: res.error ?? 'Falha ao abrir DANFSe.' })
      }
    } catch (err) {
      setActionMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Não foi possível abrir o DANFSe. Tente novamente.'
      })
    } finally {
      setActionBusy(null)
    }
  }

  async function handleDownloadDanfse(note: FiscalNote): Promise<void> {
    setActionBusy('danfse-save')
    setActionMessage(null)
    try {
      const res = await api.downloadNoteDanfse(note.id)
      if (!res.ok) {
        setActionMessage({ type: 'err', text: res.error ?? 'Falha ao salvar DANFSe.' })
      } else if (!res.data?.canceled) {
        setActionMessage({ type: 'ok', text: 'DANFSe (PDF) salvo com sucesso.' })
      }
    } catch (err) {
      setActionMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Não foi possível salvar o DANFSe. Tente novamente.'
      })
    } finally {
      setActionBusy(null)
    }
  }

  async function handleDownloadXml(note: FiscalNote): Promise<void> {
    setActionBusy('xml')
    setActionMessage(null)
    try {
      const res = await api.downloadNoteXml(note.id)
      if (!res.ok) {
        setActionMessage({ type: 'err', text: res.error ?? 'Falha ao salvar XML.' })
      } else if (!res.data?.canceled) {
        setActionMessage({ type: 'ok', text: 'XML salvo com sucesso.' })
      }
    } catch (err) {
      setActionMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Não foi possível salvar o XML. Tente novamente.'
      })
    } finally {
      setActionBusy(null)
    }
  }

  async function handleConfirmCancel(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    if (!selectedNote) return
    setCancelError(null)
    if (cancelReason.trim().length < 15) {
      setCancelError('Informe um motivo com pelo menos 15 caracteres.')
      return
    }
    setActionBusy('cancel')
    try {
      const res = await api.cancelNote({
        noteId: selectedNote.id,
        justificationCode: cancelCode,
        reason: cancelReason.trim()
      })
      if (!res.ok || !res.data) {
        setCancelError(res.error ?? 'Não foi possível cancelar a nota.')
        return
      }
      setSelectedNote(res.data)
      setCancelOpen(false)
      setCancelReason('')
      await loadNotes()
      setActionMessage({ type: 'ok', text: 'Evento de cancelamento (101101) registrado na SEFIN.' })
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : 'Não foi possível cancelar a nota agora. Tente novamente.')
    } finally {
      setActionBusy(null)
    }
  }

  async function handleExportZip(): Promise<void> {
    if (!month) {
      setPageMessage({ type: 'err', text: 'Selecione o mês que deseja exportar.' })
      return
    }
    if (envFilter === 'all') {
      setPageMessage({
        type: 'err',
        text: 'Selecione Produção ou Modo Teste no filtro de ambiente para exportar o pacote.'
      })
      return
    }
    setActionBusy('zip')
    setPageMessage(null)
    try {
      const targetEnv: AppEnvironment = envFilter
      const res = await api.exportMonthlyZip(emitter.id, month, targetEnv)
      if (!res.ok) {
        setPageMessage({ type: 'err', text: res.error ?? 'Erro ao exportar pacote mensal.' })
      } else if (res.data && !res.data.canceled) {
        setPageMessage({
          type: 'ok',
          text: `Pacote contábil (${targetEnv === 'production' ? 'Produção' : 'Modo Teste'}) exportado com ${res.data.noteCount} ${res.data.noteCount === 1 ? 'nota' : 'notas'}.`
        })
      }
    } catch (err) {
      setPageMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Não foi possível exportar o pacote mensal. Tente novamente.'
      })
    } finally {
      setActionBusy(null)
    }
  }

  const totalIssuedCents = notes.filter((n) => n.status === 'issued').reduce((acc, n) => acc + n.amountCents, 0)

  return (
    <div className="max-w-[1160px] mx-auto px-8 py-7">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-[22px] font-semibold text-[var(--fg)]">Notas Fiscais</h1>
          <p className="text-[13px] text-[var(--fg-muted)] mt-0.5 tabular-nums">
            {notes.length} {notes.length === 1 ? 'registro' : 'registros'} • Total autorizado:{' '}
            <span className="font-medium text-[var(--fg-secondary)]">{formatCurrencyBrl(totalIssuedCents)}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Input
            type="month"
            aria-label="Filtrar por mês"
            title="Deixe vazio para ver todos os meses"
            className="w-[160px] tabular-nums"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
          <Button
            variant="secondary"
            disabled={!month || envFilter === 'all' || actionBusy === 'zip'}
            onClick={handleExportZip}
            title={
              envFilter === 'all'
                ? 'Selecione Produção ou Modo Teste para exportar'
                : !month
                  ? 'Selecione o mês para exportar'
                  : 'Exportar XMLs + resumo CSV do mês para a contabilidade'
            }
          >
            <Archive className="w-4 h-4" />
            {actionBusy === 'zip' ? 'Exportando...' : 'Exportar .zip'}
          </Button>
        </div>
      </div>

      {envFilter === 'all' && (
        <p className="mb-4 text-[11px] text-[var(--fg-muted)]">
          Selecione Produção ou Modo Teste para exportar o pacote mensal.
        </p>
      )}

      {pageMessage && (
        <div
          className={`mb-4 p-3 rounded-lg border text-[12px] flex items-center justify-between gap-3 ${
            pageMessage.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-800 dark:text-emerald-300'
              : 'bg-red-500/10 border-red-500/20 text-red-700 dark:text-red-400'
          }`}
        >
          <span>{pageMessage.text}</span>
          <button
            type="button"
            onClick={() => setPageMessage(null)}
            className="text-[11px] opacity-75 hover:opacity-100 cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Filters bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)]">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatus(f.id)}
                className={`px-3 py-1 rounded-md text-[12px] font-medium transition-colors cursor-pointer ${
                  status === f.id
                    ? 'bg-[var(--bg)] text-[var(--fg)] shadow-xs border border-[var(--border)]'
                    : 'text-[var(--fg-muted)] hover:text-[var(--fg)] border border-transparent'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <Select
            className="w-[140px]"
            aria-label="Filtrar por ambiente"
            value={envFilter}
            onChange={(e) => setEnvFilter(e.target.value as AppEnvironment | 'all')}
          >
            <option value="production">Produção</option>
            <option value="homologation">Modo Teste</option>
            <option value="all">Todos ambientes</option>
          </Select>
        </div>

        <div className="relative w-full sm:w-[280px]">
          <Search className="w-3.5 h-3.5 text-[var(--fg-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            placeholder="Buscar tomador, nº, chave..."
            className="pl-8"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <Card className="overflow-hidden">
        {loading ? (
          <div className="py-16 text-center text-[13px] text-[var(--fg-muted)]">Carregando notas...</div>
        ) : notes.length === 0 ? (
          <EmptyState
            icon={<FileText className="w-5 h-5" />}
            title="Nenhuma nota encontrada"
            description="Ajuste os filtros acima ou emita sua primeira NFS-e na aba Emitir."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-[11px] font-medium text-[var(--fg-muted)] uppercase tracking-wider">
                  <th className="py-3 px-4">Número</th>
                  <th className="py-3 px-4">Tomador</th>
                  <th className="py-3 px-4">Data</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {notes.map((note) => {
                  const meta = noteStatusMeta(note.status)
                  return (
                    <tr
                      key={note.id}
                      onClick={() => {
                        setActionMessage(null)
                        setSelectedNote(note)
                      }}
                      className="hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-4 tabular-nums">
                        <div className="text-[13px] font-medium text-[var(--fg)]">
                          {note.nfseNumber ? `NFS-e ${note.nfseNumber}` : `DPS ${note.dpsSerie}-${note.dpsNumber}`}
                        </div>
                        <div className="text-[11px] text-[var(--fg-muted)]">
                          {note.environment === 'production' ? 'Produção' : 'Teste'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 max-w-[280px]">
                        <div className="text-[13px] font-medium text-[var(--fg)] truncate">{note.takerName}</div>
                        <div className="text-[11px] text-[var(--fg-muted)] tabular-nums">
                          {formatCpfCnpj(note.takerDocument)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-[12px] text-[var(--fg-secondary)] tabular-nums whitespace-nowrap">
                        {formatDateTime(note.issuedAt ?? note.createdAt)}
                      </td>
                      <td className="py-3.5 px-4">
                        <Badge className={meta.className}>{meta.label}</Badge>
                      </td>
                      <td className="py-3.5 px-4 text-right text-[13px] font-medium text-[var(--fg)] tabular-nums whitespace-nowrap">
                        {formatCurrencyBrl(note.amountCents)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Slide-over Detail Drawer */}
      <Drawer
        open={Boolean(selectedNote)}
        onClose={() => setSelectedNote(null)}
        title={
          selectedNote?.nfseNumber
            ? `NFS-e nº ${selectedNote.nfseNumber}`
            : selectedNote
              ? `DPS ${selectedNote.dpsSerie}-${selectedNote.dpsNumber}`
              : ''
        }
        subtitle={selectedNote ? `Emitida em ${formatDateTime(selectedNote.issuedAt ?? selectedNote.createdAt)}` : ''}
      >
        {selectedNote && (
          <div className="space-y-6">
            {/* Status & Amount header */}
            <div className="flex items-center justify-between gap-4 pb-5 border-b border-[var(--border)]">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[var(--fg-muted)] font-medium">Valor</p>
                <p className="text-[26px] font-semibold tracking-[-0.03em] tabular-nums mt-0.5">
                  {formatCurrencyBrl(selectedNote.amountCents)}
                </p>
              </div>
              <div className="flex flex-col items-end gap-1.5">
                <Badge className={noteStatusMeta(selectedNote.status).className}>
                  {noteStatusMeta(selectedNote.status).label}
                </Badge>
                <span className="text-[11px] text-[var(--fg-muted)]">
                  {selectedNote.environment === 'production' ? 'Produção' : 'Modo Teste (Homologação)'}
                </span>
              </div>
            </div>

            {actionMessage && (
              <div
                className={`p-3 rounded-lg border text-[12px] ${
                  actionMessage.type === 'ok'
                    ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                    : 'bg-red-500/10 border-red-500/20 text-red-700 dark:text-red-400'
                }`}
              >
                {actionMessage.text}
              </div>
            )}

            {selectedNote.errorMessage && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[12px] text-amber-800 dark:text-amber-300 leading-relaxed">
                {selectedNote.errorMessage}
              </div>
            )}

            {/* Primary actions */}
            <div className="flex flex-wrap gap-2">
              {selectedNote.status === 'processing' && (
                <Button size="sm" disabled={actionBusy === 'reconcile'} onClick={() => handleReconcile(selectedNote)}>
                  <RefreshCw className={`w-3.5 h-3.5 ${actionBusy === 'reconcile' ? 'animate-spin' : ''}`} />
                  Atualizar status
                </Button>
              )}

              {selectedNote.accessKey && (
                <>
                  <Button size="sm" disabled={actionBusy === 'danfse'} onClick={() => handleOpenDanfse(selectedNote)}>
                    <FileText className="w-3.5 h-3.5" />
                    {actionBusy === 'danfse' ? 'Baixando PDF...' : 'Abrir DANFSe'}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={actionBusy === 'danfse-save'}
                    onClick={() => handleDownloadDanfse(selectedNote)}
                  >
                    <Download className="w-3.5 h-3.5" />
                    Salvar PDF
                  </Button>
                </>
              )}

              {(selectedNote.hasNfseXml || selectedNote.hasDpsXml) && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={actionBusy === 'xml'}
                  onClick={() => handleDownloadXml(selectedNote)}
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  Baixar XML
                </Button>
              )}

              {selectedNote.accessKey && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={async () => {
                    setActionMessage(null)
                    try {
                      const res = await api.openPublicConsultation(selectedNote.accessKey!, selectedNote.environment)
                      if (!res.ok) {
                        setActionMessage({
                          type: 'err',
                          text: res.error ?? 'Não foi possível abrir a Consulta Pública.'
                        })
                      }
                    } catch (err) {
                      setActionMessage({
                        type: 'err',
                        text: err instanceof Error ? err.message : 'Não foi possível abrir a Consulta Pública.'
                      })
                    }
                  }}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Consulta Pública
                </Button>
              )}
            </div>

            {/* Access Key */}
            {selectedNote.accessKey && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--fg-muted)]">
                  Chave de Acesso
                </p>
                <div className="flex items-center gap-2 p-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)]">
                  <code className="text-[11px] text-[var(--fg-secondary)] tabular-nums break-all flex-1">
                    {selectedNote.accessKey}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyAccessKey(selectedNote.accessKey!)}
                    className="p-1.5 rounded-md hover:bg-[var(--bg-muted)] text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer shrink-0"
                    title="Copiar chave"
                  >
                    {copiedKey ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            )}

            {/* Details */}
            <dl className="space-y-3 text-[12px] pt-2 border-t border-[var(--border)]">
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--fg-muted)]">Tomador</dt>
                <dd className="text-right font-medium text-[var(--fg)]">{selectedNote.takerName}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--fg-muted)]">CPF / CNPJ</dt>
                <dd className="text-right tabular-nums text-[var(--fg-secondary)]">
                  {formatCpfCnpj(selectedNote.takerDocument)}
                </dd>
              </div>
              {selectedNote.takerEmail && (
                <div className="flex justify-between gap-4">
                  <dt className="text-[var(--fg-muted)]">E-mail</dt>
                  <dd className="text-right text-[var(--fg-secondary)]">{selectedNote.takerEmail}</dd>
                </div>
              )}
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--fg-muted)]">Tributação Nacional</dt>
                <dd className="text-right tabular-nums text-[var(--fg-secondary)]">
                  {formatServiceCode(selectedNote.serviceItem)}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--fg-muted)]">DPS</dt>
                <dd className="text-right tabular-nums text-[var(--fg-secondary)]">
                  Série {selectedNote.dpsSerie} • Nº {selectedNote.dpsNumber}
                </dd>
              </div>
            </dl>

            <div className="space-y-1.5 pt-2 border-t border-[var(--border)]">
              <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--fg-muted)]">
                Discriminação do Serviço
              </p>
              <p className="text-[13px] text-[var(--fg-secondary)] whitespace-pre-wrap leading-relaxed">
                {selectedNote.description}
              </p>
            </div>

            {selectedNote.status === 'canceled' && selectedNote.cancelReason && (
              <div className="p-3.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] space-y-1">
                <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--fg-muted)]">
                  Cancelada em {formatDateTime(selectedNote.canceledAt)}
                </p>
                <p className="text-[12px] text-[var(--fg-secondary)]">{selectedNote.cancelReason}</p>
              </div>
            )}

            {/* Secondary actions: Clone & Cancel */}
            <div className="pt-4 border-t border-[var(--border)] flex items-center justify-between gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const toClone = selectedNote
                  setSelectedNote(null)
                  onCloneNote(toClone)
                }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Clonar / Reemitir
              </Button>

              {selectedNote.status === 'issued' && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-red-600 dark:text-red-400 hover:bg-red-500/10 hover:text-red-700"
                  onClick={() => {
                    setCancelError(null)
                    setCancelOpen(true)
                  }}
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Cancelar nota
                </Button>
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* Cancel Confirmation Modal */}
      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="Cancelar NFS-e na SEFIN Nacional"
        subtitle="Esta ação envia o evento oficial de cancelamento (101101) e não pode ser desfeita."
      >
        <form onSubmit={handleConfirmCancel} className="space-y-4">
          <Field label="Código de Justificativa" required>
            <Select value={cancelCode} onChange={(e) => setCancelCode(e.target.value as CancelJustificationCode)}>
              <option value="1">1 — Erro na emissão</option>
              <option value="2">2 — Serviço não prestado</option>
              <option value="9">9 — Outros</option>
            </Select>
          </Field>

          <Field label="Motivo do Cancelamento" hint={`${cancelReason.trim().length}/255 (mín. 15)`} required>
            <Textarea
              rows={3}
              maxLength={255}
              placeholder="Descreva o motivo do cancelamento (mínimo 15 caracteres)..."
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              required
            />
          </Field>

          {cancelError && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-[12px] text-red-700 dark:text-red-400">
              {cancelError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCancelOpen(false)}>
              Voltar
            </Button>
            <Button type="submit" variant="danger" disabled={actionBusy === 'cancel'}>
              {actionBusy === 'cancel' ? 'Cancelando...' : 'Confirmar cancelamento'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
