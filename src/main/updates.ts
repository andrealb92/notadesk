import https from 'node:https'
import type { UpdateCheckResult } from '@shared/types'
import { APP_USER_AGENT, APP_VERSION } from '@shared/version'

const RELEASES_API_URL = 'https://api.github.com/repos/andrealb92/notadesk/releases/latest'
const RELEASES_PAGE_URL = 'https://github.com/andrealb92/notadesk/releases/latest'
const MAX_RESPONSE_BYTES = 512 * 1024

interface GitHubReleasePayload {
  tag_name?: unknown
  html_url?: unknown
  name?: unknown
}

interface ParsedVersion {
  core: [number, number, number]
  prerelease: string | null
}

function parseVersion(raw: string): ParsedVersion {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/.exec(raw.trim())
  if (!match) {
    return { core: [0, 0, 0], prerelease: null }
  }
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    prerelease: match[4] ?? null
  }
}

/** Compara versões SemVer simples. Retorna >0 se `a` for mais nova que `b`. */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a)
  const right = parseVersion(b)

  for (let i = 0; i < 3; i += 1) {
    if (left.core[i] !== right.core[i]) {
      return left.core[i] - right.core[i]
    }
  }

  // Sem pré-release é mais recente que com pré-release (1.0.0 > 1.0.0-beta).
  if (left.prerelease === right.prerelease) return 0
  if (left.prerelease === null) return 1
  if (right.prerelease === null) return -1
  return left.prerelease.localeCompare(right.prerelease)
}

/** Só aceita URLs de release do próprio repositório (evita abrir qualquer link externo). */
export function isReleaseUrl(raw: string): boolean {
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || url.hostname !== 'github.com') return false
    return url.pathname.startsWith('/andrealb92/notadesk/releases')
  } catch {
    return false
  }
}

function fetchLatestRelease(timeoutMs: number): Promise<GitHubReleasePayload> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      RELEASES_API_URL,
      {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': APP_USER_AGENT
        }
      },
      (res) => {
        const statusCode = res.statusCode ?? 0
        const chunks: Buffer[] = []
        let total = 0
        let exceeded = false

        res.on('error', reject)
        res.on('data', (chunk: Buffer) => {
          if (exceeded) return
          total += chunk.byteLength
          if (total > MAX_RESPONSE_BYTES) {
            exceeded = true
            req.destroy(new Error('Resposta do GitHub excedeu o limite permitido.'))
            return
          }
          chunks.push(chunk)
        })
        res.on('end', () => {
          if (exceeded) return
          if (statusCode < 200 || statusCode >= 300) {
            reject(new Error(`O GitHub respondeu HTTP ${statusCode} ao verificar atualizações.`))
            return
          }
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as GitHubReleasePayload)
          } catch {
            reject(new Error('Resposta inválida do GitHub ao verificar atualizações.'))
          }
        })
      }
    )

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error('Tempo esgotado ao verificar atualizações no GitHub.'))
    })
    req.on('error', reject)
  })
}

/**
 * Verificação manual de atualização: consulta pública à API de releases do GitHub.
 * Não envia dados fiscais, identificador de usuário nem telemetria.
 */
export async function checkForUpdate(timeoutMs = 8_000): Promise<UpdateCheckResult> {
  const payload = await fetchLatestRelease(timeoutMs)
  const tag = typeof payload.tag_name === 'string' ? payload.tag_name.trim() : ''
  if (!tag) {
    throw new Error('O GitHub não retornou uma versão válida para a release mais recente.')
  }

  const latestVersion = tag.replace(/^v/i, '')
  const releaseUrl =
    typeof payload.html_url === 'string' && isReleaseUrl(payload.html_url) ? payload.html_url : RELEASES_PAGE_URL

  return {
    currentVersion: APP_VERSION,
    latestVersion,
    available: compareVersions(latestVersion, APP_VERSION) > 0,
    releaseUrl
  }
}
