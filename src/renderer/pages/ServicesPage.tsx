import React, { useCallback, useEffect, useState } from 'react'
import { Briefcase, Pencil, Plus, Trash2 } from 'lucide-react'
import type { Emitter, ServiceTemplate } from '@shared/types'
import { api } from '@/lib/api'
import {
  digitsOnly,
  formatCentsToInput,
  formatCurrencyBrl,
  formatServiceCode,
  parseCurrencyToCents
} from '@/lib/format'
import { Button, Card, EmptyState, Field, Input, Modal, Textarea } from '@/components/ui/primitives'

interface ServicesPageProps {
  emitter: Emitter
}

export function ServicesPage({ emitter }: ServicesPageProps): React.ReactElement {
  const [templates, setTemplates] = useState<ServiceTemplate[]>([])
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<ServiceTemplate | null>(null)
  const [pendingDelete, setPendingDelete] = useState<ServiceTemplate | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [title, setTitle] = useState('')
  const [serviceItem, setServiceItem] = useState(emitter.serviceItem)
  const [municipalTaxCode, setMunicipalTaxCode] = useState('')
  const [description, setDescription] = useState('')
  const [defaultAmountCents, setDefaultAmountCents] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    try {
      const list = await api.listServiceTemplates(emitter.id)
      setTemplates(list)
      setLoadError(null)
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? `Não foi possível carregar os modelos: ${err.message}`
          : 'Não foi possível carregar os modelos de serviço. Verifique se o cofre está desbloqueado.'
      )
    }
  }, [emitter.id])

  useEffect(() => {
    load()
  }, [load])

  function openNew(): void {
    setEditing(null)
    setTitle('')
    setServiceItem(emitter.serviceItem)
    setMunicipalTaxCode(emitter.municipalTaxCode ?? '')
    setDescription('')
    setDefaultAmountCents(0)
    setError(null)
    setModalOpen(true)
  }

  function openEdit(tpl: ServiceTemplate): void {
    setEditing(tpl)
    setTitle(tpl.title)
    setServiceItem(tpl.serviceItem)
    setMunicipalTaxCode(tpl.municipalTaxCode ?? '')
    setDescription(tpl.description)
    setDefaultAmountCents(tpl.defaultAmountCents ?? 0)
    setError(null)
    setModalOpen(true)
  }

  async function handleSave(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const res = await api.saveServiceTemplate({
        id: editing?.id,
        emitterId: emitter.id,
        title: title.trim(),
        serviceItem: digitsOnly(serviceItem),
        municipalTaxCode: municipalTaxCode.trim() || null,
        description: description.trim(),
        defaultAmountCents: defaultAmountCents > 0 ? defaultAmountCents : null
      })
      if (!res.ok) {
        setError(res.error ?? 'Erro ao salvar modelo.')
        return
      }
      setModalOpen(false)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar o modelo. Tente novamente.')
    } finally {
      setSaving(false)
    }
  }

  async function handleConfirmDelete(): Promise<void> {
    if (!pendingDelete) return
    setDeleteError(null)
    setDeleting(true)
    try {
      const res = await api.deleteServiceTemplate(pendingDelete.id)
      if (!res.ok) {
        setDeleteError(res.error ?? 'Erro ao excluir modelo de serviço.')
        return
      }
      setPendingDelete(null)
      await load()
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Não foi possível excluir o modelo. Tente novamente.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="max-w-[980px] mx-auto px-8 py-7">
      <div className="flex items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-[22px] font-semibold text-[var(--fg)]">Modelos de Serviço</h1>
          <p className="text-[13px] text-[var(--fg-muted)] mt-0.5">
            Salve descrições, códigos tributários e valores recorrentes para emitir em segundos.
          </p>
        </div>
        <Button onClick={openNew}>
          <Plus className="w-4 h-4" />
          Novo modelo
        </Button>
      </div>

      {loadError && templates.length > 0 && (
        <div className="mb-4 p-3 rounded-lg border text-[12px] bg-red-500/10 border-red-500/20 text-red-700 dark:text-red-400">
          {loadError}
        </div>
      )}

      {templates.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Briefcase className="w-5 h-5" />}
            title={loadError ? 'Não foi possível carregar os modelos' : 'Nenhum modelo de serviço'}
            description={
              loadError
                ? 'Verifique se o cofre está desbloqueado e tente novamente.'
                : 'Crie modelos para os serviços que você presta com frequência.'
            }
            action={
              loadError ? undefined : (
                <Button size="sm" onClick={openNew}>
                  <Plus className="w-3.5 h-3.5" />
                  Criar primeiro modelo
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {templates.map((tpl) => (
            <Card key={tpl.id} className="p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-[14px] font-semibold text-[var(--fg)]">{tpl.title}</h3>
                    <p className="text-[11px] text-[var(--fg-muted)] tabular-nums mt-0.5">
                      cTribNac {formatServiceCode(tpl.serviceItem)}
                      {tpl.municipalTaxCode ? ` • Municipal ${tpl.municipalTaxCode}` : ''}
                    </p>
                  </div>
                  {tpl.defaultAmountCents ? (
                    <span className="text-[13px] font-semibold text-[var(--fg)] tabular-nums">
                      {formatCurrencyBrl(tpl.defaultAmountCents)}
                    </span>
                  ) : null}
                </div>
                <p className="text-[12px] text-[var(--fg-secondary)] line-clamp-3 whitespace-pre-wrap">
                  {tpl.description}
                </p>
              </div>

              <div className="flex items-center justify-end gap-1 pt-3 border-t border-[var(--border)]">
                <Button variant="ghost" size="sm" onClick={() => openEdit(tpl)}>
                  <Pencil className="w-3.5 h-3.5" />
                  Editar
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-red-600 hover:text-red-700 hover:bg-red-500/10"
                  onClick={() => {
                    setDeleteError(null)
                    setPendingDelete(tpl)
                  }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Excluir
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar modelo de serviço' : 'Novo modelo de serviço'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Field label="Título do Modelo" required>
            <Input
              placeholder="Ex: Consultoria de Software Mensal"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Código Nacional (cTribNac)" hint="6 dígitos" required>
              <Input
                className="tabular-nums"
                maxLength={6}
                value={serviceItem}
                onChange={(e) => setServiceItem(digitsOnly(e.target.value))}
                required
              />
            </Field>
            <Field label="Valor sugerido (R$)" hint="Opcional">
              <Input
                className="tabular-nums"
                placeholder="0,00"
                value={formatCentsToInput(defaultAmountCents)}
                onChange={(e) => setDefaultAmountCents(parseCurrencyToCents(e.target.value))}
              />
            </Field>
          </div>
          <Field label="Discriminação padrão" required>
            <Textarea
              rows={4}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
            />
          </Field>
          {error && <p className="text-[12px] text-red-600 dark:text-red-400">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Salvando...' : 'Salvar modelo'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(pendingDelete)}
        onClose={() => {
          if (deleting) return
          setPendingDelete(null)
          setDeleteError(null)
        }}
        title="Excluir modelo de serviço?"
      >
        <div className="space-y-4">
          <p className="text-[13px] text-[var(--fg-secondary)] leading-relaxed">
            Tem certeza que deseja excluir o modelo <strong className="text-[var(--fg)]">{pendingDelete?.title}</strong>
            ? Ele deixará de aparecer no atalho de emissão. Esta ação não pode ser desfeita.
          </p>

          {deleteError && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-[12px] text-red-700 dark:text-red-400">
              {deleteError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              disabled={deleting}
              onClick={() => {
                setPendingDelete(null)
                setDeleteError(null)
              }}
            >
              Cancelar
            </Button>
            <Button type="button" variant="danger" disabled={deleting} onClick={handleConfirmDelete}>
              {deleting ? 'Excluindo...' : 'Excluir'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
