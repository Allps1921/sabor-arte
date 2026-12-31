-- Convites de acesso. O gestor cadastra a pessoa e entrega um link de uso único
-- para ela definir a própria senha. Só o hash do código fica no banco.
create table sabor_arte.convites (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  pessoa_id uuid not null unique references sabor_arte.pessoas(id) on delete cascade,
  expires_at timestamptz not null
);

alter table sabor_arte.convites enable row level security;
create policy convites_app on sabor_arte.convites for all to sabor_app using (true) with check (true);
create policy pessoas_cadastro on sabor_arte.pessoas for insert to sabor_app with check (true);

revoke all on sabor_arte.convites from public, anon, authenticated, service_role;
grant select, insert, delete on sabor_arte.convites to sabor_app;
grant insert (id, email, name, role) on sabor_arte.pessoas to sabor_app;
