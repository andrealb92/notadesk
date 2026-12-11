# Contribuindo com o NotaDesk

Obrigado pelo interesse em contribuir com o **NotaDesk**! Toda ajuda — seja relatando bugs, melhorando a documentação ou enviando código — é muito bem-vinda.

Ao participar deste projeto, você concorda em seguir o nosso [Código de Conduta](./CODE_OF_CONDUCT.md). Instruções operacionais para agentes de código (Codex, Claude Code, OpenCode e afins) ficam em [`AGENTS.md`](./AGENTS.md) — pessoas são igualmente bem-vindas a lê-las.

Documentação de referência: [Guia de uso](./docs/guia-de-uso.md) (usuário final) · [Arquitetura](./docs/arquitetura.md) (desenvolvedores) · [Índice de docs](./docs/README.md).

---

## Índice

- [Pré-requisitos e configuração local](#pré-requisitos-e-configuração-local)
- [Comandos úteis](#comandos-úteis)
- [Estrutura do repositório](#estrutura-do-repositório)
- [Regras fiscais e de segurança (obrigatório)](#regras-fiscais-e-de-segurança-obrigatório)
- [Convenções](#convenções)
- [Como abrir issues](#como-abrir-issues)
- [Como enviar pull requests](#como-enviar-pull-requests)

---

## Pré-requisitos e configuração local

- **Node.js ≥ 22.14** (usa o `node:sqlite` nativo, sem `node-gyp` nem compilação nativa).

```bash
# 1. Faça um fork e clone o repositório
git clone https://github.com/andrealb92/notadesk.git
cd notadesk

# 2. Instale as dependências (também configura os hooks do Git em .githooks)
npm install

# 3. Inicie em modo desenvolvimento
npm run dev
```

Não é necessário nenhum certificado real para desenvolver ou rodar os testes: os testes geram um certificado A1 sintético em runtime (padrão em `tests/service.test.ts`). Para testar o app manualmente contra a SEFIN, use **somente Homologação (Produção Restrita)** e um certificado de teste — nunca um A1 de produção com dados de cliente.

## Comandos úteis

| Comando                                        | O que faz                                                                                  |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `npm run dev`                                  | Electron + Vite em desenvolvimento (com HMR no renderer)                                   |
| `npm run typecheck`                            | Checagem de tipos do main/preload (`tsconfig.node`) e do renderer (`tsconfig.web`)         |
| `npm run lint`                                 | ESLint (TypeScript + React Hooks); correção automática com `npm run lint:fix`              |
| `npm run format`                               | Prettier em modo escrita; `npm run format:check` apenas verifica                           |
| `npm test`                                     | Testes Vitest (unitários/integração, dados sintéticos); `npm run test:watch` em modo watch |
| `npm run audit:public`                         | Auditoria anti-vazamento de arquivos proibidos/segredos (obrigatória antes de commit)      |
| `npm run build`                                | Build de produção (`electron-vite build`)                                                  |
| `npm run dist:mac` / `dist:win` / `dist:linux` | Gerar instaladores por plataforma (electron-builder)                                       |

Para rodar um único arquivo de teste: `npx vitest run tests/dps.test.ts`. Para um teste por nome: `npx vitest run -t "totTrib"`.

## Estrutura do repositório

```text
src/main       processo principal: SQLite, cofre, NFS-e (SEFIN/ADN), IPC validado
src/preload    bridge tipada e mínima (contextIsolation)
src/renderer   React 19: telas Emitir, Notas, Tomadores, Serviços e Configurações
src/shared     tipos compartilhados (contrato da API entre renderer e main)
tests          Vitest — dados 100% sintéticos, certificado gerado em runtime
docs           guias e arquitetura (índice em docs/README.md)
```

O desenho completo — fronteiras de segurança, fluxo de emissão anti-duplicidade, cofre e modelo de dados — está em [`docs/arquitetura.md`](./docs/arquitetura.md). Leia-o antes de mexer em `src/main/nfse/`, `src/main/security/` ou nos handlers de IPC.

---

## Regras fiscais e de segurança (obrigatório)

> [!CAUTION]
>
> - **Teste emissões SEMPRE em Homologação (Produção Restrita)** (`sefin.producaorestrita.nfse.gov.br`). Nunca use o ambiente de Produção para testar alterações de desenvolvimento.
> - **NUNCA faça commit** de certificados digitais (`.pfx`, `.p12`, `.pem`, `.key`, `.crt`, `.cer`), bancos de dados (`.db`, `.sqlite`), backups, senhas/tokens, arquivos `.env` reais, artefatos de build (`out/`, `release/`) ou dados reais de contribuintes/tomadores (CNPJs, CPFs, XMLs, DANFSes ou CSVs fiscais reais, prints).
> - Para vulnerabilidades de segurança, **não abra uma issue pública** — siga as instruções em [SECURITY.md](./SECURITY.md).

- **Nunca enfraqueça** `contextIsolation`, `sandbox`, a validação de origem do IPC, a validação `zod`, a criptografia do cofre (AES-256-GCM/`scrypt`), os limites de tamanho de upload/resposta ou a sanitização de nomes de arquivo. Se uma mudança precisar tocar nisso, explique a justificativa no PR para decisão explícita do mantenedor.
- **Não adicione telemetria, analytics, crash reporting nem chamadas de rede no renderer.** A CSP de produção proíbe `connect-src` e isso não deve ser afrouxado sem decisão explícita.
- **Dados de teste são sintéticos:** CNPJ/CPF fictícios com dígito verificador válido, nomes como “Empresa Teste LTDA”, certificado A1 gerado em runtime. Fixtures de XML/PDF só entram se forem fabricadas, com comentário no topo do arquivo avisando que são sintéticas, e o caminho precisa estar na `ALLOWLIST` de `scripts/audit-public-repo.sh` (com justificativa no mesmo commit).
- **Não registre nem exponha** `pfxBase64`, senha do certificado, chave mestra ou conteúdo do `.db` em logs, erros ou mensagens.
- **Não adicione caminho absoluto de máquina** (`/Users/...`, `C:\Users\...`) em código, teste, doc ou config.
- Toda **regra fiscal nova** precisa de teste em Vitest e referência à Nota Técnica aplicável no comentário do código ou na descrição do PR.

### Publicação segura do repositório

- O hook de pré-commit (`.githooks/pre-commit`, instalado pelo `npm install`) e o job `security` do CI bloqueiam certificados, bancos, exportações fiscais, segredos e caminhos absolutos de máquina. Não use `git commit --no-verify` nesses casos.
- Rode `npm run audit:public` antes de qualquer commit/PR e `gitleaks git --redact` se tiver o gitleaks instalado.
- Issues, PRs e comentários nunca levam dado fiscal real: anonimize CPF/CNPJ, nomes, valores e chaves de acesso.
- Checklist completo (configuração do GitHub, rotina de release e resposta a incidente) em [`docs/seguranca-do-repositorio.md`](./docs/seguranca-do-repositorio.md).

---

## Convenções

- **Idioma:** código e identificadores em inglês; textos de UI, mensagens de erro e documentação em **PT-BR**.
- **Estilo:** sem ponto e vírgula, aspas simples, 2 espaços, largura ~120 — quem cuida é o Prettier (`npm run format`). Rode `npm run format:check` antes de enviar.
- **Tipagem estrita:** nada de `any` para contornar erro de tipo; ajuste o contrato em `src/shared/types.ts` quando a API entre processos mudar.
- **IPC:** handlers que retornam dados usam `safeInvoke` quando a falha precisa virar mensagem amigável (sem vazar pilha/segredo).
- **Commits:** Conventional Commits em inglês ou português consistente com o histórico — `feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `test:` — com mensagens curtas e no imperativo.
- **Documentação:** ao mudar comportamento visível ao usuário (fluxos, limites, escopo fiscal), atualize o documento correspondente ([Guia de uso](./docs/guia-de-uso.md), [Arquitetura](./docs/arquitetura.md) ou o [README](./README.md)) no mesmo PR.

---

## Como abrir issues

Antes de abrir uma issue, verifique se já existe alguma discussão semelhante em [Issues](https://github.com/andrealb92/notadesk/issues):

- **Bugs:** use o formulário _Relato de Bug_ (`.github/ISSUE_TEMPLATE/bug_report.yml`): passos mínimos para reproduzir, sistema operacional, versão do app, ambiente NFS-e (Homologação/Produção) e mensagens de erro **anonimizadas**.
- **Sugestões de recurso:** use o formulário _Sugestão de Recurso_: o problema ou cenário fiscal atendido, a solução imaginada e, sempre que possível, referências a Notas Técnicas do Padrão Nacional.
- **Vulnerabilidades de segurança:** nunca por issue pública — veja [SECURITY.md](./SECURITY.md).

Em qualquer relato, **nunca anexe** `.pfx`/`.p12`, senhas, bancos `.db` ou XML/PDF reais com dados de terceiros.

---

## Como enviar pull requests

1. Crie uma branch descritiva a partir de `main` (ex.: `fix/reconciliacao-dps`, `feat/exportacao-csv`, `docs/guia-troubleshooting`).
2. Mantenha os PRs **pequenos e focados** em uma única mudança ou correção; mudanças fiscais, de segurança e de UI, idealmente, em PRs separados.
3. Escreva ou atualize **testes automatizados** (`vitest`) sempre que alterar regras de negócio, lógica fiscal, validação de IPC ou o código de segurança/cofre.
4. Antes de abrir o PR, garanta que tudo passa localmente:

   ```bash
   npm run lint && npm run format:check && npm run typecheck && npm test && npm run build && npm run audit:public
   ```

5. Revise o `git diff --staged` linha a linha (o hook de pré-commit roda a auditoria, salvo `--no-verify`).
6. Preencha o template do Pull Request (`.github/PULL_REQUEST_TEMPLATE.md`) descrevendo o que mudou, como foi testado e — quando houver emissão/cancelamento manual — confirme que o teste foi feito **exclusivamente em Homologação**.
7. Se o PR tocar em escopo fiscal ou limites de segurança, inclua a referência à Nota Técnica/decisão correspondente na descrição.
