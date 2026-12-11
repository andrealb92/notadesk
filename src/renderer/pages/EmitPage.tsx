import React, { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, FileText, Send, Sparkles } from 'lucide-react'
import type { Emitter, FiscalNote, ServiceTemplate, Taker } from '@shared/types'
import { api } from '@/lib/api'
import {
  digitsOnly,
  formatCentsToInput,
  formatCpfCnpj,
  formatCurrencyBrl,
  formatServiceCode,
  maskCpfCnpjInput,
  parseCurrencyToCents,
  simplesOptionLabel,
  todayDateIso
} from '@/lib/format'
import { Button, Card, Field, Input, Select, Textarea } from '@/components/ui/primitives'

export interface EmitDraftPrefill {
  takerName?: string
  takerDocument?: string
  takerEmail?: string | null
  serviceItem?: string
  municipalTaxCode?: string | null
  description?: string
  amountCents?: number
}

interface EmitPageProps {
  emitter: Emitter
  prefill?: EmitDraftPrefill | null
  onClearPrefill?: () => void
  onEmitted: (note: FiscalNote) => void
  onEmitterChanged: () => void
}

export function EmitPage({
  emitter,
  prefill,
  onClearPrefill,
  onEmitted,
  onEmitterChanged
}: EmitPageProps): React.ReactElement {
  const [takers, setTakers] = useState<Taker[]>([])
  const [templates, setTemplates] = useState<ServiceTemplate[]>([])

  const [takerName, setTakerName] = useState('')
  const [takerDocument, setTakerDocument] = useState('')
  const [takerEmail, setTakerEmail] = useState('')
  const [saveTaker, setSaveTaker] = useState(true)
  const [showTakerSuggestions, setShowTakerSuggestions] = useState(false)

  const [serviceItem, setServiceItem] = useState(emitter.serviceItem)
  const [municipalTaxCode, setMunicipalTaxCode] = useState(emitter.municipalTaxCode ?? '')
  const [description, setDescription] = useState('')
  const [amountCents, setAmountCents] = useState(0)
  const [competenceDate, setCompetenceDate] = useState(todayDateIso())

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [resultNote, setResultNote] = useState<FiscalNote | null>(null)

  useEffect(() => {
    setServiceItem(emitter.serviceItem)
    setMunicipalTaxCode(emitter.municipalTaxCode ?? '')
    Promise.all([api.listTakers(emitter.id), api.listServiceTemplates(emitter.id)])
      .then(([t, s]) => {
        setTakers(t)
        setTemplates(s)
      })
      .catch((err: unknown) => {
        setError(
          err instanceof Error
            ? `Não foi possível carregar tomadores e modelos: ${err.message}`
            : 'Não foi possível carregar tomadores e modelos de serviço.'
        )
      })
  }, [emitter.id, emitter.serviceItem, emitter.municipalTaxCode])

  useEffect(() => {
    if (!prefill) return
    if (prefill.takerName) setTakerName(prefill.takerName)
    if (prefill.takerDocument) setTakerDocument(formatCpfCnpj(prefill.takerDocument))
    if (prefill.takerEmail !== undefined) setTakerEmail(prefill.takerEmail ?? '')
    if (prefill.serviceItem) setServiceItem(prefill.serviceItem)
    if (prefill.municipalTaxCode !== undefined) setMunicipalTaxCode(prefill.municipalTaxCode ?? '')
    if (prefill.description) setDescription(prefill.description)
    if (prefill.amountCents) setAmountCents(prefill.amountCents)
    onClearPrefill?.()
  }, [prefill, onClearPrefill])

  const filteredTakers = useMemo(() => {
    const q = takerName.trim().toLowerCase()
    const docQ = digitsOnly(takerDocument)
    if (!q && !docQ) return takers.slice(0, 6)
    return takers
      .filter((t) => {
        const matchName = q ? t.name.toLowerCase().includes(q) : false
        const matchDoc = docQ ? t.document.includes(docQ) : false
        return matchName || matchDoc
      })
      .slice(0, 6)
  }, [takers, takerName, takerDocument])

  function applyTemplate(templateId: string): void {
    const tpl = templates.find((t) => t.id === templateId)
    if (!tpl) return
    setServiceItem(tpl.serviceItem)
    setMunicipalTaxCode(tpl.municipalTaxCode ?? '')
    setDescription(tpl.description)
    if (tpl.defaultAmountCents) {
      setAmountCents(tpl.defaultAmountCents)
    }
  }

  function selectTaker(t: Taker): void {
    setTakerName(t.name)
    setTakerDocument(formatCpfCnpj(t.document))
    setTakerEmail(t.email ?? '')
    setShowTakerSuggestions(false)
  }

  const totTribSummary = useMemo(() => {
    if (emitter.simplesOption === '2') return 'MEI — indTotTrib = 0 (dispensado)'
    if (emitter.simplesOption === '3' && emitter.issRate && emitter.issRate > 0) {
      return `Simples Nacional — pTotTribSN ${emitter.issRate.toFixed(2)}%`
    }
    return 'Tributos aproximados zerados (vTotTrib = R$ 0,00)'
  }, [emitter.simplesOption, emitter.issRate])

  async function handleEmit(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    setError(null)
    setResultNote(null)

    const cleanDoc = digitsOnly(takerDocument)
    if (cleanDoc.length !== 11 && cleanDoc.length !== 14) {
      setError('Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido para o tomador.')
      return
    }
    if (amountCents <= 0) {
      setError('Informe um valor de serviço maior que R$ 0,00.')
      return
    }

    setSubmitting(true)
    try {
      const res = await api.emitNote({
        emitterId: emitter.id,
        takerName: takerName.trim(),
        takerDocument: cleanDoc,
        takerEmail: takerEmail.trim() || null,
        saveTaker,
        serviceItem: digitsOnly(serviceItem),
        municipalTaxCode: municipalTaxCode.trim() || null,
        description: description.trim(),
        amountCents,
        competenceDate
      })

      onEmitterChanged()

      if (!res.ok || !res.data) {
        setError(res.error ?? 'Erro ao emitir NFS-e.')
        return
      }

      setResultNote(res.data)
      if (res.data.status === 'issued') {
        setDescription('')
        setAmountCents(0)
      }
      // Refresh takers list if saved
      if (saveTaker) {
        api
          .listTakers(emitter.id)
          .then(setTakers)
          .catch(() => {
            // Silencioso: falhar aqui não deve sobrescrever o resultado da emissão.
          })
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? `Não foi possível emitir a nota: ${err.message}`
          : 'Não foi possível emitir a nota. Verifique se o cofre está desbloqueado e tente novamente.'
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="max-w-[1120px] mx-auto px-8 py-7">
      <div className="flex items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-[22px] font-semibold text-[var(--fg)]">Emitir NFS-e</h1>
          <p className="text-[13px] text-[var(--fg-muted)] mt-0.5">
            Transmissão direta via mTLS para a SEFIN Nacional (Padrão NT 009/2026).
          </p>
        </div>

        {templates.length > 0 && (
          <div className="w-[240px]">
            <Select
              value=""
              onChange={(e) => {
                if (e.target.value) applyTemplate(e.target.value)
              }}
            >
              <option value="" disabled>
                Aplicar modelo de serviço...
              </option>
              {templates.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.title}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>

      {resultNote && (
        <div
          className={`mb-6 p-4 rounded-xl border flex items-start justify-between gap-4 ${
            resultNote.status === 'issued'
              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-800 dark:text-emerald-300'
              : resultNote.status === 'processing'
                ? 'bg-amber-500/10 border-amber-500/20 text-amber-800 dark:text-amber-300'
                : 'bg-red-500/10 border-red-500/20 text-red-800 dark:text-red-300'
          }`}
        >
          <div className="flex items-start gap-3">
            {resultNote.status === 'issued' ? (
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            )}
            <div>
              <p className="text-[13px] font-semibold">
                {resultNote.status === 'issued'
                  ? `NFS-e ${resultNote.nfseNumber ? `nº ${resultNote.nfseNumber}` : ''} autorizada com sucesso`
                  : resultNote.status === 'processing'
                    ? 'Nota mantida em processamento'
                    : 'Nota recusada pela SEFIN'}
              </p>
              <p className="text-[12px] opacity-90 mt-0.5">
                {resultNote.errorMessage ??
                  (resultNote.accessKey ? `Chave: ${resultNote.accessKey}` : 'Disponível no histórico de notas.')}
              </p>
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={() => onEmitted(resultNote)}>
            Ver nota
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Form */}
        <form onSubmit={handleEmit} className="lg:col-span-7 space-y-5">
          <Card className="p-6 space-y-4">
            <h2 className="text-[14px] font-semibold text-[var(--fg)]">Tomador do Serviço</h2>

            <div className="relative">
              <Field label="Nome / Razão Social" required>
                <Input
                  placeholder="Digite o nome ou escolha um tomador salvo"
                  value={takerName}
                  onFocus={() => setShowTakerSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowTakerSuggestions(false), 160)}
                  onChange={(e) => {
                    setTakerName(e.target.value)
                    setShowTakerSuggestions(true)
                  }}
                  required
                />
              </Field>

              {showTakerSuggestions && filteredTakers.length > 0 && (
                <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-20 rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] shadow-lg p-1">
                  {filteredTakers.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onMouseDown={() => selectTaker(t)}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-[var(--bg-muted)] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="text-[13px] font-medium text-[var(--fg)] truncate">{t.name}</span>
                      <span className="text-[11px] text-[var(--fg-muted)] tabular-nums shrink-0">
                        {formatCpfCnpj(t.document)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="CPF ou CNPJ" required>
                <Input
                  className="tabular-nums"
                  placeholder="000.000.000-00"
                  value={takerDocument}
                  onChange={(e) => setTakerDocument(maskCpfCnpjInput(e.target.value))}
                  required
                />
              </Field>
              <Field label="E-mail do tomador" hint="Opcional">
                <Input
                  type="email"
                  placeholder="financeiro@empresa.com"
                  value={takerEmail}
                  onChange={(e) => setTakerEmail(e.target.value)}
                />
              </Field>
            </div>

            <label className="inline-flex items-center gap-2 text-[12px] text-[var(--fg-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={saveTaker}
                onChange={(e) => setSaveTaker(e.target.checked)}
                className="rounded border-[var(--border-strong)] accent-[var(--primary)]"
              />
              Salvar ou atualizar este tomador no cadastro automaticamente
            </label>
          </Card>

          <Card className="p-6 space-y-4">
            <h2 className="text-[14px] font-semibold text-[var(--fg)]">Serviço e Valores</h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
              <Field label="Valor do Serviço (R$)" required>
                <Input
                  className="tabular-nums font-medium"
                  placeholder="0,00"
                  value={formatCentsToInput(amountCents)}
                  onChange={(e) => setAmountCents(parseCurrencyToCents(e.target.value))}
                  required
                />
              </Field>
              <Field label="cTribNac" hint="6 dígitos" required>
                <Input
                  className="tabular-nums"
                  maxLength={6}
                  placeholder="010701"
                  value={serviceItem}
                  onChange={(e) => setServiceItem(digitsOnly(e.target.value))}
                  required
                />
              </Field>
              <Field label="Competência" required>
                <Input
                  type="date"
                  className="tabular-nums"
                  value={competenceDate}
                  onChange={(e) => setCompetenceDate(e.target.value)}
                  required
                />
              </Field>
            </div>

            <Field label="Discriminação do Serviço" hint={`${description.length}/2000`} required>
              <Textarea
                rows={4}
                maxLength={2000}
                placeholder="Descreva o serviço prestado com clareza..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
              />
            </Field>

            {error && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-[12px] text-red-700 dark:text-red-400">
                {error}
              </div>
            )}

            <div className="pt-1 flex justify-end">
              <Button type="submit" size="lg" disabled={submitting}>
                <Send className="w-4 h-4" />
                {submitting
                  ? 'Assinando e transmitindo...'
                  : emitter.environment === 'production'
                    ? 'Emitir NFS-e em Produção'
                    : 'Emitir NFS-e (Modo Teste)'}
              </Button>
            </div>
          </Card>
        </form>

        {/* Right: Real-time DPS Fiscal Mirror */}
        <div className="lg:col-span-5 space-y-4 sticky top-6">
          <Card className="p-6 bg-[var(--bg-subtle)]">
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-[var(--border)]">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-[var(--fg-muted)]" />
                <span className="text-[13px] font-semibold text-[var(--fg)]">Espelho da DPS</span>
              </div>
              <span className="text-[11px] font-medium text-[var(--fg-muted)] tabular-nums">
                Série {emitter.dpsSerie} • Nº {emitter.nextDpsNumber}
              </span>
            </div>

            <div className="py-5 border-b border-[var(--border)]">
              <p className="text-[11px] uppercase tracking-wider text-[var(--fg-muted)] font-medium">
                Valor do Serviço
              </p>
              <p className="text-[28px] font-semibold tracking-[-0.03em] text-[var(--fg)] tabular-nums mt-1">
                {formatCurrencyBrl(amountCents)}
              </p>
            </div>

            <dl className="py-4 space-y-3 text-[12px]">
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--fg-muted)]">Prestador</dt>
                <dd className="text-right font-medium text-[var(--fg)] truncate max-w-[220px]">{emitter.name}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--fg-muted)]">Doc. Prestador</dt>
                <dd className="text-right text-[var(--fg-secondary)] tabular-nums">
                  {formatCpfCnpj(emitter.document)}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--fg-muted)]">Município IBGE</dt>
                <dd className="text-right text-[var(--fg-secondary)] tabular-nums">{emitter.cityCode}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--fg-muted)]">Tomador</dt>
                <dd className="text-right font-medium text-[var(--fg)] truncate max-w-[220px]">
                  {takerName.trim() || '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--fg-muted)]">Doc. Tomador</dt>
                <dd className="text-right text-[var(--fg-secondary)] tabular-nums">
                  {takerDocument ? formatCpfCnpj(takerDocument) : '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--fg-muted)]">Tributação Nacional</dt>
                <dd className="text-right text-[var(--fg-secondary)] tabular-nums">
                  {serviceItem ? formatServiceCode(serviceItem) : '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--fg-muted)]">Regime</dt>
                <dd className="text-right text-[var(--fg-secondary)]">{simplesOptionLabel(emitter.simplesOption)}</dd>
              </div>
            </dl>

            <div className="pt-4 border-t border-[var(--border)] space-y-2">
              <div className="flex items-start gap-2 text-[11px] text-[var(--fg-muted)]">
                <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{totTribSummary}</span>
              </div>
              {emitter.environment === 'homologation' && (
                <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-800 dark:text-amber-300">
                  <strong>Modo Teste (Homologação):</strong> notas emitidas neste ambiente não têm valor fiscal.
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
