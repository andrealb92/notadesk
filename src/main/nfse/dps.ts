import {
  buildDpsId,
  buildDpsXml,
  IndicadorTotalTributos,
  OpcaoSimplesNacional,
  RegimeApuracaoSimplesNacional,
  RegimeEspecialTributacao,
  signDpsXml,
  TipoAmbienteDps,
  TipoEmitenteDps,
  TipoRetISSQN,
  TipoTribISSQN,
  validateCnpj,
  validateCpf,
  type A1Certificate,
  type DPS,
  type IdentificadorPessoa,
  type TribTotal
} from 'open-nfse'
import type { AppEnvironment, SimplesOption, SimplesRegime } from '@shared/types'
import { APP_USER_AGENT } from '@shared/version'

export interface BuildNotaDeskDpsInput {
  environment: AppEnvironment
  emitterDocument: string
  emitterCityCode: string
  emitterMunicipalRegistration?: string | null
  simplesOption: SimplesOption
  simplesRegime?: SimplesRegime | null
  issRate?: number | null
  dpsSerie: string
  dpsNumber: number
  takerName: string
  takerDocument: string
  takerEmail?: string | null
  serviceItem: string
  municipalTaxCode?: string | null
  description: string
  amountCents: number
  issuedAt?: Date
  competenceDate?: Date
}

export interface BuiltDpsResult {
  dpsId: string
  dps: DPS
  unsignedXml: string
}

function digitsOnly(value: string): string {
  return value.replace(/\D/g, '')
}

function parseDocumentIdentifier(raw: string, label: string): IdentificadorPessoa {
  const digits = digitsOnly(raw)
  if (digits.length === 14) {
    try {
      validateCnpj(digits)
    } catch {
      throw new Error(`CNPJ do ${label} inválido.`)
    }
    return { CNPJ: digits }
  }
  if (digits.length === 11) {
    try {
      validateCpf(digits)
    } catch {
      throw new Error(`CPF do ${label} inválido.`)
    }
    return { CPF: digits }
  }
  throw new Error(`Documento do ${label} deve ser um CPF (11 dígitos) ou CNPJ (14 dígitos).`)
}

function mapSimplesOption(opt: SimplesOption): OpcaoSimplesNacional {
  switch (opt) {
    case '1':
      return OpcaoSimplesNacional.NaoOptante
    case '2':
      return OpcaoSimplesNacional.Mei
    case '3':
      return OpcaoSimplesNacional.MeEpp
  }
}

function mapSimplesRegime(regime?: SimplesRegime | null): RegimeApuracaoSimplesNacional | undefined {
  switch (regime) {
    case '1':
      return RegimeApuracaoSimplesNacional.FederalEMunicipalPeloSN
    case '2':
      return RegimeApuracaoSimplesNacional.FederalPeloSNMunicipalFora
    case '3':
      return RegimeApuracaoSimplesNacional.FederalEMunicipalFora
    default:
      return undefined
  }
}

/**
 * Monta o bloco totTrib respeitando as regras da SEFIN Nacional (E0710 / E0712 / E0713):
 * - MEI (opSimpNac='2'): indTotTrib='0'
 * - ME/EPP (opSimpNac='3'): pTotTribSN (quando alíquota efetiva > 0) ou vTotTrib zerado
 * - Não Optante (opSimpNac='1'): vTotTrib zerado
 */
export function buildTotTrib(simplesOption: SimplesOption, issRate?: number | null): TribTotal {
  if (simplesOption === '2') {
    return { indTotTrib: IndicadorTotalTributos.Nao }
  }
  if (simplesOption === '3' && typeof issRate === 'number' && issRate > 0) {
    return { pTotTribSN: Number(issRate.toFixed(2)) }
  }
  return {
    vTotTrib: {
      vTotTribFed: 0,
      vTotTribEst: 0,
      vTotTribMun: 0
    }
  }
}

export function buildNotaDeskDps(input: BuildNotaDeskDpsInput): BuiltDpsResult {
  const emitterDigits = digitsOnly(input.emitterDocument)
  const emitterIdent = parseDocumentIdentifier(emitterDigits, 'emissor')
  const tipoInsc = emitterDigits.length === 14 ? 'CNPJ' : 'CPF'

  const takerIdent = parseDocumentIdentifier(input.takerDocument, 'tomador')

  const cityCode = digitsOnly(input.emitterCityCode)
  if (cityCode.length !== 7) {
    throw new Error('Código do município (IBGE) deve conter exatamente 7 dígitos.')
  }

  const serviceItem = digitsOnly(input.serviceItem)
  if (serviceItem.length !== 6) {
    throw new Error('Código de tributação nacional (cTribNac) deve conter 6 dígitos (ex: 010701).')
  }

  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
    throw new Error('Valor do serviço deve ser maior que zero.')
  }

  const description = input.description.trim()
  if (description.length < 3 || description.length > 2000) {
    throw new Error('A descrição do serviço deve ter entre 3 e 2000 caracteres.')
  }

  const serie = digitsOnly(input.dpsSerie) || '2'
  const nDPS = String(input.dpsNumber)

  const dpsId = buildDpsId({
    cLocEmi: cityCode,
    tipoInsc,
    inscricaoFederal: emitterDigits,
    serie,
    nDPS
  })

  const dhEmi = input.issuedAt ?? new Date()
  const dCompet = input.competenceDate ?? dhEmi
  const opSimpNac = mapSimplesOption(input.simplesOption)
  const regApTribSN =
    input.simplesOption === '3'
      ? (mapSimplesRegime(input.simplesRegime) ?? RegimeApuracaoSimplesNacional.FederalEMunicipalPeloSN)
      : undefined

  const vServ = Number((input.amountCents / 100).toFixed(2))
  const totTrib = buildTotTrib(input.simplesOption, input.issRate)

  const dps: DPS = {
    versao: '1.01',
    infDPS: {
      Id: dpsId,
      tpAmb: input.environment === 'production' ? TipoAmbienteDps.Producao : TipoAmbienteDps.Homologacao,
      dhEmi,
      verAplic: APP_USER_AGENT,
      serie,
      nDPS,
      dCompet,
      tpEmit: TipoEmitenteDps.Prestador,
      cLocEmi: cityCode,
      prest: {
        identificador: emitterIdent,
        ...(input.emitterMunicipalRegistration?.trim()
          ? { IM: input.emitterMunicipalRegistration.trim() }
          : {}),
        regTrib: {
          opSimpNac,
          ...(regApTribSN ? { regApTribSN } : {}),
          regEspTrib: RegimeEspecialTributacao.Nenhum
        }
      },
      toma: {
        identificador: takerIdent,
        xNome: input.takerName.trim(),
        ...(input.takerEmail?.trim() ? { email: input.takerEmail.trim() } : {})
      },
      serv: {
        locPrest: {
          cLocPrestacao: cityCode
        },
        cServ: {
          cTribNac: serviceItem,
          ...(input.municipalTaxCode?.trim() ? { cTribMun: input.municipalTaxCode.trim() } : {}),
          xDescServ: description
        }
      },
      valores: {
        vServPrest: {
          vServ
        },
        trib: {
          tribMun: {
            tribISSQN: TipoTribISSQN.OperacaoTributavel,
            tpRetISSQN: TipoRetISSQN.NaoRetido
          },
          totTrib
        }
      }
    }
  }

  const unsignedXml = buildDpsXml(dps, { includeXmlDeclaration: true })
  return { dpsId, dps, unsignedXml }
}

export function buildAndSignDps(
  input: BuildNotaDeskDpsInput,
  certificate: A1Certificate
): { dpsId: string; signedXml: string } {
  const { dpsId, unsignedXml } = buildNotaDeskDps(input)
  const signedXml = signDpsXml(unsignedXml, certificate)
  return { dpsId, signedXml }
}
