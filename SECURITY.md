# Política de Segurança

O **NotaDesk** lida com certificados digitais A1 e dados fiscais sensíveis. Levamos qualquer falha de segurança a sério — e preferimos corrigir em silêncio, com você, a expor o problema publicamente antes da correção.

---

## Versões suportadas

| Versão  | Suportada                                           |
| ------- | --------------------------------------------------- |
| `1.x`   | ✅ Sim — correções de segurança na última linha 1.x |
| `< 1.0` | ❌ Não                                              |

Como o aplicativo é local-first e sem canal de atualização automática obrigatória, **mantenha-se na versão mais recente** publicada em [GitHub Releases](https://github.com/andrealb92/notadesk/releases) para receber correções.

## Reportando uma vulnerabilidade

> [!CAUTION]
> **Nunca anexe** arquivos `.pfx`/`.p12`, senhas, chaves privadas, bancos `.db`, backups ou XMLs/PDFs fiscais reais com dados de terceiros em issues, pull requests ou relatos de segurança. Utilize apenas dados fictícios ou anonimizados para demonstrar o problema.

Se você encontrar uma vulnerabilidade de segurança:

1. **Não abra uma issue pública** com detalhes exploráveis (nem no GitHub, nem em outro canal público).
2. Utilize o **GitHub Security Advisories** (“Report a vulnerability”) na aba **Security** do repositório: [github.com/andrealb92/notadesk/security/advisories/new](https://github.com/andrealb92/notadesk/security/advisories/new).
3. Inclua, se possível:
   - descrição do problema e do impacto potencial;
   - passos mínimos para reprodução em ambiente local, com dados sintéticos (para emissão, **somente Homologação**);
   - versão do NotaDesk, sistema operacional e, quando relevante, arquivo(s)/função afetados;
   - se já avaliou impacto em versões anteriores ou em releases publicadas.

Retornos e próximos passos:

- Faremos o possível para **confirmar o recebimento em até 72 horas** úteis e coordenar a correção antes de qualquer divulgação pública.
- A divulgação pública (advisory, notas de release) acontecerá após a correção estar disponível, com crédito ao pesquisador quando ele desejar ou concordar — sem detalhes exploráveis desnecessários.
- Pedimos que você não divulgue o problema publicamente nem teste em sistemas/dados de terceiros enquanto a coordenação estiver em andamento.

## Escopo

**Dentro do escopo** (prioridade de correção):

- Processo principal do Electron (`src/main`), preload (`src/preload`) e validação de IPC (`assertTrustedSender`, schemas `zod`, limites);
- Cofre local, criptografia em repouso (`src/main/security/vault.ts`) e permissões do banco/arquivos temporários;
- Comunicação mTLS com a SEFIN Nacional / ADN (`src/main/nfse/sefin.ts`), limites de tamanho de upload/resposta/XML descomprimido;
- Tratamento de XML/PDF/CSV (incluindo a exportação mensal) e sanitização de nomes de arquivo;
- Integridade dos fluxos fiscais de emissão, reconciliação e cancelamento (anti-duplicidade, idempotência).

**Fora do escopo** (conhecido e documentado — relatos sobre estes pontos só serão tratados se vierem acompanhados de um bypass novo):

- O **fallback `plain:`** sem cofre do SO: sem `libsecret`/keyring (ou `safeStorage` indisponível), a chave mestra fica em claro no SQLite e o `.db` permite decifrar o certificado. O comportamento é explícito, sinalizado na UI e documentado no README; a mitigação é ativar a **Senha Mestra** ou habilitar um keyring. Um bypass que extraia a chave _apesar_ da Senha Mestra ativa **é** dentro do escopo.
- Dados cadastrais (tomadores, histórico) em claro no SQLite local, protegidos por permissão `0600` e pela conta do usuário no SO.
- Ataques que já pressupõem código arbitrário executando como o mesmo usuário numa sessão desbloqueada, ou comprometimento do próprio sistema operacional/certificado já vazado na origem.
- Indisponibilidade, regras fiscais ou decisões dos endpoints oficiais da SEFIN/ADN (serviço de terceiros, fora do nosso controle).

## Limitações conhecidas

- A proteção em repouso do certificado A1 depende do keyring do sistema operacional (Keychain / DPAPI / Secret Service) ou da **Senha Mestra**. No fallback `plain:` (sem keyring), a chave mestra fica sem criptografia no SQLite: trate o arquivo `.db` como material sensível, não compartilhe backups sem antes ativar a Senha Mestra e prefira não exportar backups nesse modo.
- **Não há recuperação de Senha Mestra esquecida:** sem ela, os certificados cifrados não podem ser abertos (o histórico é preservado e os certificados podem ser reimportados).
- Backups no modo padrão (`system`) estão vinculados ao usuário/máquina do cofre do SO: restaurar em outro computador exige reinicializar o cofre e reimportar os certificados. Para backups portáveis, ative a Senha Mestra antes de exportar.

## Recomendações para usuários

- Gere backups com a **Senha Mestra ativada** e guarde o arquivo `.db` como segredo (ele contém todo o seu histórico fiscal).
- Mantenha o sistema operacional atualizado (o `safeStorage`/keyring é parte da sua cadeia de proteção) e o disco com criptografia quando disponível.
- Revogue o certificado A1 imediatamente na autoridade certificadora se suspeitar de vazamento — e siga a rotina de resposta a incidente em [`docs/seguranca-do-repositorio.md`](./docs/seguranca-do-repositorio.md).
- Relatos sobre o repositório público (segredos commitados, histórico, CI) também são bem-vindos pelo mesmo canal de advisories.

## Referências

- Modelo de ameaças e controles detalhados: [`docs/arquitetura.md`](./docs/arquitetura.md#modelo-de-ameaças-e-controles)
- Segurança e privacidade para o usuário: [README — Segurança e privacidade](./README.md#segurança-e-privacidade)
- Checklist de manutenção do repositório público: [`docs/seguranca-do-repositorio.md`](./docs/seguranca-do-repositorio.md)
