# Guia de uso — NotaDesk

Guia passo a passo para quem usa o NotaDesk no dia a dia: cadastrar o primeiro emissor, testar em Homologação, emitir, reconciliar, cancelar, exportar para a contabilidade e fazer backup.

> Problemas ao abrir o aplicativo (Gatekeeper, SmartScreen, keyring Linux) estão resumidos na seção [Solução de problemas](../README.md#solução-de-problemas) do README.

---

## Índice

- [1. O que você precisa antes de começar](#1-o-que-você-precisa-antes-de-começar)
- [2. Cadastrar o primeiro emissor](#2-cadastrar-o-primeiro-emissor)
- [3. Ativar a Senha Mestra (recomendado)](#3-ativar-a-senha-mestra-recomendado)
- [4. Testar a conexão com a SEFIN](#4-testar-a-conexão-com-a-sefin)
- [5. Cadastrar tomadores e modelos de serviço](#5-cadastrar-tomadores-e-modelos-de-serviço)
- [6. Emitir uma NFS-e](#6-emitir-uma-nfs-e)
- [7. Se a nota ficar em “processando”](#7-se-a-nota-ficar-em-processando)
- [8. Abrir/ baixar XML e DANFSe](#8-abrir-baixar-xml-e-danfse)
- [9. Cancelar uma nota](#9-cancelar-uma-nota)
- [10. Clonar e reemitir](#10-clonar-e-reemitir)
- [11. Exportar o pacote mensal para a contabilidade](#11-exportar-o-pacote-mensal-para-a-contabilidade)
- [12. Alternar para Produção](#12-alternar-para-produção)
- [13. Backup e restauração](#13-backup-e-restauração)
- [14. Vários emissores](#14-vários-emissores)

---

## 1. O que você precisa antes de começar

- **Certificado digital A1** (`.pfx` ou `.p12`, ICP-Brasil), válido, de CPF ou CNPJ, e a senha dele. É com esse certificado que o NotaDesk assina a DPS e se autentica (mTLS) na SEFIN.
- **Código IBGE do município** do emissor (7 dígitos — ex.: São Paulo é `3550308`).
- **Inscrição municipal** (opcional, conforme o seu município).
- **Código de tributação nacional (`cTribNac`, 6 dígitos)** do serviço — ex.: `010701`. Opcionalmente, o código municipal (`cTribMun`) usado pelo seu município.
- No **Simples Nacional (ME/EPP)**: o regime de apuração (`regApTribSN`) e a alíquota aproximada, se aplicável às regras de `totTrib`.

Se você já emitiu uma NFS-e de verdade, pode pular parte disso: no cadastro, o NotaDesk lê o PDF (DANFSe) ou o XML de uma nota recente e preenche esses campos automaticamente (passo 3 da seção 2). Confira tudo antes de concluir — a importação é uma sugestão, não uma validação fiscal.

> [!WARNING]
> As Notas em **Homologação (Produção Restrita)** não têm valor fiscal. As de **Produção** são documentos fiscais reais. Ao cadastrar um emissor, ele **sempre começa em Homologação** — só altere o ambiente depois de testar e conferir tudo (passo 12).

---

## 2. Cadastrar o primeiro emissor

1. Abra o NotaDesk. Na primeira execução, um assistente guia o cadastro em etapas: boas-vindas → como o app protege seus dados → certificado → senha → (opcional) nota de exemplo → identificação → regime/serviço.
2. **Selecione o certificado A1** (`.pfx`/`.p12`, até 10 MB) clicando ou arrastando o arquivo. Informe a senha na etapa seguinte: o app valida localmente, extrai titular, CPF/CNPJ e validade, e já preenche nome e documento. Certificado vencido é recusado.
3. **(Opcional) Importe uma nota recente.** Anexe o PDF (DANFSe) ou o XML de uma NFS-e já emitida. O app extrai do bloco do _prestador_ o IBGE, a inscrição municipal, a situação/regime no Simples Nacional e os códigos de tributação. Se nada for reconhecido, preencha manualmente.
4. **Identificação:** confirme razão social/nome, CPF ou CNPJ (dígito verificador é validado) e o código IBGE do município (7 dígitos). Inscrição municipal é opcional.
5. **Regime e serviço padrão:**
   - _Situação no Simples Nacional:_ Não Optante (`1`), MEI (`2`) ou ME/EPP (`3`);
   - Se ME/EPP, escolha o _regime de apuração_ (federais + ISSQN pelo SN; federais pelo SN e ISSQN fora; ou ambos fora) e informe a alíquota aproximada, se aplicável;
   - Informe o **`cTribNac` (6 dígitos, obrigatório)** e o `cTribMun` (opcional);
   - Em _Numeração da DPS_ (avançado), ajuste série (padrão `2`) e próximo número, somente se você já emite DPS por outro sistema e precisa continuar a sequência. Em dúvida, mantenha série `2` e número `1`.
6. **Concluir configuração.** O emissor é criado já em **Homologação**, com certificado cifrado no cofre local.

Para cadastrar outro emissor depois, use **Adicionar emissor** na barra lateral. Para editar dados (inclusive trocar o certificado ou o ambiente), use **Configurações**.

---

## 3. Ativar a Senha Mestra (recomendado)

Em **Configurações → Cofre Local & Senha Mestra**:

- **Modo padrão (cofre do SO):** a chave que protege os certificados fica no Keychain (macOS), DPAPI (Windows) ou Secret Service (Linux). Não pede senha ao abrir.
- **Senha Mestra:** adiciona uma senha de desbloqueio (mínimo 8 caracteres) derivada com `scrypt`, bloqueio automático por inatividade (1–240 minutos, padrão 30) e a chave passa a viajar cifrada nos backups — é o modo **portável entre máquinas**.

Ative a Senha Mestra especialmente se:

- você está no **Linux sem keyring** (o app mostra o aviso de fallback `plain:` — nesse modo o certificado fica decifrável a partir do `.db`, e a Senha Mestra é obrigatória); ou
- você pretende **mover o backup para outro computador** com tudo desbloqueável só com a senha.

> [!CAUTION]
> **Não existe recuperação de Senha Mestra esquecida.** Sem a senha, os certificados cifrados não podem ser abertos (as notas e o cadastro permanecem, e você reimporta os certificados). Guarde a senha em um gerenciador de senhas e faça backup criptografado com calma — não compartilhe o arquivo `.db`.

---

## 4. Testar a conexão com a SEFIN

Em **Configurações → Ambiente SEFIN Nacional**, clique em **Testar conexão mTLS** para o emissor ativo. Ele faz um handshake mTLS real com o endpoint do ambiente selecionado e informa latência/resultado:

- **HTTP 401/403** → a SEFIN recusou o certificado: confira validade, ambiente (Homologação × Produção) e se o A1 é o do emissor.
- **HTTP 5xx / timeout** → indisponibilidade temporária; tente de novo em alguns minutos.
- **OK** → certificado aceito no ambiente. Isso não valida dados fiscais (códigos, IBGE, regime) — só a autenticação.

---

## 5. Cadastrar tomadores e modelos de serviço

### Tomadores (aba Tomadores)

Nome, CPF/CNPJ (validado) e e-mail opcional, por emissor. Na tela **Emitir**, o campo de tomador oferece autocomplete com os cadastrados; você também pode marcar _“Salvar ou atualizar este tomador”_ durante a emissão para reutilizá-lo depois.

### Modelos de serviço (aba Serviços)

Título, `cTribNac`, `cTribMun` opcional, descrição padrão e valor padrão opcional. Na emissão, escolher um modelo preenche código, descrição e valor — o que reduz erro de digitação e acelera a rotina mensal.

---

## 6. Emitir uma NFS-e

1. Na aba **Emitir**, confira o **emissor ativo** (barra lateral) e o **ambiente** exibido (Modo Teste × Produção).
2. Informe **tomador** (nome e CPF/CNPJ; e-mail opcional) — escolha um cadastro salvo ou digite um novo.
3. Escolha o **modelo de serviço** (se houver) ou informe código (`cTribNac`), descrição (3–2000 caracteres) e **valor** (maior que R$ 0,00). A data de competência é a de hoje, salvo ajuste na tela.
4. Confira tomador, código, descrição e valor. Clique em **Emitir NFS-e**.
5. O app reserva o próximo número de DPS, monta e assina a DPS, salva a nota como `processing` e só então transmite à SEFIN. O resultado aparece na aba **Notas**:
   - **Emitida** → com número da NFS-e e chave de acesso;
   - **Rejeitada** → com a mensagem de erro da SEFIN (código/regime/IBGE divergentes são as causas mais comuns): corrija os dados — no emissor, se for o caso — e reemita;
   - **Processando** → houve dúvida na comunicação; veja o próximo passo.

> [!TIP]
> Valor é digitado em reais na interface, mas gravado em centavos inteiros no banco — sem erro de arredondamento de ponto flutuante.

---

## 7. Se a nota ficar em “processando”

Isso acontece quando a resposta da SEFIN não pôde ser classificada com segurança (timeout, queda de rede no meio da transmissão, XML corrompido). A nota **não** é reemitida automaticamente, para evitar duplicidade.

1. Na nota, clique em **Atualizar status**. O app consulta `GET /dps/{dps_id}` e, havendo chave de acesso, `GET /nfse/{chave}`.
2. Se a DPS existir na SEFIN, a nota vira **Emitida** e o XML é baixado.
3. Se a SEFIN retornar 404, o app aguarda a **janela de segurança de 15 minutos** desde a criação da nota antes de concluir que ela não foi registrada. Dentro da janela, tente de novo mais tarde; depois dela, a nota é marcada como rejeitada e pode ser reemitida com segurança (use **Clonar/Reemitir**).

Além do botão, o NotaDesk reconcilia notas em processamento **automaticamente em segundo plano**: com o app aberto e o cofre desbloqueado, notas em `processing` há mais de 5 minutos são consultadas a cada 10 minutos, e a lista é atualizada sozinha quando o status muda. O comportamento é o mesmo da reconciliação manual e nunca reemite a nota.

Não emita uma segunda nota “igual” enquanto a primeira estiver em processamento.

---

## 8. Abrir/ baixar XML e DANFSe

Na aba **Notas**, selecione a nota:

- **Baixar XML** — salva o XML oficial da NFS-e (ou o da DPS, se a nota ainda não tiver XML oficial).
- **Abrir DANFSe / Baixar DANFSe (PDF)** — baixa o PDF oficial no ADN (com cache local: as próximas aberturas não precisam de rede) e abre no visualizador padrão do sistema, ou salva onde você indicar.
- **Consultar na consulta pública** — abre a página oficial com a chave de acesso no navegador do sistema.

Downloads usam nomes sanitizados (número da nota/chave), sem caminho ou caracteres vindos de dados não confiáveis.

---

## 9. Cancelar uma nota

Na aba **Notas**, abra uma nota **Emitida** e clique em **Cancelar nota**:

1. Escolha a **justificativa codificada** — `Erro na emissão` (`1`), `Serviço não prestado` (`2`) ou `Outros` (`9`);
2. Escreva o **motivo** (15–255 caracteres, exigência do evento de cancelamento);
3. Confirme. O app assina o evento `101101` com o certificado, transmite à SEFIN e, em caso de resposta ambígua, verifica se o cancelamento já foi registrado antes de concluir (idempotência). A nota **Cancelada** guarda o XML do evento e o motivo; o PDF em cache é descartado.

Só notas emitidas com chave de acesso podem ser canceladas. Cancelamento em Produção é definitivo no sentido fiscal — confira justificativa e motivo antes de confirmar.

---

## 10. Clonar e reemitir

Em **Notas → Clonar / Reemitir**, os dados (tomador, código, descrição e valor) preenchem a tela **Emitir** para você ajustar o que mudou e emitir de novo. É o fluxo certo tanto para a mensalidade recorrente quanto para reemitir após uma rejeição ou após a reconciliação confirmar que a DPS não chegou à SEFIN.

---

## 11. Exportar o pacote mensal para a contabilidade

Na aba **Notas**:

1. Filtre por **ambiente** (Produção ou Modo Teste — a exportação exige um ambiente específico selecionado) e pelo **mês** desejado;
2. Clique em **Exportar .zip**.

O arquivo (`NotaDesk_<emissor>_<AAAA-MM>.zip`, com sufixo `_teste` em Homologação) contém:

- `xml/` — XML de cada nota emitida e/ou cancelada do período (e o XML do evento de cancelamento, quando houver);
- `resumo_<emissor>_<AAAA-MM>.csv` — número da NFS-e, série/número da DPS, status, ambiente, datas, tomador, código de tributação, valor, chave de acesso e descrição. Separador `;`, BOM UTF-8 (abre limpo no Excel) e proteção contra injeção de fórmula em planilhas.

Apenas notas **Emitidas** e **Canceladas** entram no pacote; o recorte do mês usa o horário de Brasília.

---

## 12. Alternar para Produção

Em **Configurações → Ambiente SEFIN Nacional**, os botões **Modo Teste** (Homologação) e **Produção** alternam o ambiente do emissor; a troca para Produção abre uma confirmação explícita. Antes de confirmar:

- [ ] Emitiu ao menos uma nota de teste em Homologação e conferiu XML e DANFSe;
- [ ] Conferiu **código IBGE**, **inscrição municipal**, **`cTribNac`/`cTribMun`**, **regime no Simples Nacional** e **alíquota** com a contabilidade;
- [ ] Rodou o **teste de conexão** já mirando o novo ambiente;
- [ ] Definiu a **numeração de DPS** de Produção (série e próximo número) se você já emitia por outro meio — Homologação e Produção têm sequências independentes.

Depois da troca, novas emissões vão para `sefin.nfse.gov.br` com valor fiscal real. Para voltar a testar, alterne de volta para Homologação — o histórico e as numerações de cada ambiente permanecem separados.

---

## 13. Backup e restauração

Em **Configurações → Backup Local (SQLite)**:

- **Exportar backup (.db)** salva uma cópia de `notadesk.db` (permissão restritiva no destino). Faça backups regulares e guarde-os em local seguro — esse arquivo contém o histórico completo e, no fallback `plain:`, os certificados decifráveis.
- **Restaurar backup** valida o arquivo (SQLite válido do NotaDesk), preserva uma cópia de segurança durante a troca e reinicia o app:
  - **Mesma máquina/usuário:** restauração completa.
  - **Outra máquina, modo padrão:** o app avisa “Chave do cofre indisponível”; clique em **Reinicializar cofre local** e reimporte o certificado A1 de cada emissor. Notas, tomadores e modelos são preservados.
  - **Outra máquina, com Senha Mestra ativada no backup:** desbloqueie com a senha e tudo volta, inclusive os certificados.

Se o backup foi gerado no fallback `plain:`, ative a Senha Mestra **antes** de exportar e só compartilhe o arquivo por canal seguro.

---

## 14. Vários emissores

Use o seletor na barra lateral para alternar entre emissores (cada um com seus tomadores, modelos, notas e numeração) e **Adicionar emissor** para cadastrar outro. Excluir um emissor apaga também seus cadastros e notas locais (a exclusão é em cascata no banco e não apaga nada na SEFIN) — exporte backup antes, se precisar do histórico.
