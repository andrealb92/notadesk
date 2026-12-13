# Processo de release

Como publicar uma versão do NotaDesk com segurança. Complementa
[docs/seguranca-do-repositorio.md](seguranca-do-repositorio.md).

## Visão geral

1. Toda mudança entra em `main` por Pull Request com `check` e `security` verdes (branch protegida).
2. A versão é definida em `package.json` (`npm version X.Y.Z --no-git-tag-version`) no PR de release.
3. Após o merge, cria-se a tag `vX.Y.Z` e o workflow **Release NotaDesk** compila macOS, Windows e Linux,
   gera `SHA256SUMS` e publica a GitHub Release.
4. Tag de release não pode ser movida nem apagada (ruleset `v*`). Erro em release = nova versão.

## Checklist do PR de release

- [ ] `CHANGELOG.md` atualizado (seção da versão, data, categorias)
- [ ] `package.json` e `package-lock.json` na mesma versão
- [ ] CI verde: lint, format, typecheck, testes, build, audit:public, gitleaks
- [ ] `npm run dist:dir` local sem erro (empacotamento)
- [ ] Nenhum certificado, banco, exportação fiscal ou segredo no diff

## Publicando

```bash
git checkout main && git pull --ff-only
npm version X.Y.Z --no-git-tag-version   # no PR de release
# merge do PR, então:
git tag vX.Y.Z && git push origin vX.Y.Z
```

O workflow de release roda nos três sistemas. Se um alvo falhar, corrija em PR e suba a próxima versão — não
reaponte a tag.

Verificação pós-release:

- assets esperados: `.dmg` (arm64/x64), `.zip` (arm64/x64), `.exe`, `.AppImage`, `.deb`, `SHA256SUMS`;
- `gh release view vX.Y.Z` e conferir checksums;
- testar instalação em pelo menos um sistema (idealmente os três).

## Assinatura e notarização (pendente)

Hoje os binários **não são assinados**:

- macOS: `hardenedRuntime: true` mas sem `identity`/notarização — Gatekeeper exige liberação manual.
- Windows: sem certificado de assinatura de código — SmartScreen alerta na primeira execução.

Para habilitar com segurança:

1. **macOS**: conta Apple Developer, certificado _Developer ID Application_ e credenciais de notarização
   (`APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`, ou chave de API). Guardar em **Environment**
   `release` do GitHub, nunca em `secrets` global, nunca no repositório. Configurar `mac.identity` e
   `mac.notarize` no `electron-builder.yml` e mapear as variáveis no job de release.
2. **Windows**: certificado EV/OV em provedor de assinatura; mesmo padrão de Environment protegido.
3. Rodar um release de teste assinado antes de anunciar.

Enquanto não houver assinatura, não implementar atualização automática silenciosa: o app só pode **avisar** que
existe versão nova e abrir a página de release.

## Privacidade da verificação de atualização

A checagem de atualização é **manual** (Configurações → Verificar atualizações). Ela faz uma requisição HTTPS
pública à API do GitHub (`api.github.com/repos/andrealb92/notadesk/releases/latest`) sem enviar dados fiscais,
identificador de usuário ou telemetria. Nenhuma checagem automática roda em segundo plano.
