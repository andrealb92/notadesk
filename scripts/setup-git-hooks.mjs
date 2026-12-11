import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync } from 'node:fs'

// Instala os hooks do repo (core.hooksPath) após `npm install` / `npm ci`.
// Silencioso fora de um checkout git (ex.: instalação empacotada).
if (!existsSync('.git')) {
  process.exit(0)
}

try {
  execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { stdio: 'ignore' })
  chmodSync('.githooks/pre-commit', 0o755)
} catch {
  // Nunca falha a instalação de dependências por causa do hook.
}
