# Sabor e Arte · +Gestão

Aplicação para agendar visitas técnicas, registrar o atendimento em loja e encaminhar ocorrências para revisão. A gestão acompanha a operação pelo Kanban. O técnico só recebe as visitas atribuídas a ele.

## Desenvolvimento

Use Node.js 22.13+ e pnpm.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

O Vite usa `PORT`, com padrão de 8443. No Figma Make, use o servidor do painel existente. O modo de desenvolvimento é uma demonstração isolada que salva os dados no navegador. `pnpm build:demo` gera uma cópia estática da demonstração.

## Operação com Supabase

1. Use um projeto Supabase dedicado ou aprove o compartilhamento da instância com os demais administradores. Preencha `MIGRATION_DATABASE_URL` com a URL administrativa de **Connect → Session pooler** para aplicar o SQL em `supabase/migrations`. Se usar a CLI, execute os comandos na raiz, com `--workdir "$PWD"` para evitar a seleção de um workspace ancestral.
2. Mantenha o schema `sabor_arte` fora da lista de schemas expostos pela Data API. Defina a senha do papel `sabor_app` em uma sessão administrativa via `psql`, com `\password sabor_app`. Guarde a senha no cofre da implantação.
3. Desative cadastros públicos no Supabase Auth. Configure `SUPABASE_SECRET_KEY` somente no servidor. A gestão libera acessos em **Equipe → Convidar pessoa**: o app cria a conta e gera um link de uso único, válido por 72 horas, para a pessoa definir a senha. Gerar outro link para o mesmo e-mail troca a senha e encerra as sessões dela. Para o primeiro gestor, use `node --env-file=.env.local server/convite.mjs email "Nome" manager`. O link usa `APP_ORIGIN`, então só funciona fora desta máquina depois da publicação. Para desativar acesso, marque a pessoa como inativa e revogue-a também no Auth. Mantenha os nomes dos técnicos estáveis enquanto o vínculo operacional usar esse campo.
4. Copie `.env.example` para `.env.local`. Use a URL do PostgreSQL do Supabase, na porta 5432, com a identidade `sabor_app`. A CA pública da Supabase já está em `certificados/prod-ca-2021.crt`. Em **Settings → API Keys**, copie a chave **Publishable** do mesmo projeto para `SUPABASE_PUBLISHABLE_KEY`. A aplicação verifica cadeia e nome do servidor. Guarde URL, senha e `AUDIT_SECRET` somente no servidor. Gere um segredo de auditoria com pelo menos 32 caracteres aleatórios.
5. Execute `pnpm build` e `pnpm start`. A API serve o build e escuta em loopback. Configure HTTPS na frente da aplicação e informe a origem externa exata em `APP_ORIGIN`. Para testar diretamente em loopback, use `SABOR_LOCAL=1` com `APP_ORIGIN=http://127.0.0.1:3000`.

O painel começa vazio no ambiente operacional. Crie clientes e fichas de produtos pelo painel. Os técnicos disponíveis para atribuição vêm do cadastro de acesso. Registros da demonstração podem continuar no navegador em seu próprio modo.

## Verificações

```sh
pnpm check
pnpm build
pnpm seguranca
```

O gate de segurança aplica a migration e os testes de RLS e grants em PostgreSQL embarcado. Exercita a API com contas de teste, incluindo login, sessão, origem, isolamento entre técnicos, revisão, idempotência, escopo da pesquisa e logout. O Supabase Auth é simulado nesse teste. A homologação com o projeto real deve conferir as contas e o login real, os privilégios no pooler, a CA do endpoint, a exposição da Data API e os cabeçalhos na origem externa.

Leia [Fluxo do backend](docs/fluxo-backend.md) e [Arquitetura operacional](docs/backend.md) para as decisões e a cobertura em relação ao plano.

## Aceite do MVP online

Execute a jornada completa em um banco descartável, com login simulado e sem credenciais de produção.

```sh
pnpm exec playwright install chromium
pnpm test:mvp
```

O teste cobre login de gestor e técnico, agendamento, execução em tela pequena, retomada, ocorrência e envio com repetição após falha de rede e aprovação. O teste também verifica que o painel continua fechado após o logout se uma resposta de atualização atrasar.

Para homologar o MVP com a equipe, use o Supabase real com um gestor e um técnico ativos e confirmados. Valide a mesma jornada com uma visita de homologação. O MVP atual é online. A operação com armazenamento offline, os critérios sanitários UAN e a publicação no ambiente de destino têm validações próprias.

## Cloudflare Workers

O build `cf build --mode cloudflare` gera o Worker e os arquivos estáticos do frontend. O Worker recebe `/api` e `/api/*`. A aplicação local continua disponível via `pnpm build` e `pnpm start`.

Use o perfil `sabor-arte` da CLI. O binding `HYPERDRIVE` usa o recurso da conta do projeto. Em outra conta, ajuste o ID da conta na configuração e informe `SABOR_HYPERDRIVE_ID`. O recurso conecta diretamente ao PostgreSQL do Supabase em São Paulo com o papel restrito `sabor_app`, a CA da Supabase e TLS `verify-full`, com cache de consultas desativado. Os comandos POST verificam a origem HTTPS canônica, configurada no segredo `APP_ORIGIN`. Os outros segredos do Worker são `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` e `AUDIT_SECRET`. As credenciais administrativas continuam locais. [TLS do Hyperdrive](https://developers.cloudflare.com/hyperdrive/configuration/tls-ssl-certificates-for-hyperdrive/)

Valide o build antes de publicar. No endereço HTTPS publicado, confira a página, a recusa de sessão ausente e o login com os perfis provisionados.
