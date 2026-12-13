import { describe, expect, it } from 'vitest'
import { compareVersions, isReleaseUrl } from '../src/main/updates'

describe('compareVersions', () => {
  it('compares numeric cores and ignores the leading v', () => {
    expect(compareVersions('1.1.0', '1.0.1')).toBeGreaterThan(0)
    expect(compareVersions('v1.0.1', '1.0.1')).toBe(0)
    expect(compareVersions('1.0.0', '1.0.1')).toBeLessThan(0)
    expect(compareVersions('1.10.0', '1.9.9')).toBeGreaterThan(0)
  })

  it('treats a pre-release as older than the final release', () => {
    expect(compareVersions('1.1.0', '1.1.0-beta')).toBeGreaterThan(0)
    expect(compareVersions('1.1.0-beta', '1.1.0')).toBeLessThan(0)
    expect(compareVersions('1.1.0-beta.2', '1.1.0-beta.1')).toBeGreaterThan(0)
  })

  it('is defensive against malformed versions', () => {
    expect(compareVersions('', '0.0.0')).toBe(0)
    expect(compareVersions('not-a-version', '1.0.0')).toBeLessThan(0)
  })
})

describe('isReleaseUrl', () => {
  it('accepts only https release URLs from the official repository', () => {
    expect(isReleaseUrl('https://github.com/andrealb92/notadesk/releases/tag/v1.1.0')).toBe(true)
    expect(isReleaseUrl('https://github.com/andrealb92/notadesk/releases/latest')).toBe(true)
  })

  it('rejects other hosts, protocols and repositories', () => {
    expect(isReleaseUrl('https://github.com/outro/repo/releases/tag/v1.1.0')).toBe(false)
    expect(isReleaseUrl('http://github.com/andrealb92/notadesk/releases/tag/v1.1.0')).toBe(false)
    expect(isReleaseUrl('https://evil.example/andrealb92/notadesk/releases')).toBe(false)
    expect(isReleaseUrl('not a url')).toBe(false)
  })
})
