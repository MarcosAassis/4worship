-- 4worship: o ministro do dia mexe nas músicas do culto dele, e permissões de músicas por pessoa.
-- Roda depois do arquivo 20261228002700. Não apaga registros e pode ser rodado de novo.
-- Se rodar de novo o 000900 ou o 001900, rode este em seguida.
-- "Ministro do dia" é a pessoa de events.leader_member_id.

-- ---------------------------------------------------------------- permissões por pessoa
-- Só para músico com conta (administrador e líder já podem tudo). Grava só pela função.

create table if not exists public.member_permissions (
  member_id uuid primary key,
  organization_id uuid not null,
  can_edit_songs boolean not null default false,   -- cadastrar e editar músicas do repertório
  can_edit_setlist boolean not null default false, -- montar o repertório das escalas publicadas
  updated_at timestamptz not null default now(),
  foreign key (organization_id, member_id)
    references public.members (organization_id, id) on delete cascade
);
alter table public.member_permissions enable row level security;
revoke all on public.member_permissions from anon, authenticated;
grant select on public.member_permissions to authenticated;
grant all on public.member_permissions to service_role;

drop policy if exists member_permissions_ler on public.member_permissions;
create policy member_permissions_ler on public.member_permissions for select to authenticated
  using (private.can_manage(organization_id) or private.is_own_member(member_id));

create or replace function public.set_member_permissions(
  p_member_id uuid, p_songs boolean, p_setlist boolean
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_member public.members%rowtype;
begin
  -- A linha fica presa: a função da pessoa não muda no meio da gravação.
  select * into v_member from public.members where id = p_member_id for update;
  if v_member.id is null or not private.can_manage(v_member.organization_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_member.removed_at is not null then
    raise exception 'member_removed';
  end if;
  if v_member.user_id is null then
    raise exception 'member_without_account';
  end if;
  if v_member.role <> 'MUSICIAN' then
    raise exception 'not_musician';
  end if;

  if coalesce(p_songs, false) or coalesce(p_setlist, false) then
    insert into public.member_permissions as p
      (member_id, organization_id, can_edit_songs, can_edit_setlist)
    values (v_member.id, v_member.organization_id, coalesce(p_songs, false), coalesce(p_setlist, false))
    on conflict (member_id) do update
      set can_edit_songs = excluded.can_edit_songs,
          can_edit_setlist = excluded.can_edit_setlist,
          updated_at = now();
  else
    delete from public.member_permissions where member_id = v_member.id;
  end if;
end;
$$;
revoke execute on function public.set_member_permissions(uuid, boolean, boolean) from public, anon;
grant execute on function public.set_member_permissions(uuid, boolean, boolean) to authenticated;

-- Mudou de função, saiu, foi removido ou excluiu a conta: a permissão acaba.
create or replace function private.drop_member_permissions() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.member_permissions where member_id = new.id;
  return null;
end;
$$;
revoke execute on function private.drop_member_permissions() from public, anon, authenticated;

create or replace trigger members_permissoes after update on public.members
  for each row when (old.role is distinct from new.role or old.user_id is distinct from new.user_id
    or new.removed_at is not null)
  execute function private.drop_member_permissions();

-- ---------------------------------------------------------------- quem mexe nas músicas
create or replace function private.can_edit_songs(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_manage(p_org) or exists (
    select 1 from public.member_permissions p
    join public.members m on m.id = p.member_id
    where p.organization_id = p_org and p.can_edit_songs
      and m.user_id = (select auth.uid()) and m.role = 'MUSICIAN' and m.removed_at is null
  );
$$;

-- Repertório de um culto. Quem não é da liderança só mexe antes de o culto começar.
create or replace function private.can_edit_setlist(p_event uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.events e
    join public.organizations o on o.id = e.organization_id
    join public.members m on m.organization_id = e.organization_id
      and m.user_id = (select auth.uid()) and m.removed_at is null
    where e.id = p_event and (
      m.role in ('ADMIN', 'TEAM_LEADER')
      or (e.status <> 'COMPLETED' and (e.date + e.time) at time zone o.time_zone > now()
        and (e.leader_member_id = m.id
          or (e.status = 'PUBLISHED' and exists (
            select 1 from public.member_permissions p
            where p.member_id = m.id and p.can_edit_setlist))))
    )
  );
$$;

-- Uma gravação de repertório por culto de cada vez. Prender a linha do culto exige permissão de
-- alterar o culto, que o ministro do dia não tem: por isso é uma função à parte.
create or replace function private.lock_setlist(p_event uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_edit_setlist(p_event) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform 1 from public.events where id = p_event for update;
end;
$$;

revoke execute on function private.can_edit_songs(uuid), private.can_edit_setlist(uuid),
  private.lock_setlist(uuid) from public, anon;
grant execute on function private.can_edit_songs(uuid), private.can_edit_setlist(uuid),
  private.lock_setlist(uuid) to authenticated;

-- ---------------------------------------------------------------- regras de acesso
-- O ministro do dia enxerga o culto dele mesmo em rascunho; equipe e músicas vêm junto, porque
-- as regras delas dependem de o culto aparecer. Publicar e alterar o culto continuam como antes.
drop policy if exists events_ler on public.events;
create policy events_ler on public.events for select to authenticated
  using (private.can_manage(organization_id) or (private.is_member(organization_id)
    and (status <> 'DRAFT' or private.is_own_member(leader_member_id))));

-- A igreja da linha é a do culto e a da música: as chaves estrangeiras garantem.
drop policy if exists setlist_songs_cadastrar on public.setlist_songs;
create policy setlist_songs_cadastrar on public.setlist_songs for insert to authenticated
  with check (private.can_edit_setlist(event_id));
drop policy if exists setlist_songs_alterar on public.setlist_songs;
create policy setlist_songs_alterar on public.setlist_songs for update to authenticated
  using (private.can_edit_setlist(event_id)) with check (private.can_edit_setlist(event_id));
drop policy if exists setlist_songs_remover on public.setlist_songs;
create policy setlist_songs_remover on public.setlist_songs for delete to authenticated
  using (private.can_edit_setlist(event_id));

-- Quem só tem a permissão não arquiva nem mexe em música arquivada. Excluir segue da liderança.
drop policy if exists songs_cadastrar on public.songs;
create policy songs_cadastrar on public.songs for insert to authenticated
  with check (private.can_manage(organization_id)
    or (private.can_edit_songs(organization_id) and archived_at is null));
drop policy if exists songs_alterar on public.songs;
create policy songs_alterar on public.songs for update to authenticated
  using (private.can_manage(organization_id)
    or (private.can_edit_songs(organization_id) and archived_at is null))
  with check (private.can_manage(organization_id)
    or (private.can_edit_songs(organization_id) and archived_at is null));

-- ---------------------------------------------------------------- ordem do culto
-- Ordem das músicas do culto: entrada, saída e posição gravadas juntas. Recusa quando a lista
-- já não é a que a pessoa estava vendo, para duas edições ao mesmo tempo não se misturarem.
-- Roda como quem chamou (security invoker): as regras de acesso continuam valendo.
create or replace function public.save_setlist(
  p_event_id uuid,
  p_expected uuid[],           -- ids na ordem que a pessoa via
  p_order uuid[],              -- ids na nova ordem
  p_new jsonb default '[]'     -- músicas que ainda não estão no banco
) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_org uuid;
  v_current uuid[];
begin
  select organization_id into v_org from public.events where id = p_event_id;
  if v_org is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- Confere a permissão e grava um culto de cada vez; quem espera enxerga a gravação anterior.
  perform private.lock_setlist(p_event_id);

  select coalesce(array_agg(id order by position, id), '{}') into v_current
    from public.setlist_songs where event_id = p_event_id;
  if p_expected is null or v_current <> p_expected then
    raise exception 'setlist_changed';
  end if;

  -- Cada id uma vez, e cada um já existe no culto ou vem em p_new.
  if p_order is null
    or (select count(*) <> count(distinct id) from unnest(p_order) as id)
    or exists (
      select 1 from unnest(p_order) as o(id)
      where o.id is null or (o.id <> all (v_current) and not exists (
        select 1 from jsonb_to_recordset(p_new) as n(id uuid) where n.id = o.id))
    )
  then
    raise exception 'invalid_setlist';
  end if;

  delete from public.setlist_songs where event_id = p_event_id and id <> all (p_order);

  insert into public.setlist_songs
    (id, organization_id, event_id, song_id, assigned_key, lead_singer_member_id, position, custom_notes)
  select n.id, v_org, p_event_id, n.song_id, n.assigned_key, n.lead_singer_member_id,
         array_position(p_order, n.id), n.custom_notes
    from jsonb_to_recordset(p_new)
      as n(id uuid, song_id uuid, assigned_key text, lead_singer_member_id uuid, custom_notes text)
   where n.id = any (p_order) and n.id <> all (v_current);

  update public.setlist_songs set position = array_position(p_order, id)
   where event_id = p_event_id and position is distinct from array_position(p_order, id);
end;
$$;

revoke execute on function public.save_setlist(uuid, uuid[], uuid[], jsonb) from public, anon;
grant execute on function public.save_setlist(uuid, uuid[], uuid[], jsonb) to authenticated;

notify pgrst, 'reload schema';
