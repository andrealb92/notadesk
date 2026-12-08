import type { NotadeskApi } from '@shared/types'

export function getApi(): NotadeskApi {
  if (!window.notadesk) {
    throw new Error('Bridge IPC do NotaDesk não disponível.')
  }
  return window.notadesk
}

export const api = new Proxy({} as NotadeskApi, {
  get(_target, prop: keyof NotadeskApi) {
    const real = getApi()
    return real[prop]
  }
})
