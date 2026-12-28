-- 4worship, Fase 1: quem pode ler e gravar.
-- Regra geral: cada igreja vê só os próprios dados; músico lê; líder e administrador gravam.

-- ---------------------------------------------------------------- funções de apoio
-- Ficam no esquema "private", que a API não expõe. São security definer para
-- consultar members sem cair de novo nas regras da própria tabela.

create function private.is_member(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members m
    where m.organization_id = p_org and m.user_id = (select auth.uid())
  );
$$;

create function private.is_admin(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members m
    where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.role = 'ADMIN'
  );
$$;

create function private.can_manage(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members m
    where m.organization_id = p_org and m.user_id = (select auth.uid())
      and m.role in ('ADMIN', 'TEAM_LEADER')
  );
$$;

create function private.is_own_member(p_member uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members m
    where m.id = p_member and m.user_id = (select auth.uid())
  );
$$;

create function private.new_invite_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea := uuid_send(gen_random_uuid());
  result text := '';
  i int;
begin
  -- Os bytes 6 e 8 do UUID não são aleatórios, por isso ficam de fora.
  foreach i in array array[0, 1, 2, 3, 4, 5, 10, 11] loop
    result := result || substr(alphabet, get_byte(bytes, i) % length(alphabet) + 1, 1);
  end loop;
  return result;
end;
$$;

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger songs_updated_at before update on public.songs
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------- permissões de tabela
-- Primeiro tira tudo; depois libera só o necessário. Visitante sem login não acessa nada.
-- Os privilégios por coluna impedem trocar papel, conta ou igreja de um registro.

revoke all on all tables in schema public from anon, authenticated;
revoke all on schema private from public, anon;
revoke all on all tables in schema private from public, anon, authenticated;

grant select on
  public.organizations, public.organization_invites, public.members, public.songs, public.events,
  public.event_members, public.setlist_songs, public.unavailability, public.weekly_availability
  to authenticated;

grant update (name, church_name, city, logo_url) on public.organizations to authenticated;

grant insert (id, organization_id, name, email, phone, avatar_url, instruments)
  on public.members to authenticated;
grant update (name, email, phone, avatar_url, instruments) on public.members to authenticated;
grant delete on public.members to authenticated;

grant insert (id, organization_id, title, artist, default_key, bpm, time_signature, cifra_club_url,
  youtube_url, spotify_url, tags, technical_notes, archived_at) on public.songs to authenticated;
grant update (title, artist, default_key, bpm, time_signature, cifra_club_url, youtube_url,
  spotify_url, tags, technical_notes, archived_at) on public.songs to authenticated;
grant delete on public.songs to authenticated;

grant insert (id, organization_id, title, description, date, time, end_time, location,
  leader_member_id, leader_name, status, general_notes) on public.events to authenticated;
grant update (title, description, date, time, end_time, location, leader_member_id, leader_name,
  status, general_notes) on public.events to authenticated;
grant delete on public.events to authenticated;

grant insert (id, organization_id, event_id, member_id, instrument, status, decline_reason,
  notified_at, responded_at) on public.event_members to authenticated;
grant update (member_id, instrument, status, decline_reason, notified_at, responded_at)
  on public.event_members to authenticated;
grant delete on public.event_members to authenticated;

grant insert (id, organization_id, event_id, song_id, assigned_key, lead_singer_member_id,
  position, custom_notes) on public.setlist_songs to authenticated;
grant update (song_id, assigned_key, lead_singer_member_id, position, custom_notes)
  on public.setlist_songs to authenticated;
grant delete on public.setlist_songs to authenticated;

grant insert (id, organization_id, member_id, date, reason) on public.unavailability to authenticated;
grant update (date, reason) on public.unavailability to authenticated;
grant delete on public.unavailability to authenticated;

grant insert (organization_id, member_id, day, available, notes)
  on public.weekly_availability to authenticated;
grant update (available, notes) on public.weekly_availability to authenticated;
grant delete on public.weekly_availability to authenticated;

grant all on
  public.organizations, public.organization_invites, public.members, public.songs, public.events,
  public.event_members, public.setlist_songs, public.unavailability, public.weekly_availability
  to service_role;

-- ---------------------------------------------------------------- regras por linha (RLS)

create policy organizations_ler on public.organizations for select to authenticated
  using (private.is_member(id));
create policy organizations_alterar on public.organizations for update to authenticated
  using (private.can_manage(id)) with check (private.can_manage(id));

-- O código só é lido por quem lidera. Não há gravação direta: use regenerate_invite_code.
create policy invites_ler on public.organization_invites for select to authenticated
  using (private.can_manage(organization_id));

create policy members_ler on public.members for select to authenticated
  using (private.is_member(organization_id));
-- Líder cadastra pessoas sem conta. Contas entram por join_organization.
create policy members_cadastrar on public.members for insert to authenticated
  with check (private.can_manage(organization_id) and user_id is null and role = 'MUSICIAN');
-- Cada um edita o próprio perfil; líder edita músicos; administrador edita todos.
create policy members_alterar on public.members for update to authenticated
  using (
    user_id = (select auth.uid())
    or private.is_admin(organization_id)
    or (role = 'MUSICIAN' and private.can_manage(organization_id))
  )
  with check (
    user_id = (select auth.uid())
    or private.is_admin(organization_id)
    or (role = 'MUSICIAN' and private.can_manage(organization_id))
  );
-- Sair por conta própria é por leave_organization.
create policy members_remover on public.members for delete to authenticated
  using (
    user_id is distinct from (select auth.uid())
    and (private.is_admin(organization_id) or (role = 'MUSICIAN' and private.can_manage(organization_id)))
  );

do $$
declare
  t text;
begin
  foreach t in array array['songs', 'events', 'event_members', 'setlist_songs'] loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (private.is_member(organization_id))',
      t || '_ler', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (private.can_manage(organization_id))',
      t || '_cadastrar', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (private.can_manage(organization_id)) with check (private.can_manage(organization_id))',
      t || '_alterar', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (private.can_manage(organization_id))',
      t || '_remover', t);
  end loop;

  -- Disponibilidade: o próprio músico, ou quem lidera a igreja.
  foreach t in array array['unavailability', 'weekly_availability'] loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (private.is_member(organization_id))',
      t || '_ler', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (private.is_own_member(member_id) or private.can_manage(organization_id))',
      t || '_cadastrar', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (private.is_own_member(member_id) or private.can_manage(organization_id)) with check (private.is_own_member(member_id) or private.can_manage(organization_id))',
      t || '_alterar', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (private.is_own_member(member_id) or private.can_manage(organization_id))',
      t || '_remover', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------- funções chamadas pelo app

create function public.create_organization(
  p_name text,
  p_church_name text default null,
  p_city text default '',
  p_member_name text default null,
  p_phone text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_user auth.users%rowtype;
  v_org uuid;
begin
  select * into v_user from auth.users where id = v_uid;
  if v_user.id is null or v_user.email is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));
  if (select count(*) from public.members where user_id = v_uid and role = 'ADMIN') >= 5 then
    raise exception 'organization_limit';
  end if;

  insert into public.organizations (name, church_name, city)
  values (btrim(p_name), nullif(btrim(p_church_name), ''), coalesce(btrim(p_city), ''))
  returning id into v_org;

  insert into public.organization_invites (organization_id, code)
  values (v_org, private.new_invite_code());

  insert into public.members (organization_id, user_id, name, email, phone, role)
  values (
    v_org, v_uid,
    coalesce(
      nullif(btrim(p_member_name), ''),
      nullif(btrim(v_user.raw_user_meta_data ->> 'name'), ''),
      split_part(v_user.email, '@', 1)
    ),
    lower(v_user.email), nullif(btrim(p_phone), ''), 'ADMIN'
  );

  return v_org;
end;
$$;

-- Código errado devolve {"ok": false} em vez de erro, para a tentativa ficar registrada.
create function public.join_organization(
  p_code text,
  p_member_name text default null,
  p_phone text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_user auth.users%rowtype;
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^a-zA-Z0-9]', '', 'g'));
  v_org uuid;
  v_member public.members%rowtype;
begin
  select * into v_user from auth.users where id = v_uid;
  if v_user.id is null or v_user.email is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));
  delete from private.invite_attempts
    where user_id = v_uid and attempted_at < now() - interval '1 hour';
  if (select count(*) from private.invite_attempts where user_id = v_uid) >= 10 then
    return jsonb_build_object('ok', false, 'error', 'too_many_attempts');
  end if;

  select organization_id into v_org from public.organization_invites where code = v_code;
  if v_org is null then
    insert into private.invite_attempts (user_id) values (v_uid);
    return jsonb_build_object('ok', false, 'error', 'invalid_code');
  end if;

  -- Já é da equipe: mantém o papel que tem.
  select * into v_member from public.members where organization_id = v_org and user_id = v_uid;

  if v_member.id is null then
    -- Cadastro feito antes pelo líder, com o mesmo e-mail já confirmado.
    if v_user.email_confirmed_at is not null then
      update public.members set user_id = v_uid
        where organization_id = v_org and user_id is null and lower(email) = lower(v_user.email)
        returning * into v_member;
    end if;
  end if;

  if v_member.id is null then
    insert into public.members (organization_id, user_id, name, email, phone, role)
    values (
      v_org, v_uid,
      coalesce(
        nullif(btrim(p_member_name), ''),
        nullif(btrim(v_user.raw_user_meta_data ->> 'name'), ''),
        split_part(v_user.email, '@', 1)
      ),
      -- Se o e-mail já está em outro cadastro da igreja, entra sem e-mail.
      case when exists (
        select 1 from public.members
        where organization_id = v_org and lower(email) = lower(v_user.email)
      ) then null else lower(v_user.email) end,
      nullif(btrim(p_phone), ''), 'MUSICIAN'
    )
    returning * into v_member;
  end if;

  return jsonb_build_object(
    'ok', true, 'organization_id', v_org, 'member_id', v_member.id, 'role', v_member.role);
end;
$$;

create function public.regenerate_invite_code(p_organization_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_code text := private.new_invite_code();
begin
  if not private.can_manage(p_organization_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.organization_invites set code = v_code, updated_at = now()
    where organization_id = p_organization_id;
  return v_code;
end;
$$;

create function public.set_member_role(p_member_id uuid, p_role public.member_role) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
  v_target public.members%rowtype;
begin
  select organization_id into v_org from public.members where id = p_member_id;
  if v_org is null or not private.is_admin(v_org) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  -- Trava a igreja para duas trocas simultâneas não deixarem a equipe sem administrador.
  perform 1 from public.organizations where id = v_org for update;
  if not private.is_admin(v_org) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select * into v_target from public.members where id = p_member_id;
  if v_target.user_id is null and p_role <> 'MUSICIAN' then
    raise exception 'member_without_account';
  end if;
  if v_target.role = 'ADMIN' and p_role <> 'ADMIN' and
     (select count(*) from public.members where organization_id = v_org and role = 'ADMIN') = 1 then
    raise exception 'last_admin';
  end if;

  update public.members set role = p_role where id = p_member_id;
end;
$$;

create function public.leave_organization(p_organization_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_member public.members%rowtype;
begin
  perform 1 from public.organizations where id = p_organization_id for update;
  select * into v_member from public.members
    where organization_id = p_organization_id and user_id = auth.uid();
  if v_member.id is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_member.role = 'ADMIN' and
     (select count(*) from public.members
      where organization_id = p_organization_id and role = 'ADMIN') = 1 then
    raise exception 'last_admin';
  end if;
  delete from public.members where id = v_member.id;
end;
$$;

-- Apaga a igreja e tudo dela. Exige o nome exato, para não acontecer por engano.
create function public.delete_organization(p_organization_id uuid, p_confirm_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin(p_organization_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.organizations where id = p_organization_id and name = p_confirm_name
  ) then
    raise exception 'name_mismatch';
  end if;
  -- O setlist sai antes: a chave para songs não tem cascata.
  delete from public.setlist_songs where organization_id = p_organization_id;
  delete from public.organizations where id = p_organization_id;
end;
$$;

-- Confirmação de presença: só a própria linha da escala, e só estes campos.
create function public.respond_to_event(
  p_event_member_id uuid,
  p_status public.attendance_status,
  p_reason text default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_status is null or p_status = 'PENDING' then
    raise exception 'invalid_status';
  end if;
  update public.event_members em
    set status = p_status,
        decline_reason = case when p_status = 'DECLINED' then left(nullif(btrim(p_reason), ''), 500) end,
        responded_at = now()
    where em.id = p_event_member_id and private.is_own_member(em.member_id);
  if not found then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------------- quem pode executar

revoke execute on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function
  private.is_member(uuid), private.is_admin(uuid), private.can_manage(uuid), private.is_own_member(uuid)
  to authenticated;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.create_organization(text, text, text, text, text)',
    'public.join_organization(text, text, text)',
    'public.regenerate_invite_code(uuid)',
    'public.set_member_role(uuid, public.member_role)',
    'public.leave_organization(uuid)',
    'public.delete_organization(uuid, text)',
    'public.respond_to_event(uuid, public.attendance_status, text)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
