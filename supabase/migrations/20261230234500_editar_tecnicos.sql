-- A gestão corrige o nome e desativa técnicos. E-mail e perfil continuam imutáveis
-- para a API, e cadastros de gestor não podem ser alterados por ela.
create policy pessoas_edicao on sabor_arte.pessoas for update to sabor_app
  using (role = 'tech') with check (role = 'tech');
grant update (name, active) on sabor_arte.pessoas to sabor_app;
