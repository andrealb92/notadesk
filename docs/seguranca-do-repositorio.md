# Segurança do repositório (público)

Checklist para manter este repositório público sem expor segredo, dado fiscal ou material pessoal. Complementa
[SECURITY.md](../SECURITY.md) e [CONTRIBUTING.md](../CONTRIBUTING.md). Para o desenho de segurança do aplicativo
(fronteiras, cofre, modelo de ameaças), veja [arquitetura.md](./arquitetura.md#modelo-de-ameaças-e-controles); para
o fluxo de uso com backups, veja o [guia de uso](./guia-de-uso.md#13-backup-e-restauração). Índice de toda a
documentação em [docs/README.md](./README.md).

O que é automático **não** depende de memória: o hook de pré-commit e o job `security` do CI bloqueiam arquivos
proibidos e segredos no histórico. O que é configuração de plataforma está abaixo e precisa ser conferido no GitHub.

---

## 1. Configuração do GitHub (manual, uma vez por repo)

Em **Settings → Code security**:

- [ ] **Secret scanning** ligado.
- [ ] **Push protection** ligado (bloqueia push com token/segredo detectado, inclusive de quem clona).
- [ ] **Dependabot alerts** e **Dependabot security updates** ligados.
- [ ] **Private vulnerability reporting** ligado (aponta para `SECURITY.md`).
- [ ] **Code scanning** (CodeQL) ligado para JavaScript/TypeScript, se disponível no plano.

Em **Settings → Branches → `main`**:

- [ ] Exigir Pull Request antes de merge.
- [ ] Exigir status checks `check` e `security` verdes.
- [ ] Exigir branch atualizada antes do merge.
- [ ] Bloquear force-push e deleção da branch.
- [ ] Exigir aprovação de revisão (e dismiss stale approvals quando houver mais de um mantenedor).
- [ ] Restringir quem pode fazer push direto (só mantenedores, se possível).

Em **Settings → Actions → General**:

- [ ] Workflow permissions: **Read repository contents** (o job de release pede `contents: write` explicitamente).
- [ ] Não permitir que Actions criem/aprovem PRs sem revisão.
- [ ] Exigir aprovação para rodar workflows de contribuidores de primeira viagem (padrão em repo público — confirme).
- [ ] Nenhum secret do repositório usado nos workflows. Builds não precisam de credencial; assinatura de binário,
      quando existir, vai em **Environment** protegido (`release`), nunca em `secrets` global nem no código.

Em **Settings → General**:

- [ ] Confirmar que o e-mail do commit é o `noreply` do GitHub (não o pessoal).
- [ ] Descrição/site sem dado pessoal (telefone, endereço, CNPJ próprio se não quiser expor).

---

## 2. Camadas automáticas no repositório

| Peça                           | O que faz                                                                              |
| ------------------------------ | -------------------------------------------------------------------------------------- |
| `.gitignore`                   | bloqueia extensões e diretórios sensíveis (certificado, banco, exportação, build)      |
| `.githooks/pre-commit`         | roda a auditoria nos arquivos staged + `gitleaks git --staged`                         |
| `scripts/audit-public-repo.sh` | checa tipo/nome/tamanho, conteúdo (chave, token, caminho absoluto) e exportação fiscal |
| `scripts/setup-git-hooks.mjs`  | instala `core.hooksPath` no `npm install` / `npm ci`                                   |
| job `security` do CI           | roda a auditoria e `gitleaks` no histórico completo a cada push/PR                     |
| `npm run audit:public`         | execução manual a qualquer momento                                                     |

O hook pode ser contornado com `git commit --no-verify`. O CI não pode: é a barreira final.

### Quando um arquivo sintético for bloqueado

Adicione o caminho à `ALLOWLIST` de `scripts/audit-public-repo.sh`, com comentário explicando que é fixture
fabricado, e mencione isso no commit/PR. Nunca use allowlist para certificado, banco ou dado real.

### Falso positivo do gitleaks

Se for um valor fictício (ex.: token de exemplo em teste), prefira reescrever o valor para algo claramente falso
(`ghp_example...` com entropia baixa). Se ainda assim acusar, use `.gitleaks.toml` com `allowlist` por caminho e
regra — nunca `--no-verify` no histórico.

---

## 3. Rotina antes de cada release

- [ ] `npm ci && npm run lint && npm run format:check && npm run typecheck && npm test && npm run build`
- [ ] `npm run audit:public`
- [ ] `gitleaks git --redact` (se não estiver no CI da tag)
- [ ] `git ls-files | wc -l` e revisão de novos arquivos no diff desde a última release
- [ ] Conferir que `release/` e `out/` continuam ignorados e sem artefato em commit
- [ ] Conferir advisories: `npm audit --omit=dev` deve ficar limpo (devDeps de build são aceitáveis, mas registre)
- [ ] Release somente por tag no CI, com `--publish never` e artefatos anexados; nunca subir binário local
- [ ] Publicar checksums (`SHA256SUMS`) junto dos artefatos

---

## 4. Se algo vazar (resposta a incidente)

1. **Conter primeiro**: revogar/rotacionar o que vazou.
   - Certificado A1 ou backup `.db` com fallback `plain:` → revogar o certificado na AC imediatamente.
   - Token/credencial → revogar no provedor, antes de limpar o repositório.
2. **Avaliar alcance**: clonou? fork? release publicada? cache do GitHub? (o objeto pode continuar acessível
   por SHA em forks e caches).
3. **Limpar**: `git filter-repo` para remover o caminho, force-push em `main` e branches, abrir issue de
   transparência sem o valor do segredo. Avisar usuários se houve release afetada.
4. **Corrigir a causa**: ajustar `.gitignore`, `ALLOWLIST`, gitleaks ou o hook — não só apagar o arquivo.
5. **Registrar**: entrada curta em `SECURITY.md`/release notes, sem detalhes exploráveis.

> Apagar com `git rm` e commitar **não** resolve: o histórico continua clonável.

---

## 5. Dados de usuários do app

- O NotaDesk não envia telemetria, analytics, crash report nem dado fiscal para servidor algum.
- O banco local guarda CPF/CNPJ de tomadores em claro (arquivo `0600`); isso é documentado e deve continuar
  documentado. Qualquer recurso que mude esse modelo (nuvem, sync, compartilhamento) exige revisão explícita de
  privacidade e consentimento opt-in.
- Backups `.db` são material sensível; no fallback `plain:` o certificado é extraível. Oriente o usuário a ativar
  Senha Mestra antes de exportar.

---

## 6. Licenças e marca

- Dependências de runtime devem ser permissivas (MIT/ISC/Apache-2.0/BSD/OFL). `jszip` é dual
  `MIT OR GPL-3.0-or-later` — use a opção MIT. Não adicione dependência copyleft obrigatória sem decisão explícita.
- Não use nome, logotipo ou identidade visual da Receita Federal / gov.br, nem sugira vínculo oficial.
  O aviso legal do README deve permanecer.
