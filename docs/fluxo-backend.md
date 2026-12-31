# Fluxo do backend

A gestão agenda visitas. O técnico autenticado consulta apenas as atividades atribuídas ao seu cadastro. Ele inicia a visita, salva as atividades na sequência e envia o relatório para revisão. A gestão aprova a visita ou move o cartão para Aguardando com um motivo. A retomada volta para A fazer, Em andamento ou Em revisão, conforme o que já foi registrado.

| Evento | Estado inicial | Estado final | Responsável |
| --- | --- | --- | --- |
| Agendar visita | | A fazer | Gestão |
| Fazer check-in | A fazer | Em andamento | Técnico atribuído |
| Enviar relatório | Em andamento | Em revisão | Técnico atribuído |
| Aprovar | Em revisão | Concluído | Gestão |
| Aguardar terceiro | A fazer, Em andamento ou Em revisão | Aguardando | Gestão |
| Retomar | Aguardando | Estado de execução correspondente | Gestão |
| Registrar ocorrência | Visita em andamento | Ocorrência em A fazer | Técnico atribuído |
| Encaminhar solicitação da loja | Visita iniciada | Solicitação em revisão | Técnico atribuído |
| Pedir edição de atividade enviada | Visita em revisão ou concluída | Pedido em revisão | Técnico atribuído |
| Enviar adendo autorizado | Visita em revisão ou concluída | Visita em revisão | Técnico atribuído |

O servidor valida os campos e as transições antes da gravação, carimba os horários de envio e movimentação e acrescenta o evento ao histórico existente. Cada gravação usa a revisão do registro, a chave de idempotência e a auditoria na mesma transação. Os registros de campo vinculados precisam apontar para uma visita do mesmo técnico e da mesma loja.

O adendo preserva o relatório original e guarda uma cópia das respostas revistas com autor, motivo, atividade e horário. A gravação do adendo consome a autorização na mesma transação. A pesquisa pública é emitida pela gestão depois do envio do relatório e usa um token gerado no servidor para receber a avaliação separadamente.

A temperatura do freezer é registrada como medição. Os limites, a classificação sanitária e a gravidade aguardam a validação UAN conforme as [pendências da UAN](pendencias-uan.md). O envio exige lote, validade, temperatura numérica, identificação do responsável da loja e evidência fotográfica da auditoria.

As regras seguem as premissas de autorização perto dos dados, idempotência e auditoria do Rito. Esta implementação usa os registros operacionais do protótipo. O versionamento publicado de templates, as evidências em armazenamento privado separado e a classificação automática prevista no plano são etapas posteriores.
