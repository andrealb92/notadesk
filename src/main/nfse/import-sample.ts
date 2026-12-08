import { extractText } from 'unpdf'
import type { ImportedEmitterSample, SimplesOption, SimplesRegime } from '@shared/types'

function cleanValue(raw: string | undefined | null): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed || trimmed === '-' || trimmed === '—' || trimmed === 'N/A' || trimmed === 'Nenhum') {
    return null
  }
  return trimmed
}

function nextLineAfter(text: string, labelPattern: RegExp): string | null {
  const match = text.match(new RegExp(`(?:${labelPattern.source})[^\\n]*\\n\\s*([^\\n]+)`, 'i'))
  return cleanValue(match?.[1])
}

export function parseSampleNoteFromXml(xml: string): ImportedEmitterSample {
  // Isolate prest/emit block when possible so we don't grab taker data
  const prestBlock =
    xml.match(/<prest>([\s\S]*?)<\/prest>/i)?.[1] ??
    xml.match(/<emit>([\s\S]*?)<\/emit>/i)?.[1] ??
    xml

  const name = cleanValue(
    prestBlock.match(/<xNome>([^<]+)<\/xNome>/i)?.[1] ?? xml.match(/<emit>[\s\S]*?<xNome>([^<]+)<\/xNome>/i)?.[1]
  )
  const doc = cleanValue(
    prestBlock.match(/<CNPJ>(\d{14})<\/CNPJ>/i)?.[1] ?? prestBlock.match(/<CPF>(\d{11})<\/CPF>/i)?.[1]
  )

  const cityCode = cleanValue(
    xml.match(/<cLocEmi>(\d{7})<\/cLocEmi>/i)?.[1] ??
      xml.match(/<cLocPrestacao>(\d{7})<\/cLocPrestacao>/i)?.[1] ??
      xml.match(/<cMun>(\d{7})<\/cMun>/i)?.[1]
  )

  const municipalRegistration = cleanValue(prestBlock.match(/<IM>([^<]+)<\/IM>/i)?.[1])

  const rawOpSimp = xml.match(/<opSimpNac>([123])<\/opSimpNac>/i)?.[1]
  const simplesOption: SimplesOption | null =
    rawOpSimp === '1' || rawOpSimp === '2' || rawOpSimp === '3' ? rawOpSimp : null

  const rawRegAp = xml.match(/<regApTribSN>([123])<\/regApTribSN>/i)?.[1]
  const simplesRegime: SimplesRegime | null =
    rawRegAp === '1' || rawRegAp === '2' || rawRegAp === '3' ? rawRegAp : null

  const serviceItemRaw = xml.match(/<cTribNac>([^<]+)<\/cTribNac>/i)?.[1]
  const serviceItem = serviceItemRaw ? serviceItemRaw.replace(/\D/g, '').slice(0, 6) : null

  const municipalTaxCode = cleanValue(xml.match(/<cTribMun>([^<]+)<\/cTribMun>/i)?.[1])

  const rateRaw = xml.match(/<pTotTribSN>([\d.,]+)<\/pTotTribSN>/i)?.[1]
  const parsedRate = rateRaw ? parseFloat(rateRaw.replace(',', '.')) : null
  const issRate = parsedRate !== null && !Number.isNaN(parsedRate) && parsedRate > 0 ? parsedRate : null

  const fieldsFound = [
    cityCode,
    municipalRegistration,
    simplesOption,
    serviceItem,
    municipalTaxCode,
    issRate
  ].filter((v) => v !== null).length

  return {
    sourceType: 'xml',
    name,
    document: doc,
    cityCode,
    municipalRegistration,
    simplesOption,
    simplesRegime,
    serviceItem: serviceItem && serviceItem.length === 6 ? serviceItem : null,
    municipalTaxCode,
    issRate,
    fieldsFound
  }
}

export function parseSampleNoteFromPdfText(rawText: string): ImportedEmitterSample {
  const text = rawText.replace(/\r\n/g, '\n')

  // Extract PRESTADOR block (before TOMADOR) so we never confuse with taker's IBGE/CNPJ
  const prestStart = text.search(/PRESTADOR/i)
  const tomaStart = text.search(/TOMADOR/i)
  const prestBlock =
    prestStart !== -1 && tomaStart > prestStart
      ? text.slice(prestStart, tomaStart)
      : prestStart !== -1
        ? text.slice(prestStart, prestStart + 1200)
        : text

  const name = nextLineAfter(prestBlock, /Nome\s*\/\s*Nome Empresarial|Raz[aã]o Social/)

  // Document from prestador block
  const docMatch = prestBlock.match(/(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}|\d{3}\.\d{3}\.\d{3}-\d{2})/)
  const doc = docMatch ? docMatch[1].replace(/\D/g, '') : null

  // IBGE 7 digits from prestador block, or fallback from first 7 digits of 50-digit NFS-e access key
  const ibgeLine = nextLineAfter(prestBlock, /C[oó]digo IBGE/)
  let cityCode = ibgeLine?.match(/\b(\d{7})\b/)?.[1] ?? null
  if (!cityCode) {
    const keyLine = nextLineAfter(text, /CHAVE DE ACESSO DA NFS-E/)
    const keyDigits = keyLine?.replace(/\D/g, '') ?? ''
    if (keyDigits.length >= 44) {
      cityCode = keyDigits.slice(0, 7)
    }
  }

  // Municipal Registration (Inscrição Municipal)
  const imRaw = nextLineAfter(prestBlock, /Indicador Municipal\s*\(Inscri[cç][aã]o\)|Inscri[cç][aã]o Municipal/)
  const municipalRegistration = imRaw && /\d/.test(imRaw) ? imRaw : null

  // Simples Nacional
  const simplesLine = nextLineAfter(prestBlock, /Simples Nacional na Data de Compet[eê]ncia|Simples Nacional/)
  let simplesOption: SimplesOption | null = null
  if (simplesLine) {
    if (/n[aã]o\s+optante/i.test(simplesLine)) {
      simplesOption = '1'
    } else if (/mei|microempreendedor\s+individual/i.test(simplesLine)) {
      simplesOption = '2'
    } else if (/optante|microempresa|epp|pequeno\s+porte/i.test(simplesLine)) {
      simplesOption = '3'
    }
  }

  // Regime de Apuração SN
  const regimeLine = nextLineAfter(prestBlock, /Regime de Apura[cç][aã]o Tribut[aá]ria pelo SN/)
  let simplesRegime: SimplesRegime | null = null
  if (regimeLine) {
    if (/federais\s+e\s+municipal\s+pelo\s+simples/i.test(regimeLine)) {
      simplesRegime = '1'
    } else if (/federais.*pelo\s+simples.*issqn/i.test(regimeLine)) {
      simplesRegime = '2'
    } else if (/fora\s+do\s+simples/i.test(regimeLine)) {
      simplesRegime = '3'
    }
  }

  // Service code (cTribNac / cTribMun) — e.g. "10.08.01" or "10.08.01 / 1234"
  const serviceLine = nextLineAfter(text, /C[oó]digo de Tributa[cç][aã]o Nacional(?:\s*\/\s*Municipal)?/)
  let serviceItem: string | null = null
  let municipalTaxCode: string | null = null
  if (serviceLine) {
    const parts = serviceLine.split('/')
    const firstDigits = parts[0].replace(/\D/g, '')
    if (firstDigits.length >= 6) {
      serviceItem = firstDigits.slice(0, 6)
    }
    if (parts[1]) {
      municipalTaxCode = cleanValue(parts[1])
    }
  }

  // Alíquota Aplicada
  const rateLine = nextLineAfter(text, /Al[ií]quota Aplicada/)
  let issRate: number | null = null
  if (rateLine) {
    const numMatch = rateLine.match(/(\d+(?:[.,]\d+)?)/)
    if (numMatch) {
      const parsed = parseFloat(numMatch[1].replace(',', '.'))
      if (!Number.isNaN(parsed) && parsed > 0) {
        issRate = parsed
      }
    }
  }

  const fieldsFound = [
    cityCode,
    municipalRegistration,
    simplesOption,
    serviceItem,
    municipalTaxCode,
    issRate
  ].filter((v) => v !== null).length

  return {
    sourceType: 'pdf',
    name,
    document: doc,
    cityCode,
    municipalRegistration,
    simplesOption,
    simplesRegime,
    serviceItem,
    municipalTaxCode,
    issRate,
    fieldsFound
  }
}

export async function parseSampleNoteBuffer(buffer: Buffer, fileName: string): Promise<ImportedEmitterSample> {
  const lower = fileName.toLowerCase()
  if (lower.endsWith('.xml')) {
    return parseSampleNoteFromXml(buffer.toString('utf8'))
  }
  if (lower.endsWith('.pdf')) {
    const { text } = await extractText(new Uint8Array(buffer), { mergePages: true })
    return parseSampleNoteFromPdfText(text)
  }
  throw new Error('Formato não suportado. Envie o PDF (DANFSe) ou XML de uma NFS-e recente.')
}
