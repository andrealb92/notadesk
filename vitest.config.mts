import { resolve } from 'path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@shared': resolve(__dirname, 'src/shared')
    }
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      reportsDirectory: 'coverage',
      include: [
        'src/main/nfse/**/*.ts',
        'src/main/db/**/*.ts',
        'src/main/security/**/*.ts',
        'src/main/updates.ts',
        'src/shared/**/*.ts'
      ],
      // index.ts/ipc.ts dependem do runtime do Electron e são cobertos por testes manuais/e2e.
      exclude: ['src/main/nfse/sefin.ts']
    }
  }
})
