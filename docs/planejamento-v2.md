# Planejamento v2: gestor e técnico

Data: 30/12/2026. Base: leitura do código atual (`src/App.tsx`, `src/operacao.tsx`, `server/app.mjs`, `server/regras.mjs`, `server/convites.mjs`). Este documento revê o fluxo de uso. Em caso de divergência com `plano_gestao.md`, que descreve o alvo original, vale o que está aqui sobre o comportamento de hoje.

**A decidir com o cliente:** a lista de perguntas da seção 4 e as cinco perguntas da seção 6. Nenhuma pergunta do checklist foi alterada.

## 1. O fluxo em uma página

| # | Quem | O que faz | O que o outro lado recebe |
| --- | --- | --- | --- |
| 1 | Gestor | Cadastra cliente e convida o técnico | Link de uso único, válido por 72 horas |
| 2 | Técnico | Cria a senha e entra | Nome disponível para receber visitas |
| 3 | Gestor | Agenda a visita com loja, técnico, período, horário, motivo e orientação | Visita na rota do técnico |
| 4 | Técnico | Faz check-in | Cartão em **Em andamento**, com horário do servidor |
| 5 | Técnico | Salva seis atividades em ordem | Progresso e registro parcial no cartão |
| 6 | Técnico | Registra ocorrência ou pedido da loja, quando houver | Cartão próprio, contado em Pendências |
| 7 | Técnico | Envia o relatório | Cartão em **Em revisão** |
| 8 | Gestor | Revisa e aprova | Visita em **Concluído** |
| 9 | Gestor | Gera o link da pesquisa e envia à loja | Avaliação do cliente, separada do relato do técnico |

As mudanças chegam ao outro lado quando a tela é atualizada. Não há aviso por push, e-mail ou WhatsApp.

## 2. Gestor → técnico

### 2.1 Cadastro e convite

**Hoje.** Em **Equipe → Convidar pessoa**, o gestor informa nome, e-mail e perfil. O app mostra um link para copiar e enviar por fora. No perfil do técnico é possível gerar novo link, corrigir o nome e desativar o cadastro. O link novo invalida o anterior. A senha antiga continua valendo até o link ser usado; ao usar, as sessões abertas são encerradas.

**Lacunas.**

- O gestor não vê se o convite foi usado, está pendente ou venceu. O técnico já aparece como “Ativo” antes de criar a senha.
- O link do convite não identifica a pessoa na tela de criação de senha. Quem abre o link errado só descobre depois.
- Não há telefone, região nem reativação de cadastro.
- Um gestor não pode ser renomeado ou desativado pelo app.
- A visita aponta para o técnico pelo nome. Renomear atualiza os dois juntos, mas o vínculo correto é o identificador da pessoa.

### 2.2 Agendamento e atribuição

**Hoje.** Em **Operações → Nova atividade**, o gestor escolhe cliente ativo, técnico, motivo, período (dia, semana, quinzena ou mês), data de referência, horário e orientação. O técnico só recebe as próprias visitas. O check-in é aceito em qualquer dia dentro do período.

**Lacunas.**

- **Não existe tela para mudar a data.** O cartão permite trocar técnico, horário e orientação. O servidor já aceita nova data antes do check-in. A tela do técnico diz “Fale com a gestão para reagendar”, mas a gestão não tem como fazer isso.
- **Visita vencida some da rotina.** Se a data passa sem check-in, a visita fica em A fazer. O técnico só a encontra voltando no calendário, e o painel do gestor não a destaca.
- Não é possível cancelar uma visita criada por engano.
- Não há repetição automática para acompanhamento semanal ou mensal.
- Não há alerta de dois atendimentos no mesmo horário para o mesmo técnico.

## 3. Técnico → gestor

### 3.1 Check-in

**Hoje.** O técnico abre a visita e registra a chegada. O servidor grava o horário e fixa o checklist vigente para aquela visita. A chegada é declarada: o app não coleta localização.

**Lacunas.** O horário previsto aparece ao lado, mas o gestor não recebe o cálculo de atraso. Não há check-out separado, então a duração vai do check-in ao envio.

### 3.2 Atividades, fotos e desvios

**Hoje.** A ordem é Qualidade do produto → Produção → Equipamentos e temperatura → Preço, exposição e qualidade final → Encerramento técnico → Fotos para auditoria. Cada pergunta aceita **Conforme** ou **Desvio**. Desvio exige descrição e foto. Produção exige lote, validade e foto. Equipamentos exige temperatura e foto. O encerramento exige nome e cargo do responsável. O envio exige ao menos uma foto da exposição.

**Lacunas.**

- **Respostas só são gravadas ao salvar a atividade inteira.** Se o navegador fechar no meio de oito perguntas, elas se perdem. Há aviso ao sair, mas o sistema pode encerrar o app sem avisar.
- Não há “Não se aplica”. O técnico precisa marcar Conforme ou Desvio para algo que não pôde observar.
- A foto é reduzida para 640 px no lado maior. Isso pode impedir a leitura de rótulo, lote e termômetro.
- O texto diz que é possível selecionar várias imagens, mas o campo pede a câmera. Em parte dos celulares, a galeria não aparece.
- Um único lote e uma única temperatura por visita, mesmo em loja com vários freezers e produtos.
- O app exige conexão para gravar.

### 3.3 Ocorrências e pedidos da loja

**Hoje.** Durante a visita, o técnico registra ocorrência com origem, estado inicial, intervenção e resultado. No encerramento, pode encaminhar um pedido da loja. Os dois viram cartões ligados à visita.

**Lacunas.** A ocorrência não aceita foto nem gravidade. O técnico não vê o andamento depois de enviar.

### 3.4 Envio, revisão e aprovação

**Hoje.** O envio move a visita para Em revisão. O gestor pode aprovar ou mover para Aguardando com motivo. Depois do envio, o relatório original não muda. Correções exigem pedido do técnico, aprovação do gestor e geram um adendo com autor, motivo e horário.

**Lacunas.**

- **O gestor não consegue devolver um relatório.** Se falta algo, a única saída no app é aprovar ou deixar aguardando. O pedido de correção só pode partir do técnico, e a tela só oferece isso em visitas de rotina.
- O gestor também não recusa um pedido de edição. Ele só aprova ou deixa em espera.
- Não há confirmação antes de aprovar, e o autor da aprovação não aparece no cartão.

### 3.5 O que o gestor passa a ver

**Hoje.** O painel Hoje mostra agendadas, em loja, realizadas e com pendência, além de ocorrências abertas, conformidade, visitas realizadas, perdas informadas e satisfação. O cartão traz respostas, fotos e histórico. Relatórios exporta CSV e impressão.

**Lacunas.**

- **Um desvio no checklist não vira pendência.** O filtro de alertas procura ocorrência ou pedido. Uma visita com cinco desvios chega à revisão igual a uma sem nenhum. A contagem por visita só aparece no histórico do cliente e em Relatórios; no painel ela entra apenas na média de conformidade.
- O campo de alerta existe na tela, mas o servidor não o preenche.
- A temperatura é registrada sem classificação, até a validação UAN.
- A resposta da pesquisa fica no cartão e na média do painel, sem lista de avaliações baixas.

## 4. Perguntas do checklist — PROPOSTA a validar com o cliente

As observações do cliente não estavam disponíveis. As recomendações abaixo vêm da leitura do checklist padrão e do comportamento do app. **Nada foi alterado em `shared/checklist.json`.** A gestão pode ter editado as perguntas em **Gerenciamento → checklist**; nesse caso, compare esta tabela com a versão publicada antes da conversa.

Critérios:

1. **Sentido único.** As opções são “Conforme: está como deveria estar” e “Desvio”. Uma pergunta como “Existem produtos vencidos?” deixa dúvida: “sim” seria Desvio, mas muitos leem Conforme como “sim”.
2. **Sem repetição.** Cada fato é perguntado uma vez.
3. **Observável na visita.** O técnico consegue verificar no local.
4. **Uma ideia por pergunta.** Pergunta dupla esconde qual parte falhou.

Itens com **[UAN]** tratam de segurança de alimentos. Redação, limite e eventual remoção dependem também do profissional responsável, conforme [pendências da UAN](pendencias-uan.md).

| Atividade | Pergunta atual | Proposta | Motivo e redação sugerida |
| --- | --- | --- | --- |
| Qualidade do produto | Os produtos armazenados estão protegidos? | **Manter** [UAN] | Observável e em sentido único. |
| Qualidade do produto | Os produtos abertos ou fracionados estão identificados? | **Manter** [UAN] | Observável. Absorve parte da pergunta sobre produtos abertos. |
| Qualidade do produto | Os produtos inspecionados estão dentro da validade? | **Manter** [UAN] | Cobre a pergunta sobre vencidos, já no sentido correto. |
| Qualidade do produto | O lote que vence primeiro é usado primeiro? (PVPS) | **Reescrever** [UAN] | Unir com a de FIFO: “Os lotes são usados na ordem correta?”. A regra de PVPS e de desempate fica na orientação. |
| Qualidade do produto | Entre lotes com a mesma validade, o que chegou primeiro é usado primeiro? (FIFO) | **Remover** [UAN] | Só vale quando há lotes com a mesma validade. Fica na orientação da anterior. |
| Produção | A equipe higieniza as mãos antes de manipular alimentos? | **Manter** [UAN] | Comportamento específico e observável. |
| Produção | A área de preparo separa produtos crus dos prontos? | **Manter** [UAN] | Específica e observável. |
| Produção | O assamento segue a ficha técnica do produto? | **Manter** | Compara com uma referência. Depende de a ficha estar acessível ao técnico, o que hoje não ocorre no app. |
| Produção | O corte e a disposição nas telas seguem a ficha técnica? | **Manter** | Mesma condição sobre a ficha. |
| Produção | A loja pratica produção diária no modelo D-1? | **Reescrever** | “D-1” pode não ser claro. Sugestão: “A produção de hoje foi planejada no dia anterior?”. Confirmar o que o cliente chama de D-1. |
| Produção | O processo de produção segue procedimentos higiênicos e sanitários? | **Remover** [UAN] | Ampla demais. Repete mãos, separação e superfícies. |
| Produção | Existem perdas de produto por erro de processo? | **Reescrever** | Sentido invertido. Sugestão: “A produção observada ocorreu sem perdas por erro de processo?”. |
| Produção | Existem perdas por excesso de produção? | **Reescrever** | Sentido invertido. Sugestão: “A quantidade produzida evitou perdas por excesso de produção?”. Avaliar uma quantidade opcional. |
| Equipamentos | As superfícies de contato estão limpas antes do uso? | **Manter** [UAN] | Observável. |
| Equipamentos | Os equipamentos estão íntegros e em condições de uso? | **Manter** | Ajuda a abrir manutenção. |
| Equipamentos | Os equipamentos em comodato são utilizados de forma adequada? | **Reescrever** | “Adequada” é subjetivo e nem toda loja tem comodato. Sugestão: “O equipamento em comodato é usado só com os produtos e a finalidade combinados?”. Confirmar a regra comercial. Precisa de “Não se aplica”. |
| Equipamentos | Existem produtos abertos e fora da embalagem original? | **Remover** [UAN] | Sentido invertido e repetida: já há proteção e identificação em Qualidade do produto. |
| Equipamentos | Existem produtos vencidos ou próximos do vencimento? | **Remover** [UAN] | Sentido invertido e repetida. “Próximo” precisaria de prazo definido pela UAN. |
| Preço e exposição | A fermentação segue o tempo indicado na ficha técnica? | **Manter**, mudando de atividade | Pertence a Produção, antes do assamento. |
| Preço e exposição | A vitrine protege os produtos prontos para consumo? | **Manter** [UAN] | Observável. |
| Preço e exposição | O preço exposto corresponde ao preço cadastrado? | **Manter** | Comparação objetiva. |
| Preço e exposição | O produto pronto corresponde ao padrão da ficha técnica? | **Manter** | Critério com referência. |
| Preço e exposição | Os produtos estão dentro do padrão técnico e despertam o desejo de compra? | **Reescrever** | Pergunta dupla. A primeira parte repete a anterior. Sugestão: “A exposição está abastecida, organizada e com boa aparência?”. |
| Encerramento | O técnico chegou no horário combinado? | **Remover do checklist** | O técnico não vê esta pergunta hoje. Ela já é feita ao cliente na pesquisa. |
| Encerramento | O técnico permaneceu até o fim do atendimento? | **Remover do checklist** | O técnico não vê esta pergunta hoje. Se for útil, incluir na pesquisa do cliente. |
| Encerramento | O atendimento resolveu o que a loja precisava? | **Remover do checklist** | O técnico não vê esta pergunta hoje. A pesquisa já pergunta se as necessidades foram atendidas. |

**Resultado se tudo for aceito:** o técnico passa de 23 para 19 perguntas. São 13 mantidas, 6 reescritas, 4 removidas da tela dele e 3 itens antigos retirados do cadastro.

### Cuidados técnicos ao aplicar

- **Perdas:** o indicador do painel e o histórico do cliente localizam essas perguntas pelos trechos “erro de processo” e “excesso de produção”. As redações sugeridas preservam os trechos. O ideal é dar um código fixo a cada pergunta.
- **Encerramento:** os três rótulos antigos são usados pelo servidor para ler relatórios anteriores e bloquear nomes repetidos. A retirada exige ajuste em `server/regras.mjs`, com teste de relatório antigo.
- **Visitas iniciadas:** cada visita guarda o checklist do check-in. A mudança vale para os próximos check-ins.
- **Perguntas da pesquisa do cliente** ficam no código e não são editáveis pela gestão.

## 5. Prioridades

### P0: fecha o ciclo entre gestor e técnico

| Entrega | Critério de aceite |
| --- | --- |
| Aprovar e publicar a revisão das perguntas | Lista validada pelo cliente e, nos itens [UAN], pelo profissional. Nova visita usa a lista nova; a antiga continua legível. |
| Devolver relatório com motivo | Gestor escolhe a atividade e escreve o motivo. Técnico vê a devolução na rota e corrige por adendo. O original é preservado. |
| Reagendar e cancelar antes do check-in | Gestor altera a data ou cancela com motivo. O técnico vê a mudança. O histórico é mantido. |
| Mostrar visitas atrasadas | Técnico e gestor veem visitas vencidas sem check-in no topo, sem procurar no calendário. |
| Sinalizar desvios na revisão | Cartão mostra a quantidade de desvios, e o filtro de pendências os inclui. Sem classificar gravidade antes da UAN. |

### P1: reduz perda de trabalho em campo

| Entrega | Critério de aceite |
| --- | --- |
| Rascunho por pergunta | Fechar e reabrir o app na mesma visita recupera as respostas não enviadas. Definir antes onde guardar fotos e por quanto tempo. |
| Situação do convite | Gestor vê pendente, vencido ou acesso criado. |
| Opção “Não se aplica” | Exige motivo curto e fica fora do cálculo de conformidade. |
| Fotos legíveis | Rótulo e termômetro podem ser lidos. Rever tamanho, limite de envio e armazenamento juntos. |
| Foto na ocorrência e retorno ao técnico | Técnico anexa foto e vê a situação das ocorrências que abriu. |
| Ficha técnica no app do técnico | A ficha do produto abre a partir da pergunta que a cita. |

### P2: escala da operação

- Vínculo da visita pelo identificador do técnico e código fixo por pergunta.
- Visitas recorrentes e aviso de conflito de horário.
- Vários lotes e freezers por visita.
- Operação sem conexão com fila de envio.
- Aviso de nova visita, devolução e envio.
- Classificação de temperatura e gravidade, **somente depois** da validação UAN.
- Localização no check-in, se o cliente quiser e a política de uso for definida.

## 6. Perguntas para a próxima conversa com o cliente

1. Quais perguntas o cliente citou como inúteis? Elas coincidem com as quatro remoções propostas?
2. O que significa “produção diária D-1” para a equipe?
3. Quando o relatório está incompleto, o gestor quer devolver ao técnico ou completar ele mesmo?
4. A foto deve ser tirada na hora ou pode vir da galeria?
5. Quem é o profissional que valida os itens [UAN], e até quando?

## 7. O que esta entrega já mudou no app do técnico

- Rotas com a visita do dia mais perto do topo, calendário em uma linha e envio confirmado na própria tela.
- Apresentação de três quadros na primeira entrada, que pode ser pulada e revista em **Como funciona o atendimento**.
- E-mail preenchido no login logo após criar a senha.
- Atividades compactas, com destaque apenas para a próxima.
- **Registrar ocorrência** como botão com texto, no fim da lista de atividades.
- Confirmações de check-in, atividade e envio só depois da resposta do servidor.

As lacunas das seções 2 e 3 continuam abertas.
