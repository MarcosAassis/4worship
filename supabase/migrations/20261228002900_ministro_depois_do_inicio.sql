-- 4worship: o ministro do dia continua mexendo nas músicas do culto dele depois que o culto começa.
-- Roda depois do arquivo 20261228002800. Não apaga registros e pode ser rodado de novo.
-- Se rodar de novo o 002800, rode este em seguida.

-- Liderança e ministro do dia: a qualquer hora. Quem só tem a permissão: antes de o culto começar.
create or replace function private.can_edit_setlist(p_event uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.events e
    join public.organizations o on o.id = e.organization_id
    join public.members m on m.organization_id = e.organization_id
      and m.user_id = (select auth.uid()) and m.removed_at is null
    where e.id = p_event and (
      m.role in ('ADMIN', 'TEAM_LEADER')
      or e.leader_member_id = m.id
      or (e.status = 'PUBLISHED' and (e.date + e.time) at time zone o.time_zone > now()
        and exists (
          select 1 from public.member_permissions p
          where p.member_id = m.id and p.can_edit_setlist))
    )
  );
$$;
