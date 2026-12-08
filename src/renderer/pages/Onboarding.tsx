import React, { useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  FileKey2,
  FileUp,
  FlaskConical,
  GlobeLock,
  HardDrive,
  ShieldCheck,
  Sparkles,
  Upload
} from 'lucide-react'
import type { CertificateInfo, Emitter, ImportedEmitterSample, SimplesOption, SimplesRegime } from '@shared/types'
import { api } from '@/lib/api'
import { digitsOnly, formatCpfCnpj, formatDateShort, maskCpfCnpjInput } from '@/lib/format'
import { Button, Field, Input, Select, cn } from '@/components/ui/primitives'

interface OnboardingProps {
  onCreated: (emitter: Emitter) => void
  onCancel?: () => void
  isFirstRun?: boolean
  platform?: string
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024 // 10 MB

type OnboardingStep = 'welcome' | 'security' | 'upload' | 'password' | 'sample' | 'identity' | 'tax'

export function Onboarding({
  onCreated,
  onCancel,
  isFirstRun = true,
  platform = 'darwin'
}: OnboardingProps): React.ReactElement {
  const isMac = platform === 'darwin'
  const steps: OnboardingStep[] = useMemo(
    () =>
      isFirstRun
        ? ['welcome', 'security', 'upload', 'password', 'sample', 'identity', 'tax']
        : ['upload', 'password', 'sample', 'identity', 'tax'],
    [isFirstRun]
  )

  const [stepIndex, setStepIndex] = useState(0)
  const currentStep = steps[stepIndex]

  // Certificate file & password
  const [pfxBase64, setPfxBase64] = useState<string | null>(null)
  const [fileName, setFileName] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [pickingFile, setPickingFile] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)

  const [pfxPassword, setPfxPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [validatingPassword, setValidatingPassword] = useState(false)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [certInfo, setCertInfo] = useState<CertificateInfo | null>(null)

  // Sample note auto-fill
  const [sampleNote, setSampleNote] = useState<ImportedEmitterSample | null>(null)
  const [sampleDragging, setSampleDragging] = useState(false)
  const [parsingSample, setParsingSample] = useState(false)
  const [sampleError, setSampleError] = useState<string | null>(null)

  // Identity & city
  const [name, setName] = useState('')
  const [document, setDocument] = useState('')
  const [cityCode, setCityCode] = useState('')
  const [municipalRegistration, setMunicipalRegistration] = useState('')
  const [identityError, setIdentityError] = useState<string | null>(null)

  // Tax regime & service
  const [simplesOption, setSimplesOption] = useState<SimplesOption>('3')
  const [simplesRegime, setSimplesRegime] = useState<SimplesRegime>('1')
  const [issRate, setIssRate] = useState('')
  const [serviceItem, setServiceItem] = useState('')
  const [municipalTaxCode, setMunicipalTaxCode] = useState('')
  const [showAdvancedDps, setShowAdvancedDps] = useState(false)
  const [dpsSerie, setDpsSerie] = useState('2')
  const [nextDpsNumber, setNextDpsNumber] = useState('1')

  const [submitError, setSubmitError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const progressPct = ((stepIndex + 1) / steps.length) * 100

  function goNext(): void {
    setStepIndex((i) => Math.min(steps.length - 1, i + 1))
  }

  function goBack(): void {
    setStepIndex((i) => Math.max(0, i - 1))
  }

  async function handlePickFile(): Promise<void> {
    setUploadError(null)
    setPickingFile(true)
    try {
      const res = await api.pickCertificateFile()
      if (!res.ok || !res.data) {
        if (res.error !== 'Seleção cancelada.') {
          setUploadError(res.error ?? 'Não foi possível ler o arquivo selecionado.')
        }
        return
      }
      setPfxBase64(res.data.pfxBase64)
      setFileName(res.data.fileName)
      setCertInfo(null)
      setPasswordError(null)
      goNext()
    } finally {
      setPickingFile(false)
    }
  }

  function handleFileDrop(e: React.DragEvent<HTMLDivElement>): void {
    e.preventDefault()
    setIsDragging(false)
    setUploadError(null)

    const file = e.dataTransfer.files?.[0]
    if (!file) return

    const lower = file.name.toLowerCase()
    if (!lower.endsWith('.pfx') && !lower.endsWith('.p12')) {
      setUploadError('Envie um arquivo de certificado digital A1 com extensão .pfx ou .p12.')
      return
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError('Arquivo muito grande. Certificados A1 normalmente têm menos de 1 MB.')
      return
    }

    const reader = new FileReader()
    reader.onload = () => {
      const result = reader.result as string
      const base64 = result.includes(',') ? result.split(',')[1] : result
      if (!base64) {
        setUploadError('Não foi possível ler o conteúdo do arquivo.')
        return
      }
      setPfxBase64(base64)
      setFileName(file.name)
      setCertInfo(null)
      setPasswordError(null)
      goNext()
    }
    reader.onerror = () => {
      setUploadError('Erro ao ler o arquivo arrastado.')
    }
    reader.readAsDataURL(file)
  }

  async function handleValidatePassword(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    if (!pfxBase64) return
    setPasswordError(null)
    setValidatingPassword(true)
    try {
      const res = await api.inspectCertificateBase64(pfxBase64, pfxPassword)
      if (!res.ok || !res.data) {
        setPasswordError(res.error ?? 'Senha incorreta ou certificado inválido.')
        return
      }
      if (res.data.isExpired) {
        setPasswordError(`Este certificado expirou em ${formatDateShort(res.data.validUntil)}.`)
        return
      }
      setCertInfo(res.data)
      if (!name.trim()) setName(res.data.commonName)
      if (!document.trim() && res.data.document) {
        setDocument(formatCpfCnpj(res.data.document))
      }
      goNext()
    } finally {
      setValidatingPassword(false)
    }
  }

  function applySampleData(sample: ImportedEmitterSample): void {
    setSampleNote(sample)
    if (sample.cityCode) setCityCode(sample.cityCode)
    if (sample.municipalRegistration) setMunicipalRegistration(sample.municipalRegistration)
    if (sample.simplesOption) setSimplesOption(sample.simplesOption)
    if (sample.simplesRegime) setSimplesRegime(sample.simplesRegime)
    if (sample.serviceItem) setServiceItem(sample.serviceItem)
    if (sample.municipalTaxCode) setMunicipalTaxCode(sample.municipalTaxCode)
    if (sample.issRate != null) setIssRate(String(sample.issRate).replace('.', ','))
    if (!name.trim() && sample.name) setName(sample.name)
    if (!document.trim() && sample.document) setDocument(formatCpfCnpj(sample.document))
  }

  async function handlePickSampleNote(): Promise<void> {
    setSampleError(null)
    setParsingSample(true)
    try {
      const res = await api.pickAndParseSampleNote()
      if (!res.ok || !res.data) {
        if (res.error !== 'Seleção cancelada.') {
          setSampleError(res.error ?? 'Não foi possível ler os dados dessa nota.')
        }
        return
      }
      if (res.data.fieldsFound === 0) {
        setSampleError('Não encontramos dados fiscais reconhecíveis neste arquivo. Tente outro PDF/XML ou preencha manualmente.')
        return
      }
      applySampleData(res.data)
      goNext()
    } finally {
      setParsingSample(false)
    }
  }

  function handleSampleDrop(e: React.DragEvent<HTMLDivElement>): void {
    e.preventDefault()
    setSampleDragging(false)
    setSampleError(null)

    const file = e.dataTransfer.files?.[0]
    if (!file) return

    const lower = file.name.toLowerCase()
    if (!lower.endsWith('.pdf') && !lower.endsWith('.xml')) {
      setSampleError('Envie o PDF (DANFSe) ou o arquivo XML de uma NFS-e recente.')
      return
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setSampleError('Arquivo muito grande (limite de 10 MB).')
      return
    }

    setParsingSample(true)
    const reader = new FileReader()
    reader.onload = async () => {
      try {
        const result = reader.result as string
        const base64 = result.includes(',') ? result.split(',')[1] : result
        if (!base64) {
          setSampleError('Não foi possível ler o conteúdo do arquivo.')
          return
        }
        const res = await api.parseSampleNoteBase64(base64, file.name)
        if (!res.ok || !res.data) {
          setSampleError(res.error ?? 'Não foi possível ler os dados dessa nota.')
          return
        }
        if (res.data.fieldsFound === 0) {
          setSampleError('Não encontramos dados fiscais reconhecíveis neste arquivo. Tente outro PDF/XML ou preencha manualmente.')
          return
        }
        applySampleData(res.data)
        goNext()
      } finally {
        setParsingSample(false)
      }
    }
    reader.onerror = () => {
      setParsingSample(false)
      setSampleError('Erro ao ler o arquivo arrastado.')
    }
    reader.readAsDataURL(file)
  }

  function handleContinueIdentity(e: React.FormEvent): void {
    e.preventDefault()
    setIdentityError(null)

    const cleanDoc = digitsOnly(document)
    const cleanCity = digitsOnly(cityCode)

    if (name.trim().length < 2) {
      setIdentityError('Informe a razão social ou nome completo do emissor.')
      return
    }
    if (cleanDoc.length !== 11 && cleanDoc.length !== 14) {
      setIdentityError('Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.')
      return
    }
    if (cleanCity.length !== 7) {
      setIdentityError('O código IBGE do município deve conter exatamente 7 dígitos (ex: 3550308 para São Paulo).')
      return
    }
    goNext()
  }

  async function handleFinish(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    if (!pfxBase64) return
    setSubmitError(null)

    const cleanService = digitsOnly(serviceItem)
    if (cleanService.length !== 6) {
      setSubmitError('O código de tributação nacional (cTribNac) deve conter 6 dígitos (ex: 010701).')
      return
    }

    setSaving(true)
    try {
      const parsedRate = issRate.trim() ? parseFloat(issRate.replace(',', '.')) : null
      const res = await api.createEmitter({
        name: name.trim(),
        document: digitsOnly(document),
        cityCode: digitsOnly(cityCode),
        municipalRegistration: municipalRegistration.trim() || null,
        serviceItem: cleanService,
        municipalTaxCode: municipalTaxCode.trim() || null,
        issRate: parsedRate !== null && !Number.isNaN(parsedRate) ? parsedRate : null,
        simplesOption,
        simplesRegime: simplesOption === '3' ? simplesRegime : null,
        dpsSerie: digitsOnly(dpsSerie) || '2',
        nextDpsNumber: Math.max(1, parseInt(nextDpsNumber, 10) || 1),
        pfxBase64,
        pfxPassword
      })

      if (!res.ok || !res.data) {
        setSubmitError(res.error ?? 'Falha ao salvar o emissor.')
        return
      }
      onCreated(res.data)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="h-full w-full flex flex-col bg-[var(--bg)] text-[var(--fg)] overflow-hidden">
      {/* Subtle top progress bar */}
      <div className="h-[2px] w-full bg-[var(--bg-muted)] shrink-0">
        <div
          className="h-full bg-[var(--primary)] transition-all duration-300 ease-out"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Minimal draggable titlebar */}
      <header className="app-drag h-12 shrink-0 px-6 flex items-center justify-between">
        <div className={cn('flex items-center gap-2', isMac && 'ml-16')}>
          <div className="w-5 h-5 rounded-md bg-[var(--primary)] text-[var(--primary-fg)] flex items-center justify-center text-[11px] font-semibold">
            N
          </div>
          <span className="text-[13px] font-semibold tracking-[-0.02em]">NotaDesk</span>
        </div>

        <div className="app-no-drag flex items-center gap-3">
          <span className="text-[11px] font-medium text-[var(--fg-muted)] tabular-nums">
            Passo {stepIndex + 1} de {steps.length}
          </span>
          {onCancel && !isFirstRun && (
            <Button variant="ghost" size="sm" onClick={onCancel}>
              Cancelar
            </Button>
          )}
        </div>
      </header>

      {/* Centered single-focus step body */}
      <main className="flex-1 overflow-y-auto flex items-center justify-center px-6 py-8">
        <div className="w-full max-w-[480px]">
          {/* STEP 1: WELCOME */}
          {currentStep === 'welcome' && (
            <div className="space-y-8">
              <div className="space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-[var(--primary)] text-[var(--primary-fg)] flex items-center justify-center text-[20px] font-semibold tracking-tight">
                  N
                </div>
                <div className="space-y-2.5">
                  <h1 className="text-[28px] font-semibold leading-[1.15] tracking-[-0.03em] text-[var(--fg)]">
                    Bem-vindo ao NotaDesk
                  </h1>
                  <p className="text-[15px] text-[var(--fg-muted)] leading-relaxed">
                    Emita e centralize suas notas fiscais de forma local e segura.
                    <br />
                    <strong className="font-semibold text-[var(--fg)]">100% de graça!</strong>
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <span className="text-[12px] text-[var(--fg-muted)]">Leva menos de 2 minutos</span>
                <Button size="lg" onClick={goNext}>
                  Começar
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          )}

          {/* STEP 2: HOW IT WORKS & SECURITY */}
          {currentStep === 'security' && (
            <div className="space-y-8">
              <div className="space-y-2">
                <p className="text-[12px] font-medium text-[var(--fg-muted)]">Privacidade por padrão</p>
                <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.03em] text-[var(--fg)]">
                  Como o NotaDesk protege seus dados
                </h1>
                <p className="text-[14px] text-[var(--fg-muted)] leading-relaxed">
                  Projetado para ser 100% local. Nenhum dado fiscal ou certificado passa por servidores de terceiros.
                </p>
              </div>

              <div className="space-y-3">
                <div className="flex items-start gap-3.5 p-4 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)]">
                  <div className="w-8 h-8 rounded-lg bg-[var(--bg)] border border-[var(--border)] flex items-center justify-center shrink-0 mt-0.5 text-[var(--fg)]">
                    <GlobeLock className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-[13px] font-semibold text-[var(--fg)]">
                      Conexão direta com a Receita Federal
                    </h2>
                    <p className="text-[12px] text-[var(--fg-muted)] mt-0.5 leading-relaxed">
                      Sua máquina fala diretamente com a SEFIN Nacional e o ADN via mTLS usando seu próprio certificado
                      A1.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5 p-4 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)]">
                  <div className="w-8 h-8 rounded-lg bg-[var(--bg)] border border-[var(--border)] flex items-center justify-center shrink-0 mt-0.5 text-[var(--fg)]">
                    <HardDrive className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-[13px] font-semibold text-[var(--fg)]">
                      Certificado cifrado no cofre local
                    </h2>
                    <p className="text-[12px] text-[var(--fg-muted)] mt-0.5 leading-relaxed">
                      Seu arquivo .pfx e a senha são cifrados com AES-256-GCM e protegidos pelo cofre nativo do sistema
                      operacional.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5 p-4 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)]">
                  <div className="w-8 h-8 rounded-lg bg-[var(--bg)] border border-[var(--border)] flex items-center justify-center shrink-0 mt-0.5 text-[var(--fg)]">
                    <FlaskConical className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-[13px] font-semibold text-[var(--fg)]">
                      Comece em Modo Teste sem risco
                    </h2>
                    <p className="text-[12px] text-[var(--fg-muted)] mt-0.5 leading-relaxed">
                      Todo emissor inicia em Homologação para você testar tudo com calma antes de ativar Produção.
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <Button variant="ghost" onClick={goBack}>
                  <ArrowLeft className="w-4 h-4" />
                  Voltar
                </Button>
                <Button size="lg" onClick={goNext}>
                  Entendi, continuar
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          )}

          {/* STEP 3: UPLOAD CERTIFICATE FILE */}
          {currentStep === 'upload' && (
            <div className="space-y-7">
              <div className="space-y-2">
                <p className="text-[12px] font-medium text-[var(--fg-muted)]">Certificado Digital A1</p>
                <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.03em] text-[var(--fg)]">
                  Selecione seu certificado A1
                </h1>
                <p className="text-[14px] text-[var(--fg-muted)] leading-relaxed">
                  Escolha o arquivo <span className="font-medium text-[var(--fg-secondary)]">.pfx</span> ou{' '}
                  <span className="font-medium text-[var(--fg-secondary)]">.p12</span> do seu CNPJ ou CPF. Na próxima
                  etapa pediremos a senha.
                </p>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setIsDragging(true)
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleFileDrop}
                onClick={handlePickFile}
                className={cn(
                  'rounded-2xl border border-dashed p-10 text-center transition-colors cursor-pointer select-none',
                  isDragging
                    ? 'border-[var(--primary)] bg-[var(--bg-muted)]'
                    : 'border-[var(--border-strong)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-muted)]/60'
                )}
              >
                <div className="w-11 h-11 rounded-xl bg-[var(--bg)] border border-[var(--border)] flex items-center justify-center mx-auto mb-4 text-[var(--fg)]">
                  <Upload className="w-5 h-5" />
                </div>
                <p className="text-[14px] font-medium text-[var(--fg)]">
                  {pickingFile
                    ? 'Abrindo seletor de arquivos...'
                    : fileName
                      ? fileName
                      : 'Clique para escolher ou arraste o arquivo aqui'}
                </p>
                <p className="text-[12px] text-[var(--fg-muted)] mt-1">
                  Formatos aceitos: .pfx ou .p12 (ICP-Brasil A1)
                </p>
              </div>

              {uploadError && (
                <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-[12px] text-red-700 dark:text-red-400">
                  {uploadError}
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                {stepIndex > 0 ? (
                  <Button variant="ghost" onClick={goBack}>
                    <ArrowLeft className="w-4 h-4" />
                    Voltar
                  </Button>
                ) : (
                  <div />
                )}
                {pfxBase64 && (
                  <Button size="lg" onClick={goNext}>
                    Continuar
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* STEP 4: CERTIFICATE PASSWORD */}
          {currentStep === 'password' && (
            <form onSubmit={handleValidatePassword} className="space-y-7">
              <div className="space-y-2">
                <p className="text-[12px] font-medium text-[var(--fg-muted)]">Desbloquear certificado</p>
                <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.03em] text-[var(--fg)]">
                  Digite a senha do certificado
                </h1>
                <p className="text-[14px] text-[var(--fg-muted)] leading-relaxed">
                  Vamos validar seu certificado localmente e extrair seus dados automaticamente.
                </p>
              </div>

              {/* Selected file chip */}
              <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileKey2 className="w-4 h-4 text-[var(--fg-muted)] shrink-0" />
                  <span className="text-[13px] font-medium text-[var(--fg)] truncate">{fileName}</span>
                </div>
                <button
                  type="button"
                  onClick={goBack}
                  className="text-[12px] text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer shrink-0"
                >
                  Trocar
                </button>
              </div>

              <div className="space-y-4">
                <Field label="Senha do arquivo .pfx / .p12" required>
                  <div className="relative">
                    <Input
                      type={showPassword ? 'text' : 'password'}
                      autoFocus
                      placeholder="Digite a senha do certificado"
                      value={pfxPassword}
                      onChange={(e) => setPfxPassword(e.target.value)}
                      className="h-10 pr-10"
                      required
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </Field>

                {passwordError && (
                  <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-[12px] text-red-700 dark:text-red-400">
                    {passwordError}
                  </div>
                )}

                <div className="flex items-center gap-1.5 text-[11px] text-[var(--fg-muted)]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  A senha nunca é enviada pela internet e fica cifrada no cofre local.
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <Button type="button" variant="ghost" onClick={goBack}>
                  <ArrowLeft className="w-4 h-4" />
                  Voltar
                </Button>
                <Button type="submit" size="lg" disabled={validatingPassword || !pfxPassword}>
                  {validatingPassword ? 'Validando...' : 'Validar e continuar'}
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </div>
            </form>
          )}

          {/* STEP 5: OPTIONAL SAMPLE NOTE IMPORT */}
          {currentStep === 'sample' && (
            <div className="space-y-7">
              <div className="space-y-2">
                <p className="text-[12px] font-medium text-[var(--fg-muted)]">Atalho inteligente • Opcional</p>
                <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.03em] text-[var(--fg)]">
                  Tem uma nota fiscal recente?
                </h1>
                <p className="text-[14px] text-[var(--fg-muted)] leading-relaxed">
                  Anexe o <span className="font-medium text-[var(--fg-secondary)]">PDF (DANFSe)</span> ou{' '}
                  <span className="font-medium text-[var(--fg-secondary)]">XML</span> de uma nota que você já emitiu e
                  preenchemos seu IBGE, regime tributário e código de serviço automaticamente.
                </p>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setSampleDragging(true)
                }}
                onDragLeave={() => setSampleDragging(false)}
                onDrop={handleSampleDrop}
                onClick={handlePickSampleNote}
                className={cn(
                  'rounded-2xl border border-dashed p-10 text-center transition-colors cursor-pointer select-none',
                  sampleDragging
                    ? 'border-[var(--primary)] bg-[var(--bg-muted)]'
                    : 'border-[var(--border-strong)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-muted)]/60'
                )}
              >
                <div className="w-11 h-11 rounded-xl bg-[var(--bg)] border border-[var(--border)] flex items-center justify-center mx-auto mb-4 text-[var(--fg)]">
                  <FileUp className="w-5 h-5" />
                </div>
                <p className="text-[14px] font-medium text-[var(--fg)]">
                  {parsingSample
                    ? 'Lendo dados da nota...'
                    : sampleNote?.fileName
                      ? sampleNote.fileName
                      : 'Clique para escolher ou arraste sua nota aqui'}
                </p>
                <p className="text-[12px] text-[var(--fg-muted)] mt-1">
                  Formatos aceitos: .pdf (DANFSe Padrão Nacional) ou .xml • 100% local
                </p>
              </div>

              {sampleError && (
                <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-[12px] text-red-700 dark:text-red-400">
                  {sampleError}
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <Button type="button" variant="ghost" onClick={goBack}>
                  <ArrowLeft className="w-4 h-4" />
                  Voltar
                </Button>
                <Button type="button" variant="secondary" size="lg" onClick={goNext}>
                  Pular e preencher manualmente
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          )}

          {/* STEP 6: EMITTER IDENTITY & CITY */}
          {currentStep === 'identity' && (
            <form onSubmit={handleContinueIdentity} className="space-y-6">
              <div className="space-y-2">
                <p className="text-[12px] font-medium text-[var(--fg-muted)]">Identificação</p>
                <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.03em] text-[var(--fg)]">
                  Confirme os dados do emissor
                </h1>
                <p className="text-[14px] text-[var(--fg-muted)] leading-relaxed">
                  {sampleNote
                    ? 'Preenchemos tudo com base no seu certificado e na nota anexada. Confira se está tudo certo.'
                    : 'Preenchemos automaticamente a partir do seu certificado. Agora informe o município de emissão.'}
                </p>
              </div>

              {sampleNote && (
                <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[12px] text-[var(--fg-secondary)]">
                  <Sparkles className="w-4 h-4 shrink-0 text-[var(--fg)]" />
                  <span>
                    Dados importados de <strong className="font-medium text-[var(--fg)]">{sampleNote.fileName}</strong> —
                    você pode ajustar qualquer campo.
                  </span>
                </div>
              )}

              {certInfo && (
                <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-[12px] text-emerald-800 dark:text-emerald-300 tabular-nums">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Certificado A1 válido até {formatDateShort(certInfo.validUntil)} ({certInfo.daysRemaining} dias)
                  </span>
                </div>
              )}

              <div className="space-y-4">
                <Field label="Razão Social / Nome" required>
                  <Input value={name} onChange={(e) => setName(e.target.value)} required />
                </Field>

                <Field label="CNPJ ou CPF" required>
                  <Input
                    className="tabular-nums"
                    value={document}
                    onChange={(e) => setDocument(maskCpfCnpjInput(e.target.value))}
                    required
                  />
                </Field>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field label="Código IBGE do Município" hint="7 dígitos" required>
                    <Input
                      autoFocus
                      className="tabular-nums"
                      placeholder="Ex: 3550308"
                      maxLength={7}
                      value={cityCode}
                      onChange={(e) => setCityCode(digitsOnly(e.target.value))}
                      required
                    />
                  </Field>
                  <Field label="Inscrição Municipal" hint="Opcional">
                    <Input
                      className="tabular-nums"
                      placeholder="Ex: 1234567"
                      value={municipalRegistration}
                      onChange={(e) => setMunicipalRegistration(e.target.value)}
                    />
                  </Field>
                </div>

                {identityError && (
                  <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-[12px] text-red-700 dark:text-red-400">
                    {identityError}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-2">
                <Button type="button" variant="ghost" onClick={goBack}>
                  <ArrowLeft className="w-4 h-4" />
                  Voltar
                </Button>
                <Button type="submit" size="lg">
                  Continuar
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </div>
            </form>
          )}

          {/* STEP 7: TAX REGIME & DEFAULT SERVICE */}
          {currentStep === 'tax' && (
            <form onSubmit={handleFinish} className="space-y-6">
              <div className="space-y-2">
                <p className="text-[12px] font-medium text-[var(--fg-muted)]">Último passo</p>
                <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.03em] text-[var(--fg)]">
                  Regime tributário e serviço padrão
                </h1>
                <p className="text-[14px] text-[var(--fg-muted)] leading-relaxed">
                  {sampleNote
                    ? 'Preenchemos com os dados da sua nota anexada. Confira ou ajuste se precisar.'
                    : 'Você poderá alterar qualquer um desses dados depois nas Configurações.'}
                </p>
              </div>

              {sampleNote && (
                <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[12px] text-[var(--fg-secondary)]">
                  <Sparkles className="w-4 h-4 shrink-0 text-[var(--fg)]" />
                  <span>
                    Preenchido a partir de <strong className="font-medium text-[var(--fg)]">{sampleNote.fileName}</strong>{' '}
                    (campos opcionais vazios não constavam na nota).
                  </span>
                </div>
              )}

              <Field label="Situação no Simples Nacional" required>
                <Select
                  value={simplesOption}
                  onChange={(e) => setSimplesOption(e.target.value as SimplesOption)}
                >
                  <option value="3">Simples Nacional (ME / EPP)</option>
                  <option value="2">MEI (Microempreendedor Individual)</option>
                  <option value="1">Não Optante (Lucro Presumido / Real / PF)</option>
                </Select>
              </Field>

              {simplesOption === '3' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field label="Apuração no Simples">
                    <Select value={simplesRegime} onChange={(e) => setSimplesRegime(e.target.value as SimplesRegime)}>
                      <option value="1">Federais e ISSQN pelo SN</option>
                      <option value="2">Federais SN, ISSQN fora</option>
                      <option value="3">Federais e ISSQN fora</option>
                    </Select>
                  </Field>
                  <Field label="Alíquota aprox. SN (%)" hint="Opcional">
                    <Input
                      className="tabular-nums"
                      placeholder="Ex: 6,00"
                      value={issRate}
                      onChange={(e) => setIssRate(e.target.value)}
                    />
                  </Field>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Código Nacional (cTribNac)" hint="6 dígitos" required>
                  <Input
                    className="tabular-nums"
                    placeholder="Ex: 010701"
                    maxLength={6}
                    value={serviceItem}
                    onChange={(e) => setServiceItem(digitsOnly(e.target.value))}
                    required
                  />
                </Field>
                <Field label="Código Municipal" hint="Opcional">
                  <Input
                    className="tabular-nums"
                    placeholder="Opcional"
                    value={municipalTaxCode}
                    onChange={(e) => setMunicipalTaxCode(e.target.value)}
                  />
                </Field>
              </div>

              {/* Collapsible advanced DPS numbering */}
              <div>
                <button
                  type="button"
                  onClick={() => setShowAdvancedDps((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-[12px] text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer"
                >
                  <ChevronDown
                    className={cn('w-3.5 h-3.5 transition-transform', showAdvancedDps ? 'rotate-180' : '')}
                  />
                  Numeração da DPS (Série {dpsSerie || '2'}, Nº {nextDpsNumber || '1'})
                </button>
                {showAdvancedDps && (
                  <div className="grid grid-cols-2 gap-4 mt-3 pt-3 border-t border-[var(--border)]">
                    <Field label="Série DPS" hint="Padrão: 2">
                      <Input
                        className="tabular-nums"
                        maxLength={5}
                        value={dpsSerie}
                        onChange={(e) => setDpsSerie(digitsOnly(e.target.value))}
                      />
                    </Field>
                    <Field label="Próximo nº DPS">
                      <Input
                        className="tabular-nums"
                        type="number"
                        min={1}
                        value={nextDpsNumber}
                        onChange={(e) => setNextDpsNumber(e.target.value)}
                      />
                    </Field>
                  </div>
                )}
              </div>

              {submitError && (
                <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-[12px] text-red-700 dark:text-red-400">
                  {submitError}
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <Button type="button" variant="ghost" onClick={goBack}>
                  <ArrowLeft className="w-4 h-4" />
                  Voltar
                </Button>
                <Button type="submit" size="lg" disabled={saving}>
                  {saving ? 'Salvando...' : 'Concluir configuração'}
                </Button>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  )
}
