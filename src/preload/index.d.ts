import type { NotadeskApi } from '@shared/types'

declare global {
  interface Window {
    notadesk: NotadeskApi
  }
}

export {}
