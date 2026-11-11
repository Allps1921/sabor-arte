# Plano de implementação — +Gestão (Sabor e Arte)

> **Status:** versão final, pronta para execução pelo agente · **Data:** 10/11/2026
> **Escopo:** reconstruir o protótipo atual (React + Vite, dados fictícios) como sistema real, rodando **local** (frontend + backend) e preparado para **Cloudflare (D1/R2)** quando entrar em validação na empresa do gestor.

---

## 0. Como o agente deve usar este documento

1. **Este plano foi escrito a partir do README do protótipo e de conversas de descoberta com o gestor, não a partir do código.** O primeiro trabalho (Fase 0) é validar as premissas contra o repositório real. Onde o código contradisser o plano, registrar o desvio, não ignorar.
2. **Marcadores usados:**
   - `[DECISÃO]` — decisão tomada; só mude com um ADR justificando.
   - `[VALIDAR]` — o agente confirma contra o código/ambiente antes de executar.
   - `[UAN]` — depende de validação de um profissional de nutrição/segurança de alimentos. O agente **não inventa** limites sanitários: usa o valor inicial indicado, marca como provisório e o lista em `docs/pendencias-uan.md`.
3. **Ordem e portões:** as fases são sequenciais. Uma fase só termina quando todos os **quality gates** aplicáveis (seção 12) estão verdes e os critérios de aceite da fase estão cumpridos. A F1 não começa antes da F0 ser aceita.
4. **Dúvida de produto:** não assumir em silêncio. Registrar em `docs/perguntas-abertas.md` com a opção adotada provisoriamente e seguir.
5. **Commits:** Conventional Commits, um commit por tarefa coerente. Nada de commit com gate vermelho.
6. **Relatório ao fim de cada fase:** formato da seção 17.
7. **Nada de atalhos nos gates:** não desabilitar regra de lint, baixar limiar de cobertura, usar `any`/`@ts-ignore` ou pular hook para "passar". Se um gate parecer errado, abrir ADR propondo a mudança.

---

## 1. Contexto e objetivo

**Negócio:** empresa de produtos congelados para padaria (pães, pão de queijo, bolos) que atende mercados e panificadoras. O gestor fecha contrato e envia um técnico à loja para acompanhar a produção. Hoje o registro é um Google Forms mais fotos no WhatsApp.

**Problema central:** o gestor (perfil comercial, não técnico) não recebe informação direta, em tempo hábil e confiável. Não consegue provar de onde veio um problema (técnico, equipamento, loja, produto/lote) nem cobrar com evidência.

**Objetivo do MVP:** o sistema é a **fonte de verdade direta do gestor, sem intermediário**: o técnico executa uma jornada guiada, o sistema registra **fatos** (medições, fotos, horários) de forma imutável, o gestor vê tudo em tempo real num quadro claro e delega por um kanban.

**Princípio de modelagem:** a **visita** é a entidade central. Checklist, evidências, não conformidades, ações, alertas e indicadores se conectam a ela.

---

## 2. Rastreabilidade: requisitos do gestor → fases

| # | Requisito (nas palavras do gestor/descoberta) | Fases |
|---|---|---|
| R1 | Receber a informação direto, sem demora e sem intermediário | F5, F7 |
| R2 | Não depender de relato que possa ser filtrado/distorcido | F4, F5 |
| R3 | Checklist bem direcionado, legível por quem não é UAN | F4 |
| R4 | Kanban fácil de entender para delegar e ver estado | F6 |
| R5 | "Quero ter a recorrência das respostas, mesmo que seja a mesma" | F5, F7 |
| R6 | Cadastro e histórico de clientes | F3 |
| R7 | Cadastro e histórico de funcionários | F3 |
| R8 | Dashboards de avanços e quedas de indicadores | F7 |
| R9 | Rastreabilidade e auditoria da informação | F1, F5 |
| R10 | Controle de melhorias (ações corretivas) | F6 |
| R11 | Cobrar o funcionário de forma assertiva, com evidência | F6, F7 |

---

## 3. Diagnóstico do protótipo (a confirmar na Fase 0)

Fonte: README do protótipo. `[VALIDAR]` cada linha contra o código.

| Item do protótipo | Destino | Observação |
|---|---|---|
| React 19 + TypeScript, Tailwind 4 | **Manter** (Tailwind e React) | Next 15 usa React 19 |
| Vite, plugin e `.figma/make/site.json` | **Descartar** | Substituído por Next.js |
| `src/App.tsx` com tudo concentrado (dados, estado, telas) | **Descartar e decompor** | Fonte das telas e do comportamento de UX; extrair por tela |
| `src/index.css` | **Adaptar** | Extrair tokens (cores, tipografia, espaçamento) para o tema do Tailwind |
| Logo e favicon | **Manter** | Mover para `public/` |
| `manifest.webmanifest` | **Adaptar** | Revisar `start_url`, ícones, `display: standalone` |
| `public/sw.js` (rede primeiro, cacheia GET) | **Substituir** | Risco: cachear respostas autenticadas. Ver D9 |
| Dados fictícios fixos (clientes, equipe, visitas) | **Reaproveitar como seed de desenvolvimento** | Nunca como fonte em produção |
| Kanban em `localStorage` (`sabor-e-arte.visits`) | **Descartar** | Estado passa para o banco |
| Navegação por hash (`#Dashboard`...) | **Substituir** por rotas reais | Sem `hashchange` nem proteção de acesso |
| Colunas do Kanban: planejado, em rota, em andamento, pendente de análise, concluído | **Divergência** | Plano usa 5 colunas (seção 8). Confirmar com o gestor |
| Etapas do técnico: Check-in, Cadeia de frio, Estoque e FIFO, Processo e trade, Evidências, Fechamento | **Divergência** | A jornada real descrita pelo gestor tem outra ordem (seção 10). A jornada real prevalece |
| Check-in/GPS/horário simulados | **Reescrever** | Servidor passa a ser a fonte de horário |
| Fotos validadas por presença, sem armazenamento | **Reescrever** | Upload real com hash |
| Sem auth, sem testes, sem backend | **Construir** | F1 e F2 |
| Limite de temperatura "definido no protótipo" | **Extrair e marcar `[UAN]`** | Valor hardcoded vira regra de dado |
| Telas Produtos e Relatórios | **Manter com escopo reduzido** | Produtos: catálogo simples. Relatórios: dados reais com filtros |

---

## 4. Decisões de arquitetura

| # | Decisão | Motivo |
|---|---|---|
| D1 | `[DECISÃO]` **Next.js 15 (App Router) + TypeScript estrito + pnpm.** Versão fixada; atualização só via ADR. | Requisito do projeto; versão estável compatível com adaptador Cloudflare. Confirmar compatibilidade na F1 (spike) |
| D2 | `[DECISÃO]` **Drizzle ORM, dialeto SQLite.** Local: libSQL (arquivo `data/local.db`). Produção de validação: **Cloudflare D1**. | D1 é SQLite e assíncrono. O libSQL tem o mesmo modelo assíncrono, então a troca fica isolada em um arquivo |
| D3 | `[DECISÃO]` **Isolar infraestrutura atrás de ports/adapters:** `Clock`, `BlobStorage` (fotos), `Db`. Adapters locais agora (relógio do sistema, filesystem, libSQL), Cloudflare na F8 (D1, R2). | Trocar de ambiente sem tocar nas regras de negócio |
| D4 | `[DECISÃO]` **Nenhuma API do Node (`node:*`, `fs`, `path`, `crypto` do Node, `better-sqlite3`) fora de `src/server/adapters/local/**` e `scripts/**`.** Imposto por lint (G12). Usar Web APIs (`crypto.subtle`, `crypto.randomUUID`, `fetch`). | Runtime da Cloudflare (Workers) não é Node completo |
| D5 | `[DECISÃO]` **Mutações via Server Actions** envelopadas por `defineAction({ permission, input: zod, handler })`. **Route Handlers só para upload multipart e `/api/health`.** | Um único ponto onde permissão, validação e auditoria são garantidas |
| D6 | `[DECISÃO]` **Leitura via Server Components** chamando `src/server/services/*`. Componentes de cliente recebem dados por props. | Sem camada REST desnecessária no MVP |
| D7 | `[DECISÃO]` **Autenticação própria e simples:** e-mail + senha, sessão opaca em cookie `httpOnly`+`Secure`+`SameSite=Lax`, token guardado como **hash** no banco, expiração e revogação. Hash de senha com algoritmo compatível com Workers (PBKDF2 via `crypto.subtle` ou scrypt/argon2 em JS puro como `@noble/hashes`). `[VALIDAR]` custo/tempo de CPU no Workers. | Sem dependência nativa; sem biblioteca de auth descontinuada |
| D8 | `[DECISÃO]` **Horário confiável = horário do servidor.** O cliente envia `clientTs` apenas como dado auxiliar (não confiável). Divergência grande entre os dois gera alerta. | Anti-manipulação (R2) |
| D9 | `[DECISÃO]` **PWA mínimo:** service worker próprio, somente *app shell* (assets estáticos). **Nunca** cachear respostas de HTML autenticado nem de Server Actions. Offline tratado por **rascunho em IndexedDB + fila de envio** (D10), não por cache de rede. | Evita vazar dados entre usuários e dá offline real |
| D10 | `[DECISÃO]` **Tolerância a sinal fraco:** rascunho da visita salvo em IndexedDB a cada resposta; fotos enfileiradas; envio ao voltar a conexão. Sem Background Sync (não existe no iOS): reenvio ao abrir o app e ao evento `online`. | O mercado tem sinal ruim na área de produção |
| D11 | `[DECISÃO]` **Fotos capturadas dentro do app** via `getUserMedia` (sem galeria). Cada foto: SHA-256 calculado no cliente e **recalculado no servidor**, GPS no momento da captura, `received_at` do servidor. Fallback por `<input type="file" capture>` permitido, mas gravado com `source = 'file_input'` e tratado como evidência de menor confiança. | `capture` não garante câmera no iOS/desktop; é preciso ser honesto sobre o limite |
| D12 | `[DECISÃO]` **Datas:** armazenar epoch em ms (UTC). Fuso de negócio `America/Sao_Paulo` para "data da visita" e relatórios, via `Intl`/`Temporal`-like util único em `src/lib/time.ts`. | Evita bugs de virada de dia |
| D13 | `[DECISÃO]` **IDs:** `crypto.randomUUID()` como texto. | Simples e portátil |
| D14 | `[DECISÃO]` **Soft delete** (`deleted_at`) em cadastros; exclusão física proibida por trigger. | Auditoria |
| D15 | `[DECISÃO]` **Kanban sem tabela de cartões.** Visitas e Ações têm cada uma uma coluna `board_column`; o quadro é uma consulta sobre as duas. Movimentos ficam em `board_events` (somente inserção). | Uma única fonte de verdade para o estado |
| D16 | `[DECISÃO]` **Classificação (ok/atenção/crítico) é calculada no servidor** a partir das regras da versão publicada do template, nunca aceita do cliente. | R2 e R3 |
| D17 | `[DECISÃO]` **Regras de checklist são dados** (JSON validado por zod), versionados. Mudar limite = nova versão do template, sem deploy de código. | Ajuste futuro por profissional UAN |
| D18 | `[DECISÃO]` **UI:** Tailwind 4 + primitivos acessíveis (Radix/shadcn, `[VALIDAR]` licença/peso). Drag-and-drop do Kanban com `dnd-kit` **mais** alternativa por teclado/menu "Mover para...". Gráficos: biblioteca SSR-safe, escolha justificada em ADR. | Acessibilidade e uso no celular |
| D19 | `[DECISÃO]` **Idioma pt-BR** em toda a UI; código e identificadores em inglês. | Usuários brasileiros |

---

## 5. Estrutura alvo do repositório

```text
.
├── legacy/prototype/            # protótipo congelado, só leitura, FORA de todos os gates
├── docs/
│   ├── adr/                     # decisões (0001-...)
│   ├── prototype-inventory.md   # saída da F0
│   ├── pendencias-uan.md        # tudo que depende de profissional
│   ├── perguntas-abertas.md
│   └── reference/               # screenshots do protótipo
├── drizzle/                     # migrations geradas
├── e2e/                         # Playwright
├── scripts/                     # db-migrate, seed, gates/*, jobs/*
├── seeds/checklists/            # versões de template em JSON (versionadas)
├── src/
│   ├── app/
│   │   ├── (auth)/login/
│   │   ├── (gestor)/hoje, operacoes, clientes[/id], equipe[/id], produtos, checklists, alertas, relatorios
│   │   ├── (tecnico)/agenda, visita/[id]/[etapa]
│   │   └── api/uploads, api/health
│   ├── components/              # UI pura (ui/, kanban/, checklist/, charts/...)
│   ├── domain/                  # REGRAS PURAS: classification, visit-state, board-rules, alert-rules, indicators, permissions
│   ├── client/                  # IndexedDB (rascunhos/fila), câmera, geolocalização, registro do SW
│   ├── server/
│   │   ├── db/                  # schema/, client.ts, migrate.ts, guards.sql
│   │   ├── ports/               # clock.ts, blob-storage.ts
│   │   ├── adapters/local/      # único lugar com APIs do Node
│   │   ├── auth/
│   │   ├── services/            # visits, clients, checklists, board, alerts, indicators...
│   │   └── actions/             # defineAction + registry
│   ├── lib/                     # time.ts, format.ts, ids.ts
│   └── test/                    # factories, fixtures, setup
└── public/                      # manifest, ícones, sw.js
```

**Fronteiras (impostas por lint, G2/G11):**
`domain` não importa nada de `server`, `components`, React ou Next · `components` não importa `server` · `client` não importa `server` · só `adapters/local` e `scripts` usam APIs do Node.

---

## 6. Modelo de dados (MVP)

Convenções: toda tabela tem `id`, `created_at`, `created_by`; tabelas editáveis têm `updated_at` e `deleted_at`. Tabelas marcadas **(AO)** são *append-only* (somente inserção). O agente escreve o DDL; este quadro define entidades e campos relevantes.

**Identidade**
- `users` — email (único), name, role (`gestor|tecnico|auditor`), status, password_hash, phone.
- `sessions` — token_hash, user_id, expires_at, revoked_at, user_agent.

**Cadastros**
- `clients` — code (único), legal_name, trade_name, cnpj, contact_name/phone, address, **lat, lng, radius_m**, opening_time, status, contract_notes.
- `equipment` — client_id, type, serial, loaned_since, status. *(comodato)*
- `employee_trainings` — user_id, topic, trained_on, trainer, visit_id?.
- `products` — code, name, category, shelf_life_days, storage_temp_max_c, spec_notes. *(catálogo simples)*

**Agenda**
- `visit_schedules` — client_id, technician_id, weekdays, expected_start_time, expected_min_duration_min, template_id, active. *(rotinas fixas)*
- `trade_actions` — client_id, product_id, kind (`oferta|festival|promocao`), starts_on, ends_on, notes. *(ofertas/ações de trade)*

**Checklist (versionado)**
- `checklist_templates` — key, name.
- `checklist_template_versions` — template_id, version, status (`draft|published|archived`), published_at/by. **Versão publicada é imutável.**
- `checklist_items` — version_id, key, **step**, order, prompt, how_to_verify, **why_it_matters**, type (`boolean|number|choice|photo|lot|short_text`), **rule_json**, photo_required, reference_photo_key, cause_options, severity_on_fail.

**Visita (núcleo)**
- `visits` — schedule_id?, client_id, technician_id, kind (`rotina|correcao|treinamento|implantacao|trade`), scheduled_date, expected_start_at, template_version_id, **board_column**, checkin_at (servidor), checkin_lat/lng, checkin_distance_m, checkout_at, submitted_at, submitted_client_ts, reviewed_by/at, review_outcome (`approved|addendum_requested`), trade_action_id?.
- `visit_steps` — visit_id, step_key, started_at, finished_at. *(tempo por etapa)*
- `responses` — visit_id, item_id, item_key, value_json, **severity** (calculada), rule_snapshot_json, cause?, note?, answered_client_ts, received_at.
- `lots` — visit_id, product_id, lot_code, expires_on, product_temp_c?.
- `evidences` — visit_id, response_id?, step_key, storage_key, **sha256**, mime, size, captured_client_ts, received_at, lat, lng, source (`camera|file_input`).
- `client_confirmations` — visit_id, confirmer_name, confirmer_role, on_time, stayed_until_end, satisfied, comment, method (`device_signature|qr`), confirmed_at.
- `visit_addenda` **(AO)** — visit_id, author_id, reason, payload_json.

**Qualidade e quadro**
- `corrective_actions` — origin_response_id?, client_id, severity, **cause** (`tecnico|equipamento|cliente_loja|produto_lote|outro`), description, assignee_id, due_at, **board_column**, waiting_reason?, resolution_note, resolved_at, verified_by.
- `board_events` **(AO)** — subject_type (`visit|action`), subject_id, from_column, to_column, actor_id, at, reason?.

**Alertas e auditoria**
- `alerts` — rule_key, subject_type/id, client_id, technician_id, severity, detected_at, details_json, status (`open|reviewed|dismissed`), reviewed_by, review_note.
- `audit_log` **(AO)** — at (servidor), actor_id, action, entity, entity_id, before_json, after_json.

**Índices mínimos:** `visits(client_id, scheduled_date)`, `visits(technician_id, scheduled_date)`, `responses(visit_id)`, `responses(item_key, received_at)`, `evidences(sha256)`, `corrective_actions(assignee_id, board_column)`, `alerts(status, detected_at)`.
**Unicidade:** `visits(schedule_id, scheduled_date)` (geração idempotente).

---

## 7. Invariantes de auditoria e onde são impostas

Estas regras são o coração do produto (R2, R9). Cada uma tem **camada de imposição** e **teste obrigatório**.

| # | Invariante | Imposição |
|---|---|---|
| I1 | `audit_log`, `board_events`, `visit_addenda` aceitam só `INSERT` | Trigger no banco (`BEFORE UPDATE/DELETE` → `RAISE(ABORT)`) |
| I2 | Visita enviada (`submitted_at` preenchido) não tem dados de execução alterados. Só `board_column` e campos de revisão mudam | Trigger `BEFORE UPDATE OF ...` com `WHEN OLD.submitted_at IS NOT NULL` |
| I3 | `responses`, `lots`, `evidences`, `client_confirmations` não aceitam `UPDATE/DELETE` após a visita enviada | Triggers |
| I4 | Versão de template `published` ou `archived` é imutável (inclui seus itens) | Triggers |
| I5 | Nenhuma exclusão física nas tabelas de domínio | Trigger `BEFORE DELETE` |
| I6 | Todo horário de evento vem do `Clock` do servidor | Serviço + teste com relógio falso; `clientTs` só auxiliar |
| I7 | Severidade é calculada no servidor a partir da versão do template da visita | Serviço de classificação; teste rejeita severidade vinda do cliente |
| I8 | O técnico não aprova nem conclui a própria visita; `done` só por `gestor` | Policy no `defineAction` + teste da matriz |
| I9 | Toda mutação de domínio escreve em `audit_log` na **mesma transação** | `defineAction` + teste: mutação sem auditoria falha |
| I10 | Foto: hash recalculado no servidor deve bater com o enviado; hash repetido em outra visita gera alerta | Rota de upload + regra de alerta |
| I11 | Toda visita grava **todas** as respostas, mesmo iguais às anteriores; checklist **não** é pré-preenchido | Serviço + teste (R5) |
| I12 | Correção após envio entra como **adendo** com autor e motivo | `visit_addenda` |

Os triggers ficam em `src/server/db/guards.sql` (idempotente, `CREATE TRIGGER IF NOT EXISTS`), aplicados após as migrations do Drizzle. Em D1, o mesmo arquivo vira migration (F8).

---

## 8. Máquinas de estado

**Colunas do quadro** (iguais para visita e ação): `A fazer` → `Em andamento` → `Aguardando` → `Em revisão` → `Concluído`.

**Visita**

| Evento | Transição | Quem |
|---|---|---|
| Geração pela agenda ou criação avulsa | → `A fazer` | sistema / gestor |
| Check-in | `A fazer` → `Em andamento` | automático (técnico) |
| Envio do checklist (com confirmação do cliente) | `Em andamento` → `Em revisão` | automático (técnico) |
| Aprovação | `Em revisão` → `Concluído` | **somente gestor** |
| Pedido de adendo | `Em revisão` → `Em andamento` (somente para adendo; dados originais permanecem imutáveis, I2/I12) | gestor |
| Envio do adendo | `Em andamento` → `Em revisão` | automático (técnico) |
| Aguardar terceiro | qualquer → `Aguardando` (com motivo) | gestor |

**Ação corretiva**

| Evento | Transição | Quem |
|---|---|---|
| Criada por resposta `attention`/`critical` ou manual | → `A fazer` | sistema / gestor |
| Responsável inicia | → `Em andamento` | responsável |
| Depende de cliente/fábrica | → `Aguardando` (motivo obrigatório) | responsável/gestor |
| Responsável marca resolvida (com nota e, se crítica, foto) | → `Em revisão` | responsável |
| Verificação | → `Concluído` | **gestor** |

Regras: todo movimento grava `board_events`; transição inválida é rejeitada pelo serviço (`domain/board-rules`, função pura e testada); cor de prazo: no prazo / vence hoje / atrasado.

---

## 9. Papéis e permissões

| Capacidade | gestor | tecnico | auditor |
|---|:-:|:-:|:-:|
| Ver Hoje, indicadores, alertas | ✔ | só os seus | ✔ (leitura) |
| CRUD clientes, equipe, produtos | ✔ | — | leitura |
| Criar/alterar agenda e visitas avulsas | ✔ | — | — |
| Executar visita (check-in, responder, enviar) | — | ✔ (só as suas) | — |
| Mover cartão de visita para `Concluído` | ✔ | — | — |
| Executar ação corretiva atribuída | ✔ | ✔ (só as suas) | — |
| Concluir ação corretiva | ✔ | — | — |
| Ver auditoria (`audit_log`) | ✔ | — | ✔ |
| Importar/publicar versão de checklist | ✔ | — | — |
| Tratar alertas | ✔ | — | — |

**Gate de matriz (G13):** toda action registrada tem permissão declarada e um teste tabular `papel × action → permitido/negado`. Action sem registro falha o build.

---

## 10. Jornada do técnico e conteúdo do checklist

### 10.1 Jornada (fonte: relato do gestor) — `[DECISÃO]`

| Etapa | `step_key` | Conteúdo |
|---|---|---|
| 1. Chegada | `chegada` | Check-in (GPS + horário do servidor), comparação com abertura da loja |
| 2. Abertura | `abertura` | Estado inicial **antes de mexer em qualquer coisa**: produtos, freezers, exposição. Fotos obrigatórias |
| 3. Produção do dia | `producao` | Produtos, lote, validade, temperatura medida. **Sub-etapa de oferta só aparece se houver `trade_action` ativa** (desmontar a anterior, montar a nova, organizar a mesa) |
| 4. Durante o crescimento | `crescimento` | Equipamentos, precificação, exposição/qualidade, conversa com o cliente (satisfação e sugestões) |
| 5. Finalização | `finalizacao` | Foto do produto final exposto, confirmação do cliente, check-out |

Cada etapa grava início/fim em `visit_steps`. O envio só é permitido com todas as etapas obrigatórias concluídas.

### 10.2 Itens iniciais (seed v1) — mapeados do Google Forms atual

> **Todos os valores abaixo são propostas iniciais e `[UAN]`.** Entram no seed como `draft`-equivalente documentado; a lista vai para `docs/pendencias-uan.md`. Cada item precisa de `how_to_verify` e `why_it_matters` em linguagem simples para o gestor.

| Pergunta atual do formulário | Etapa | Tipo / regra inicial | Foto | Falha → |
|---|---|---|:-:|---|
| Freezers: temperatura adequada | abertura | **number** °C, `max = -18`, margem de atenção `2` `[UAN]` | ✔ (display) | atenção/crítico por regra |
| Freezers organizados | abertura | boolean (esperado: sim) | ✔ | atenção |
| Produto armazenado corretamente (FIFO) | abertura | boolean | — | atenção |
| Embalagens íntegras | abertura | boolean | — | atenção `[UAN]` |
| Produtos abertos/fora da embalagem | abertura | boolean (esperado: **não**) | ✔ se sim | atenção `[UAN]` |
| Vencidos ou próximos do vencimento | producao | **derivado** de `lots.expires_on` + confirmação boolean | ✔ se sim | crítico se vencido `[UAN]` |
| Lote e validade dos produtos produzidos | producao | **lot** (obrigatório, **novo**) | — | bloqueia envio se ausente |
| Frequência de assamento | producao | boolean | — | atenção |
| Padronização de corte/telagem/assamento | producao | boolean | ✔ | atenção |
| Loja produz diariamente (D-1) | producao | boolean | — | atenção |
| Respeita tempo de fermentação | crescimento | boolean | — | atenção |
| Limpeza e conservação dos equipamentos | crescimento | boolean | — | atenção |
| Uso adequado de equipamentos em comodato | crescimento | boolean | — | atenção |
| Precificação em ordem | crescimento | boolean (**novo**, do áudio) | — | atenção |
| Exposição e qualidade dos produtos | crescimento/finalizacao | boolean + `reference_photo_key` ("desperta o desejo de compra") | ✔ | atenção |
| Perdas por erro de processo | crescimento | boolean + quantidade opcional | — | atenção |
| Perdas por excesso de produção | crescimento | boolean + quantidade opcional | — | atenção |
| Cliente satisfeito com o atendimento técnico | crescimento/finalizacao | **sai do checklist do técnico**: vira `client_confirmations.satisfied` | — | — |
| Loja precisa de treinamento? Qual? | finalizacao | choice (lista) + texto curto | — | informativo |
| Necessidade de retorno técnico | finalizacao | boolean → gera ação/visita | — | informativo |
| Observações técnicas | finalizacao | texto curto, **complemento**, nunca base | — | — |
| Motivo da visita / Ação de trade | — | vira `visits.kind` e `trade_action_id` | — | — |

**Lacunas sanitárias que o formulário atual não cobre** (higiene pessoal, controle de pragas, qualidade da água, contaminação cruzada, higienização de bancadas): **não inventar itens.** Registrar em `docs/pendencias-uan.md` para o profissional definir. A estrutura (tipos + `rule_json` + versão) já comporta a inclusão sem mudar código.

### 10.3 Regras de classificação (`rule_json`)

Esquemas zod em `domain/classification`: `numeric {min?, max?, attentionMargin}` · `boolean {expected, severityOnFail}` · `expiry {attentionDays}` · `lot {requireExpiry}`. Severidade ∈ `ok | attention | critical`. Resumo da visita gerado pelo sistema: *"Loja X: 2 críticos, 1 atenção, 18 conformes"*, com um toque para a medição e a foto.

### 10.4 Causa da falha

Em toda resposta `attention`/`critical` o técnico escolhe a causa: `tecnico`, `equipamento`, `cliente_loja`, `produto_lote`, `outro`. Os indicadores separam por causa para o gestor não cobrar a pessoa errada.

---

## 11. Alertas e indicadores

### 11.1 Alertas de inconsistência (MVP: 6 regras fixas)

São **indícios para investigação humana**, nunca acusação. O gestor trata cada um (`reviewed`/`dismissed` com nota).

| `rule_key` | Condição |
|---|---|
| `late_checkin` | Sem check-in até `expected_start_at` + tolerância |
| `checkin_outside_radius` | Distância do check-in > `radius_m` do cliente |
| `visit_too_short` | Duração < `expected_min_duration_min` |
| `all_ok_streak` | Checklist 100% conforme em N visitas seguidas na mesma loja (N configurável) |
| `duplicate_photo_hash` | Mesmo `sha256` em visitas diferentes |
| `clock_drift` | `|clientTs − servidor|` acima do limite |

### 11.2 Indicadores (tela "Hoje" e relatórios)

| Indicador | Definição |
|---|---|
| Visitas de hoje | realizadas ÷ agendadas; quem está em loja agora |
| Atrasos | visitas sem check-in após a abertura da loja |
| Críticos abertos | ações `critical` fora de `Concluído` |
| Ações vencidas | `due_at` passado e fora de `Concluído` |
| Conformidade | respostas `ok` ÷ total respondido, por período/cliente/técnico |
| Reincidência | mesmo item `attention/critical` em ≥ 3 visitas consecutivas na mesma loja |
| Tempo médio de resolução | `resolved_at − created_at` das ações |
| Perdas | % de visitas com perda por processo / por excesso |

Visões: **Hoje**, **por cliente** (série temporal por item e mapa de calor dias × itens), **por técnico** (pontualidade, realizadas, ações no prazo, satisfação do cliente). Agregação padrão por semana/mês; detalhe diário sob demanda.

---

## 12. Quality gates

### 12.1 Catálogo

| Gate | O que verifica | Falha quando | Onde roda |
|---|---|---|---|
| **G1 Formato** | Prettier | arquivo fora do padrão | pre-commit (staged), pre-push, CI |
| **G2 Lint** | ESLint (`next/core-web-vitals`, `next/typescript`), `--max-warnings 0`, `eqeqeq`, `no-console` (permite `warn/error`), `consistent-type-imports`; **proíbe `localStorage`/`sessionStorage`** como fonte de dados | qualquer aviso | pre-commit, pre-push, CI |
| **G3 Tipos** | `tsc --noEmit` com `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noFallthroughCasesInSwitch` | qualquer erro | pre-push, CI |
| **G4 Testes** | Vitest: unitários (`domain`), integração (serviços contra libSQL `:memory:` com migrations + guards reais), componentes (jsdom) | teste falho | pre-push, CI |
| **G5 Cobertura** | v8: `src/domain` ≥ **90%** linhas / ≥ 85% branches; `src/server` ≥ **80%** linhas / ≥ 75% branches | abaixo do limiar | CI |
| **G6 Banco** | migrations aplicam do zero; `drizzle-kit generate` não produz diff (schema ↔ migrations em dia); **testes dos guards I1–I5** | diff pendente ou trigger não bloqueia | pre-push, CI |
| **G7 Segurança** | varredura de segredos (`.env`, chaves, tokens, `*.db`) em arquivos rastreados e novos; `pnpm audit --audit-level=high` | achado | CI (segredos também no pre-commit) |
| **G8 Build** | `next build` | falha | CI |
| **G9 E2E** | Playwright (Chromium, viewport mobile para o técnico): jornadas críticas da seção 12.3 | cenário falho | CI (pre-push opcional via `--grep @smoke`) |
| **G10 Acessibilidade** | `@axe-core/playwright` nas telas-chave: **0** violações `serious/critical` | violação | CI (dentro do E2E) |
| **G11 Arquitetura** | `dependency-cruiser`: sem ciclos; regras de fronteira da seção 5 | violação | pre-push, CI |
| **G12 Portabilidade Cloudflare** | lint proíbe `node:*`, `fs`, `path`, `child_process`, `better-sqlite3` fora de `src/server/adapters/local/**` e `scripts/**` | import proibido | pre-commit, CI |
| **G13 Matriz de permissões** | toda action no registry tem permissão e teste `papel × action`; action sem registro **ou** sem teste falha | lacuna | pre-push, CI |
| **G14 Contrato de entrada** | toda action usa `defineAction` com schema zod (teste varre o registry e as exportações `'use server'`) | action fora do padrão | CI |
| **G15 Commits** | commitlint (Conventional Commits) | mensagem fora do padrão | commit-msg |

### 12.2 Pipeline

- **pre-commit:** `lint-staged` (G1 e G2 nos arquivos alterados) + G12 + varredura de segredos.
- **commit-msg:** G15.
- **pre-push** (`pnpm quality`): G1, G2, G3, G4, G6, G11, G13.
- **CI** (`pnpm quality:full`): tudo, incluindo G5, G7, G8, G9, G10, G14.
- Nomes de scripts esperados: `quality`, `quality:full`, `test`, `test:coverage`, `test:e2e`, `db:generate`, `db:migrate`, `db:reset`, `db:seed`, `gate:secrets`, `gate:arch`, `gate:permissions`.
- `legacy/prototype/` é excluído de G1–G3, G11 e G12 (mas não do G7).

### 12.3 Jornadas E2E obrigatórias (G9)

1. Login por papel e redirecionamento correto; técnico não acessa rotas do gestor.
2. **Técnico:** abre a agenda → check-in → conclui todas as etapas com medições, lote e fotos → confirmação do cliente → envia.
3. **Imutabilidade:** após enviar, tentativa de alterar resposta (via action direta) é rejeitada; adendo é aceito.
4. **Auto-ações:** resposta `critical` gera ação corretiva no quadro com link para a foto.
5. **Gestor:** vê a visita em `Em revisão`, aprova → `Concluído`; técnico não consegue aprovar a própria.
6. **Offline:** responder sem rede, reconectar, rascunho sincroniza sem duplicar nem perder foto.
7. **Alerta:** check-in fora do raio gera `checkin_outside_radius`.

### 12.4 Definição de pronto (qualquer PR)

- [ ] Gates do pre-push verdes localmente e CI verde.
- [ ] Regra nova em `domain` tem teste unitário; serviço novo tem teste de integração.
- [ ] Action nova está no registry com permissão, schema zod e teste da matriz.
- [ ] Mudança de schema tem migration gerada e, se afetar auditoria, teste de guard.
- [ ] Texto de interface em pt-BR; tela nova passa no axe.
- [ ] Desvio do plano registrado em ADR.

### 12.5 Gates por fase

| Fase | Gates exigidos |
|---|---|
| F0 | G1 (docs), G7. Nenhum código de aplicação |
| F1 | G1–G4, G6, G7, G8, G11, G12, G15; G9 com 1 smoke; G5 ativo sobre o código existente |
| F2 em diante | Todos (G1–G15). G9/G10 passam a cobrir cada jornada e tela à medida que entram |

Limiares de cobertura (G5) nunca são reduzidos para fechar uma fase.

---

## 13. Fases de implementação

Tamanhos relativos: **S** pequeno · **M** médio · **L** grande.

### F0 — Validação e congelamento do protótipo (S)

**Tarefas**
1. Criar tag `prototype-v0` e branch `rebuild/next`.
2. Inventariar o código real em `docs/prototype-inventory.md`: componentes e telas dentro de `App.tsx`, constantes de regra de negócio (**limites de temperatura, textos de validação**), tokens do CSS, assets, dependências reais vs README.
3. Capturar screenshots de cada tela (desktop e mobile) em `docs/reference/`.
4. Mover o protótipo para `legacy/prototype/` e excluí-lo dos gates.
5. Listar divergências entre este plano e o código; abrir `perguntas-abertas.md` e `pendencias-uan.md`.

**Saída:** documentos publicados; **nenhum código novo de aplicação**.
**Aceite:** o plano foi confirmado ou ajustado por ADR; inventário revisado.

### F1 — Fundação e quality gates (M)

**Tarefas**
1. Scaffold Next 15 (App Router, `src/`, alias `@/*`), TS estrito, Tailwind 4 com tokens extraídos do protótipo, pnpm.
2. Configurar G1–G3, G11, G12, G15 e hooks (husky, lint-staged, commitlint).
3. Camada de banco (D2): schema inicial (`users`, `audit_log`, `visits` mínimo), `client.ts` único, `migrate.ts` (migrations + `guards.sql`), `db:reset`.
4. Ports `Clock` e `BlobStorage` com adapters locais e **relógio falso para testes**.
5. `defineAction` + registry + serviço de auditoria (I9) + testes G13/G14 funcionando com 1 action de exemplo.
6. Infra de testes: factories, DB `:memory:`, setup, Playwright configurado com 1 smoke.
7. CI (GitHub Actions) rodando `quality:full`.
8. **Spike de compatibilidade Cloudflare (limitado a meio dia):** build com o adaptador OpenNext + binding D1 local de uma página "hello". Resultado em ADR (compatível / ajustes necessários). Não bloqueia a F2, mas condiciona a F8.
9. README novo (como rodar, gates, arquitetura) e ADRs 0001–0005 (D1–D5).

**Aceite:** `pnpm quality:full` verde em CI num repositório com 1 tela, 1 action e os testes de guard I1, I2 e I5 passando.

### F2 — Identidade e acesso (M)

**Tarefas:** `users`/`sessions`, hash de senha (D7), login/logout, expiração e revogação, rate limit simples de login, route groups `(gestor)` e `(tecnico)` com proteção no servidor, policies em `domain/permissions`, seed de 1 gestor + 2 técnicos + 1 auditor, auditoria de login.
**Aceite:** G13 cobre todas as actions existentes; E2E 1; senha nunca em log; cookies com flags corretas.

### F3 — Cadastros e histórico (M)

**Tarefas:** CRUD de **clientes** (inclui lat/lng/raio/abertura), **equipamentos**, **funcionários** (perfil, status, treinamentos) e **produtos** (catálogo simples), com validação zod e desativação lógica. Telas portadas do protótipo com dados reais. **Histórico** por cliente e por funcionário: linha do tempo derivada de `audit_log` (quem mudou o quê e quando) e, depois, das visitas.
**Aceite:** toda alteração de cadastro aparece no histórico com autor e valor anterior; busca e filtros reais; nenhuma exclusão física possível.

### F4 — Motor de checklist (L)

**Tarefas**
1. Tabelas de template/versão/itens e guard I4.
2. Esquemas zod de `rule_json` e `domain/classification` (puro, 100% coberto).
3. Importação de versão a partir de `seeds/checklists/*.json` (action do gestor) com validação e publicação; **versão publicada imutável**.
4. Seed v1 a partir da seção 10.2, com `how_to_verify` e `why_it_matters` redigidos em linguagem simples (provisórios `[UAN]`).
5. Tela somente leitura do checklist para o gestor ("o que o técnico responde e por quê").
6. Serviço `classifyResponses(versionId, answers)` que devolve severidade, resumo e ações a gerar.

**Aceite:** testes tabulares cobrem cada tipo de regra, incluindo limites exatos (ex.: `-18` ok, `-17` atenção, `-9` crítico); tentar editar versão publicada falha no banco; editor visual **fora** do MVP.

### F5 — Visita do técnico (L)

**Sub-etapa 5a: online**
1. Geração de visitas a partir de `visit_schedules` (idempotente por `(schedule_id, scheduled_date)`; job `scripts/jobs/generate-visits` + chamada sob demanda; agendamento por cron fica para a F8).
2. Agenda do técnico (mobile-first).
3. Check-in: GPS, horário do servidor, distância ao cliente, abertura da etapa.
4. Fluxo por etapas (seção 10.1) com navegação guiada; cada pergunta exibe `how_to_verify` e foto de referência.
5. Câmera no app (D11) e `POST /api/uploads` com recálculo do SHA-256, gravação via `BlobStorage` e registro em `evidences`.
6. Lotes/validades; sub-etapa de oferta condicionada a `trade_action` ativa.
7. Confirmação do cliente na tela do técnico (nome, cargo, 3 perguntas, assinatura/PIN). QR/link no celular do cliente fica registrado como evolução.
8. Envio: classificação no servidor, `submitted_at`, auditoria, `board_column = Em revisão`, **criação automática de ações** para `attention`/`critical`, resumo gerado.

**Sub-etapa 5b: tolerância a sinal fraco**
9. Rascunho em IndexedDB por resposta; fila de fotos; reenvio no `online`/ao abrir; idempotência por chave de cliente (sem duplicar); indicação de sincronização real (não simulada).
10. Service worker mínimo conforme D9.

**Aceite:** E2E 2, 3, 4 e 6; I2, I3, I6, I7, I10, I11 testados; abertura registrada antes de qualquer outra etapa; nenhuma tela do técnico depende de rede para responder.

### F6 — Kanban e ações corretivas (M)

**Tarefas:** quadro com visitas e ações (D15), filtros por técnico/cliente/atrasados/críticos, card detalhado com evidência e origem, movimentação automática (check-in, envio), manual pelo gestor com drag-and-drop **e** menu acessível, motivo obrigatório em `Aguardando`, `board_events`, cores de prazo, aprovação/pedido de adendo, ações manuais do gestor (inclui ações de trade e as quinzenais).
**Aceite:** E2E 5 e 4; `domain/board-rules` com tabela completa de transições válidas e inválidas; técnico não conclui nem aprova.

### F7 — Painel "Hoje", indicadores, visões e alertas (L)

**Tarefas:** tela **Hoje**; indicadores da seção 11.2 como consultas testadas com fixtures; visão por cliente (série temporal por item, mapa de calor) e por técnico; motor de alertas (seção 11.1) com triagem; relatórios com **CSV real aplicando os filtros** e impressão em PDF; remoção das telas fictícias; exclusão de `legacy/prototype/` ao final.
**Aceite:** E2E 7; cada indicador tem teste com dataset conhecido e resultado esperado; números do painel batem com a consulta bruta; separação por causa (técnico/equipamento/loja/produto) visível.

### F8 — Endurecimento e prontidão para Cloudflare (M)

**Condicionada ao ADR do spike da F1.**
**Tarefas:** adapter D1 em `client.ts`; adapter R2 para `BlobStorage`; configuração OpenNext/wrangler; migrations aplicadas via `wrangler d1` **incluindo `guards.sql`** e teste de que os triggers existem no D1; variáveis/bindings; cron para geração de visitas; cabeçalhos de segurança e CSP; política de retenção e documento de LGPD (geolocalização **apenas durante a visita**, consentimento formalizado com a equipe); export/backup; orçamento de performance mobile.
**Aceite:** a suíte de integração passa contra D1 local; deploy de validação documentado; checklist de go-live preenchido.

### F9 — Pós-MVP (não construir agora)

Editor visual de templates · registro de reclamações · análise de causa raiz · integração com lote de fábrica/recall · eventos que alteram a dinâmica · notificações push · confirmação do cliente por QR/link · app nativo.

---

## 14. Fora de escopo do MVP

Multi-empresa (multi-tenant), faturamento, ERP, BI customizável, análise de causa raiz formal, monitoramento contínuo de localização (proibido por LGPD/respeito à equipe), reconhecimento de imagem.

---

## 15. Perguntas abertas (levar ao gestor / ao profissional UAN)

1. Quantos técnicos e clientes ativos hoje? (dimensiona agenda e dashboards)
2. A confirmação do cliente será feita na tela do técnico ou no celular do encarregado da loja?
3. Quem é o profissional de UAN/segurança de alimentos que validará o checklist e os limites? Em que prazo?
4. As cinco colunas do quadro substituem as do protótipo (inclui remover "em rota")?
5. A jornada da seção 10.1 substitui as etapas do protótipo?
6. Qual o contrato entre a empresa do gestor e os mercados quanto à responsabilidade pós-entrega? (afeta o que o sistema precisa provar)
7. Técnicos usarão celular próprio ou da empresa? (câmera, GPS, política de uso)
8. Há política formal sobre geolocalização de funcionário? (LGPD)

---

## 16. Critérios de aceite do MVP

- [ ] Todos os gates G1–G15 verdes em CI.
- [ ] As 7 jornadas E2E passam, incluindo offline.
- [ ] Triggers I1–I5 comprovados por teste (local e, na F8, em D1).
- [ ] Gestor vê, em uma tela, quem está em loja, atrasos, críticos abertos e ações vencidas.
- [ ] Qualquer item reprovado leva, em um toque, à medição, à foto, ao horário e ao técnico.
- [ ] Cadastro e histórico de clientes e de funcionários funcionando, com autor de cada mudança.
- [ ] Cada visita grava todas as respostas, sem pré-preenchimento (R5).
- [ ] `docs/pendencias-uan.md` lista tudo que depende de profissional e nada sanitário foi inventado.
- [ ] `legacy/prototype/` removido; README e ADRs atualizados.

---

## 17. Formato do relatório do agente ao fim de cada fase

```markdown
## Relatório — F<N> <nome>
- Concluído: <tarefas>
- Gates: G1 ✔ G2 ✔ ... (colar saída resumida de `pnpm quality:full`)
- Cobertura: domain X% · server Y%
- Desvios do plano: <ADR-NNNN ou "nenhum">
- Perguntas abertas novas: <itens>
- Pendências [UAN] novas: <itens>
- Riscos observados: <itens>
- Próxima fase: pronta para iniciar? (sim/não + motivo)
```

---

## 18. Riscos conhecidos e mitigação

| Risco | Impacto | Mitigação |
|---|---|---|
| Next 15 + OpenNext/D1 com incompatibilidade | Retrabalho na F8 | Spike na F1 (ADR); ports/adapters (D3) e G12 mantêm o código portável |
| Custo de CPU de hash de senha no Workers | Login lento ou bloqueado | `[VALIDAR]` em D7; parâmetros ajustados por ADR |
| Câmera/GPS com comportamento diferente em iOS e Android | Evidência de menor confiança | `source` gravado (D11); testes em dispositivos reais antes da validação |
| Sinal fraco no ponto de venda | Perda de dados da visita | Rascunho em IndexedDB + fila (D10); E2E offline obrigatório |
| Limites sanitários inventados ou incorretos | Risco sanitário e jurídico | Regra `[UAN]`; nada inventado; versão de template editável sem deploy (D17) |
| Alertas lidos como acusação ao técnico | Atrito com a equipe | Alertas são indícios para triagem humana (seção 11.1); causa da falha separada (10.4) |
| Geolocalização de funcionário (LGPD) | Risco legal | Coleta só durante a visita; consentimento formal; documento na F8 |
| Escopo crescer além do MVP | Atraso | F9 e seção 14 como fronteira; mudança só via ADR |