export type EmissionOutcomeKind = 'issued' | 'rejected' | 'unknown'

export interface SefinErrorItem {
  codigo?: string
  descricao?: string
  complemento?: string
}

export interface ClassifiedOutcome {
  kind: EmissionOutcomeKind
  accessKey?: string
  nfseXmlGZipB64?: string
  errorMessage?: string
  errorCodes?: string[]
}

const KNOWN_ERROR_HINTS: Record<string, string> = {
  E0014: 'Já existe uma NFS-e emitida com este número de DPS/série. Avance o próximo número de DPS nas Configurações.',
  E0015: 'DPS já processada anteriormente pela SEFIN Nacional.',
  E0183: 'Assinatura XML inválida ou certificado não autorizado para o CNPJ/CPF emissor.',
  E0201: 'Certificado digital expirado ou revogado.',
  E0710: 'MEI não pode informar alíquota do Simples Nacional (pTotTribSN).',
  E0712: 'ME/EPP do Simples Nacional deve informar alíquota aproximada ou valores zerados (não usar indTotTrib).',
  E0713: 'Não optante pelo Simples Nacional não pode informar indTotTrib ou pTotTribSN.',
  E0128: 'Código de tributação nacional (cTribNac) inválido ou não habilitado para o município.',
  E0160: 'Município emissor não conveniado ou código IBGE incorreto.',
  E0312: 'Documento (CPF/CNPJ) do tomador inválido.'
}

export function extractSefinErrors(body: unknown): SefinErrorItem[] {
  if (!body || typeof body !== 'object') return []
  const record = body as Record<string, unknown>
  const rawList = record.erros ?? record.Erros ?? record.mensagens ?? record.Mensagens

  const items: SefinErrorItem[] = []
  if (Array.isArray(rawList)) {
    for (const entry of rawList) {
      if (entry && typeof entry === 'object') {
        const e = entry as Record<string, unknown>
        items.push({
          codigo: typeof e.Codigo === 'string' ? e.Codigo : typeof e.codigo === 'string' ? e.codigo : undefined,
          descricao:
            typeof e.Descricao === 'string'
              ? e.Descricao
              : typeof e.descricao === 'string'
                ? e.descricao
                : typeof e.Mensagem === 'string'
                  ? e.Mensagem
                  : typeof e.mensagem === 'string'
                    ? e.mensagem
                    : undefined,
          complemento:
            typeof e.Complemento === 'string'
              ? e.Complemento
              : typeof e.complemento === 'string'
                ? e.complemento
                : undefined
        })
      }
    }
  } else if (record.erro && typeof record.erro === 'object') {
    const e = record.erro as Record<string, unknown>
    items.push({
      codigo: typeof e.codigo === 'string' ? e.codigo : typeof e.Codigo === 'string' ? e.Codigo : undefined,
      descricao:
        typeof e.descricao === 'string'
          ? e.descricao
          : typeof e.Descricao === 'string'
            ? e.Descricao
            : typeof e.mensagem === 'string'
              ? e.mensagem
              : undefined
    })
  } else if (typeof record.message === 'string' || typeof record.mensagem === 'string') {
    items.push({
      descricao: (record.message ?? record.mensagem) as string
    })
  }
  return items
}

export function formatSefinErrors(errors: SefinErrorItem[], fallback: string): string {
  if (errors.length === 0) return fallback
  return errors
    .map((err) => {
      const code = err.codigo?.trim()
      const hint = code ? KNOWN_ERROR_HINTS[code] : undefined
      const desc = err.descricao?.trim()
      const comp = err.complemento?.trim()
      const base = [code, desc, comp].filter(Boolean).join(' — ')
      if (hint && base) return `${base} (${hint})`
      return hint || base || fallback
    })
    .join(' | ')
}

export function classifyEmissionResponse(statusCode: number, body: unknown, rawText?: string): ClassifiedOutcome {
  const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : null

  if (statusCode >= 200 && statusCode < 300) {
    const accessKey =
      (typeof record?.chaveAcesso === 'string' ? record.chaveAcesso : undefined) ??
      (typeof record?.ChaveAcesso === 'string' ? record.ChaveAcesso : undefined)
    const nfseXmlGZipB64 =
      (typeof record?.nfseXmlGZipB64 === 'string' ? record.nfseXmlGZipB64 : undefined) ??
      (typeof record?.NfseXmlGZipB64 === 'string' ? record.NfseXmlGZipB64 : undefined)

    if (accessKey || nfseXmlGZipB64) {
      return {
        kind: 'issued',
        accessKey,
        nfseXmlGZipB64
      }
    }

    // 2xx without expected payload — treat as unknown so reconciliation checks SEFIN
    return {
      kind: 'unknown',
      errorMessage: 'A SEFIN retornou HTTP 200 sem chave de acesso. Use "Atualizar status" para confirmar.'
    }
  }

  // 4xx (except 408 timeout and 429 rate limit) are deterministic rejections
  if (statusCode >= 400 && statusCode < 500 && statusCode !== 408 && statusCode !== 429) {
    const errors = extractSefinErrors(body)
    const codes = errors.map((e) => e.codigo).filter((c): c is string => Boolean(c))

    let fallback = `Rejeição da SEFIN (HTTP ${statusCode}).`
    if (statusCode === 401 || statusCode === 403) {
      fallback = `Autenticação mTLS recusada pela SEFIN (HTTP ${statusCode}). Verifique se o certificado A1 está válido e pertence ao CNPJ/CPF emissor.`
    } else if (rawText && rawText.trim().length > 0 && rawText.length < 300) {
      fallback = `Rejeição da SEFIN (HTTP ${statusCode}): ${rawText.trim()}`
    }

    return {
      kind: 'rejected',
      errorMessage: formatSefinErrors(errors, fallback),
      errorCodes: codes
    }
  }

  // 408, 429, 5xx -> transient / indeterminate: keep in processing to prevent duplicate emission
  const errors = extractSefinErrors(body)
  return {
    kind: 'unknown',
    errorMessage: formatSefinErrors(
      errors,
      `A SEFIN Nacional está instável ou demorou a responder (HTTP ${statusCode}). A nota foi mantida em processamento para evitar duplicidade — clique em "Atualizar status" em instantes.`
    )
  }
}
