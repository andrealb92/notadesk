import {
  buildCancelamentoXml,
  JustificativaCancelamento,
  signPedRegEventoXml,
  TipoAmbienteDps,
  type A1Certificate,
  type AutorEvento
} from 'open-nfse'
import type { AppEnvironment, CancelJustificationCode } from '@shared/types'
import { APP_USER_AGENT } from '@shared/version'

export interface BuildCancelEventInput {
  accessKey: string
  emitterDocument: string
  environment: AppEnvironment
  justificationCode: CancelJustificationCode
  reason: string
}

function mapJustification(code: CancelJustificationCode): JustificativaCancelamento {
  switch (code) {
    case '1':
      return JustificativaCancelamento.ErroEmissao
    case '2':
      return JustificativaCancelamento.ServicoNaoPrestado
    case '9':
      return JustificativaCancelamento.Outros
  }
}

export function buildAndSignCancelEvent(input: BuildCancelEventInput, certificate: A1Certificate): string {
  const reason = input.reason.trim()
  if (reason.length < 15 || reason.length > 255) {
    throw new Error('O motivo do cancelamento deve ter entre 15 e 255 caracteres.')
  }

  const digits = input.emitterDocument.replace(/\D/g, '')
  const autor: AutorEvento = digits.length === 14 ? { CNPJ: digits } : { CPF: digits }

  const unsignedXml = buildCancelamentoXml(
    {
      chaveAcesso: input.accessKey.trim(),
      autor,
      cMotivo: mapJustification(input.justificationCode),
      xMotivo: reason,
      tpAmb: input.environment === 'production' ? TipoAmbienteDps.Producao : TipoAmbienteDps.Homologacao,
      verAplic: APP_USER_AGENT
    },
    { includeXmlDeclaration: true }
  )

  return signPedRegEventoXml(unsignedXml, certificate)
}
