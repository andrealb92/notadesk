# Contribuindo com o NotaDesk

Obrigado pelo interesse em contribuir com o **NotaDesk**! Toda ajuda — seja relatando bugs, melhorando a documentação ou enviando código — é muito bem-vinda.

Ao participar deste projeto, você concorda em seguir o nosso [Código de Conduta](./CODE_OF_CONDUCT.md).

---

## Pré-requisitos e Configuração Local

- **Node.js ≥ 22.14** (utiliza `node:sqlite` nativo, sem `node-gyp`).

```bash
# 1. Faça um fork e clone o repositório
git clone https://github.com/andrealb92/notadesk.git
cd notadesk

# 2. Instale as dependências
npm install

# 3. Inicie em modo desenvolvimento
npm run dev
```

### Scripts úteis

```bash
npm run typecheck   # Checagem de tipos (main, preload e renderer)
npm run lint        # ESLint (TypeScript + React Hooks)
npm run format      # Prettier (formatação)
npm test            # Testes automatizados (Vitest)
npm run build       # Build de produção (electron-vite)
```

---

## Regras Fiscais e de Segurança (Obrigatório)

> [!CAUTION]
>
> - **Teste emissões SEMPRE em Homologação (Produção Restrita)** (`sefin.producaorestrita.nfse.gov.br`). Nunca use o ambiente de Produção para testar alterações de desenvolvimento.
> - **NUNCA faça commit** de certificados digitais (`.pfx`, `.p12`, `.pem`, `.key`), bancos de dados (`.db`, `.sqlite`), senhas ou dados reais de contribuintes/tomadores (CNPJs, CPFs, XMLs ou DANFSes reais).
> - Para vulnerabilidades de segurança, **não abra uma issue pública** — siga as instruções em [SECURITY.md](./SECURITY.md).

### Publicação segura do repositório

- O hook de pré-commit (`.githooks/pre-commit`) e o job `security` do CI bloqueiam certificados, bancos, exportações
  fiscais, segredos e caminhos absolutos de máquina. Não use `git commit --no-verify` nesses casos.
- Rode `npm run audit:public` antes de qualquer commit/PR e `gitleaks git --redact` se tiver gitleaks instalado.
- Fixtures de XML/PDF só entram se forem **sintéticos**, com aviso no topo do arquivo, e o caminho adicionado à
  `ALLOWLIST` de `scripts/audit-public-repo.sh`.
- Issues, PRs e comentários nunca levam dado fiscal real: anonimize CPF/CNPJ, nomes, valores e chaves de acesso.
- Checklist completo (configuração do GitHub, rotina de release e resposta a incidente) em
  [docs/seguranca-do-repositorio.md](./docs/seguranca-do-repositorio.md).

---

## Como Abrir Issues

Antes de abrir uma issue, verifique se já existe alguma discussão semelhante em [Issues](https://github.com/andrealb92/notadesk/issues):

- **Bugs**: use o formulário _Relato de Bug_, descreva os passos para reproduzir, informe sistema operacional e versão do NotaDesk e remova/anonimize qualquer dado sensível.
- **Sugestões de recursos**: use o formulário _Sugestão de Recurso_, explicando o problema ou cenário fiscal atendido (referências a Notas Técnicas da NFS-e Nacional são muito úteis).

---

## Como Enviar Pull Requests

1. Crie uma branch descritiva a partir de `main` (ex.: `fix/reconciliacao-dps` ou `feat/exportacao-csv`).
2. Mantenha os PRs **pequenos e focados** em uma única mudança ou correção.
3. Escreva ou atualize **testes automatizados** (`vitest`) sempre que alterar regras de negócio, lógica fiscal, validação IPC ou código de segurança/cofre.
4. Antes de abrir o PR, garanta que todas as verificações passem localmente:
   ```bash
   npm run lint && npm run format:check && npm run typecheck && npm test && npm run build
   ```
5. Preencha o template do Pull Request descrevendo claramente o que foi alterado e como foi testado.
