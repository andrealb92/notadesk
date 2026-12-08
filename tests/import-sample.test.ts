import { describe, expect, it } from 'vitest'
import { parseSampleNoteFromPdfText, parseSampleNoteFromXml } from '../src/main/nfse/import-sample'

const SAMPLE_DANFSE_TEXT = `
DANFSe v2.0
Documento Auxiliar da NFS-e
Município: SÃO PAULO / SP
CHAVE DE ACESSO DA NFS-E
35503082211222333000181000000000000126120000000001
PRESTADOR / FORNECEDOR CNPJ / CPF / NIF
11.222.333/0001-81
Indicador Municipal (Inscrição)
-
Nome / Nome Empresarial
EMPRESA EXEMPLO SERVICOS LTDA
Município / Sigla UF
São Paulo / SP
Código IBGE / CEP
3550308 / 01001-000
Simples Nacional na Data de Competência
Optante - Microempresa ou Empresa ...
Regime de Apuração Tributária pelo SN
Regime de apuração dos tributos federais e municipal pelo Simples Nacional
TOMADOR / ADQUIRENTE CNPJ / CPF / NIF
11.444.777/0001-61
Código IBGE / CEP
3304557 / 20010-000
SERVIÇO PRESTADO Código de Tributação Nacional / Municipal
10.08.01
Alíquota Aplicada
-
`

const SAMPLE_NFSE_XML = `<?xml version="1.0" encoding="UTF-8"?>
<NFSe versao="1.01">
  <infNFSe>
    <emit>
      <CNPJ>11222333000181</CNPJ>
      <IM>987654</IM>
      <xNome>EMPRESA EXEMPLO LTDA</xNome>
    </emit>
    <DPS versao="1.01">
      <infDPS>
        <cLocEmi>3550308</cLocEmi>
        <prest>
          <CNPJ>11222333000181</CNPJ>
          <IM>987654</IM>
          <regTrib>
            <opSimpNac>3</opSimpNac>
            <regApTribSN>1</regApTribSN>
          </regTrib>
        </prest>
        <serv>
          <cServ>
            <cTribNac>010701</cTribNac>
            <cTribMun>02660</cTribMun>
          </cServ>
        </serv>
        <valores>
          <trib>
            <totTrib>
              <pTotTribSN>6.00</pTotTribSN>
            </totTrib>
          </trib>
        </valores>
      </infDPS>
    </DPS>
  </infNFSe>
</NFSe>`

describe('import-sample parser', () => {
  it('extracts emitter IBGE, regime, and cTribNac from DANFSe v2.0 PDF text without confusing with taker', () => {
    const res = parseSampleNoteFromPdfText(SAMPLE_DANFSE_TEXT)
    expect(res.sourceType).toBe('pdf')
    expect(res.name).toBe('EMPRESA EXEMPLO SERVICOS LTDA')
    expect(res.document).toBe('11222333000181')
    expect(res.cityCode).toBe('3550308')
    expect(res.municipalRegistration).toBeNull()
    expect(res.simplesOption).toBe('3')
    expect(res.simplesRegime).toBe('1')
    expect(res.serviceItem).toBe('100801')
    expect(res.fieldsFound).toBeGreaterThanOrEqual(3)
  })

  it('extracts all fiscal fields from NFS-e XML', () => {
    const res = parseSampleNoteFromXml(SAMPLE_NFSE_XML)
    expect(res.sourceType).toBe('xml')
    expect(res.name).toBe('EMPRESA EXEMPLO LTDA')
    expect(res.document).toBe('11222333000181')
    expect(res.cityCode).toBe('3550308')
    expect(res.municipalRegistration).toBe('987654')
    expect(res.simplesOption).toBe('3')
    expect(res.simplesRegime).toBe('1')
    expect(res.serviceItem).toBe('010701')
    expect(res.municipalTaxCode).toBe('02660')
    expect(res.issRate).toBe(6)
    expect(res.fieldsFound).toBe(6)
  })
})
