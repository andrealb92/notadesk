## Resumo

Descreva de forma clara e objetiva o que este Pull Request altera e qual problema resolve.

Fixes #(número-da-issue)

## Tipo de mudança

- [ ] Correção de bug (`fix`)
- [ ] Nova funcionalidade (`feat`)
- [ ] Refatoração / melhoria interna (`refactor`)
- [ ] Documentação (`docs`)
- [ ] CI / build / dependências (`chore`)

## Como foi testado

Descreva os cenários validados (testes unitários, fluxo na UI, testes em Homologação).

## Checklist

- [ ] `npm run typecheck` passa sem erros
- [ ] `npm run lint` e `npm run format:check` passam sem erros
- [ ] `npm test` passa sem erros (com testes adicionados/atualizados para lógica de negócio ou segurança)
- [ ] `npm run build` conclui sem erros
- [ ] Qualquer teste de emissão/cancelamento foi feito **exclusivamente em Homologação (Produção Restrita)**
- [ ] `npm run audit:public` passa (o hook de pré-commit e o job `security` do CI validam o mesmo)
- [ ] Confirmo que **nenhum** certificado (`.pfx`/`.p12`), senha, token, banco `.db`, backup ou dado fiscal real
      (XML/DANFSe/CSV, CPF/CNPJ de cliente, print) foi incluído nos commits
