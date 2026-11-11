# Validação do plano na demonstração

Escopo confirmado: dados fictícios e persistência no navegador. Git, banco, login e autenticação foram adiados.

| Fase | Cobertura atual | Pendências |
| --- | --- | --- |
| F0 | Inventário, divergências e pendências UAN documentados | Capturas de referência e congelamento formal |
| F1–F2 | Vite mantido para a demonstração | Fundação Next.js, gates completos e identidade adiados |
| F3–F4 | Telas de cadastros ilustrativas e checklist guiado | CRUD completo, históricos e templates versionados |
| F5 | Cinco etapas, registro de lote, confirmação da loja e resumo de envio | Agenda para múltiplas visitas, oferta condicional, mídia persistida e sincronização |
| F6 | Cinco colunas, movimentação pelo cartão ou por arraste, motivo de espera, ocorrências, histórico de movimentação e aprovação pelo gestor | Máquina de estados completa, adendos e ações corretivas automáticas |
| F7 | Contagem do quadro por região e técnico; relatórios dos registros locais com filtros, CSV e impressão | Indicadores históricos, visões por cliente e técnico, triagem de alertas e testes ponta a ponta |
| F8 | Adiada neste escopo | Infraestrutura e validação de implantação |

## Roteiro de conferência

1. Na visão do técnico, registre uma ocorrência e preencha uma intervenção de exemplo.
2. Em Operações, confira o cartão e mova-o para Aguardando com um motivo.
3. No Dashboard, confira a contagem de ocorrências abertas.
4. Em Relatórios, selecione Ocorrência e o técnico responsável. Confira se o cartão aparece na lista e no CSV.
5. Altere o filtro para um intervalo fora da data do registro. A lista deve ficar vazia e os botões de exportação desabilitados.

O build Vite foi executado. O roteiro acima é de validação manual e não foi executado no navegador nesta etapa.
