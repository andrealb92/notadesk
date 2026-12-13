# AGENTS.md — NotaDesk

Instruções para agentes de código (Codex, Claude Code, OpenCode e afins) trabalhando neste repositório.
Leia antes de qualquer mudança.

## Projeto

Aplicativo desktop Electron + React 19 + TypeScript strict para emissão, consulta, download e cancelamento de
NFS-e no Padrão Nacional (SEFIN Nacional). 100% local-first: não há backend, telemetria, analytics nem envio de
dados a terceiros. O único tráfego de rede é mTLS direto para `sefin.nfse.gov.br` / `adn.nfse.gov.br` (e ambientes de
produção restrita).

```
src/main        processo principal (SQLite, cofre, NFS-e, IPC)
src/preload     bridge tipado (contextIsolation)
src/renderer    React (nunca acessa rede/Node diretamente)
src/shared      tipos compartilhados
tests           Vitest
```

## Comandos

```bash
npm install          # instala e configura .githooks (core.hooksPath)
npm run dev
npm run typecheck
npm run lint
npm run format:check
npm test
npm run test:coverage # relatório de cobertura (text + html em coverage/)
npm run build
npm run audit:public # auditoria de publicação (obrigatória antes de commit)
```

## Regras de segurança e privacidade (não negociáveis)

- **Nunca** versione certificados (`.pfx`, `.p12`, `.pem`, `.key`, `.crt`, `.cer`), senhas, tokens, `.env` reais,
  bancos (`*.db`, `*.sqlite*`), backups/dumps, XML/PDF/DANFSe/CSV fiscais reais, prints com CPF/CNPJ de cliente,
  ou artefatos de build (`out/`, `release/`).
- **Nunca** imprima segredo em terminal, log, teste, issue ou PR. Não use `cat .env`, `echo $TOKEN`,
  `op read` visível, `op item get --reveal`. Para conferir variável, teste apenas existência.
- Dados de teste são **sintéticos**: CNPJ/CPF com dígito verificador válido porém fictício, nomes como
  "Empresa Teste LTDA", certificado A1 gerado em runtime (padrão de `tests/service.test.ts`). Emissão de teste
  somente em Homologação (Produção Restrita).
- Fixtures de XML/PDF só entram se forem fabricados, com comentário no topo dizendo que são sintéticos, e o caminho
  precisa estar na `ALLOWLIST` de `scripts/audit-public-repo.sh`.
- Não adicione caminho absoluto de máquina (`/Users/...`, `C:\Users\...`) em código, teste, doc ou config.
- Não adicione telemetria, analytics, crash reporting ou qualquer chamada de rede no renderer. A CSP proíbe
  `connect-src` e isso não deve ser afrouxado sem decisão explícita do mantenedor.
- Nunca enfraqueça: `contextIsolation`, `sandbox`, validação de origem do IPC, validação `zod`, criptografia do
  cofre (AES-256-GCM/scrypt), limites de tamanho de upload/resposta ou sanitização de nomes de arquivo.
- Não registre nem exponha `pfxBase64`, senha do certificado, chave mestra ou conteúdo de `.db` em logs/erros.

## Antes de commitar / abrir PR

1. `npm run lint && npm run format:check && npm run typecheck && npm test`
2. `npm run audit:public` (o hook de pré-commit roda automaticamente, salvo `--no-verify`).
3. `git diff --staged` revisado linha a linha.
4. Se algum arquivo for bloqueado por ser necessário e sintético, adicione-o à `ALLOWLIST` do script **com
   justificativa** no mesmo commit.

## Convenções

- Código e identificadores em inglês; textos de UI, mensagens de erro e documentação em PT-BR.
- Sem ponto e vírgula, aspas simples, 2 espaços, largura ~120 (Prettier cuida).
- Erros de IPC: handlers que retornam dados usam `safeInvoke` quando a falha precisa virar mensagem amigável.
- Toda regra fiscal nova precisa de teste em Vitest e referência à Nota Técnica aplicável no comentário/PR.
- Commits em Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `test:`).

## Segurança do repositório

Configurações manuais do GitHub, rotina de revisão e resposta a incidente vazado estão em
[docs/seguranca-do-repositorio.md](docs/seguranca-do-repositorio.md). Vulnerabilidades: ver
[SECURITY.md](SECURITY.md), nunca issue pública.

## Documentação

Índice em [docs/README.md](docs/README.md): [Guia de uso](docs/guia-de-uso.md) (usuário final),
[Arquitetura](docs/arquitetura.md) (fronteiras, cofre, fluxos fiscais, modelo de dados e modelo de ameaças) e
[Release](docs/release.md) (processo, assinatura e atualização). Mudança visível ao usuário ou regra fiscal precisa
atualizar o documento correspondente **e** o [CHANGELOG.md](CHANGELOG.md) no mesmo PR.
