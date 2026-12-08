# NotaDesk

**NotaDesk** é um aplicativo desktop **open-source (Licença MIT)**, **local-first**, leve, seguro e multiplataforma (**macOS, Windows e Linux**) para emissão, consulta, download (XML e DANFSe) e cancelamento de **NFS-e no Padrão Nacional (SEFIN Nacional / `nfse.gov.br`)** — sem intermediários, sem mensalidade e sem terminal para o usuário final.

---

## Instalação

Baixe o instalador mais recente para o seu sistema operacional em [**GitHub Releases**](https://github.com/andrealb92/notadesk/releases):

- **macOS**: `.dmg` ou `.zip` (`arm64` Apple Silicon e `x64` Intel)
- **Windows**: instalador `.exe` (NSIS, `x64`)
- **Linux**: `.AppImage` ou `.deb` (`x64`)

### Observações por plataforma

- **macOS (Gatekeeper)**: os binários gerados via GitHub Releases ainda não possuem assinatura digital paga da Apple. Na primeira abertura, caso o macOS bloqueie o app, clique com o botão direito em **NotaDesk.app → Abrir** ou libere em **Ajustes do Sistema → Privacidade e Segurança**.
- **Windows (SmartScreen)**: sem certificado EV Code Signing, o Microsoft Defender SmartScreen pode exibir um aviso na primeira execução. Clique em **Mais informações → Executar assim mesmo** (ou compile localmente a partir do código-fonte).
- **Linux (Cofre do sistema / Keyring)**: o armazenamento nativo do certificado usa `libsecret` (`gnome-keyring` ou `kwallet`). Em ambientes sem keyring configurado, instale/habilite um provedor `libsecret` ou ative a **Senha Mestra** nas configurações de segurança do NotaDesk.

---

## Principais Recursos

- **Comunicação direta com a SEFIN Nacional & ADN**: conexão **mTLS (TLS 1.2)** nativa direto da sua máquina para `sefin.nfse.gov.br` e `adn.nfse.gov.br` (Produção e Homologação).
- **Motor Fiscal Padrão Nacional (NT 009/2026)**: montagem e assinatura XMLDSig da DPS via [`open-nfse`](https://github.com/fm-s/open-nfse) com suporte a emissor **CNPJ e CPF**, tomador **CPF e CNPJ** e regras de `totTrib` para **ME/EPP (Simples Nacional)**, **MEI** e **Não Optante**.
- **Anti-duplicidade & Reconciliação**: reserva atômica de `nDPS`, gravação prévia em estado `processing` e reconciliação via `GET /dps/{dps_id}` + `GET /nfse/{chave}` com janela de segurança de 15 minutos.
- **Cancelamento Oficial (`101101`)**: evento assinado com o certificado A1 e verificação idempotente.
- **DANFSe (PDF) & Exportação Contábil**: download do PDF oficial no ADN com cache local no SQLite, download individual de XML e **exportação mensal em `.zip` (XMLs + resumo `.csv`)** pronta para a contabilidade.
- **Arquitetura "Cofre Local" (Zero-Cloud)**:
  - Banco único em SQLite nativo (`node:sqlite` em modo WAL, permissão `0600`).
  - Certificado A1 (`.pfx`/`.p12`) e senha cifrados em repouso com **AES-256-GCM** e chave mestra protegida pelo cofre nativo do sistema operacional (`safeStorage` — Keychain / DPAPI / Secret Service).
  - Camada extra opcional de **Senha Mestra** (`scrypt` + bloqueio automático por inatividade).
- **Produtividade**: multi-emissor (vários CNPJs/CPFs), cadastro e autocomplete de tomadores, modelos de serviço reutilizáveis, clonagem/reemissão em 1 clique e backup/restauração do banco `.db`.

---

## Desenvolvimento

### Pré-requisitos
- **Node.js ≥ 22.14** (utiliza `node:sqlite` nativo, sem `node-gyp` ou compilação nativa).

### Comandos

```bash
# Instalar dependências
npm install

# Rodar em modo desenvolvimento
npm run dev

# Checagem de tipos (main, preload e renderer)
npm run typecheck

# Rodar testes automatizados (Vitest)
npm test

# Build de produção
npm run build

# Gerar instaladores
npm run dist:mac    # macOS (.dmg + .zip, arm64 + x64)
npm run dist:win    # Windows (.exe NSIS)
npm run dist:linux  # Linux (.AppImage + .deb)
```

---

## Escopo Fiscal Atual

- Prestação no mesmo município do emissor (`cLocPrestacao = cLocEmi`).
- Operação tributável sem retenção de ISSQN na fonte (`tribISSQN = OperacaoTributavel`, `tpRetISSQN = NaoRetido`).
- Numeração de DPS (`nDPS`) e histórico isolados por ambiente (**Homologação** e **Produção**).

---

## Segurança & Privacidade

- Nenhum dado fiscal, tomador ou certificado é enviado para servidores de terceiros.
- O Electron roda com `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` e Content Security Policy (CSP) estrita.
- Toda comunicação entre interface e processo principal passa por IPC tipado com validação via `zod`.
- Veja [SECURITY.md](./SECURITY.md) para informações sobre reporte responsável de vulnerabilidades.

### Backup & Portabilidade

- No modo padrão de cofre do sistema operacional (`system`), a chave que protege os certificados A1 fica vinculada ao usuário e à máquina atual (Keychain / DPAPI / Secret Service). Ao restaurar um backup `.db` em outro computador, histórico, emissores, tomadores e modelos são preservados, mas será necessário **reimportar o certificado A1**.
- Para gerar um **backup portável entre máquinas** (preservando também os certificados cifrados), ative a **Senha Mestra** antes de exportar o backup.

---

## Aviso Legal e Fiscal

O emissor e/ou sua contabilidade são inteiramente responsáveis pela conferência e exatidão de todos os dados fiscais informados — incluindo códigos de tributação (`cTribNac`, `cTribMun`), enquadramento no Simples Nacional/MEI, alíquotas e regras municipais vigentes. Este software é fornecido **"como está" ("as is")**, sob a licença MIT, sem garantias expressas ou implícitas de natureza fiscal, contábil ou jurídica.

---

## Contribuindo

Contribuições são muito bem-vindas! Antes de abrir uma issue ou pull request, consulte o guia em [CONTRIBUTING.md](./CONTRIBUTING.md) e o nosso [Código de Conduta](./CODE_OF_CONDUCT.md).

---

## Licença

Distribuído sob a licença **MIT**. Veja [LICENSE](./LICENSE) para mais detalhes.
