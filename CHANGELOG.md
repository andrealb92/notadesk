# Changelog

Todas as mudanças relevantes do NotaDesk. Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/)
e versionamento [SemVer](https://semver.org/lang/pt-BR/).

## [1.1.0] - 2026-12-13

### Adicionado

- **Verificação manual de atualização** em Configurações → "Verificar atualizações": consulta a API pública de
  releases do GitHub, compara a versão e abre a página da release. Sem telemetria, sem chamada automática.
- **Reconciliação automática** de notas em `processing` em segundo plano (a cada 10 minutos, com o cofre
  desbloqueado), atualizando a lista de notas quando o status muda.
- Script de auditoria de publicação (`npm run audit:public`), hook de pré-commit e job `security` no CI com gitleaks.
- ESLint, Prettier e checagem de formatação no CI.
- Cobertura de testes (`npm run test:coverage`) e testes de `extractCertificateInfo`.
- `CHANGELOG.md` e documentação de processo de release (`docs/release.md`).
- Ícone em 1024×1024.

### Alterado

- Actions do CI e do release fixadas por SHA de commit.
- Documentação de segurança do repositório e links no README.

## [1.0.1] - 2026-12-13

### Corrigido

- Restauração de backup não deixa mais o app com o banco fechado: cópia é validada antes, há rollback e reinício seguro.
- Histórico de notas abre com todos os meses (mês passou a ser filtro opcional), corrigindo a busca que "sumia" com notas antigas.
- Exportação mensal com filtro "Todos ambientes" não exporta mais só Produção silenciosamente.
- Nota autorizada pela SEFIN com XML oficial corrompido permanece `issued` com a chave, em vez de ser tratada como falha de comunicação.
- E-mail do tomador pode ser limpo em reemissão (e mantido quando omitido).
- Exclusão de tomador e de modelo de serviço exige confirmação e trata erro.

### Adicionado

- Cobertura e regressão para migração v1→v2 do banco, e-mail do tomador e XML indecifrável.
- SHA256SUMS anexado aos assets de release.

### Segurança

- IPC validado por origem em todas as chamadas, permissões de sessão negadas e `will-attach-webview` bloqueado.
- Fallback de cofre sem `safeStorage` (`plain:`) documentado e alertado na interface.
- `tar` fixado em `^8.1.8` via override (advisories high da toolchain de build).
- `SECURITY.md`, `docs/seguranca-do-repositorio.md`, AGENTS.md e templates de contribuição com regras explícitas.

## [1.0.0] - 2026-12-08

### Adicionado

- Emissão, consulta, download (XML/DANFSe) e cancelamento de NFS-e no Padrão Nacional.
- Cofre local com AES-256-GCM, `safeStorage` e Senha Mestra opcional.
- Multi-emissor, tomadores, modelos de serviço, clonagem e backup/restauração do banco.
- Exportação contábil mensal em `.zip` (XMLs + resumo CSV).
- mTLS direto com SEFIN Nacional e ADN, em Produção e Produção Restrita.
