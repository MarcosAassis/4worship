-- Só leitura: confere se as regras de acesso estão aplicadas. Todas as linhas devem dar "true".
with tabelas(nome) as (values
  ('organizations'), ('organization_invites'), ('members'), ('songs'), ('events'),
  ('event_members'), ('setlist_songs'), ('unavailability'), ('weekly_availability'))
select * from (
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
union all select '4. visitante sem login só executa as 9 funções previstas',
  not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
    and has_function_privilege('anon', p.oid, 'execute')
    and p.proname not in ('view_rsvp', 'respond_rsvp', 'push_targets', 'remove_push_subscription',
      'log_error', 'billing_apply', 'billing_jobs_pending', 'billing_job_done', 'push_sweep'))
union all select '5. correções: sempre um administrador e e-mail travado',
  (select count(*) = 3 from pg_trigger where tgrelid = to_regclass('public.members')
    and tgname in ('members_manter_admin_remover', 'members_manter_admin_alterar', 'members_email_da_conta')
    and tgenabled = 'O')
union all select '6. correções: limite por quem criou',
  exists (select 1 from pg_proc where oid = to_regprocedure('public.create_organization(text,text,text,text,text)')
    and prosrc like '%created_by = v_uid%')
union all select '7. fase 2: 7 tabelas novas com RLS e 11 regras',
  (select count(*) = 7 from pg_class where relnamespace = 'public'::regnamespace and relrowsecurity
    and relname in ('availability_periods', 'substitutions', 'substitution_reasons', 'push_subscriptions',
      'roster_private', 'unavailability_reasons', 'weekly_availability_notes'))
  and (select count(*) = 11 from pg_policies where schemaname = 'public'
    and tablename in ('availability_periods', 'substitutions', 'substitution_reasons', 'push_subscriptions',
      'roster_private', 'unavailability_reasons', 'weekly_availability_notes'))
union all select '8. fase 2: códigos, envios e segredo fechados na API',
  (select count(*) = 3 from pg_class c where c.relnamespace = to_regnamespace('private')
    and c.relname in ('rsvp_tokens', 'email_sends', 'server_config') and c.relrowsecurity
    and not has_table_privilege('anon', c.oid, 'select, insert, update, delete')
    and not has_table_privilege('authenticated', c.oid, 'select, insert, update, delete'))
union all select '9. fase 2: travas de publicação, período, substituição e motivos',
  (select count(*) = 7 from pg_trigger where tgenabled = 'O' and tgname in
    ('organizations_fuso', 'events_publicacao', 'unavailability_periodo', 'event_members_substituicao',
     'event_members_motivo', 'unavailability_motivo', 'weekly_availability_notas'))
union all select '10. correções da fase 2: limite de envio, resposta antes do culto e falta',
  exists (select 1 from pg_proc where oid = to_regprocedure('public.reserve_email(uuid,uuid)')
    and prosrc like '%recipient_limit%')
  and exists (select 1 from pg_proc
    where oid = to_regprocedure('public.respond_to_event(uuid,public.attendance_status,text)')
    and prosrc like '%event_started%')
  and exists (select 1 from pg_trigger where tgname = 'event_members_falta' and tgenabled = 'O')
union all select '11. fase 4: exclusão de conta só com login, com permissão e travas',
  exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.delete_my_account(text)')
    and has_function_privilege('authenticated', p.oid, 'execute')
    and not has_function_privilege('anon', p.oid, 'execute')
    and has_table_privilege(p.proowner, 'auth.users', 'delete'))
  and (select count(*) = 8 from pg_trigger where tgenabled = 'O'
    and tgname in ('members_removido', 'events_lider_removido', 'members_lider_removido',
      'event_members_removido', 'setlist_songs_removido', 'unavailability_removido',
      'weekly_availability_removido', 'roster_private_removido'))
  and exists (select 1 from pg_proc where oid = to_regprocedure('public.delete_my_account(text)')
    and prosrc like '%reauth_required%')
union all select '12. fase 4: aceite dos termos só pela função, cada um lê o seu',
  exists (select 1 from pg_class c where c.oid = to_regclass('public.terms_acceptances') and c.relrowsecurity
    and not has_any_column_privilege('authenticated', c.oid, 'insert, update')
    and not has_table_privilege('authenticated', c.oid, 'delete'))
  and (select count(*) = 1 from pg_policies where schemaname = 'public' and tablename = 'terms_acceptances')
union all select '13. fase 4: registro de erros fechado na API',
  (select count(*) = 2 from pg_class c where c.relnamespace = to_regnamespace('private')
    and c.relname in ('error_log', 'error_rate') and c.relrowsecurity
    and not has_table_privilege('anon', c.oid, 'select, insert, update, delete')
    and not has_table_privilege('authenticated', c.oid, 'select, insert, update, delete'))
union all select '14. fase 4: a exclusão consegue apagar a auditoria do login',
  coalesce((select has_table_privilege(p.proowner, to_regclass('auth.audit_log_entries'), 'delete')
    from pg_proc p where p.oid = to_regprocedure('public.delete_my_account(text)')), false)
union all select '15. fase 4: limpeza diária agendada',
  case when to_regclass('cron.job') is null then false else
    (xpath('/row/n/text()', query_to_xml(
      'select count(*) as n from cron.job where jobname = ''4worship-limpeza'' and active',
      false, true, '')))[1]::text = '1' end
union all select '16. fase 4B: assinatura, isenções e chave geral fechadas na API',
  (select count(*) = 6 from pg_class c where c.relnamespace = to_regnamespace('private')
    and c.relname in ('billing_accepted', 'billing_customers', 'billing_settings', 'billing_exemptions', 'billing_accounts', 'billing_jobs')
    and c.relrowsecurity
    and not has_table_privilege('anon', c.oid, 'select, insert, update, delete')
    and not has_table_privilege('authenticated', c.oid, 'select, insert, update, delete'))
union all select '17. fase 4B: travas do limite de pessoas e do cancelamento',
  (select count(*) = 6 from pg_trigger where tgenabled = 'O' and tgname in
    ('members_limite_plano', 'members_pagador_removido', 'members_pagador_rebaixado',
     'billing_customers_igreja_apagada', 'billing_customers_conta_excluida',
     'billing_accounts_pagador_excluido'))
  -- O limite roda depois da regra de acesso (AFTER), para não contar nada a quem é de fora.
  and exists (select 1 from pg_trigger where tgname = 'members_limite_plano' and (tgtype & 2) = 0)
union all select '18. fase 4B: só o dono do projeto liga a cobrança ou isenta',
  (select count(*) = 3 and bool_and(not has_function_privilege('anon', p.oid, 'execute')
      and not has_function_privilege('authenticated', p.oid, 'execute'))
    from pg_proc p where p.pronamespace = to_regnamespace('private')
    and p.proname in ('set_billing_enforcement', 'grant_billing_exemption', 'set_billing_secret'))
union all select '19. fase 4B: períodos de cobrança (arquivo 000800)',
  exists (select 1 from pg_attribute where attrelid = to_regclass('private.billing_accounts')
    and attname = 'period' and not attisdropped)
  and exists (select 1 from pg_proc where oid = to_regprocedure('public.billing_status(uuid)')
    and prosrc like '%v_account.period%')
  and exists (select 1 from pg_proc where oid = to_regprocedure('public.billing_apply(text,uuid,jsonb)')
    and prosrc like '%period = coalesce%')
union all select '20. segunda onda: capa, duração e ordem do culto (arquivo 000900)',
  exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.save_setlist(uuid,uuid[],uuid[],jsonb)')
    and not p.prosecdef
    and has_function_privilege('authenticated', p.oid, 'execute')
    and not has_function_privilege('anon', p.oid, 'execute'))
  and (select count(*) = 2 from pg_attribute a where a.attrelid = to_regclass('public.songs')
    and a.attname in ('cover_url', 'duration_seconds') and not a.attisdropped
    and has_column_privilege('authenticated', a.attrelid, a.attname, 'insert')
    and has_column_privilege('authenticated', a.attrelid, a.attname, 'update'))
union all select '21. mudança de função: volta a pendente, link continua valendo (arquivo 001000)',
  (select count(*) = 3 from pg_trigger where tgenabled = 'O'
    and tgname in ('event_members_funcao', 'event_members_funcao_link', 'rsvp_tokens_marca'))
  and (select count(*) = 2 from pg_attribute a where a.attrelid = to_regclass('public.event_members')
    and a.attname in ('previous_instrument', 'linked_at') and not a.attisdropped
    and not has_column_privilege('authenticated', a.attrelid, a.attname, 'insert')
    and not has_column_privilege('authenticated', a.attrelid, a.attname, 'update'))
  and exists (select 1 from pg_proc where oid = to_regprocedure('public.view_rsvp(text)')
    and prosrc like '%previous_instrument%')
  and exists (select 1 from pg_proc where oid = to_regprocedure('public.push_targets(text,text,uuid,text)')
    and prosrc like '%function_changed%')
union all select '22. mais funções no cadastro (arquivo 001100)',
  exists (select 1 from pg_constraint where conrelid = to_regclass('public.members')
    and conname = 'members_instruments_check' and pg_get_constraintdef(oid) like '%Coordenador Musical%')
  and exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.has_extra_functions()')
    and has_function_privilege('authenticated', p.oid, 'execute')
    and not has_function_privilege('anon', p.oid, 'execute'))
union all select '23. tipos de ministério (arquivo 001200)',
  (select count(*) = 2 from pg_attribute a
    where (a.attrelid, a.attname) in ((to_regclass('public.organizations'), 'type'), (to_regclass('public.events'), 'purpose'))
    and not a.attisdropped)
  and not has_column_privilege('authenticated', to_regclass('public.organizations'), 'type', 'update')
  and exists (select 1 from pg_constraint where conrelid = to_regclass('public.members')
    and conname = 'members_instruments_check' and pg_get_constraintdef(oid) like '%Sonoplastia%')
  and (select count(*) = 3 and bool_and(has_function_privilege('authenticated', p.oid, 'execute')
      and not has_function_privilege('anon', p.oid, 'execute'))
    from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('create_ministry', 'set_ministry_type', 'has_ministry_types'))
  and exists (select 1 from pg_proc where oid = to_regprocedure('public.view_rsvp(text)')
    and prosrc like '%ministry_type%')
union all select '24. avisos, aniversários e fotos (arquivo 001300)',
  (select count(*) = 3 from pg_class where relnamespace = 'public'::regnamespace and relrowsecurity
    and relname in ('notices', 'member_birthdays', 'member_photos'))
  and (select count(*) = 11 from pg_policies where schemaname = 'public'
    and tablename in ('notices', 'member_birthdays', 'member_photos'))
  and (select count(*) = 3 from pg_policies where schemaname = 'storage' and tablename = 'objects'
    and policyname in ('member_photos_objeto_ler', 'member_photos_objeto_enviar', 'member_photos_objeto_apagar'))
  and coalesce((xpath('/row/n/text()', query_to_xml(
      'select count(*) as n from storage.buckets where id = ''member-photos'' and not public and file_size_limit <= 307200 and allowed_mime_types = array[''image/jpeg'']',
      false, true, '')))[1]::text = '1', false)
  and (select count(*) = 4 from pg_trigger where tgenabled = 'O'
    and tgname in ('notices_autor', 'notices_limite', 'members_extras_excluidos', 'members_avisos_excluidos'))
  and exists (select 1 from pg_trigger where tgenabled = 'O' and tgname = 'member_photos_limite'
    and tgrelid = to_regclass('storage.objects'))
  and exists (select 1 from pg_trigger where tgenabled = 'O' and tgname = 'organizations_apagada'
    and tgrelid = to_regclass('public.organizations'))
  and exists (select 1 from pg_class c where c.oid = to_regclass('private.deleted_organizations') and c.relrowsecurity
    and not has_table_privilege('authenticated', c.oid, 'select, insert, update, delete'))
  and (select count(*) = 2 and bool_and(has_function_privilege('authenticated', p.oid, 'execute')
      and not has_function_privilege('anon', p.oid, 'execute'))
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('has_group_extras', 'photo_leftovers'))
union all select '25. login com Google: exclusão de quem não tem senha (arquivo 001400)',
  exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.has_password()')
    and has_function_privilege('authenticated', p.oid, 'execute')
    and not has_function_privilege('anon', p.oid, 'execute'))
  and exists (select 1 from pg_proc where oid = to_regprocedure('public.delete_my_account(text)')
    and prosrc like '%''oauth'' else ''password''%')
union all select '26. foto e aniversário em todos os grupos (arquivo 001500)',
  (select count(*) = 1 from pg_class where oid = to_regclass('public.member_extra_removals') and relrowsecurity)
  and (select count(*) = 2 from pg_policies where schemaname = 'public' and tablename = 'member_extra_removals')
  and (select count(*) = 2 from pg_trigger where tgenabled = 'O'
    and tgname in ('member_photos_removida', 'member_birthdays_removido'))
union all select '27. ensaio da escala (arquivo 001600)',
  (select count(*) = 3 from pg_attribute a where a.attrelid = to_regclass('public.events')
    and a.attname in ('rehearsal_date', 'rehearsal_time', 'rehearsal_location') and not a.attisdropped
    and has_column_privilege('authenticated', a.attrelid, a.attname, 'insert')
    and has_column_privilege('authenticated', a.attrelid, a.attname, 'update'))
  and exists (select 1 from pg_constraint where conrelid = to_regclass('public.events')
    and conname = 'events_rehearsal_check')
  and exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.has_rehearsal()')
    and has_function_privilege('authenticated', p.oid, 'execute')
    and not has_function_privilege('anon', p.oid, 'execute'))
  and exists (select 1 from pg_proc where oid = to_regprocedure('public.view_rsvp(text)')
    and prosrc like '%rehearsal_date%')
union all select '28. avisos de ensaio, recados e lembretes (arquivo 001700)',
  (select count(*) = 4 from pg_class c where c.relnamespace = to_regnamespace('private')
    and c.relname in ('push_marks', 'push_sent', 'push_tickets', 'push_settings') and c.relrowsecurity
    and not has_table_privilege('anon', c.oid, 'select, insert, update, delete')
    and not has_table_privilege('authenticated', c.oid, 'select, insert, update, delete'))
  and exists (select 1 from pg_trigger where tgenabled = 'O' and tgname = 'events_marca_ensaio')
  and (select count(*) = 2 and bool_and(has_function_privilege('authenticated', p.oid, 'execute')
      and not has_function_privilege('anon', p.oid, 'execute'))
    from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('push_rehearsal', 'push_notice'))
  and exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.push_sweep(text,text)')
    and not has_function_privilege('authenticated', p.oid, 'execute'))
union all select '29. lembretes da véspera agendados (pg_cron e pg_net)',
  case when to_regclass('cron.job') is null
      or not exists (select 1 from pg_extension where extname = 'pg_net') then false else
    (xpath('/row/n/text()', query_to_xml(
      'select count(*) as n from cron.job where jobname = ''4worship-avisos'' and active',
      false, true, '')))[1]::text = '1' end
union all select '30. uma confirmação por pessoa (arquivo 001800)',
  (select count(*) = 2 from pg_proc where oid in (to_regprocedure('public.respond_to_event(uuid,public.attendance_status,text)'),
      to_regprocedure('public.respond_rsvp(text,public.attendance_status,text)')) and prosrc like '%person_lines%')
  and exists (select 1 from pg_proc where oid = to_regprocedure('public.view_rsvp(text)') and prosrc like '%string_agg%')
  and exists (select 1 from pg_trigger where tgenabled = 'O' and tgname = 'event_members_link_da_pessoa')
union all select '31. músico não vê escala em rascunho (arquivo 001900)',
  (select count(*) = 6 from pg_policies where schemaname = 'public' and cmd = 'SELECT'
    and ((policyname = 'events_ler' and qual like '%DRAFT%')
      or (policyname in ('event_members_ler', 'setlist_songs_ler', 'substitutions_ler') and qual like '%events e%')
      or (policyname = 'roster_private_ler' and qual like '%event_members em%')
      or (policyname = 'substitution_reasons_ler' and qual like '%substitutions s%')))
  and (select count(*) = 2 from pg_trigger where tgenabled = 'O'
    and tgname in ('event_members_rascunho', 'substitutions_rascunho'))
  and exists (select 1 from pg_proc where oid = to_regprocedure('public.push_targets(text,text,uuid,text)')
    and prosrc like '%v_draft%')
union all select '32. sem período de restrições (arquivo 002000)',
  exists (select 1 from pg_proc where oid = to_regprocedure('private.date_locked(uuid,date)') and prolang = (select oid from pg_language where lanname = 'sql') and provolatile = 'i')
union all select '33. substituição sem indicar quem entra (arquivo 002100)',
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'substitutions'
      and column_name = 'substitute_member_id' and is_nullable = 'YES')
  and has_function_privilege('authenticated', 'public.assign_substitution(uuid,uuid)', 'execute')
  and not has_function_privilege('anon', 'public.assign_substitution(uuid,uuid)', 'execute')
  and exists (select 1 from pg_proc where oid = to_regprocedure('public.push_targets(text,text,uuid,text)')
    and prosrc like '%substitute_member_id is null%')
union all select '34. igreja acima dos ministérios (arquivo 002200)',
  (select count(*) = 4 from pg_class c where c.oid in
      (to_regclass('public.churches'), to_regclass('public.church_admins'), to_regclass('private.church_codes'),
       to_regclass('private.church_admin_invites'))
    and c.relrowsecurity
    and not has_any_column_privilege('anon', c.oid, 'select, insert, update')
    and not has_any_column_privilege('authenticated', c.oid, 'select, insert, update')
    and not has_table_privilege('anon', c.oid, 'delete')
    and not has_table_privilege('authenticated', c.oid, 'delete'))
  and exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.organizations')
    and a.attname = 'church_id' and not a.attisdropped and not a.attnotnull
    and not has_column_privilege('authenticated', a.attrelid, a.attnum, 'insert')
    and not has_column_privilege('authenticated', a.attrelid, a.attnum, 'update'))
  and exists (select 1 from pg_constraint where conrelid = to_regclass('public.organizations')
    and confrelid = to_regclass('public.churches') and confdeltype = 'n')
  and exists (select 1 from pg_trigger where tgenabled = 'O' and tgname = 'church_admins_ultimo'
    and tgrelid = to_regclass('public.church_admins'))
  and (select count(*) = 15 and bool_and(p.prosecdef
      and coalesce(p.proconfig, '{}') @> array['search_path=""']
      and has_function_privilege('authenticated', p.oid, 'execute')
      and not has_function_privilege('anon', p.oid, 'execute'))
    from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('create_church', 'my_churches', 'organization_church', 'preview_church',
      'join_church', 'leave_church', 'reset_church_code', 'church_admin_list', 'create_church_admin_invite',
      'preview_church_admin_invite', 'accept_church_admin_invite', 'remove_church_admin',
      'set_church_admin_role', 'delete_church', 'revoke_church_admin_invites'))
  -- As de apoio ninguém chama pela API; as que rodam como dono também com search_path vazio.
  and (select count(*) = 7 and bool_and(not has_function_privilege('anon', p.oid, 'execute')
      and not has_function_privilege('authenticated', p.oid, 'execute')
      and (not p.prosecdef or coalesce(p.proconfig, '{}') @> array['search_path=""']))
      and count(*) filter (where p.prosecdef) = 5
    from pg_proc p where p.pronamespace = to_regnamespace('private')
    and p.proname in ('new_church_code', 'is_church_admin', 'in_church', 'code_attempt_user', 'clean_code',
      'church_by_code', 'keep_church_admin'))
union all select '35. vagas da igreja e entrada com aprovação (arquivo 002300)',
  (select count(*) = 3 from pg_class c where c.oid in
      (to_regclass('private.church_plans'), to_regclass('private.church_requests'), to_regclass('private.church_grace'))
    and c.relrowsecurity
    and not has_table_privilege('anon', c.oid, 'select, insert, update, delete')
    and not has_table_privilege('authenticated', c.oid, 'select, insert, update, delete'))
  and exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.organizations')
    and a.attname = 'church_seats' and not a.attisdropped
    and not has_column_privilege('authenticated', a.attrelid, a.attnum, 'insert')
    and not has_column_privilege('authenticated', a.attrelid, a.attnum, 'update'))
  and (select count(*) = 2 from pg_trigger where tgenabled = 'O'
    and tgname in ('organizations_mudou_de_igreja', 'churches_prazo'))
  and (select count(*) = 8 and bool_and(p.prosecdef
      and coalesce(p.proconfig, '{}') @> array['search_path=""']
      and has_function_privilege('authenticated', p.oid, 'execute')
      and not has_function_privilege('anon', p.oid, 'execute'))
    from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('join_church', 'organization_church_request', 'cancel_church_request', 'church_requests',
      'approve_church_request', 'reject_church_request', 'set_ministry_seats', 'my_churches'))
  and (select count(*) = 10 and bool_and(not has_function_privilege('anon', p.oid, 'execute')
      and not has_function_privilege('authenticated', p.oid, 'execute')
      and (not p.prosecdef or coalesce(p.proconfig, '{}') @> array['search_path=""']))
      and count(*) filter (where p.prosecdef) = 8
    from pg_proc p where p.pronamespace = to_regnamespace('private')
    and p.proname in ('church_changed', 'grant_church_grace', 'church_capacity', 'seats_used', 'own_floor',
      'church_room', 'people_limit', 'check_people_limit', 'set_church_plan', 'set_church_exemption'))
  and exists (select 1 from pg_proc where oid = to_regprocedure('public.join_church(uuid,text)')
    and prosrc like '%church_requests%')
  and exists (select 1 from pg_proc where oid = to_regprocedure('private.check_people_limit()')
    and prosrc like '%limite-igreja%')
  and exists (select 1 from pg_proc where oid = to_regprocedure('public.billing_status(uuid)')
    and prosrc like '%limit_source%')
union all select '36. a igreja vê os ministérios, só leitura (arquivo 002600)',
  (select count(*) = 3 and bool_and(p.prosecdef and p.provolatile = 's'
      and coalesce(p.proconfig, '{}') @> array['search_path=""']
      and has_function_privilege('authenticated', p.oid, 'execute')
      and not has_function_privilege('anon', p.oid, 'execute')
      and p.prosrc like '%private.oversees%' and p.prosrc !~* '(phone|email|reason|availability_notes)')
    from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('church_view_events', 'church_view_songs', 'church_view_team'))
  and exists (select 1 from pg_proc p where p.oid = to_regprocedure('private.oversees(uuid)') and p.prosecdef
    and coalesce(p.proconfig, '{}') @> array['search_path=""']
    and p.prosrc like '%a.role in (''ADMIN'', ''MEMBER'')%'
    and not has_function_privilege('anon', p.oid, 'execute'))
  and exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
    and policyname = 'member_photos_objeto_igreja' and cmd = 'SELECT')
union all select '37. pedido de mais vagas à igreja (arquivo 002700)',
  exists (select 1 from pg_class c where c.oid = to_regclass('private.seat_requests') and c.relrowsecurity
    and not has_table_privilege('anon', c.oid, 'select, insert, update, delete')
    and not has_table_privilege('authenticated', c.oid, 'select, insert, update, delete'))
  and exists (select 1 from pg_trigger where tgenabled = 'O' and tgname = 'organizations_pedido_de_vagas')
  and (select count(*) = 6 and bool_and(p.prosecdef
      and coalesce(p.proconfig, '{}') @> array['search_path=""']
      and has_function_privilege('authenticated', p.oid, 'execute')
      and not has_function_privilege('anon', p.oid, 'execute'))
    from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('request_more_seats', 'organization_seat_request', 'cancel_seat_request', 'seat_requests',
      'approve_seat_request', 'decline_seat_request'))
  and exists (select 1 from pg_proc p where p.oid = to_regprocedure('private.drop_seat_request()') and p.prosecdef
    and coalesce(p.proconfig, '{}') @> array['search_path=""']
    and not has_function_privilege('anon', p.oid, 'execute')
    and not has_function_privilege('authenticated', p.oid, 'execute'))
union all select '38. ministro do dia e permissões de músicas (arquivo 002800)',
  exists (select 1 from pg_class c where c.oid = to_regclass('public.member_permissions')
    and c.relrowsecurity
    and has_table_privilege('authenticated', c.oid, 'select')
    and not has_table_privilege('authenticated', c.oid, 'insert,update,delete')
    and not has_table_privilege('anon', c.oid, 'select,insert,update,delete'))
  and exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.set_member_permissions(uuid,boolean,boolean)')
    and p.prosecdef
    and has_function_privilege('authenticated', p.oid, 'execute')
    and not has_function_privilege('anon', p.oid, 'execute'))
  and (select count(*) = 3 from pg_policies where schemaname = 'public' and tablename = 'setlist_songs'
    and cmd <> 'SELECT' and coalesce(qual, with_check) like '%can_edit_setlist%')
  and (select count(*) = 2 from pg_policies where schemaname = 'public' and tablename = 'songs'
    and policyname in ('songs_cadastrar', 'songs_alterar') and with_check like '%archived_at%')
  and exists (select 1 from pg_policies where schemaname = 'public' and policyname = 'events_ler'
    and qual like '%leader_member_id%')
  and exists (select 1 from pg_proc where oid = to_regprocedure('public.save_setlist(uuid,uuid[],uuid[],jsonb)')
    and prosrc like '%lock_setlist%')
  and exists (select 1 from pg_trigger where tgname = 'members_permissoes' and tgenabled = 'O')
  union all
  select '39. Ministro do dia mexe nas músicas depois do início',
    exists (select 1 from pg_proc where oid = to_regprocedure('private.can_edit_setlist(uuid)')
      and prosrc like '%or e.leader_member_id = m.id%')
) as itens
order by split_part(item, '.', 1)::int;
