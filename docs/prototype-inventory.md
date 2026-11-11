# Inventário do protótipo — Fase 0

Inspeção estática em 10/11/2026. O projeto é uma aplicação React 19 com TypeScript, Vite 8 e Tailwind 4; não há Next.js, backend, autenticação, testes automatizados ou banco de dados. O diretório fornecido não é um repositório Git.

## Código e telas

`src/App.tsx` concentra dados, estado e componentes. `App` alterna entre gestor e técnico. O gestor tem Dashboard, Clientes (`Clients`, `ClientDrawer`, `NewClientModal`), Equipe (`Team`), Operações (`Kanban`, `VisitModal`), Relatórios (`Reports`) e Produtos (`Products`). O técnico usa `TechnicianApp` e `StepHead`, com agenda e seis etapas. `Sidebar`, `Head`, `Kpi`, `CardHead`, `Modal`, `Info` e `Icon` são componentes compartilhados. Não há separação de domínio ou serviços.

Os dados fictícios `clients`, `staff`, `initialVisits` e `columns` estão no mesmo arquivo. Visitas são mantidas no estado React e na chave `sabor-e-arte.visits` do localStorage. O fluxo do técnico modifica a visita de ID 3; não representa usuários ou dispositivos independentes.

## Navegação e comportamento

As seções do gestor são selecionadas por estado e hash inicial; a aplicação escreve o hash com `replaceState`, sem roteador ou tratamento de `hashchange`. A visão do técnico não possui rota própria. O Kanban usa drag-and-drop nativo e seletor de etapa, mas não impõe a máquina de estados do plano. Após o fechamento do técnico, a visita passa para `done` se não há necessidade ou `analysis` se há, sem aprovação do gestor.

O cadastro de cliente fecha com mensagem, sem gravar dados. Há outros botões decorativos ou mensagens de sucesso sem ação real. Métricas, agenda, horários, GPS e exportações de relatórios usam exemplos fixos. Fotos são verificadas apenas por seleção de arquivo, sem persistência ou upload. Não há fila de sincronização: a mensagem e a temporização de envio são simuladas.

## Regras e validações observadas

- Temperatura: `Number(temp) > -15` é considerada fora do padrão; exige justificativa com mais de cinco caracteres e arquivo selecionado. A interface apresenta “Faixa segura: -25°C a -15°C”. Esses valores são prototípicos, não validados por UAN.
- Limpeza/conservação exige resposta; estoque exige três confirmações e, se ocorrência foi aberta, descrição com mais de cinco caracteres.
- Produção exige quatro respostas; evidências exigem três seleções; necessidade aberta exige descrição com mais de cinco caracteres.
- Não há validação de limites de lote e validade nem classificação de severidade no servidor. A jornada difere da seção 10.1 do plano.

## Estilos e arquivos

`src/index.css` contém estilos convencionais, regras responsivas e sobrescritas posteriores. Tokens finais declarados em `:root`: texto/fundo escuro `#101010`, papel `#f6f6f4`, borda `#e4e4e4`, vermelho `#b94b3f`, amarelo `#e2b93b`, azul `#5f6b75` e verde `#4c7c64`; diversas regras usam cores fixas adicionais, incluindo amarelo `#f2c94c`. As fontes importadas são DM Sans e Manrope por Google Fonts. O logo está em `src/assets/sabor-e-arte-logo.png`, o favicon em `public/favicon.png`.

`public/manifest.webmanifest` usa `start_url: /` e `display: standalone`. `public/sw.js` aplica rede primeiro a GETs e armazena respostas em cache; não discrimina conteúdo autenticado, logo não atende à decisão D9. `src/main.tsx` registra o service worker apenas em produção. `vite.config.ts` importa `.figma/make/site.json` e contém plugins próprios do Figma Make.

## Divergências e pendências da F0

1. As cinco colunas e as seis etapas existentes divergem das máquinas de estado e da jornada do plano.
2. O limite de temperatura do protótipo difere da proposta provisória do plano; nenhum dos dois está validado por profissional.
3. O pedido anterior restringia o trabalho a dados fictícios sem banco; este plano posterior prevê aplicação real com banco local. Confirmar o escopo antes da F1.
4. Não há metadados Git nesta pasta: tag, branch e commits previstos não podem ser criados neste checkout.
5. Capturas de referência desktop/mobile ainda não foram realizadas. O protótipo permanece na localização original, sem movimentação ou congelamento, para preservar o estado atual até o aceite e resolução do Git.
6. G1 e G7 ainda não foram executados: Prettier e uma rotina de varredura de segredos não estão configurados; o ambiente de Git necessário para verificar arquivos rastreados está ausente.
