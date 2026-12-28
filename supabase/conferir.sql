-- Só leitura: confere se as regras de acesso estão aplicadas. Todas as linhas devem dar "true".
with tabelas(nome) as (values
  ('organizations'), ('organization_invites'), ('members'), ('songs'), ('events'),
  ('event_members'), ('setlist_songs'), ('unavailability'), ('weekly_availability'))
select '1. as 9 tabelas têm RLS ligado' as item,
  (select count(*) = 9 from tabelas t join pg_class c on c.relname = t.nome
    and c.relnamespace = 'public'::regnamespace and c.relrowsecurity) as ok
union all select '2. as 31 regras por linha existem',
  (select count(*) = 31 from pg_policies where schemaname = 'public'
    and tablename in (select nome from tabelas))
union all select '3. visitante sem login não acessa tabelas',
  not exists (select 1 from pg_class c where c.relnamespace = 'public'::regnamespace
    and c.relkind in ('r', 'v', 'm', 'p')
    and (has_any_column_privilege('anon', c.oid, 'select, insert, update')
      or has_table_privilege('anon', c.oid, 'delete')))
union all select '4. visitante sem login não executa funções',
  not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
    and has_function_privilege('anon', p.oid, 'execute'))
union all select '5. correções: sempre um administrador e e-mail travado',
  (select count(*) = 3 from pg_trigger where tgrelid = to_regclass('public.members')
    and tgname in ('members_manter_admin_remover', 'members_manter_admin_alterar', 'members_email_da_conta')
    and tgenabled = 'O')
union all select '6. correções: limite por quem criou',
  exists (select 1 from pg_proc where oid = to_regprocedure('public.create_organization(text,text,text,text,text)')
    and prosrc like '%created_by = v_uid%')
order by item;
