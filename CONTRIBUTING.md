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
npm test            # Testes automatizados (Vitest)
npm run build       # Build de produção (electron-vite)
```

---

## Regras Fiscais e de Segurança (Obrigatório)

> [!CAUTION]
> - **Teste emissões SEMPRE em Homologação (Produção Restrita)** (`sefin.producaorestrita.nfse.gov.br`). Nunca use o ambiente de Produção para testar alterações de desenvolvimento.
> - **NUNCA faça commit** de certificados digitais (`.pfx`, `.p12`, `.pem`, `.key`), bancos de dados (`.db`, `.sqlite`), senhas ou dados reais de contribuintes/tomadores (CNPJs, CPFs, XMLs ou DANFSes reais).
> - Para vulnerabilidades de segurança, **não abra uma issue pública** — siga as instruções em [SECURITY.md](./SECURITY.md).

---

## Como Abrir Issues

Antes de abrir uma issue, verifique se já existe alguma discussão semelhante em [Issues](https://github.com/andrealb92/notadesk/issues):

- **Bugs**: use o formulário *Relato de Bug*, descreva os passos para reproduzir, informe sistema operacional e versão do NotaDesk e remova/anonimize qualquer dado sensível.
- **Sugestões de recursos**: use o formulário *Sugestão de Recurso*, explicando o problema ou cenário fiscal atendido (referências a Notas Técnicas da NFS-e Nacional são muito úteis).

---

## Como Enviar Pull Requests

1. Crie uma branch descritiva a partir de `main` (ex.: `fix/reconciliacao-dps` ou `feat/exportacao-csv`).
2. Mantenha os PRs **pequenos e focados** em uma única mudança ou correção.
3. Escreva ou atualize **testes automatizados** (`vitest`) sempre que alterar regras de negócio, lógica fiscal, validação IPC ou código de segurança/cofre.
4. Antes de abrir o PR, garanta que todas as verificações passem localmente:
   ```bash
   npm run typecheck && npm test && npm run build
   ```
5. Preencha o template do Pull Request descrevendo claramente o que foi alterado e como foi testado.
