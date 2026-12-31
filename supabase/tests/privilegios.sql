-- Rode com o papel administrativo em um banco descartável ou de homologação.
-- As fixtures ficam dentro de uma transação que sempre é revertida.
begin;

do $$
declare
  papel text;
  tabela text;
begin
  foreach papel in array array['anon', 'authenticated', 'service_role'] loop
    if has_schema_privilege(papel, 'sabor_arte', 'USAGE') then
      raise exception 'O papel % pode acessar o schema privado', papel;
    end if;
    foreach tabela in array array['pessoas', 'sessoes', 'visitas', 'checklist', 'catalogo', 'idempotencia', 'auditoria', 'convites'] loop
      if has_table_privilege(papel, 'sabor_arte.' || tabela, 'SELECT,INSERT,UPDATE,DELETE') then
        raise exception 'O papel % tem privilégios em %', papel, tabela;
      end if;
    end loop;
  end loop;
  if exists (
    select from pg_tables where schemaname = 'sabor_arte' and not rowsecurity
  ) then
    raise exception 'Uma tabela do schema está sem RLS';
  end if;
  if exists (
    select from pg_roles where rolname = 'sabor_app'
      and (rolsuper or rolcreatedb or rolcreaterole or rolinherit or rolreplication or rolbypassrls or not rolcanlogin)
  ) then
    raise exception 'Papel de execução com atributos inadequados';
  end if;
end;
$$;

insert into sabor_arte.pessoas (id, email, name, role)
values ('71d94ed5-a78f-4edf-80e9-a8d09fa9d955', 'gestor-teste@example.test', 'Gestor de teste SQL', 'manager');

insert into sabor_arte.pessoas (id, email, name, role, active)
values ('95497a17-0cda-4c3b-9784-dccda9d70932', 'tecnico-inativo-teste@example.test', 'Técnico de teste SQL', 'tech', false);

do $$
begin
  begin
    insert into sabor_arte.pessoas (id, email, name, role)
    values ('df735e73-b7c5-4ff8-83ba-aca8000a9450', 'tecnico-novo-teste@example.test', 'Técnico de teste SQL', 'tech');
    raise exception 'O nome de um técnico inativo pode ser reutilizado';
  exception when unique_violation then null;
  end;
end;
$$;

set local role sabor_app;

insert into sabor_arte.sessoes (token_hash, pessoa_id, expires_at, last_seen_at)
values (repeat('c', 64), '71d94ed5-a78f-4edf-80e9-a8d09fa9d955', now() + interval '8 hours', now());

update sabor_arte.sessoes as s set last_seen_at = now()
from sabor_arte.pessoas as p
where s.token_hash = repeat('c', 64) and s.pessoa_id = p.id and p.active
returning p.id, p.email, p.name, p.role;

delete from sabor_arte.sessoes where token_hash = repeat('c', 64) returning pessoa_id;

insert into sabor_arte.visitas (id, data, revision)
values (9007199254740977, '{"id":9007199254740977,"tech":"Técnico de teste SQL","report":{"feedback":"Original"}}', 1);

select data, revision from sabor_arte.visitas where id = 9007199254740977 for update;

update sabor_arte.visitas set data = data || '{"addenda":[{"text":"Complemento"}]}', revision = revision + 1
where id = 9007199254740977;

insert into sabor_arte.checklist (id, data, revision)
values (true, '{"1":[]}', 1) on conflict (id) do nothing;

insert into sabor_arte.catalogo (tipo, data, revision)
values ('clientes', '[]', 1) on conflict (tipo) do nothing;

select data, revision from sabor_arte.catalogo where tipo = 'clientes' for update;
update sabor_arte.catalogo set data = data, revision = revision + 1 where tipo = 'clientes';

insert into sabor_arte.idempotencia (pessoa_id, chave, request_hash, resposta)
values ('71d94ed5-a78f-4edf-80e9-a8d09fa9d955', '69668941-419c-4bab-8770-ec36856b83b9', repeat('d', 64), '{"ok":true}');

select request_hash from sabor_arte.idempotencia
where pessoa_id = '71d94ed5-a78f-4edf-80e9-a8d09fa9d955' and chave = '69668941-419c-4bab-8770-ec36856b83b9';

insert into sabor_arte.auditoria (pessoa_id, evento, alvo)
values (null, 'login_tentativa', repeat('e',64)), ('71d94ed5-a78f-4edf-80e9-a8d09fa9d955', 'login_sucesso', repeat('e',64));

do $$
declare
  contagem bigint;
begin
  select count(*) into contagem from sabor_arte.auditoria
  where alvo = repeat('e',64) and created_at > now() - interval '15 minutes';
  if contagem <> 1 then
    raise exception 'A API deve ler apenas o evento de controle de tentativas';
  end if;
  begin
    perform pessoa_id from sabor_arte.auditoria;
    raise exception 'A API conseguiu ler a identidade de um evento';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from sabor_arte.auditoria;
    raise exception 'A API conseguiu apagar a auditoria';
  exception when insufficient_privilege then null;
  end;
  begin
    update sabor_arte.auditoria set alvo = 'alterado';
    raise exception 'A API conseguiu editar a auditoria';
  exception when insufficient_privilege then null;
  end;
  begin
    update sabor_arte.pessoas set role = 'manager';
    raise exception 'A API conseguiu alterar o perfil das pessoas';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from sabor_arte.visitas;
    raise exception 'A API conseguiu apagar visitas';
  exception when insufficient_privilege then null;
  end;
  begin
    update sabor_arte.visitas set data = jsonb_set(data, '{report,feedback}', '"Alterado"')
    where id = 9007199254740977;
    raise exception 'A API conseguiu modificar o relatório enviado';
  exception when check_violation then null;
  end;
end;
$$;

rollback;
