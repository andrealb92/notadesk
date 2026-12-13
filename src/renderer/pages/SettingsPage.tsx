import React, { useEffect, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  FileKey2,
  Lock,
  Moon,
  RefreshCw,
  Shield,
  Sun,
  Trash2,
  Upload,
  Wifi
} from 'lucide-react'
import type {
  AppTheme,
  ConnectionTestResult,
  Emitter,
  SimplesOption,
  SimplesRegime,
  UpdateCheckResult,
  VaultStatus
} from '@shared/types'
import { APP_VERSION } from '@shared/version'
import { api } from '@/lib/api'
import { daysUntil, digitsOnly, formatCpfCnpj, formatDateShort } from '@/lib/format'
import { Button, Card, Field, Input, Modal, Select } from '@/components/ui/primitives'

interface SettingsPageProps {
  emitter: Emitter
  vaultStatus: VaultStatus
  onEmitterUpdated: (emitter: Emitter) => void
  onEmitterDeleted: () => void
  onVaultStatusChanged: (status: VaultStatus) => void
}

export function SettingsPage({
  emitter,
  vaultStatus,
  onEmitterUpdated,
  onEmitterDeleted,
  onVaultStatusChanged
}: SettingsPageProps): React.ReactElement {
  // Emitter form
  const [name, setName] = useState(emitter.name)
  const [cityCode, setCityCode] = useState(emitter.cityCode)
  const [municipalRegistration, setMunicipalRegistration] = useState(emitter.municipalRegistration ?? '')
  const [serviceItem, setServiceItem] = useState(emitter.serviceItem)
  const [municipalTaxCode, setMunicipalTaxCode] = useState(emitter.municipalTaxCode ?? '')
  const [simplesOption, setSimplesOption] = useState<SimplesOption>(emitter.simplesOption)
  const [simplesRegime, setSimplesRegime] = useState<SimplesRegime>(emitter.simplesRegime ?? '1')
  const [issRate, setIssRate] = useState(emitter.issRate != null ? String(emitter.issRate) : '')
  const [dpsSerie, setDpsSerie] = useState(emitter.dpsSerie)
  const [nextDpsNumber, setNextDpsNumber] = useState(String(emitter.nextDpsNumber))
  const [savingFiscal, setSavingFiscal] = useState(false)
  const [fiscalMsg, setFiscalMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  // Production confirmation modal
  const [prodModalOpen, setProdModalOpen] = useState(false)
  const [envError, setEnvError] = useState<string | null>(null)

  // Connection test
  const [testingConn, setTestingConn] = useState(false)
  const [connResult, setConnResult] = useState<ConnectionTestResult | null>(null)

  // Replace certificate
  const [certPassword, setCertPassword] = useState('')
  const [replacingCert, setReplacingCert] = useState(false)
  const [certMsg, setCertMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  // Vault passphrase
  const [passModalMode, setPassModalMode] = useState<'enable' | 'disable' | null>(null)
  const [passInput, setPassInput] = useState('')
  const [passConfirm, setPassConfirm] = useState('')
  const [autoLockMinutes, setAutoLockMinutes] = useState(String(vaultStatus.autoLockMinutes))
  const [autoLockError, setAutoLockError] = useState<string | null>(null)
  const [vaultError, setVaultError] = useState<string | null>(null)
  const [vaultBusy, setVaultBusy] = useState(false)

  // Backup / delete
  const [backupMsg, setBackupMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deletingEmitter, setDeletingEmitter] = useState(false)

  // Update check (manual, sem telemetria)
  const [updateStatus, setUpdateStatus] = useState<'idle' | 'checking' | 'done' | 'error'>('idle')
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null)
  const [updateError, setUpdateError] = useState<string | null>(null)

  useEffect(() => {
    setAutoLockMinutes(String(vaultStatus.autoLockMinutes))
  }, [vaultStatus.autoLockMinutes])

  useEffect(() => {
    setName(emitter.name)
    setCityCode(emitter.cityCode)
    setMunicipalRegistration(emitter.municipalRegistration ?? '')
    setServiceItem(emitter.serviceItem)
    setMunicipalTaxCode(emitter.municipalTaxCode ?? '')
    setSimplesOption(emitter.simplesOption)
    setSimplesRegime(emitter.simplesRegime ?? '1')
    setIssRate(emitter.issRate != null ? String(emitter.issRate) : '')
    setDpsSerie(emitter.dpsSerie)
    setNextDpsNumber(String(emitter.nextDpsNumber))
    setConnResult(null)
    setEnvError(null)
    setFiscalMsg(null)
    setCertMsg(null)
  }, [emitter])

  async function handleSaveFiscal(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    setFiscalMsg(null)
    setSavingFiscal(true)
    try {
      const parsedRate = issRate.trim() ? parseFloat(issRate.replace(',', '.')) : null
      const res = await api.updateEmitter({
        id: emitter.id,
        name: name.trim(),
        cityCode: digitsOnly(cityCode),
        municipalRegistration: municipalRegistration.trim() || null,
        serviceItem: digitsOnly(serviceItem),
        municipalTaxCode: municipalTaxCode.trim() || null,
        simplesOption,
        simplesRegime: simplesOption === '3' ? simplesRegime : null,
        issRate: parsedRate !== null && !Number.isNaN(parsedRate) ? parsedRate : null,
        dpsSerie: digitsOnly(dpsSerie) || '2',
        nextDpsNumber: Math.max(1, parseInt(nextDpsNumber, 10) || 1)
      })
      if (!res.ok || !res.data) {
        setFiscalMsg({ type: 'err', text: res.error ?? 'Erro ao salvar dados fiscais.' })
        return
      }
      onEmitterUpdated(res.data)
      setFiscalMsg({ type: 'ok', text: 'Dados fiscais atualizados.' })
    } finally {
      setSavingFiscal(false)
    }
  }

  async function handleSetEnvironment(env: 'homologation' | 'production'): Promise<void> {
    setEnvError(null)
    try {
      const res = await api.updateEmitter({ id: emitter.id, environment: env })
      if (!res.ok || !res.data) {
        setEnvError(res.error ?? 'Não foi possível alterar o ambiente SEFIN.')
        setProdModalOpen(false)
        return
      }
      onEmitterUpdated(res.data)
      setProdModalOpen(false)
      setConnResult(null)
    } catch (err) {
      setEnvError(err instanceof Error ? err.message : 'Erro inesperado ao alterar o ambiente SEFIN.')
      setProdModalOpen(false)
    }
  }

  async function handleTestConnection(): Promise<void> {
    setTestingConn(true)
    setConnResult(null)
    try {
      const result = await api.testSefinConnection(emitter.id)
      setConnResult(result)
    } catch (err) {
      setConnResult({
        ok: false,
        environment: emitter.environment,
        latencyMs: 0,
        message: err instanceof Error ? err.message : 'Falha inesperada ao testar conexão.'
      })
    } finally {
      setTestingConn(false)
    }
  }

  async function handleReplaceCertificate(): Promise<void> {
    setCertMsg(null)
    setReplacingCert(true)
    try {
      const picked = await api.pickAndInspectCertificate(certPassword)
      if (!picked.ok || !picked.data) {
        if (picked.error !== 'Seleção cancelada.') {
          setCertMsg({ type: 'err', text: picked.error ?? 'Falha ao ler o certificado.' })
        }
        return
      }
      const updated = await api.updateEmitterCertificate({
        emitterId: emitter.id,
        pfxBase64: picked.data.pfxBase64,
        pfxPassword: certPassword
      })
      if (!updated.ok || !updated.data) {
        setCertMsg({ type: 'err', text: updated.error ?? 'Falha ao atualizar certificado.' })
        return
      }
      setCertPassword('')
      onEmitterUpdated(updated.data)
      setCertMsg({
        type: 'ok',
        text: `Certificado atualizado (válido até ${formatDateShort(picked.data.info.validUntil)}).`
      })
    } finally {
      setReplacingCert(false)
    }
  }

  async function handleThemeChange(theme: AppTheme): Promise<void> {
    const status = await api.updateAppSettings({ theme })
    onVaultStatusChanged(status)
  }

  async function handleAutoLockChange(mins: string): Promise<void> {
    setAutoLockMinutes(mins)
    setAutoLockError(null)
    const parsed = parseInt(mins, 10)
    if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 240) {
      try {
        const status = await api.updateAppSettings({ autoLockMinutes: parsed })
        onVaultStatusChanged(status)
      } catch (err) {
        setAutoLockError(err instanceof Error ? err.message : 'Não foi possível atualizar o tempo de bloqueio.')
      }
    }
  }

  async function handlePassphraseSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    setVaultError(null)
    setVaultBusy(true)
    try {
      if (passModalMode === 'enable') {
        if (passInput.length < 8) {
          setVaultError('A senha mestra deve ter pelo menos 8 caracteres.')
          return
        }
        if (passInput !== passConfirm) {
          setVaultError('As senhas não conferem.')
          return
        }
        const res = await api.enablePassphrase(passInput, parseInt(autoLockMinutes, 10) || 30)
        if (!res.ok || !res.data) {
          setVaultError(res.error ?? 'Erro ao ativar senha mestra.')
          return
        }
        onVaultStatusChanged(res.data)
      } else if (passModalMode === 'disable') {
        const res = await api.disablePassphrase(passInput)
        if (!res.ok || !res.data) {
          setVaultError(res.error ?? 'Senha mestra incorreta.')
          return
        }
        onVaultStatusChanged(res.data)
      }
      setPassInput('')
      setPassConfirm('')
      setPassModalMode(null)
    } finally {
      setVaultBusy(false)
    }
  }

  async function handleExportBackup(): Promise<void> {
    setBackupMsg(null)
    const res = await api.exportDatabaseBackup()
    if (!res.ok) {
      setBackupMsg({ type: 'err', text: res.error ?? 'Erro ao exportar backup.' })
    } else if (!res.data?.canceled) {
      setBackupMsg({ type: 'ok', text: 'Backup do banco local salvo com sucesso.' })
    }
  }

  async function handleRestoreBackup(): Promise<void> {
    setBackupMsg(null)
    const res = await api.restoreDatabaseBackup()
    if (!res.ok) {
      setBackupMsg({ type: 'err', text: res.error ?? 'Erro ao restaurar backup.' })
    }
  }

  async function handleCheckUpdates(): Promise<void> {
    setUpdateStatus('checking')
    setUpdateError(null)
    setUpdateResult(null)
    try {
      const res = await api.checkForUpdates()
      if (!res.ok || !res.data) {
        setUpdateStatus('error')
        setUpdateError(res.error ?? 'Não foi possível verificar atualizações agora.')
        return
      }
      setUpdateResult(res.data)
      setUpdateStatus('done')
    } catch (err) {
      setUpdateStatus('error')
      setUpdateError(err instanceof Error ? err.message : 'Não foi possível verificar atualizações agora.')
    }
  }

  async function handleOpenReleasePage(url: string): Promise<void> {
    setUpdateError(null)
    try {
      const res = await api.openReleasePage(url)
      if (!res.ok) {
        setUpdateError(res.error ?? 'Não foi possível abrir a página da release.')
      }
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : 'Não foi possível abrir a página da release.')
    }
  }

  async function handleDeleteEmitter(): Promise<void> {
    setDeleteError(null)
    setDeletingEmitter(true)
    try {
      const res = await api.deleteEmitter(emitter.id)
      if (!res.ok) {
        setDeleteError(res.error ?? 'Erro ao remover emissor.')
        return
      }
      setDeleteConfirmOpen(false)
      onEmitterDeleted()
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Erro inesperado ao remover emissor.')
    } finally {
      setDeletingEmitter(false)
    }
  }

  const certDays = daysUntil(emitter.certValidUntil)

  return (
    <div className="max-w-[860px] mx-auto px-8 py-7 space-y-6">
      <div>
        <h1 className="text-[22px] font-semibold text-[var(--fg)]">Configurações</h1>
        <p className="text-[13px] text-[var(--fg-muted)] mt-0.5 tabular-nums">
          {emitter.name} • {formatCpfCnpj(emitter.document)}
        </p>
      </div>

      {/* Environment & mTLS test */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-[14px] font-semibold text-[var(--fg)]">Ambiente SEFIN Nacional</h2>
            <p className="text-[12px] text-[var(--fg-muted)] mt-0.5">
              {emitter.environment === 'production'
                ? 'Produção ativa: notas emitidas possuem valor fiscal oficial.'
                : 'Modo Teste (Produção Restrita): ideal para validar seu certificado e dados sem valor fiscal.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant={emitter.environment === 'homologation' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => handleSetEnvironment('homologation')}
            >
              Modo Teste
            </Button>
            <Button
              variant={emitter.environment === 'production' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => {
                if (emitter.environment !== 'production') setProdModalOpen(true)
              }}
            >
              Produção
            </Button>
          </div>
        </div>

        {envError && (
          <div className="p-3 rounded-lg border text-[12px] flex items-start gap-2 bg-red-500/10 border-red-500/20 text-red-700 dark:text-red-400">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{envError}</span>
          </div>
        )}

        <div className="pt-4 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
          <div className="text-[12px] text-[var(--fg-secondary)]">
            Valide o handshake TLS 1.2 + mTLS diretamente com os servidores da Receita Federal.
          </div>
          <Button variant="secondary" size="sm" disabled={testingConn} onClick={handleTestConnection}>
            <Wifi className="w-3.5 h-3.5" />
            {testingConn ? 'Testando conexão...' : 'Testar conexão mTLS'}
          </Button>
        </div>

        {connResult && (
          <div
            className={`p-3 rounded-lg border text-[12px] flex items-start gap-2 ${
              connResult.ok
                ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                : 'bg-red-500/10 border-red-500/20 text-red-700 dark:text-red-400'
            }`}
          >
            {connResult.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{connResult.message}</span>
          </div>
        )}
      </Card>

      {/* Fiscal Data */}
      <Card className="p-6">
        <h2 className="text-[14px] font-semibold text-[var(--fg)] mb-4">Dados Fiscais do Emissor</h2>
        <form onSubmit={handleSaveFiscal} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Razão Social / Nome" required>
              <Input value={name} onChange={(e) => setName(e.target.value)} required />
            </Field>
            <Field label="Código IBGE do Município" hint="7 dígitos" required>
              <Input
                className="tabular-nums"
                maxLength={7}
                value={cityCode}
                onChange={(e) => setCityCode(digitsOnly(e.target.value))}
                required
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label="Inscrição Municipal" hint="Opcional">
              <Input
                className="tabular-nums"
                value={municipalRegistration}
                onChange={(e) => setMunicipalRegistration(e.target.value)}
              />
            </Field>
            <Field label="cTribNac padrão" hint="6 dígitos" required>
              <Input
                className="tabular-nums"
                maxLength={6}
                value={serviceItem}
                onChange={(e) => setServiceItem(digitsOnly(e.target.value))}
                required
              />
            </Field>
            <Field label="Código Municipal" hint="Opcional">
              <Input
                className="tabular-nums"
                value={municipalTaxCode}
                onChange={(e) => setMunicipalTaxCode(e.target.value)}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label="Simples Nacional" required>
              <Select value={simplesOption} onChange={(e) => setSimplesOption(e.target.value as SimplesOption)}>
                <option value="3">ME / EPP (Simples)</option>
                <option value="2">MEI</option>
                <option value="1">Não Optante</option>
              </Select>
            </Field>

            {simplesOption === '3' && (
              <>
                <Field label="Apuração SN">
                  <Select value={simplesRegime} onChange={(e) => setSimplesRegime(e.target.value as SimplesRegime)}>
                    <option value="1">Federais e ISSQN no SN</option>
                    <option value="2">Federais SN / ISSQN fora</option>
                    <option value="3">Federais e ISSQN fora</option>
                  </Select>
                </Field>
                <Field label="Alíquota aprox. SN (%)" hint="pTotTribSN">
                  <Input
                    className="tabular-nums"
                    placeholder="Ex: 6,00"
                    value={issRate}
                    onChange={(e) => setIssRate(e.target.value)}
                  />
                </Field>
              </>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Série DPS">
              <Input
                className="tabular-nums"
                maxLength={5}
                value={dpsSerie}
                onChange={(e) => setDpsSerie(digitsOnly(e.target.value))}
              />
            </Field>
            <Field label={`Próximo número DPS (${emitter.environment === 'production' ? 'Produção' : 'Modo Teste'})`}>
              <Input
                className="tabular-nums"
                type="number"
                min={1}
                value={nextDpsNumber}
                onChange={(e) => setNextDpsNumber(e.target.value)}
              />
            </Field>
          </div>

          {fiscalMsg && (
            <p
              className={`text-[12px] ${
                fiscalMsg.type === 'ok' ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
              }`}
            >
              {fiscalMsg.text}
            </p>
          )}

          <div className="flex justify-end">
            <Button type="submit" disabled={savingFiscal}>
              {savingFiscal ? 'Salvando...' : 'Salvar alterações'}
            </Button>
          </div>
        </form>
      </Card>

      {/* Certificate A1 */}
      <Card className="p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-[14px] font-semibold text-[var(--fg)]">Certificado Digital A1</h2>
            <p className="text-[12px] text-[var(--fg-muted)] mt-0.5 tabular-nums">
              {emitter.certValidUntil
                ? `Válido até ${formatDateShort(emitter.certValidUntil)} (${certDays ?? 0} dias restantes)`
                : 'Nenhum certificado configurado.'}
            </p>
            {emitter.certSubject && (
              <p className="text-[11px] text-[var(--fg-muted)] mt-1 break-all">{emitter.certSubject}</p>
            )}
          </div>
        </div>

        {!emitter.hasCertificate && (
          <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-[12px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Nenhum certificado digital A1 está carregado para este emissor. Importe seu arquivo <strong>.pfx</strong>{' '}
              ou <strong>.p12</strong> abaixo antes de emitir notas fiscais.
            </span>
          </div>
        )}

        <div className="pt-4 border-t border-[var(--border)] flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[200px]">
            <Field label="Senha do novo arquivo .pfx / .p12">
              <Input
                type="password"
                placeholder="Digite a senha antes de selecionar"
                value={certPassword}
                onChange={(e) => setCertPassword(e.target.value)}
              />
            </Field>
          </div>
          <Button variant="secondary" disabled={replacingCert} onClick={handleReplaceCertificate}>
            <FileKey2 className="w-4 h-4" />
            {replacingCert
              ? 'Validando...'
              : emitter.hasCertificate
                ? 'Substituir certificado'
                : 'Importar certificado'}
          </Button>
        </div>

        {certMsg && (
          <p
            className={`text-[12px] ${
              certMsg.type === 'ok' ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
            }`}
          >
            {certMsg.text}
          </p>
        )}
      </Card>

      {/* Updates */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-[14px] font-semibold text-[var(--fg)]">Atualizações</h2>
            <p className="text-[12px] text-[var(--fg-muted)] mt-0.5 tabular-nums">
              Versão atual: v{APP_VERSION}. A verificação é manual, consulta só a API pública de releases do GitHub e
              não envia dados fiscais nem identificador de usuário.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            disabled={updateStatus === 'checking'}
            onClick={() => void handleCheckUpdates()}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${updateStatus === 'checking' ? 'animate-spin' : ''}`} />
            {updateStatus === 'checking' ? 'Verificando...' : 'Verificar atualizações'}
          </Button>
        </div>

        {updateStatus === 'done' && updateResult && updateResult.available && (
          <div className="p-3 rounded-lg border text-[12px] flex flex-wrap items-center justify-between gap-3 bg-emerald-500/10 border-emerald-500/20 text-emerald-800 dark:text-emerald-300">
            <span>Nova versão v{updateResult.latestVersion} disponível.</span>
            <Button size="sm" onClick={() => void handleOpenReleasePage(updateResult.releaseUrl)}>
              <ExternalLink className="w-3.5 h-3.5" />
              Abrir release
            </Button>
          </div>
        )}

        {updateStatus === 'done' && updateResult && !updateResult.available && (
          <p className="text-[12px] text-emerald-700 dark:text-emerald-400">
            Você está na versão mais recente (v{updateResult.currentVersion}).
          </p>
        )}

        {updateError && <p className="text-[12px] text-red-600 dark:text-red-400">{updateError}</p>}
      </Card>

      {/* Security & Appearance */}
      <Card className="p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Shield className="w-4 h-4 text-[var(--fg-muted)] mt-0.5" />
            <div>
              <h2 className="text-[14px] font-semibold text-[var(--fg)]">Cofre Local & Senha Mestra</h2>
              <p className="text-[12px] text-[var(--fg-muted)] mt-0.5">
                {vaultStatus.mode === 'passphrase'
                  ? 'Protegido por Senha Mestra (scrypt + AES-256-GCM) com bloqueio automático.'
                  : vaultStatus.usingPlainFallback
                    ? 'Sem cofre do sistema operacional: a chave mestra fica sem criptografia no banco local.'
                    : 'Protegido automaticamente pelo cofre nativo do sistema operacional (AES-256-GCM).'}
              </p>
            </div>
          </div>

          {vaultStatus.mode === 'passphrase' ? (
            <Button variant="secondary" size="sm" onClick={() => setPassModalMode('disable')}>
              Remover senha mestra
            </Button>
          ) : (
            <Button variant="secondary" size="sm" onClick={() => setPassModalMode('enable')}>
              <Lock className="w-3.5 h-3.5" />
              Ativar senha mestra
            </Button>
          )}
        </div>

        {vaultStatus.usingPlainFallback && (
          <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-[12px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              O cofre do sistema operacional não está disponível, então a chave mestra está sendo guardada{' '}
              <strong>sem criptografia</strong> no banco local (<code className="text-[11px]">plain:</code>). Qualquer
              cópia ou backup do arquivo <code className="text-[11px]">.db</code> permite extrair o certificado A1.{' '}
              <strong>Ative a Senha Mestra</strong> ou instale/habilite o <code className="text-[11px]">libsecret</code>{' '}
              para evitar isso.
            </span>
          </div>
        )}

        {vaultStatus.mode === 'passphrase' && (
          <div className="pt-4 border-t border-[var(--border)] space-y-2">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-[13px] font-medium text-[var(--fg)]">Bloqueio por inatividade</p>
                <p className="text-[12px] text-[var(--fg-muted)]">Tempo em minutos até trancar o cofre (1 a 240).</p>
              </div>
              <Input
                type="number"
                min={1}
                max={240}
                className="w-24 tabular-nums"
                value={autoLockMinutes}
                onChange={(e) => handleAutoLockChange(e.target.value)}
              />
            </div>
            {autoLockError && <p className="text-[12px] text-red-600 dark:text-red-400">{autoLockError}</p>}
          </div>
        )}

        <div className="pt-4 border-t border-[var(--border)] flex items-center justify-between gap-4">
          <div>
            <p className="text-[13px] font-medium text-[var(--fg)]">Aparência</p>
            <p className="text-[12px] text-[var(--fg-muted)]">Escolha entre o tema claro (padrão) ou escuro.</p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant={vaultStatus.theme === 'light' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => handleThemeChange('light')}
            >
              <Sun className="w-3.5 h-3.5" />
              Claro
            </Button>
            <Button
              variant={vaultStatus.theme === 'dark' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => handleThemeChange('dark')}
            >
              <Moon className="w-3.5 h-3.5" />
              Escuro
            </Button>
          </div>
        </div>
      </Card>

      {/* Backup & Danger Zone */}
      <Card className="p-6 space-y-4">
        <div className="flex items-start gap-3">
          <Database className="w-4 h-4 text-[var(--fg-muted)] mt-0.5" />
          <div className="flex-1">
            <h2 className="text-[14px] font-semibold text-[var(--fg)]">Backup Local (SQLite)</h2>
            <p className="text-[12px] text-[var(--fg-muted)] mt-0.5">
              Exporte ou restaure o arquivo <code className="text-[11px]">notadesk.db</code> com todas as suas notas,
              tomadores, modelos e certificados cifrados.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={handleExportBackup}>
            <Download className="w-3.5 h-3.5" />
            Exportar backup (.db)
          </Button>
          <Button variant="secondary" size="sm" onClick={handleRestoreBackup}>
            <Upload className="w-3.5 h-3.5" />
            Restaurar backup
          </Button>
        </div>

        <p className="text-[11px] text-[var(--fg-muted)] leading-relaxed">
          Backups exportados no modo padrão (cofre do sistema operacional) preservam notas, tomadores e modelos, mas
          exigem reimportar o certificado A1 caso sejam restaurados em outro computador. Para portar o certificado
          cifrado junto ao backup, ative a Senha Mestra antes de exportar.
        </p>

        {backupMsg && (
          <p
            className={`text-[12px] ${
              backupMsg.type === 'ok' ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
            }`}
          >
            {backupMsg.text}
          </p>
        )}

        <div className="pt-4 border-t border-[var(--border)] flex items-center justify-between gap-4">
          <div>
            <p className="text-[13px] font-medium text-red-600 dark:text-red-400">Remover este emissor</p>
            <p className="text-[12px] text-[var(--fg-muted)]">
              Exclui este CNPJ/CPF e todo o histórico local associado a ele.
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="text-red-600 hover:text-red-700 hover:bg-red-500/10"
            onClick={() => {
              setDeleteError(null)
              setDeleteConfirmOpen(true)
            }}
          >
            <Trash2 className="w-3.5 h-3.5" />
            Remover
          </Button>
        </div>
      </Card>

      {/* Production Confirmation Modal */}
      <Modal
        open={prodModalOpen}
        onClose={() => setProdModalOpen(false)}
        title="Ativar ambiente de Produção?"
        subtitle="A partir deste momento, as notas emitidas terão validade fiscal oficial junto à Receita Federal."
      >
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[12px] text-amber-800 dark:text-amber-300 leading-relaxed">
            Certifique-se de que seu Código IBGE, Inscrição Municipal, Regime Tributário e Código Nacional (cTribNac)
            estão corretos antes de emitir em Produção.
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setProdModalOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={() => handleSetEnvironment('production')}>Confirmar e ativar Produção</Button>
          </div>
        </div>
      </Modal>

      {/* Passphrase Modal */}
      <Modal
        open={passModalMode !== null}
        onClose={() => {
          setPassModalMode(null)
          setVaultError(null)
          setPassInput('')
          setPassConfirm('')
        }}
        title={passModalMode === 'enable' ? 'Ativar Senha Mestra' : 'Remover Senha Mestra'}
        subtitle={
          passModalMode === 'enable'
            ? 'A senha mestra será solicitada ao abrir o NotaDesk e após o tempo de inatividade.'
            : 'Digite sua senha mestra atual para voltar ao desbloqueio automático pelo sistema.'
        }
      >
        <form onSubmit={handlePassphraseSubmit} className="space-y-4">
          <Field
            label={passModalMode === 'enable' ? 'Nova senha mestra' : 'Senha mestra atual'}
            hint={passModalMode === 'enable' ? 'Mínimo 8 caracteres' : undefined}
            required
          >
            <Input
              type="password"
              autoFocus
              value={passInput}
              onChange={(e) => setPassInput(e.target.value)}
              required
            />
          </Field>
          {passModalMode === 'enable' && (
            <Field label="Confirmar senha mestra" required>
              <Input type="password" value={passConfirm} onChange={(e) => setPassConfirm(e.target.value)} required />
            </Field>
          )}
          {vaultError && <p className="text-[12px] text-red-600 dark:text-red-400">{vaultError}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setPassModalMode(null)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={vaultBusy}>
              {vaultBusy ? 'Aplicando...' : 'Confirmar'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Emitter Modal */}
      <Modal
        open={deleteConfirmOpen}
        onClose={() => {
          setDeleteConfirmOpen(false)
          setDeleteError(null)
        }}
        title="Remover emissor?"
        subtitle={`Tem certeza que deseja remover "${emitter.name}" do NotaDesk?`}
      >
        <div className="space-y-4">
          <p className="text-[12px] text-[var(--fg-secondary)]">
            Todas as notas, tomadores e modelos de serviço salvos localmente para este emissor serão apagados. Faça um
            backup antes se desejar manter o histórico.
          </p>
          {deleteError && <p className="text-[12px] text-red-600 dark:text-red-400">{deleteError}</p>}
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              disabled={deletingEmitter}
              onClick={() => {
                setDeleteConfirmOpen(false)
                setDeleteError(null)
              }}
            >
              Cancelar
            </Button>
            <Button variant="danger" disabled={deletingEmitter} onClick={handleDeleteEmitter}>
              {deletingEmitter ? 'Removendo...' : 'Remover permanentemente'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
