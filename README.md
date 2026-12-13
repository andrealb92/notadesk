# NotaDesk

[![CI](https://github.com/andrealb92/notadesk/actions/workflows/ci.yml/badge.svg)](https://github.com/andrealb92/notadesk/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/andrealb92/notadesk)](https://github.com/andrealb92/notadesk/releases)
[![Licença: MIT](https://img.shields.io/badge/Licença-MIT-blue.svg)](./LICENSE)
[![Node.js ≥ 22.14](https://img.shields.io/badge/Node.js-%E2%89%A5%2022.14-339933.svg)](https://nodejs.org/)

Aplicativo desktop **open-source (licença MIT)**, **local-first** e multiplataforma (**macOS, Windows e Linux**) para emitir, consultar, baixar e cancelar **NFS-e no Padrão Nacional (SEFIN Nacional / `nfse.gov.br`)** — direto da sua máquina, com o seu certificado A1, sem intermediários, sem mensalidade e sem precisar usar o terminal.

> **Para quem é:** profissionais autônomos (CPF) e pequenas empresas (CNPJ) que emitem NFS-e com frequência e querem um fluxo simples, privado e gratuito, sem depender de um portal web ou de um serviço pago por nota.
>
> **Para quem não é (ainda):** operações com retenção de ISSQN na fonte, prestação em município diferente do emissor ou regimes especiais de tributação. Veja o [escopo fiscal atual](#escopo-fiscal-atual-e-limitações).

---

## Índice

- [Principais recursos](#principais-recursos)
- [Instalação](#instalação)
- [Primeiros passos](#primeiros-passos)
- [Escopo fiscal atual e limitações](#escopo-fiscal-atual-e-limitações)
- [Segurança e privacidade](#segurança-e-privacidade)
- [Backup e portabilidade](#backup-e-portabilidade)
- [Solução de problemas](#solução-de-problemas)
- [Desenvolvimento](#desenvolvimento)
- [Documentação](#documentação)
- [Contribuindo](#contribuindo)
- [Aviso legal e fiscal](#aviso-legal-e-fiscal)
- [Licença](#licença)

---

## Principais recursos

### Emissão e cancelamento

- **Comunicação direta com a SEFIN Nacional e o ADN** via mTLS (TLS 1.2) da sua máquina para `sefin.nfse.gov.br` / `adn.nfse.gov.br` — em Produção e em Homologação (Produção Restrita).
- **DPS montada e assinada (XMLDSig)** com a biblioteca [`open-nfse`](https://github.com/fm-s/open-nfse), com suporte a emissor **CNPJ e CPF**, tomador **CPF e CNPJ** e regras de `totTrib` para **Não Optante**, **MEI** e **ME/EPP (Simples Nacional)**.
- **Anti-duplicidade e reconciliação:** reserva atômica do número de DPS (`nDPS`), gravação prévia em estado `processing` e reconciliação via `GET /dps/{dps_id}` + `GET /nfse/{chave}` — manual ou automática em segundo plano, com janela de segurança de 15 minutos antes de reemitir, para não gerar nota duplicada quando a comunicação falha no meio do caminho.
- **Cancelamento oficial (evento `101101`)** assinado com o certificado A1, com justificativa codificada (`Erro na emissão`, `Serviço não prestado` ou `Outros`) e verificação idempotente na SEFIN.

### Consulta e documentos

- Histórico de notas por emissor, com filtros por status, ambiente, mês e busca (tomador, documento, número, chave de acesso).
- **Download do XML** oficial e da **DANFSe (PDF)** do ADN, com cache local no SQLite.
- **Exportação mensal para a contabilidade** em `.zip`: XMLs das notas emitidas/canceladas no mês + resumo em `.csv` (ponto-e-vírgula, BOM UTF-8, valores em formato pt-BR).
- Link para a **consulta pública** da NFS-e (`nfse.gov.br/ConsultaPublica`) a partir da chave de acesso.

### Organização

- **Multi-emissor:** vários CNPJs/CPFs cadastrados, com ambiente (Homologação/Produção) e numeração de DPS isolados por emissor e por ambiente.
- **Cadastro de tomadores** com autocomplete na emissão (CPF/CNPJ validados com dígito verificador).
- **Modelos de serviço reutilizáveis** (código de tributação, descrição e valor padrão).
- **Clonagem/reemissão em 1 clique** a partir de uma nota existente.
- **Importação inteligente no cadastro:** anexe o PDF (DANFSe) ou o XML de uma nota recente e o NotaDesk preenche município (IBGE), inscrição municipal, regime no Simples Nacional e código de serviço automaticamente — tudo localmente.

---

## Instalação

Baixe o instalador mais recente para o seu sistema em [**GitHub Releases**](https://github.com/andrealb92/notadesk/releases):

| Plataforma | Arquivo                  | Arquitetura                             |
| ---------- | ------------------------ | --------------------------------------- |
| macOS      | `.dmg` ou `.zip`         | Apple Silicon (`arm64`) e Intel (`x64`) |
| Windows    | instalador `.exe` (NSIS) | `x64`                                   |
| Linux      | `.AppImage` ou `.deb`    | `x64`                                   |

### Antes de instalar, você vai precisar de

- Um **certificado digital A1** (`.pfx`/`.p12`, ICP-Brasil) válido, de CPF ou CNPJ — o mesmo que você usaria no portal da NFS-e.
- Os dados fiscais do emissor: **código IBGE do município (7 dígitos)**, inscrição municipal (se houver), **código de tributação nacional (`cTribNac`, 6 dígitos)** e, no Simples Nacional (ME/EPP), o regime de apuração e a alíquota aproximada. Se você já emitiu uma nota, pode informar tudo isso a partir dela (PDF/XML) durante o cadastro.

### Observações por plataforma

- **macOS (Gatekeeper):** os binários das Releases ainda não têm assinatura digital paga da Apple. Se o macOS bloquear a abertura, clique com o botão direito no `NotaDesk.app` → **Abrir**, ou libere em **Ajustes do Sistema → Privacidade e Segurança**.
- **Windows (SmartScreen):** sem certificado EV Code Signing, o SmartScreen pode exibir um aviso na primeira execução. Clique em **Mais informações → Executar assim mesmo** (ou compile a partir do código-fonte).
- **Linux:** em ambientes sem provedor `libsecret` (`gnome-keyring`/`kwallet`), o app avisa e cai no fallback `plain:` — nesse caso, ative a **Senha Mestra** (veja [abaixo](#fallback-sem-cofre-do-so-plain)).

---

## Primeiros passos

O passo a passo completo está no [**Guia de uso**](./docs/guia-de-uso.md). O resumo:

1. **Cadastre o emissor** — informe o arquivo `.pfx`/`.p12` e a senha do certificado. O NotaDesk valida localmente, extrai nome/CPF/CNPJ e validade, e você confirma município, regime tributário e serviço padrão (ou importa de um PDF/XML de nota recente).
2. **Ative a Senha Mestra (recomendado)** em **Configurações → Segurança**, principalmente no Linux sem keyring: ela adiciona uma camada extra (`scrypt` + AES-256-GCM) e bloqueio automático por inatividade sobre o certificado.
3. **Teste a conexão** em **Configurações** — valida o handshake mTLS com a SEFIN do ambiente selecionado.
4. **Emita sempre a primeira nota em Homologação (Produção Restrita).** Todo emissor novo começa nesse ambiente. Confira XML, DANFSe e os dados do tomador antes de qualquer coisa.
5. **Só então mude para Produção** (em **Configurações → Ambiente**), quando tiver conferido códigos de tributação, alíquota e enquadramento com a sua contabilidade — e teste a conexão novamente.

> [!WARNING]
> **Nunca teste em Produção.** Emissão de teste só em Homologação (Produção Restrita: `sefin.producaorestrita.nfse.gov.br`). Nota em Produção é documento fiscal real.

---

## Escopo fiscal atual e limitações

O NotaDesk implementa hoje o recorte do Padrão Nacional descrito abaixo. Fora desse escopo, a emissão não é montada — se o seu caso estiver fora dele, acompanhe as issues ou contribua com uma sugestão bem descrita.

| Suportado hoje                                                                                                                      | Não suportado hoje                                                 |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Prestação no **mesmo município** do emissor (`cLocPrestacao = cLocEmi`)                                                             | Prestação em município diferente do emissor                        |
| Operação tributável **sem retenção de ISSQN na fonte** (`tribISSQN = OperacaoTributavel`, `tpRetISSQN = NaoRetido`)                 | Retenção de ISSQN na fonte                                         |
| Emissor **CPF (PF)** ou **CNPJ (PJ)**; tomador CPF ou CNPJ                                                                          | Regimes especiais de tributação (`regEspTrib` diverso de `Nenhum`) |
| Simples Nacional: **Não Optante (`1`)**, **MEI (`2`)** e **ME/EPP (`3`)**, com os 3 regimes de apuração (`regApTribSN`) para ME/EPP | —                                                                  |
| Numeração de DPS e histórico **isolados por ambiente** (Homologação × Produção)                                                     | —                                                                  |

As regras de `totTrib` seguem as validações da SEFIN (E0710/E0712/E0713): MEI informa `indTotTrib = 0`; ME/EPP com alíquota efetiva maior que zero informa `pTotTribSN`; nos demais casos, valores zerados. Detalhes em [`src/main/nfse/dps.ts`](./src/main/nfse/dps.ts) e na [arquitetura](./docs/arquitetura.md#fluxo-de-emissão-de-uma-nota).

---

## Segurança e privacidade

O NotaDesk foi desenhado para **não depender de nenhum servidor além dos endpoints oficiais da SEFIN/ADN**:

- **Zero nuvem, zero telemetria:** não há backend, analytics, crash reporting nem envio de dados a terceiros. O único tráfego de rede é o mTLS direto para `sefin.nfse.gov.br` / `adn.nfse.gov.br` (e os ambientes de produção restrita), além da verificação **manual** de atualização em `api.github.com` (Configurações → Verificar atualizações), que não envia dado fiscal nem identificador de usuário. O renderer (`src/renderer`) não acessa rede nem Node — a CSP de produção tem `connect-src 'none'`.
- **Banco local único** em SQLite (`node:sqlite`, modo WAL, permissão `0600`), em `notadesk.db` dentro da pasta de dados do usuário do sistema operacional.
- **Certificado em repouso cifrado:** o arquivo A1 e a senha são cifrados com **AES-256-GCM**; a chave mestra é protegida pelo **cofre nativo do SO** (`safeStorage`: Keychain no macOS, DPAPI no Windows, Secret Service/`libsecret` no Linux), com a **Senha Mestra** opcional (`scrypt` + bloqueio automático) como camada adicional.
- **Electron endurecido:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, CSP estrita, validação de origem de cada chamada IPC e validação `zod` de todas as entradas no processo principal.
- **Limites defensivos:** tamanho máximo de upload (10 MB), de resposta da SEFIN (20 MB) e de XML descomprimido (10 MB); sanitização de nomes de arquivo em todos os downloads/exportações.

### Fallback sem cofre do SO (`plain:`)

Quando o cofre do sistema operacional não está disponível (ex.: Linux sem `libsecret`/keyring, ambiente headless), o NotaDesk grava a chave mestra no SQLite **sem criptografia**, sob o prefixo `plain:`, para não bloquear o uso. Nesse modo:

- qualquer pessoa com o arquivo `notadesk.db` consegue decifrar o certificado A1 — incluindo cópias e backups;
- **ativar a Senha Mestra é obrigatório** nesse cenário (ou instalar/habilitar um provedor `libsecret`). As Configurações alertam quando o fallback está ativo.

### O que a criptografia **não** protege

Tomadores (nome, CPF/CNPJ, e-mail) e o histórico de notas ficam em claro no SQLite local — protegidos apenas pela permissão `0600` do arquivo e pelo controle de acesso da sua conta no SO. Trate o `.db` como material sensível, sobretudo no fallback `plain:`.

Para reportar vulnerabilidades, consulte a [**Política de Segurança**](./SECURITY.md) — nunca por issue pública. O modelo de ameaças completo está em [docs/arquitetura.md](./docs/arquitetura.md#modelo-de-ameaças-e-controles).

---

## Backup e portabilidade

Em **Configurações → Backup**, você pode exportar e restaurar o banco local (`.db`):

- **Na mesma máquina/usuário:** restauração completa, incluindo certificados — no modo padrão, a chave que protege os A1s é vinculada ao cofre do SO da máquina atual.
- **Em outro computador (modo padrão `system`):** histórico, emissores, tomadores e modelos são preservados, mas a chave do cofre não viaja com o arquivo. O app detecta a situação (“Chave do cofre indisponível”), e você reinicializa o cofre local e **reimporta o certificado A1** de cada emissor.
- **Backup portável entre máquinas:** ative a **Senha Mestra** antes de exportar — nesse modo, a chave viaja cifrada com a sua senha e o backup restaura completo em qualquer máquina (basta desbloqueá-lo).
- **No fallback `plain:`**, trate o backup como segredo: não compartilhe nem envie o `.db` sem antes ativar a Senha Mestra.

---

## Solução de problemas

| Sintoma                                                              | O que verificar                                                                                                                                                                                                                                      |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| macOS diz que o app “não pode ser aberto” / está danificado          | Binário sem assinatura Apple. Clique com o botão direito em **NotaDesk.app → Abrir** ou libere em **Ajustes do Sistema → Privacidade e Segurança**.                                                                                                  |
| Windows SmartScreen bloqueia a execução                              | Clique em **Mais informações → Executar assim mesmo**, ou baixe/compile do código-fonte.                                                                                                                                                             |
| Aviso de fallback `plain:` (Linux sem keyring)                       | Instale/habilite `libsecret` (`gnome-keyring` ou `kwallet`) — ou ative a **Senha Mestra** em Configurações e trate backups como segredo.                                                                                                             |
| “Chave do cofre indisponível” após restaurar backup em outra máquina | Comportamento esperado no modo padrão: **Reinicializar cofre local** e reimportar o certificado A1 de cada emissor. Notas, tomadores e modelos não se perdem.                                                                                        |
| Cofre bloqueado / Senha Mestra esquecida                             | Não há recuperação automática da Senha Mestra: sem ela, os certificados cifrados não podem ser abertos. Restaure um backup desbloqueável ou reimporte os certificados. Guarde a senha em um gerenciador.                                             |
| Nota presa em **“processando”**                                      | Não reemita de imediato — pode gerar duplicidade. Use **Atualizar status** na nota: o app reconcilia com `GET /dps/{id}`. Se a DPS não aparecer na SEFIN, aguarde a **janela de 15 minutos**; depois dela, o app liberará a reemissão com segurança. |
| “Certificado expirado” ou “pertence a outro CPF/CNPJ”                | O A1 informado está vencido ou não corresponde ao documento do emissor. Renove o certificado na AC e atualize em **Configurações → Certificado**.                                                                                                    |
| Teste de conexão falha (HTTP 401/403)                                | Handshake TLS ok, mas a SEFIN recusou o certificado: confira se o ambiente (Homologação × Produção) é o do certificado que você testou e se o certificado está válido.                                                                               |
| Rejeição da SEFIN ao emitir (erros E0xxx)                            | Leia a mensagem de erro na nota (`rejected`): geralmente é código de tributação (`cTribNac`/`cTribMun`), IBGE ou regime/alíquota divergente. Confira com a contabilidade e ajuste em **Configurações** antes de reemitir.                            |
| App lento ou travado ao abrir muitas notas                           | Backup grande em SQLite local é esperado; mantenha o app atualizado e evite editar o `.db` com ferramentas externas enquanto o app roda.                                                                                                             |

Não encontrou o seu caso? Abra uma [issue](https://github.com/andrealb92/notadesk/issues) **sem dados sensíveis** (nunca anexe `.pfx`, `.db` ou XML/PDF com dados reais) — veja os templates em [`.github/ISSUE_TEMPLATE/`](./.github/ISSUE_TEMPLATE).

---

## Desenvolvimento

### Pré-requisitos

- **Node.js ≥ 22.14** — usa o `node:sqlite` nativo, sem compilação `node-gyp`.

### Comandos

```bash
npm install          # instala deps e configura os hooks do Git (.githooks)
npm run dev          # roda o app em desenvolvimento (Electron + Vite)
npm run typecheck    # TypeScript: processo principal/preload e renderer
npm run lint         # ESLint em todo o repositório
npm run format:check # Prettier em modo verificação (correção: npm run format)
npm test             # Vitest (unitários/integração locais, com dados sintéticos)
npm run test:coverage # Vitest com relatório de cobertura (text + html em coverage/)
npm run audit:public # auditoria anti-vazamento (obrigatória antes de commit/PR)
npm run build        # build de produção (electron-vite)

npm run dist:mac     # instaladores macOS (.dmg + .zip, arm64 + x64)
npm run dist:win     # instalador Windows (.exe NSIS, x64)
npm run dist:linux   # Linux (.AppImage + .deb, x64)
```

Antes de commitar ou abrir PR, rode no mínimo:

```bash
npm run lint && npm run format:check && npm run typecheck && npm test && npm run audit:public
```

### Estrutura do repositório

```
src/main       processo principal: SQLite, cofre, NFS-e (SEFIN/ADN), IPC validado
src/preload    bridge tipado e mínimo (contextIsolation)
src/renderer   React 19: telas Emitir, Notas, Tomadores, Serviços e Configurações
src/shared     tipos compartilhados entre processos (contrato da API IPC)
tests          Vitest — dados 100% sintéticos, certificado A1 gerado em runtime
docs           guias e arquitetura (comece por docs/README.md)
```

O desenho completo — fluxos de emissão/cancelamento, modelo de dados, cofre e fronteiras de segurança — está em [**docs/arquitetura.md**](./docs/arquitetura.md). Convenções de código, testes e PRs estão em [`AGENTS.md`](./AGENTS.md) e [`CONTRIBUTING.md`](./CONTRIBUTING.md).

> [!CAUTION]
> Testes e desenvolvimento **nunca** usam certificados ou dados fiscais reais. Emissão de teste somente em **Homologação (Produção Restrita)**, com CNPJ/CPF fictícios de dígito verificador válido (padrão de `tests/service.test.ts`).

---

## Documentação

| Documento                                                          | Conteúdo                                                                                            |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| [**Guia de uso**](./docs/guia-de-uso.md)                           | Passo a passo do usuário final: cadastro, emissão, reconciliação, cancelamento, exportação e backup |
| [**Arquitetura**](./docs/arquitetura.md)                           | Estrutura do app, fluxos fiscais, cofre, modelo de dados e modelo de ameaças                        |
| [**Segurança do repositório**](./docs/seguranca-do-repositorio.md) | Checklist do mantenedor: GitHub, CI, release e resposta a incidente                                 |
| [**Política de Segurança**](./SECURITY.md)                         | Como reportar vulnerabilidades com responsabilidade                                                 |
| [**Contribuindo**](./CONTRIBUTING.md)                              | Ambiente local, regras fiscais/de segurança, issues e PRs                                           |
| [**Código de Conduta**](./CODE_OF_CONDUCT.md)                      | Contributor Covenant 2.1                                                                            |
| [**Agentes**](./AGENTS.md)                                         | Instruções para agentes de código que trabalham neste repositório                                   |

---

## Contribuindo

Contribuições são muito bem-vindas — bugs, documentação, testes e melhorias de usabilidade. Antes de abrir issue ou PR:

1. Leia o [`CONTRIBUTING.md`](./CONTRIBUTING.md) (regras fiscais, segurança e checklist de verificação) e o [Código de Conduta](./CODE_OF_CONDUCT.md).
2. Mantenha PRs pequenos e focados, com testes para toda regra fiscal ou de segurança alterada (com referência à Nota Técnica aplicável).
3. Rode `lint`, `format:check`, `typecheck`, `test` e `audit:public` localmente.
4. **Nunca** inclua certificado, senha, banco, backup ou dado fiscal real nos commits — o hook de pré-commit e o CI de segurança bloqueiam esses arquivos (veja [docs/seguranca-do-repositorio.md](./docs/seguranca-do-repositorio.md)).

---

## Changelog

O histórico de versões está em [CHANGELOG.md](./CHANGELOG.md). O processo de release (versão, tag, checksums,
assinatura e política de atualização) está em [docs/release.md](./docs/release.md).

---

## Aviso legal e fiscal

O emissor e/ou sua contabilidade são inteiramente responsáveis pela conferência e exatidão de todos os dados fiscais informados — incluindo códigos de tributação (`cTribNac`, `cTribMun`), enquadramento no Simples Nacional/MEI, alíquotas, inscrição municipal e regras municipais vigentes. O NotaDesk é uma ferramenta de emissão e organização: ele não apura tributos, não substitui a contabilidade e não garante que uma operação esteja corretamente enquadrada.

Este software é fornecido **“como está” (“as is”)**, sob a licença MIT, sem garantias expressas ou implícitas de natureza fiscal, contábil ou jurídica. Não há vínculo oficial com a Receita Federal, com o gov.br ou com o Comitê Gestor da NFS-e — a comunicação é feita diretamente com os endpoints públicos do Padrão Nacional.

---

## Licença

Distribuído sob a licença **MIT**. Veja [LICENSE](./LICENSE) para mais detalhes.
