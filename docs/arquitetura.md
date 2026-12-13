# Arquitetura — NotaDesk

Documento técnico do NotaDesk: estrutura do aplicativo, fronteiras de segurança, fluxos fiscais (emissão, reconciliação, cancelamento, DANFSe e exportação), cofre local e modelo de dados.

Para usar o aplicativo, comece pelo [**Guia de uso**](./guia-de-uso.md). Para contribuir, veja [`CONTRIBUTING.md`](../CONTRIBUTING.md) e [`AGENTS.md`](../AGENTS.md).

---

## Índice

- [Visão geral](#visão-geral)
- [Mapa do código](#mapa-do-código)
- [Fluxo de dados entre processos](#fluxo-de-dados-entre-processos)
- [Modelo de ameaças e controles](#modelo-de-ameaças-e-controles)
- [Cofre local (vault)](#cofre-local-vault)
- [Fluxo de emissão de uma nota](#fluxo-de-emissão-de-uma-nota)
- [Reconciliação](#reconciliação)
- [Cancelamento](#cancelamento)
- [DANFSe, XML e exportação mensal](#danfse-xml-e-exportação-mensal)
- [Modelo de dados](#modelo-de-dados)
- [Importação de nota de exemplo](#importação-de-nota-de-exemplo)
- [Testes](#testes)

---

## Visão geral

O NotaDesk é um aplicativo **Electron + React 19 + TypeScript (strict)**, **100% local-first**: não há backend, conta, telemetria nem analytics. O único tráfego de rede sai do **processo principal**, em mTLS direto para os endpoints do Padrão Nacional:

| Ambiente    | SEFIN                                | ADN                                |
| ----------- | ------------------------------------ | ---------------------------------- |
| Produção    | `sefin.nfse.gov.br`                  | `adn.nfse.gov.br`                  |
| Homologação | `sefin.producaorestrita.nfse.gov.br` | `adn.producaorestrita.nfse.gov.br` |

O renderer nunca acessa rede, Node ou disco diretamente: toda operação passa pela bridge tipada do preload e é validada no processo principal. Os endpoints vivem em [`src/main/nfse/sefin.ts`](../src/main/nfse/sefin.ts) (`ENDPOINTS`).

---

## Mapa do código

```
src/main
  index.ts               janela Electron, CSP, permissões negadas, ciclo de vida
  ipc.ts                 handlers IPC: origem confiável + validação zod + limites
  db/
    client.ts            node:sqlite (WAL, FK, busy_timeout), permissão 0600
    migrations.ts        versionamento de schema (PRAGMA user_version)
  security/
    vault.ts             cofre local: chave mestra, Senha Mestra, AES-256-GCM/scrypt
  nfse/
    service.ts           casos de uso: emissores, tomadores, modelos, notas
    dps.ts               montagem/assinatura da DPS (totTrib, E0710/E0712/E0713)
    events.ts            evento de cancelamento 101101
    sefin.ts             cliente mTLS (TLS 1.2), limites de resposta/descompressão
    outcome.ts           classificação determinística das respostas da SEFIN
    certificate.ts       inspeção do A1 (titular, documento, validade)
    export.ts            pacote mensal .zip (XMLs + CSV contábil)
    import-sample.ts     leitura de DANFSe/PDF ou XML no onboarding
src/preload              bridge mínima: expõe window.notadesk (NotadeskApi)
src/renderer             React: AppShell + páginas (Emitir, Notas, Tomadores,
                         Serviços, Configurações, Onboarding, LockScreen)
src/shared/types.ts      contrato compartilhado (tipos da API IPC e do domínio)
tests/                   Vitest, dados sintéticos, A1 gerado em runtime
```

A alternância entre ambientes é **por emissor** (`emitters.environment`), e a numeração de DPS é isolada por ambiente (`next_dps_number_homolog` × `next_dps_number_prod`, desde a migration v2).

---

## Fluxo de dados entre processos

```text
┌────────────────────────────── renderer (React) ──────────────────────────────┐
│  páginas/primitivos          sem rede, sem Node, sem fs                      │
│  CSP produção: connect-src 'none'                                            │
└──────────────────────────────────────┬───────────────────────────────────────┘
                                       │ window.notadesk (preload)
                                       │ contextIsolation, sandbox
┌──────────────────────────────────────▼───────────────────────────────────────┐
│  main (Electron)                                                             │
│  ipc.ts ── assertTrustedSender ── zod ── requireUnlocked ── NotaDeskService  │
│     │                                                            │           │
│     ├─ LocalVault (AES-256-GCM)                                  ├─ SQLite   │
│     └─ SefinClient (mTLS TLS 1.2) ───────────────────────────────┴─ SEFIN/ADN│
└──────────────────────────────────────────────────────────────────────────────┘
```

Controles na fronteira IPC, nesta ordem:

1. **`assertTrustedSender`** — só aceita chamadas vindas da URL do renderer empacotado (ou da origem de dev, fora de produção);
2. **Validação `zod`** de todos os argumentos (formatos, limites de tamanho, enums fechados) em `src/main/ipc.ts`;
3. **`requireUnlocked`** — a maioria das operações exige o cofre desbloqueado e atualiza a atividade (autolock);
4. **`safeInvoke`** — handlers que retornam dados convertem erros em `{ ok: false, error }` para mensagens amigáveis, sem vazar pilha, segredo ou `pfxBase64`.

Janela: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, popups negados, navegação externa bloqueada, permissões (`camera`, `microphone`, etc.) sempre negadas e CSP aplicada via headers da sessão (em produção: `default-src 'self'; connect-src 'none'; object-src 'none'`).

---

## Modelo de ameaças e controles

| Ameaça                                                  | Controle                                                                                                                                                 |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Roubo do arquivo `.db` (cópia/backup vazado)            | Certificado A1 cifrado (AES-256-GCM); chave mestra no cofre do SO ou na Senha Mestra (`scrypt`). **Exceção documentada:** fallback `plain:` — ver abaixo |
| Sessão desatendida com o app aberto                     | Senha Mestra com autolock por inatividade (padrão 30 min, 1–240) e bloqueio manual; a chave em memória é zerada ao bloquear                              |
| Renderer comprometido (XSS em campo de texto, ex.)      | `sandbox` + `contextIsolation`, CSP `connect-src 'none'`, preload mínimo e tipado, validação de origem e `zod` no main — o renderer não fala com a SEFIN |
| Duplicidade de nota após timeout de rede                | Reserva atômica de `nDPS` + nota persistida em `processing` **antes** da transmissão; reconciliação com janela de 15 min (ver abaixo)                    |
| Resposta gigante / zip-bomb da SEFIN ou de arquivo lido | Limites: upload 10 MB, resposta 20 MB, XML descomprimido 10 MB; destruição do request ao exceder                                                         |
| Path traversal / nome de arquivo malicioso em downloads | `sanitizeFileToken` em todo nome gerado; diálogos de salvar sempre com caminho escolhido pelo usuário                                                    |
| Injeção de fórmula em planilha ao abrir o CSV exportado | Prefixação de células iniciadas por `= + - @` e escape de aspas/`;` em `export.ts`                                                                       |
| Vazamento de segredo por log/erro                       | Erros de IPC são mensagens curtas; `pfxBase64`, senha do certificado, chave mestra e conteúdo do `.db` nunca são registrados (regra em `AGENTS.md`)      |
| Backup restaurado em outra máquina com chave ilegível   | Estado `keyUnreadable` explícito: o app não quebra; o usuário reinicializa o cofre e reimporta os certificados (notas preservadas)                       |
| Certificado de outro titular trocado por engano         | Validação de documento do A1 contra o documento do emissor na atualização (e rejeição de certificado expirado em toda importação)                        |

### Limitação conhecida: fallback `plain:`

Sem `safeStorage` disponível (ex.: Linux headless/sem `libsecret`), a chave mestra é gravada em claro no SQLite com prefixo `plain:` para não inviabilizar o uso. Qualquer pessoa com o `.db` decifra os certificados. O status do cofre (`usingPlainFallback`) sinaliza isso na UI, e a orientação é ativar a Senha Mestra (que independe do SO) ou habilitar um keyring. Veja a seção [Solução de problemas](../README.md#solução-de-problemas) e a [Política de Segurança](../SECURITY.md).

### Fora de escopo (hoje)

- Proteção contra malware já executando com a mesma conta do usuário/sessão desbloqueada (o modelo assume SO confiável);
- Cifragem em repouso dos dados cadastrais (tomadores/histórico em claro no SQLite, permissão `0600`) — documentada no README e em [seguranca-do-repositorio.md](./seguranca-do-repositorio.md);
- Recuperação de Senha Mestra esquecida.

---

## Cofre local (vault)

Implementação: [`src/main/security/vault.ts`](../src/main/security/vault.ts).

- Uma **chave mestra de 32 bytes** protege cada segredo (o par `pfxBase64` + senha do certificado) cifrado com **AES-256-GCM** (IV aleatório de 12 bytes, tag de autenticação, formato `v1:<iv>:<tag>:<ciphertext>`).
- **Modo `system` (padrão):** a chave mestra é embrulhada pelo `safeStorage` do Electron — Keychain/DPAPI/Secret Service — prefixo `sys:`; sem provedores disponíveis, prefixo `plain:` (fallback acima). A chave fica vinculada ao usuário/máquina: backup restaurado em outro contexto resulta em `keyUnreadable`, nunca em crash, e o fluxo de recuperação gera uma chave nova e limpa os certificados dos emissores (exigindo reimportação).
- **Modo `passphrase` (Senha Mestra):** a chave é embrulhada com uma chave derivada da senha via **scrypt** (v2: `N=65536, r=8, p=1`, salt de 32 bytes com prefixo `v2:`; v1 legada `N=16384` continua legível). Um verificador (`SHA-256` da derivada) confere a senha com `timingSafeEqual` antes de decifrar. O bloqueio zera a chave em memória (`fill(0)`); há autolock por inatividade e limpeza das derivadas temporárias após o uso.
- O renderer só conhece o `VaultStatus` (modo, bloqueado, tema, autolock, disponibilidade do `safeStorage`, fallback `plain:`). A chave mestra nunca cruza o IPC.

---

## Fluxo de emissão de uma nota

Implementação: `NotaDeskService.emitNote` em [`src/main/nfse/service.ts`](../src/main/nfse/service.ts); montagem em [`dps.ts`](../src/main/nfse/dps.ts); classificação em [`outcome.ts`](../src/main/nfse/outcome.ts).

1. **Reserva atômica:** dentro de `BEGIN IMMEDIATE`, o app lê o próximo `nDPS` **do ambiente do emissor**, monta e assina a DPS em memória (se algo falhar aqui, o rollback devolve o número — nenhum `nDPS` é queimado por erro de validação/assinatura).
2. **Persistência prévia:** na mesma transação, incrementa o contador do ambiente e grava a nota em `processing` com o XML assinado da DPS. Só então transmite.
3. **Transmissão mTLS:** `POST /SefinNacional/nfse` com `{ dpsXmlGZipB64 }`, TLS 1.2 forçado (TLS 1.3 com post-handshake auth quebra nos endpoints da SEFIN), timeout de 30 s e limites de resposta.
4. **Classificação determinística da resposta:**
   - `issued` — autorizado: decodifica o XML oficial (gzip+base64, com limite), extrai número/chave. Se o XML vier corrompido, a nota ainda é marcada `issued` (já há autorização) com aviso para usar **Atualizar status**, nunca como falha perdida;
   - `rejected` — recusa da SEFIN, com os erros `E0xxx` formatados na nota;
   - ambíguo/timeout — permanece `processing`, bloqueando reemissão acidental.

A DPS segue o escopo atual: `cLocPrestacao = cLocEmi`, `tribISSQN = OperacaoTributavel`, `tpRetISSQN = NaoRetido`, `regEspTrib = Nenhum`, e `totTrib` por enquadramento — MEI: `indTotTrib = 0`; ME/EPP com alíquota efetiva > 0: `pTotTribSN`; demais: valores zerados (E0710/E0712/E0713).

---

## Reconciliação

`reconcileNote` (“Atualizar status”): apenas notas em `processing`.

1. `GET /SefinNacional/dps/{dps_id}` — se houver `chaveAcesso`, busca `GET /SefinNacional/nfse/{chave}` e grava número/XML oficiais (`issued`);
2. Se a SEFIN responder **404**: antes de 15 minutos da criação, mantém `processing` com o tempo restante na mensagem; após a janela (`RECONCILE_404_WINDOW_MS`), marca `rejected` com a orientação de que pode reemitir com segurança;
3. Outros status: grava a mensagem de erro formatada e mantém `processing`.

Além do comando manual, o processo principal roda uma varredura periódica (`startAutoReconciliation` em [`src/main/index.ts`](../src/main/index.ts)): a cada 10 minutos, com o cofre desbloqueado, pega até 5 notas `processing` criadas há mais de 5 minutos, chama o mesmo `reconcileNote` e envia `notes:auto-updated` ao renderer para recarregar a lista. Ela não reemite nem altera o `nDPS`.

---

## Cancelamento

`cancelNote` + [`events.ts`](../src/main/nfse/events.ts):

- Monta e assina o evento **`101101`** (PedRegEvento) com o A1, justificativa codificada (`1` Erro na emissão, `2` Serviço não prestado, `9` Outros) e motivo de 15–255 caracteres;
- `POST /SefinNacional/nfse/{chave}/eventos` — em sucesso, Status `canceled`, XML do evento gravado, PDF em cache descartado;
- **Idempotência:** em resposta não-2xx, consulta `GET …/eventos/101101/1`; se o evento já estiver registrado, o cancelamento é concluído localmente em vez de falhar.

---

## DANFSe, XML e exportação mensal

- **DANFSe:** `GET /danfse/{chave}` no ADN (mTLS, `Accept: application/pdf`), com validação da assinatura `%PDF-`, cache em `fiscal_notes.danfse_pdf` e arquivo temporário `0600` ao abrir (limpo no encerramento do app). Cancelamentos limpam o cache.
- **XML individual:** prioriza o XML oficial da NFS-e; sem ele, o XML da DPS.
- **Exportação mensal** ([`export.ts`](../src/main/nfse/export.ts)): notas `issued`/`canceled` do ambiente e mês (janela em horário de Brasília, UTC−3 fixo em SQL), gerando `.zip` com `xml/` (NFS-e e evento de cancelamento) e `resumo_<emissor>_<mês>.csv` (`;`, BOM UTF-8, valores `0,00`, escape anti-formula-injection).

---

## Modelo de dados

SQLite nativo via `node:sqlite` (`DatabaseSync`), WAL, `foreign_keys = ON`, `busy_timeout = 5000`, diretório `0700` e arquivos `0600` (exceto Windows). Schema versionado por `PRAGMA user_version` em [`migrations.ts`](../src/main/db/migrations.ts) (v1: schema inicial; v2: contadores de DPS por ambiente e `UNIQUE(environment, dps_id)`).

| Tabela              | Conteúdo                                                                                                                                                                                                                   |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app_meta`          | Cofre (modo, salt, verifier, chave embrulhada), autolock, tema                                                                                                                                                             |
| `emitters`          | Emissores: documento, IBGE, IM, `cTribNac`/`cTribMun`, Simples/regime, série e próximos `nDPS` por ambiente, ambiente ativo, `cert_ciphertext`                                                                             |
| `takers`            | Tomadores por emissor (`UNIQUE(emitter_id, document)`)                                                                                                                                                                     |
| `service_templates` | Modelos de serviço por emissor (código, descrição, valor padrão em centavos)                                                                                                                                               |
| `fiscal_notes`      | Notas: ambiente, status (`processing`/`issued`/`rejected`/`canceled`), DPS (id único por ambiente), número/chave, valores em centavos, tomador (snapshot), XMLs (DPS/NFS-e/cancelamento), `danfse_pdf` (BLOB), erro, datas |

Valores monetários são **inteiros em centavos** de ponta a ponta; descrições e códigos passam pelas validações de `dps.ts`/`service.ts` (e pelos schemas `zod` do IPC) antes de tocar o banco ou a SEFIN.

O arquivo vive em `notadesk.db` na pasta de dados do usuário do SO (`app.getPath('userData')`), inicializado junto com o cofre em `src/main/index.ts`. Backup/restauração ficam em Configurações (ver [Guia de uso](./guia-de-uso.md#13-backup-e-restauração)).

---

## Importação de nota de exemplo

No onboarding, [`import-sample.ts`](../src/main/nfse/import-sample.ts) lê um PDF (DANFSe, via `unpdf`) ou XML de NFS-e recente e extrai, **somente do bloco do prestador**, nome, documento, IBGE, IM, situação/regime no SN, `cTribNac`/`cTribMun` e alíquota — pré-preenchendo o cadastro do emissor. É 100% local e tolerante a campos ausentes; o usuário sempre confere antes de salvar. Testes em `tests/import-sample.test.ts` usam fixtures sintéticas.

---

## Testes

Vitest com dados **100% sintéticos** (CNPJ/CPF fictícios com dígito verificador válido, “Empresa Teste LTDA”, certificado A1 gerado em runtime — padrão em `tests/service.test.ts`). Cobertura atual: DPS/totTrib, classificação de outcomes, cofre (AES-GCM/scrypt, fallback, autolock), migrations v1→v2, importação de exemplo e o serviço ponta a ponta (emissão/reconciliação/cancelamento com cliente SEFIN falso).

Regras fiscais novas exigem teste e referência à Nota Técnica aplicável (ver [`AGENTS.md`](../AGENTS.md)). Emissão manual de teste: **somente Homologação (Produção Restrita)**.
