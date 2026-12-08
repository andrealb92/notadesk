import JSZip from 'jszip'

export interface ExportableNoteRow {
  id: string
  environment: string
  status: string
  dps_serie: string
  dps_number: number
  nfse_number: string | null
  access_key: string | null
  amount_cents: number
  description: string
  service_item: string
  taker_name: string
  taker_document: string
  nfse_xml: string | null
  cancel_event_xml: string | null
  issued_at: string | null
  canceled_at: string | null
  created_at: string
}

function sanitizeFileToken(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'arquivo'
}

function csvEscape(value: string | number | null | undefined): string {
  const raw = value == null ? '' : String(value)
  // Neutralize spreadsheet formula injection when opened in Excel/LibreOffice
  const text = typeof value === 'string' && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
  if (/[;"\r\n,]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`
  }
  return text
}

function formatCentsPtBr(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',')
}

export async function buildMonthlyAccountingZip(
  emitterName: string,
  month: string,
  notes: ExportableNoteRow[]
): Promise<Buffer> {
  const zip = new JSZip()

  const header = [
    'Numero_NFSe',
    'Serie_DPS',
    'Numero_DPS',
    'Status',
    'Ambiente',
    'Data_Emissao',
    'Data_Cancelamento',
    'Tomador_Nome',
    'Tomador_Documento',
    'Codigo_Tributacao',
    'Valor_BRL',
    'Chave_Acesso',
    'Descricao'
  ].join(';')

  const rows: string[] = [header]

  for (const note of notes) {
    rows.push(
      [
        csvEscape(note.nfse_number ?? ''),
        csvEscape(note.dps_serie),
        csvEscape(note.dps_number),
        csvEscape(note.status),
        csvEscape(note.environment),
        csvEscape(note.issued_at ?? note.created_at),
        csvEscape(note.canceled_at ?? ''),
        csvEscape(note.taker_name),
        csvEscape(note.taker_document),
        csvEscape(note.service_item),
        csvEscape(formatCentsPtBr(note.amount_cents)),
        csvEscape(note.access_key ?? ''),
        csvEscape(note.description.replace(/\r?\n/g, ' '))
      ].join(';')
    )

    const baseName = note.nfse_number
      ? `NFSe_${sanitizeFileToken(note.nfse_number)}_${sanitizeFileToken(note.access_key ?? note.id)}`
      : `DPS_${sanitizeFileToken(note.dps_serie)}_${note.dps_number}_${sanitizeFileToken(note.id)}`

    if (note.nfse_xml) {
      zip.file(`xml/${baseName}.xml`, note.nfse_xml)
    }
    if (note.cancel_event_xml) {
      zip.file(`xml/${baseName}_cancelamento.xml`, note.cancel_event_xml)
    }
  }

  // UTF-8 BOM for clean Excel opening in Brazil
  const csvContent = '\uFEFF' + rows.join('\r\n') + '\r\n'
  const safeName = emitterName.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40) || 'emissor'
  zip.file(`resumo_${safeName}_${month}.csv`, csvContent)

  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
  return buffer
}
