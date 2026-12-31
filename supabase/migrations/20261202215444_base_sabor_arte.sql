-- A API usa uma conexão PostgreSQL direta, autenticada como sabor_app.
-- A senha de login é provisionada pelo administrador fora da migration.
do $$
begin
  if not exists (select from pg_catalog.pg_roles where rolname = 'sabor_app') then
    create role sabor_app login nosuperuser nocreatedb nocreaterole noinherit noreplication nobypassrls;
  elsif exists (
    select from pg_catalog.pg_roles
    where rolname = 'sabor_app'
      and (rolsuper or rolcreatedb or rolcreaterole or rolinherit or rolreplication or rolbypassrls or not rolcanlogin)
  ) or exists (
    select from pg_catalog.pg_auth_members
    where member = 'sabor_app'::regrole
  ) then
    raise exception 'O papel sabor_app possui atributos ou vínculos incompatíveis com o menor privilégio';
  end if;
end;
$$;

create schema sabor_arte;
revoke all on schema sabor_arte from public, anon, authenticated, service_role;
grant usage on schema sabor_arte to sabor_app;

create table sabor_arte.pessoas (
  id uuid primary key,
  email text not null unique check (email = lower(btrim(email)) and char_length(email) between 3 and 254),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 120),
  role text not null check (role in ('manager', 'tech')),
  active boolean not null default true
);

-- A visita do protótipo vincula o técnico pelo nome. Não reutilize um nome
-- de técnico inativo antes da migração desse vínculo para UUID.
create unique index pessoas_tech_name_unique on sabor_arte.pessoas (name) where role = 'tech';

create table sabor_arte.sessoes (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  pessoa_id uuid not null references sabor_arte.pessoas(id) on delete cascade,
  expires_at timestamptz not null,
  last_seen_at timestamptz not null
);

create index sessoes_pessoa_idx on sabor_arte.sessoes (pessoa_id);
create index sessoes_expiracao_idx on sabor_arte.sessoes (expires_at);

create table sabor_arte.visitas (
  id bigint primary key check (id between 1 and 9007199254740991),
  data jsonb not null check (
    jsonb_typeof(data) = 'object' and data ? 'id' and data->'id' = to_jsonb(id)
  ),
  revision integer not null default 1 check (revision > 0)
);

create index visitas_tecnico_idx on sabor_arte.visitas ((data->>'tech'), id);
create unique index visitas_pesquisa_idx on sabor_arte.visitas ((data #>> '{survey,token}'))
  where (data #>> '{survey,token}') is not null;

create index visitas_vinculo_idx on sabor_arte.visitas ((data->>'kind'), (data #>> '{occurrence,visitId}'))
  where data #>> '{occurrence,visitId}' is not null;

create table sabor_arte.checklist (
  id boolean primary key default true check (id),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  revision integer not null default 1 check (revision > 0)
);

create table sabor_arte.catalogo (
  tipo text primary key check (tipo in ('clientes', 'produtos')),
  data jsonb not null check (jsonb_typeof(data) = 'array'),
  revision integer not null default 1 check (revision > 0)
);

create table sabor_arte.idempotencia (
  pessoa_id uuid not null references sabor_arte.pessoas(id),
  chave uuid not null,
  request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$'),
  resposta jsonb not null check (jsonb_typeof(resposta) = 'object'),
  primary key (pessoa_id, chave)
);

create table sabor_arte.auditoria (
  id uuid primary key default gen_random_uuid(),
  pessoa_id uuid references sabor_arte.pessoas(id),
  evento text not null check (char_length(evento) between 1 and 64),
  alvo text check (char_length(alvo) <= 120),
  created_at timestamptz not null default now()
);

create index auditoria_login_tentativa_idx on sabor_arte.auditoria (alvo, created_at desc)
  where evento = 'login_tentativa';
create index auditoria_pessoa_idx on sabor_arte.auditoria (pessoa_id) where pessoa_id is not null;

alter table sabor_arte.pessoas enable row level security;
alter table sabor_arte.sessoes enable row level security;
alter table sabor_arte.visitas enable row level security;
alter table sabor_arte.checklist enable row level security;
alter table sabor_arte.catalogo enable row level security;
alter table sabor_arte.idempotencia enable row level security;
alter table sabor_arte.auditoria enable row level security;

-- O papel de serviço é exclusivo da API. A API valida a pessoa, seu perfil
-- e seu vínculo com a visita em cada operação.
create policy pessoas_leitura on sabor_arte.pessoas for select to sabor_app using (true);
create policy sessoes_app on sabor_arte.sessoes for all to sabor_app using (true) with check (true);
create policy visitas_app on sabor_arte.visitas for all to sabor_app using (true) with check (true);
create policy checklist_app on sabor_arte.checklist for all to sabor_app using (true) with check (true);
create policy catalogo_app on sabor_arte.catalogo for all to sabor_app using (true) with check (true);
create policy idempotencia_leitura on sabor_arte.idempotencia for select to sabor_app using (true);
create policy idempotencia_gravacao on sabor_arte.idempotencia for insert to sabor_app with check (true);
create policy auditoria_limite on sabor_arte.auditoria for select to sabor_app using (evento = 'login_tentativa');
create policy auditoria_gravacao on sabor_arte.auditoria for insert to sabor_app with check (true);

revoke all on all tables in schema sabor_arte from public, anon, authenticated, service_role;
grant select on sabor_arte.pessoas to sabor_app;
grant select, insert, delete on sabor_arte.sessoes to sabor_app;
grant update (last_seen_at) on sabor_arte.sessoes to sabor_app;
grant select, insert on sabor_arte.visitas, sabor_arte.checklist, sabor_arte.catalogo to sabor_app;
grant update (data, revision) on sabor_arte.visitas, sabor_arte.checklist, sabor_arte.catalogo to sabor_app;
grant select (pessoa_id, chave, request_hash, resposta), insert on sabor_arte.idempotencia to sabor_app;
grant select (evento, alvo, created_at), insert (pessoa_id, evento, alvo) on sabor_arte.auditoria to sabor_app;

create function sabor_arte.proteger_relatorio_enviado() returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if jsonb_typeof(old.data->'report') = 'object'
    and (old.data->'report') is distinct from (new.data->'report') then
    raise exception 'O relatório enviado só pode ser complementado por adendo' using errcode = '23514';
  end if;
  if old.data ? 'checklistSnapshot'
    and (old.data->'checklistSnapshot') is distinct from (new.data->'checklistSnapshot') then
    raise exception 'O checklist fixado na visita é imutável' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function sabor_arte.proteger_relatorio_enviado() from public, anon, authenticated, service_role;
create trigger visitas_relatorio_imutavel
  before update of data on sabor_arte.visitas
  for each row execute function sabor_arte.proteger_relatorio_enviado();
