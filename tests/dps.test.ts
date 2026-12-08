import { describe, expect, it } from 'vitest'
import { buildNotaDeskDps, buildTotTrib } from '../src/main/nfse/dps'

const VALID_CNPJ = '11222333000181'
const VALID_CPF = '52998224725'

describe('buildTotTrib', () => {
  it('uses indTotTrib=0 for MEI (opSimpNac=2)', () => {
    expect(buildTotTrib('2', 6)).toEqual({ indTotTrib: '0' })
  })

  it('uses pTotTribSN for ME/EPP (opSimpNac=3) when rate > 0', () => {
    expect(buildTotTrib('3', 6.5)).toEqual({ pTotTribSN: 6.5 })
  })

  it('uses zeroed vTotTrib for ME/EPP when rate is omitted or zero', () => {
    expect(buildTotTrib('3', null)).toEqual({
      vTotTrib: { vTotTribFed: 0, vTotTribEst: 0, vTotTribMun: 0 }
    })
  })

  it('uses zeroed vTotTrib for Nao Optante (opSimpNac=1)', () => {
    expect(buildTotTrib('1', 5)).toEqual({
      vTotTrib: { vTotTribFed: 0, vTotTribEst: 0, vTotTribMun: 0 }
    })
  })
})

describe('buildNotaDeskDps', () => {
  it('builds valid DPS XML for CNPJ emitter (ME/EPP) and CPF taker', () => {
    const res = buildNotaDeskDps({
      environment: 'homologation',
      emitterDocument: VALID_CNPJ,
      emitterCityCode: '3550308',
      emitterMunicipalRegistration: '123456',
      simplesOption: '3',
      simplesRegime: '1',
      issRate: 6,
      dpsSerie: '2',
      dpsNumber: 1,
      takerName: 'Maria Silva',
      takerDocument: VALID_CPF,
      takerEmail: 'maria@example.com',
      serviceItem: '010701',
      description: 'Desenvolvimento de software sob encomenda',
      amountCents: 150000
    })

    expect(res.dpsId).toMatch(/^DPS355030821122233300018100002000000000000001$/)
    expect(res.unsignedXml).toContain('<tpAmb>2</tpAmb>')
    expect(res.unsignedXml).toContain(`<CNPJ>${VALID_CNPJ}</CNPJ>`)
    expect(res.unsignedXml).toContain(`<CPF>${VALID_CPF}</CPF>`)
    expect(res.unsignedXml).toContain('<vServ>1500</vServ>')
    expect(res.unsignedXml).toContain('<pTotTribSN>6</pTotTribSN>')
  })

  it('builds valid DPS XML for CPF emitter and CNPJ taker', () => {
    const res = buildNotaDeskDps({
      environment: 'production',
      emitterDocument: VALID_CPF,
      emitterCityCode: '3304557',
      simplesOption: '1',
      dpsSerie: '2',
      dpsNumber: 42,
      takerName: 'Empresa Exemplo LTDA',
      takerDocument: VALID_CNPJ,
      serviceItem: '040101',
      description: 'Consulta médica especializada',
      amountCents: 45050
    })

    expect(res.dpsId).toContain('DPS33045571')
    expect(res.unsignedXml).toContain('<tpAmb>1</tpAmb>')
    expect(res.unsignedXml).toContain(`<CPF>${VALID_CPF}</CPF>`)
    expect(res.unsignedXml).toContain(`<CNPJ>${VALID_CNPJ}</CNPJ>`)
    expect(res.unsignedXml).toContain('<vServ>450.50</vServ>')
    expect(res.unsignedXml).toContain('<vTotTribFed>0</vTotTribFed>')
  })

  it('builds valid DPS XML for MEI emitter with indTotTrib=0', () => {
    const res = buildNotaDeskDps({
      environment: 'homologation',
      emitterDocument: VALID_CNPJ,
      emitterCityCode: '3550308',
      simplesOption: '2',
      dpsSerie: '2',
      dpsNumber: 3,
      takerName: 'João Souza',
      takerDocument: VALID_CPF,
      serviceItem: '140101',
      description: 'Manutenção de equipamentos',
      amountCents: 20000
    })

    expect(res.unsignedXml).toContain('<opSimpNac>2</opSimpNac>')
    expect(res.unsignedXml).toContain('<indTotTrib>0</indTotTrib>')
  })

  it('rejects invalid documents and invalid IBGE code', () => {
    expect(() =>
      buildNotaDeskDps({
        environment: 'homologation',
        emitterDocument: '00000000000000',
        emitterCityCode: '3550308',
        simplesOption: '3',
        dpsSerie: '2',
        dpsNumber: 1,
        takerName: 'Cliente',
        takerDocument: VALID_CPF,
        serviceItem: '010701',
        description: 'Serviço teste',
        amountCents: 10000
      })
    ).toThrow(/CNPJ do emissor inválido/)

    expect(() =>
      buildNotaDeskDps({
        environment: 'homologation',
        emitterDocument: VALID_CNPJ,
        emitterCityCode: '123',
        simplesOption: '3',
        dpsSerie: '2',
        dpsNumber: 1,
        takerName: 'Cliente',
        takerDocument: VALID_CPF,
        serviceItem: '010701',
        description: 'Serviço teste',
        amountCents: 10000
      })
    ).toThrow(/7 dígitos/)
  })
})
