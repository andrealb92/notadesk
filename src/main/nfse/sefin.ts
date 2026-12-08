import https from 'node:https'
import { gunzipSync, gzipSync } from 'node:zlib'
import type { A1Certificate } from 'open-nfse'
import type { AppEnvironment, ConnectionTestResult } from '@shared/types'
import { APP_USER_AGENT } from '@shared/version'

export interface SefinEndpoints {
  sefinHost: string
  adnHost: string
  publicConsultaUrl: (accessKey: string) => string
}

export const ENDPOINTS: Record<AppEnvironment, SefinEndpoints> = {
  production: {
    sefinHost: 'sefin.nfse.gov.br',
    adnHost: 'adn.nfse.gov.br',
    publicConsultaUrl: (key) => `https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=${encodeURIComponent(key)}`
  },
  homologation: {
    sefinHost: 'sefin.producaorestrita.nfse.gov.br',
    adnHost: 'adn.producaorestrita.nfse.gov.br',
    publicConsultaUrl: (key) =>
      `https://www.producaorestrita.nfse.gov.br/ConsultaPublica/?tpc=1&chave=${encodeURIComponent(key)}`
  }
}

export interface HttpResponse {
  statusCode: number
  headers: Record<string, string | string[] | undefined>
  bodyBuffer: Buffer
  bodyText: string
  json: unknown
}

export interface MtlsRequestOptions {
  host: string
  path: string
  method: 'GET' | 'POST'
  certificate: A1Certificate
  jsonBody?: unknown
  accept?: string
  timeoutMs?: number
}

const MAX_XML_UNZIP_BYTES = 10 * 1024 * 1024
const MAX_RESPONSE_BYTES = 20 * 1024 * 1024

export function encodeXmlGzipBase64(xml: string): string {
  return gzipSync(Buffer.from(xml, 'utf8')).toString('base64')
}

export function decodeXmlGzipBase64(b64: string): string {
  const compressed = Buffer.from(b64, 'base64')
  return gunzipSync(compressed, { maxOutputLength: MAX_XML_UNZIP_BYTES }).toString('utf8')
}

export function mtlsRequest(options: MtlsRequestOptions): Promise<HttpResponse> {
  return new Promise((resolve, reject) => {
    const payload = options.jsonBody !== undefined ? Buffer.from(JSON.stringify(options.jsonBody), 'utf8') : undefined
    const timeoutMs = options.timeoutMs ?? 30_000

    const req = https.request(
      {
        hostname: options.host,
        port: 443,
        path: options.path,
        method: options.method,
        cert: options.certificate.certPem,
        key: options.certificate.keyPem,
        // SEFIN Nacional mTLS endpoints require TLS 1.2; TLS 1.3 post-handshake auth causes failures.
        minVersion: 'TLSv1.2',
        maxVersion: 'TLSv1.2',
        rejectUnauthorized: true,
        headers: {
          Accept: options.accept ?? 'application/json',
          'User-Agent': APP_USER_AGENT,
          ...(payload
            ? {
                'Content-Type': 'application/json; charset=utf-8',
                'Content-Length': String(payload.byteLength)
              }
            : {})
        }
      },
      (res) => {
        const chunks: Buffer[] = []
        let totalBytes = 0
        let exceeded = false
        res.on('error', (err) => reject(err))
        res.on('data', (chunk: Buffer) => {
          if (exceeded) return
          totalBytes += chunk.byteLength
          if (totalBytes > MAX_RESPONSE_BYTES) {
            exceeded = true
            chunks.length = 0
            req.destroy(new Error('Resposta da SEFIN excedeu o limite máximo permitido.'))
            return
          }
          chunks.push(chunk)
        })
        res.on('end', () => {
          if (exceeded) return
          const bodyBuffer = Buffer.concat(chunks)
          const bodyText = bodyBuffer.toString('utf8')
          let json: unknown = null
          try {
            if (bodyText.trim().startsWith('{') || bodyText.trim().startsWith('[')) {
              json = JSON.parse(bodyText)
            }
          } catch {
            json = null
          }
          resolve({
            statusCode: res.statusCode ?? 0,
            headers: res.headers,
            bodyBuffer,
            bodyText,
            json
          })
        })
      }
    )

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error('Tempo limite esgotado na comunicação com a SEFIN Nacional.'))
    })

    req.on('error', (err) => {
      reject(err)
    })

    if (payload) {
      req.write(payload)
    }
    req.end()
  })
}

export class SefinClient {
  public async postDps(
    environment: AppEnvironment,
    signedDpsXml: string,
    certificate: A1Certificate
  ): Promise<HttpResponse> {
    const { sefinHost } = ENDPOINTS[environment]
    const dpsXmlGZipB64 = encodeXmlGzipBase64(signedDpsXml)
    return mtlsRequest({
      host: sefinHost,
      path: '/SefinNacional/nfse',
      method: 'POST',
      certificate,
      jsonBody: { dpsXmlGZipB64 }
    })
  }

  public async getDpsStatus(
    environment: AppEnvironment,
    dpsId: string,
    certificate: A1Certificate
  ): Promise<HttpResponse> {
    const { sefinHost } = ENDPOINTS[environment]
    return mtlsRequest({
      host: sefinHost,
      path: `/SefinNacional/dps/${encodeURIComponent(dpsId)}`,
      method: 'GET',
      certificate
    })
  }

  public async getNfseByKey(
    environment: AppEnvironment,
    accessKey: string,
    certificate: A1Certificate
  ): Promise<HttpResponse> {
    const { sefinHost } = ENDPOINTS[environment]
    return mtlsRequest({
      host: sefinHost,
      path: `/SefinNacional/nfse/${encodeURIComponent(accessKey)}`,
      method: 'GET',
      certificate
    })
  }

  public async postCancelEvent(
    environment: AppEnvironment,
    accessKey: string,
    signedEventXml: string,
    certificate: A1Certificate
  ): Promise<HttpResponse> {
    const { sefinHost } = ENDPOINTS[environment]
    const pedidoRegistroEventoXmlGZipB64 = encodeXmlGzipBase64(signedEventXml)
    return mtlsRequest({
      host: sefinHost,
      path: `/SefinNacional/nfse/${encodeURIComponent(accessKey)}/eventos`,
      method: 'POST',
      certificate,
      jsonBody: { pedidoRegistroEventoXmlGZipB64 }
    })
  }

  public async getCancelEvent(
    environment: AppEnvironment,
    accessKey: string,
    certificate: A1Certificate
  ): Promise<HttpResponse> {
    const { sefinHost } = ENDPOINTS[environment]
    return mtlsRequest({
      host: sefinHost,
      path: `/SefinNacional/nfse/${encodeURIComponent(accessKey)}/eventos/101101/1`,
      method: 'GET',
      certificate
    })
  }

  public async fetchDanfsePdf(
    environment: AppEnvironment,
    accessKey: string,
    certificate: A1Certificate
  ): Promise<HttpResponse> {
    const { adnHost } = ENDPOINTS[environment]
    return mtlsRequest({
      host: adnHost,
      path: `/danfse/${encodeURIComponent(accessKey)}`,
      method: 'GET',
      certificate,
      accept: 'application/pdf'
    })
  }

  public async testConnection(
    environment: AppEnvironment,
    certificate: A1Certificate
  ): Promise<ConnectionTestResult> {
    const started = Date.now()
    const { sefinHost } = ENDPOINTS[environment]
    try {
      // Probe a non-existent DPS id: if mTLS succeeds, SEFIN responds with 400/404 (not 401/403 or TLS error)
      const res = await mtlsRequest({
        host: sefinHost,
        path: '/SefinNacional/dps/DPS000000000000000000000000000000000000000000',
        method: 'GET',
        certificate,
        timeoutMs: 15_000
      })
      const latencyMs = Date.now() - started

      if (res.statusCode === 401 || res.statusCode === 403) {
        return {
          ok: false,
          environment,
          statusCode: res.statusCode,
          latencyMs,
          message: `Handshake TLS concluído, mas a SEFIN recusou o certificado (HTTP ${res.statusCode}).`
        }
      }

      if (res.statusCode >= 500) {
        return {
          ok: false,
          environment,
          statusCode: res.statusCode,
          latencyMs,
          message: `A SEFIN Nacional retornou indisponibilidade temporária (HTTP ${res.statusCode}).`
        }
      }

      return {
        ok: true,
        environment,
        statusCode: res.statusCode,
        latencyMs,
        message: `Conexão mTLS TLS 1.2 validada com ${sefinHost} em ${latencyMs} ms.`
      }
    } catch (err) {
      const latencyMs = Date.now() - started
      const message = err instanceof Error ? err.message : 'Falha desconhecida ao conectar à SEFIN.'
      return {
        ok: false,
        environment,
        latencyMs,
        message: `Falha na conexão mTLS com ${sefinHost}: ${message}`
      }
    }
  }
}
