import React, { useCallback, useEffect, useState } from 'react'
import { Pencil, Plus, Search, Trash2, Users } from 'lucide-react'
import type { Emitter, Taker } from '@shared/types'
import { api } from '@/lib/api'
import { digitsOnly, formatCpfCnpj, maskCpfCnpjInput } from '@/lib/format'
import { Button, Card, EmptyState, Field, Input, Modal } from '@/components/ui/primitives'

interface TakersPageProps {
  emitter: Emitter
}

export function TakersPage({ emitter }: TakersPageProps): React.ReactElement {
  const [takers, setTakers] = useState<Taker[]>([])
  const [search, setSearch] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Taker | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Taker | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [name, setName] = useState('')
  const [document, setDocument] = useState('')
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    try {
      const list = await api.listTakers(emitter.id)
      setTakers(list)
      setLoadError(null)
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? `Não foi possível carregar os tomadores: ${err.message}`
          : 'Não foi possível carregar os tomadores. Verifique se o cofre está desbloqueado.'
      )
    }
  }, [emitter.id])

  useEffect(() => {
    load()
  }, [load])

  function openNew(): void {
    setEditing(null)
    setName('')
    setDocument('')
    setEmail('')
    setError(null)
    setModalOpen(true)
  }

  function openEdit(t: Taker): void {
    setEditing(t)
    setName(t.name)
    setDocument(formatCpfCnpj(t.document))
    setEmail(t.email ?? '')
    setError(null)
    setModalOpen(true)
  }

  async function handleSave(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const res = await api.saveTaker({
        id: editing?.id,
        emitterId: emitter.id,
        name: name.trim(),
        document: digitsOnly(document),
        email: email.trim() || null
      })
      if (!res.ok) {
        setError(res.error ?? 'Erro ao salvar tomador.')
        return
      }
      setModalOpen(false)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar o tomador. Tente novamente.')
    } finally {
      setSaving(false)
    }
  }

  async function handleConfirmDelete(): Promise<void> {
    if (!pendingDelete) return
    setDeleteError(null)
    setDeleting(true)
    try {
      const res = await api.deleteTaker(pendingDelete.id)
      if (!res.ok) {
        setDeleteError(res.error ?? 'Erro ao excluir tomador.')
        return
      }
      setPendingDelete(null)
      await load()
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Não foi possível excluir o tomador. Tente novamente.')
    } finally {
      setDeleting(false)
    }
  }

  const filtered = takers.filter((t) => {
    const q = search.trim().toLowerCase()
    if (!q) return true
    return (
      t.name.toLowerCase().includes(q) ||
      t.document.includes(digitsOnly(q)) ||
      (t.email ?? '').toLowerCase().includes(q)
    )
  })

  return (
    <div className="max-w-[980px] mx-auto px-8 py-7">
      <div className="flex items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-[22px] font-semibold text-[var(--fg)]">Tomadores</h1>
          <p className="text-[13px] text-[var(--fg-muted)] mt-0.5">
            Clientes salvos para preenchimento automático na emissão.
          </p>
        </div>
        <Button onClick={openNew}>
          <Plus className="w-4 h-4" />
          Novo tomador
        </Button>
      </div>

      {loadError && takers.length > 0 && (
        <div className="mb-4 p-3 rounded-lg border text-[12px] bg-red-500/10 border-red-500/20 text-red-700 dark:text-red-400">
          {loadError}
        </div>
      )}

      {takers.length > 0 && (
        <div className="relative max-w-xs mb-4">
          <Search className="w-3.5 h-3.5 text-[var(--fg-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            placeholder="Filtrar tomadores..."
            className="pl-8"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      )}

      <Card className="overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState
            icon={<Users className="w-5 h-5" />}
            title={loadError ? 'Não foi possível carregar os tomadores' : 'Nenhum tomador cadastrado'}
            description={
              loadError
                ? 'Verifique se o cofre está desbloqueado e tente novamente.'
                : 'Cadastre seus clientes recorrentes aqui ou salve automaticamente ao emitir uma nota.'
            }
            action={
              loadError ? undefined : (
                <Button size="sm" onClick={openNew}>
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar tomador
                </Button>
              )
            }
          />
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-[11px] font-medium text-[var(--fg-muted)] uppercase tracking-wider">
                <th className="py-3 px-4">Nome / Razão Social</th>
                <th className="py-3 px-4">CPF / CNPJ</th>
                <th className="py-3 px-4">E-mail</th>
                <th className="py-3 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filtered.map((t) => (
                <tr key={t.id} className="hover:bg-[var(--bg-subtle)] transition-colors">
                  <td className="py-3 px-4 text-[13px] font-medium text-[var(--fg)]">{t.name}</td>
                  <td className="py-3 px-4 text-[12px] text-[var(--fg-secondary)] tabular-nums">
                    {formatCpfCnpj(t.document)}
                  </td>
                  <td className="py-3 px-4 text-[12px] text-[var(--fg-muted)]">{t.email || '—'}</td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-1">
                      <Button variant="ghost" size="sm" onClick={() => openEdit(t)}>
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-red-600 hover:text-red-700 hover:bg-red-500/10"
                        onClick={() => {
                          setDeleteError(null)
                          setPendingDelete(t)
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Editar tomador' : 'Novo tomador'}>
        <form onSubmit={handleSave} className="space-y-4">
          <Field label="Nome / Razão Social" required>
            <Input value={name} onChange={(e) => setName(e.target.value)} required />
          </Field>
          <Field label="CPF ou CNPJ" required>
            <Input
              className="tabular-nums"
              value={document}
              onChange={(e) => setDocument(maskCpfCnpjInput(e.target.value))}
              required
            />
          </Field>
          <Field label="E-mail" hint="Opcional">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          {error && <p className="text-[12px] text-red-600 dark:text-red-400">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Salvando...' : 'Salvar'}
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
        title="Excluir tomador?"
      >
        <div className="space-y-4">
          <p className="text-[13px] text-[var(--fg-secondary)] leading-relaxed">
            Tem certeza que deseja excluir <strong className="text-[var(--fg)]">{pendingDelete?.name}</strong>? O
            tomador sairá do cadastro usado na emissão de notas. Esta ação não pode ser desfeita.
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
