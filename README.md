# Sabor e Arte · +Gestão

Protótipo de apresentação para acompanhar visitas técnicas, qualidade e operações em supermercados e padarias parceiros. O projeto reúne uma visão administrativa e uma jornada mobile para o técnico de campo.

Os dados exibidos são fictícios. Esta versão é uma aplicação frontend de demonstração: não há banco de dados, API, autenticação ou integração entre dispositivos.

## Tecnologias atuais

- React 19 e TypeScript
- Vite 8
- Tailwind CSS 4 e CSS em `src/index.css`
- Service worker e manifesto web para suporte básico a PWA
- pnpm para gerenciamento de dependências

O código atual utiliza React com Vite. Next.js, serviços em nuvem e processamento analítico no servidor não estão implementados neste repositório.

## Como executar

Requisitos: Node.js e pnpm instalados.

```bash
pnpm install
pnpm dev
```

O servidor usa a porta indicada por `PORT`, ou `8443` por padrão. Em um ambiente Figma Make com servidor já ativo, utilize o painel de preview existente.

```bash
pnpm build    # gera a versão de produção em dist/
pnpm preview  # serve a versão gerada
pnpm format   # executa o formatador configurado
```

## Estrutura do projeto

```text
.
├── index.html                    # Documento HTML e ponto de montagem do React
├── package.json                  # Dependências e scripts
├── pnpm-lock.yaml                # Versões resolvidas das dependências
├── tsconfig.json                 # Configuração do TypeScript e alias @/
├── vite.config.ts                # Vite, React, Tailwind e integração Figma Make
├── .figma/make/site.json         # Metadados consumidos pela configuração Vite
├── public/
│   ├── favicon.png
│   ├── manifest.webmanifest      # Metadados de instalação do PWA
│   └── sw.js                    # Cache básico de requisições GET
└── src/
    ├── main.tsx                 # Montagem da aplicação e registro do service worker
    ├── App.tsx                  # Dados fictícios, estado, telas e componentes
    ├── index.css                # Estilos globais e responsivos
    ├── vite-env.d.ts
    └── assets/
        └── sabor-e-arte-logo.png
```

`dist/` é gerado pelo build e `node_modules/` contém as dependências instaladas.

## Arquitetura atual

```text
index.html → src/main.tsx → App
                              ├─ Painel do gestor → Dashboard, Operações, Clientes,
                              │                      Equipe, Produtos e Relatórios
                              └─ Visão do técnico → Agenda → etapas da visita
```

As telas e os componentes estão concentrados em `src/App.tsx`. O componente `App` controla a visão ativa, filtros e visitas por estado React. Componentes filhos controlam seus próprios formulários, modais e gavetas. Dados iniciais de clientes, equipe e visitas estão definidos no próprio código.

As visitas do Kanban são gravadas no `localStorage` do navegador, na chave `sabor-e-arte.visits`. Elas permanecem após recarregar nesse mesmo navegador, mas não são compartilhadas entre usuários ou dispositivos. Outros dados e respostas do formulário ficam em memória e podem ser perdidos ao sair da tela ou recarregar.

## Rotas e navegação

O painel usa fragmentos de URL (`hash`), sem biblioteca de roteamento ou rotas no servidor. Ao carregar a aplicação, o hash seleciona a seção; ao escolher uma seção no menu, o endereço é atualizado com `history.replaceState`.

| Fragmento | Tela | Conteúdo principal |
| --- | --- | --- |
| `#Dashboard` | Dashboard | Indicadores, gráficos ilustrativos e atalhos de visitas e alertas |
| `#Operações` | Operações | Kanban, busca, filtro por técnico e detalhes de visita |
| `#Clientes` | Clientes | Pesquisa, listagem, cadastro demonstrativo e gaveta de detalhes |
| `#Equipe` | Equipe | Colaboradores fictícios e painel individual |
| `#Produtos` | Produtos | Fichas técnicas ilustrativas |
| `#Relatórios` | Relatórios | Indicadores fictícios e exportações demonstrativas |

Sem um hash reconhecido, a aplicação abre o Dashboard. Esta navegação não possui rotas aninhadas nem sincronização com o evento `hashchange`; os botões de histórico do navegador não equivalem a um roteador completo.

O botão **PWA do técnico** troca o modo de visualização por estado React; não existe uma URL específica para ele. No modo técnico, a agenda abre a visita e as etapas são controladas internamente:

1. Check-in
2. Cadeia de frio
3. Estoque e FIFO
4. Processo e trade
5. Evidências
6. Fechamento

O botão **Painel do gestor** retorna à visão administrativa. Não existe proteção de acesso ou separação real de perfis.

## Operações e jornada de campo

O Kanban apresenta as etapas planejado, em rota, em andamento, pendente de análise e concluído. É possível filtrar cartões, arrastá-los entre colunas ou alterar a etapa no modal da visita. O fluxo do técnico atualiza uma visita fictícia específica no estado compartilhado do aplicativo.

Na visita demonstrativa, a temperatura, a inspeção de estoque, as respostas de produção e as três evidências possuem validações de avanço. Temperatura acima do limite definido no protótipo exige justificativa e seleção de foto; ocorrências e necessidades abertas exigem descrição. O seletor de arquivos aceita imagens, mas elas não são armazenadas nem enviadas.

## PWA e funcionamento offline

Em builds de produção, `src/main.tsx` registra `public/sw.js`. O service worker usa uma estratégia de rede primeiro para requisições GET, salvando respostas em cache e tentando servir o conteúdo armazenado quando a rede falha. O manifesto descreve a abertura em modo standalone.

Isso não constitui uma fila de sincronização: não há persistência offline de checklists ou fotos, envio automático para servidor ou garantia de que todos os recursos necessários já estejam em cache. As mensagens de sincronização na interface são demonstrativas.

## Limitações conhecidas

- Números, gráficos, clientes, colaboradores e horários incluem exemplos fixos e não representam dados reais.
- Filtros e botões de algumas telas são ilustrativos; o cadastro de cliente, por exemplo, não cria um registro persistente.
- Check-in, localização, horário e conclusão da visita são simulados. Não há captura real de GPS nem auditoria no servidor.
- A seleção de fotos valida a presença do arquivo na sessão, sem armazenamento ou upload.
- Os relatórios usam conteúdo fictício; o PDF é uma página de impressão e o CSV contém dados de exemplo, sem aplicar os filtros da tela.
- Não há endpoints, backend, banco de dados, autenticação, controle de acesso ou testes automatizados configurados.

## Licença

Projeto de uso exclusivo da Sabor e Arte.
