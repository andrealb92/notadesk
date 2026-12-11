# Política de Segurança

## Versões Suportadas

| Versão  | Suportada |
| ------- | --------- |
| `1.x`   | ✅ Sim    |
| `< 1.0` | ❌ Não    |

## Reportando uma Vulnerabilidade

O **NotaDesk** lida com certificados digitais A1 e dados fiscais sensíveis. Levamos qualquer falha de segurança a sério.

> [!CAUTION]
> **Nunca anexe arquivos `.pfx`/`.p12`, senhas, chaves privadas ou XMLs/PDFs fiscais reais com dados de terceiros** em issues, pull requests ou relatos de segurança. Utilize apenas dados fictícios ou anonimizados para demonstrar o problema.

Se você encontrar uma vulnerabilidade de segurança:

1. **Não abra uma issue pública** com detalhes exploráveis.
2. Utilize o recurso **GitHub Security Advisories** ("Report a vulnerability") na aba **Security** do repositório: https://github.com/andrealb92/notadesk/security/advisories/new.
3. Inclua, se possível:
   - Descrição do problema e impacto potencial;
   - Passos mínimos para reprodução em ambiente local (sem dados reais);
   - Versão do NotaDesk e sistema operacional afetados.

Faremos o possível para responder em até 72 horas e coordenar a correção antes da divulgação pública.

## Escopo

- Processo principal do Electron (`src/main`), preload (`src/preload`) e validação de IPC;
- Cofre local, criptografia em repouso (`src/main/security/vault.ts`) e permissões de banco/arquivos temporários;
- Comunicação mTLS com a SEFIN Nacional / ADN e tratamento de XML/PDF/CSV.

### Limitações conhecidas

- A proteção em repouso do certificado A1 depende do keyring do sistema operacional (Keychain / DPAPI / Secret Service) ou da **Senha Mestra**. No fallback `plain:` (sem keyring), a chave mestra fica sem criptografia no SQLite: trate o arquivo `.db` como material sensível e não compartilhe backups sem antes ativar a Senha Mestra.
