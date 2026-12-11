#!/usr/bin/env bash
#
# Auditoria de publicação do NotaDesk.
#
# Barra arquivos que nunca devem existir em um repositório público (certificados,
# bancos, dados fiscais, artefatos de build) antes do commit ou no CI.
#
# Uso:
#   bash scripts/audit-public-repo.sh          # audita tudo que está versionado
#   bash scripts/audit-public-repo.sh staged   # audita o que está no índice (pre-commit)
#
# Saída: lista de problemas e exit code 1 se algo bloquear.
# Se um arquivo for intencional e sintético (ex.: fixture de teste), adicione o
# caminho em ALLOWLIST abaixo e justifique no próprio commit.

set -uo pipefail

mode="${1:-all}"
case "$mode" in
  all | staged) ;;
  *)
    echo "uso: $0 [all|staged]" >&2
    exit 2
    ;;
esac

git rev-parse --is-inside-work-tree >/dev/null 2>&1 || {
  echo "Erro: não é um repositório git." >&2
  exit 2
}

# Arquivos que podem conter exemplos de padrões sensíveis (documentação/auditoria).
ALLOWLIST=(
  "AGENTS.md"
  "CONTRIBUTING.md"
  "README.md"
  "SECURITY.md"
  "docs/seguranca-do-repositorio.md"
  ".github/PULL_REQUEST_TEMPLATE.md"
  ".githooks/pre-commit"
  "scripts/audit-public-repo.sh"
)

status=0
problem() { printf '  \033[31m✗\033[0m %s\n' "$1"; status=1; }
warning() { printf '  \033[33m!\033[0m %s\n' "$1"; }

allowlisted() {
  local candidate="$1" allowed
  for allowed in "${ALLOWLIST[@]}"; do
    [ "$candidate" = "$allowed" ] && return 0
  done
  return 1
}

files=()
while IFS= read -r file; do
  [ -n "$file" ] && files+=("$file")
done < <(
  if [ "$mode" = "staged" ]; then
    git diff --cached --name-only --diff-filter=ACMR
  else
    git ls-files
  fi
)

if [ "${#files[@]}" -eq 0 ]; then
  echo "Auditoria de publicação: nada para checar."
  exit 0
fi

echo "Auditoria de publicação (modo: $mode, ${#files[@]} arquivo(s))"

for file in "${files[@]}"; do
  lower="$(printf '%s' "$file" | tr '[:upper:]' '[:lower:]')"

  # 1. Extensões proibidas (certificados, bancos, segredos, artefatos).
  if [[ "$lower" =~ \.(pfx|p12|pem|key|crt|cer|p7b|db|sqlite|sqlite3|dump|bak|sql|zip|dmg|exe|msi|appimage|deb|rpm|blockmap|log|tsbuildinfo)$ ]] ||
    [[ "$lower" =~ \.db-(wal|shm|journal)$ ]] ||
    [[ "$lower" =~ \.env($|\.) && "$file" != *".env.example" ]]; then
    problem "$file (tipo de arquivo proibido em repo público)"
    continue
  fi

  # 2. Diretórios e nomes proibidos.
  if [[ "$lower" =~ ^out/ || "$lower" =~ ^release/ || "$lower" =~ ^coverage/ || "$lower" =~ (^|/)tmp-danfse/ ]] ||
    [[ "$file" == ".DS_Store" || "$file" == */".DS_Store" ]]; then
    problem "$file (artefato local/build não deve ser versionado)"
    continue
  fi

  # 3. Documentos fiscais reais / exportações do app.
  if [[ "$lower" =~ (nfse|danfse|dps)[^/]*\.(xml|pdf)$ ]] || [[ "$lower" =~ \.(pdf|csv)$ ]] ||
    [[ "$lower" =~ ^(nfse_|danfse_|notadesk_.*\.zip|resumo_.*\.csv) ]]; then
    problem "$file (documento fiscal/exportação — use fixture sintético com allowlist explícita)"
    continue
  fi

  # 4. Tamanho suspeito (dados embutidos, binários inesperados).
  [ -f "$file" ] || continue
  size="$(wc -c <"$file" | tr -d ' ')"
  if [ "$size" -gt 3145728 ]; then
    warning "$file ($size bytes) — confirme que não é banco/dado embutido"
  fi

  # 5. Conteúdo: segredos e caminhos absolutos de máquina.
  allowlisted "$file" && continue
  if grep -IqE -- '-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----|-----BEGIN CERTIFICATE-----' "$file"; then
    problem "$file (chave/certificado embutido)"
  fi
  if grep -IqE -- 'gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{35}|sk-[A-Za-z0-9]{20,}' "$file"; then
    problem "$file (token de API/credencial embutida)"
  fi
  if grep -IqE -- '/Users/[A-Za-z0-9._-]+/|/home/[A-Za-z0-9._-]+/|[A-Za-z]:\\Users\\' "$file"; then
    problem "$file (caminho absoluto de máquina)"
  fi
done

if [ "$status" -ne 0 ]; then
  echo
  echo "Publicação bloqueada. Remova os itens acima (ou adicione justificativa na ALLOWLIST do script)."
  exit 1
fi

echo "OK: nenhum arquivo proibido encontrado."
