-- 4worship: mudança de função na escala. Roda depois do arquivo 20261228000900.
-- Não apaga registros e pode ser rodado de novo. Se rodar o 000300 outra vez, rode este em seguida.

-- Preenchidas só pelo banco: a API não dá permissão de gravar nelas.
-- previous_instrument: função anterior, enquanto a pessoa não responde de novo.
-- linked_at: há link de confirmação gerado para esta linha.
alter table public.event_members add column if not exists previous_instrument text;
alter table public.event_members add column if not exists linked_at timestamptz;

-- ---------------------------------------------------------------- trocar a função
-- Quem já respondeu volta para pendente, se o culto ainda não começou.

create or replace function private.on_instrument_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.member_id <> old.member_id then
    new.previous_instrument := null;
  elsif new.instrument <> old.instrument then
    if private.event_starts_at(new.event_id) <= now() then
      new.previous_instrument := null;
    elsif old.status <> 'PENDING' then
      new.status := 'PENDING';
      new.responded_at := null;
      new.decline_reason := null;
      new.previous_instrument := old.instrument;
      -- O gatilho dos motivos não dispara quando a gravação só citou a função.
      update public.roster_private set decline_reason = null
        where event_member_id = new.id and decline_reason is not null;
    elsif new.instrument = old.previous_instrument then
      new.previous_instrument := null;
    end if;
  elsif new.status <> old.status or new.responded_at is distinct from old.responded_at then
    new.previous_instrument := null;
  end if;
  return new;
end;
$$;
create or replace trigger event_members_funcao
  before update of instrument, status, responded_at, member_id on public.event_members
  for each row execute function private.on_instrument_change();

-- O link continua valendo para a mesma pessoa na nova função.
create or replace function private.keep_rsvp_links() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update private.rsvp_tokens set instrument = new.instrument
    where event_member_id = new.id and member_id = new.member_id;
  return null;
end;
$$;
create or replace trigger event_members_funcao_link after update of instrument on public.event_members
  for each row when (new.instrument <> old.instrument) execute function private.keep_rsvp_links();

-- ---------------------------------------------------------------- saber que há link

create or replace function private.mark_linked() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.event_members set linked_at = now() where id = new.event_member_id;
  else
    update public.event_members set linked_at = null where id = old.event_member_id
      and not exists (select 1 from private.rsvp_tokens where event_member_id = old.event_member_id);
  end if;
  return null;
end;
$$;
create or replace trigger rsvp_tokens_marca after insert or delete on private.rsvp_tokens
  for each row execute function private.mark_linked();

update public.event_members em set linked_at = now()
  where em.linked_at is null
    and exists (select 1 from private.rsvp_tokens t where t.event_member_id = em.id);

revoke execute on function private.on_instrument_change(), private.keep_rsvp_links(), private.mark_linked()
  from public, anon, authenticated;

-- ---------------------------------------------------------------- página do link: avisa a mudança

create or replace function public.view_rsvp(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_line uuid := private.rsvp_line(p_token);
  v_result jsonb;
begin
  if v_line is null then
    return jsonb_build_object('ok', false, 'error', 'invalid_link');
  end if;
  select jsonb_build_object(
    'ok', true,
    'organization_name', o.name,
    'church_name', o.church_name,
    'member_name', m.name,
    'instrument', em.instrument,
    'status', em.status,
    'previous_instrument', em.previous_instrument,
    'event', jsonb_build_object(
      'title', e.title, 'date', e.date, 'time', to_char(e.time, 'HH24:MI'),
      'end_time', to_char(e.end_time, 'HH24:MI'), 'location', e.location,
      'leader_name', e.leader_name, 'time_zone', o.time_zone),
    'setlist', coalesce((
      select jsonb_agg(jsonb_build_object(
          'title', s.title, 'artist', s.artist, 'key', ss.assigned_key,
          'cifra_club_url', s.cifra_club_url, 'youtube_url', s.youtube_url)
        order by ss.position, ss.id)
      from public.setlist_songs ss join public.songs s on s.id = ss.song_id
      where ss.event_id = e.id), '[]'::jsonb))
  into v_result
  from public.event_members em
  join public.events e on e.id = em.event_id
  join public.members m on m.id = em.member_id
  join public.organizations o on o.id = em.organization_id
  where em.id = v_line;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------- aviso no celular

create or replace function public.push_targets(
  p_secret text,
  p_kind text,
  p_id uuid default null,
  p_token text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
  v_event uuid;
  v_line public.event_members%rowtype;
  v_sub public.substitutions%rowtype;
  v_members uuid[] := '{}';
  v_to_managers boolean := false;
  v_title text;
  v_body text;
begin
  perform private.check_push_secret(p_secret);

  if p_kind = 'event_published' then
    select organization_id, id into v_org, v_event from public.events where id = p_id and status = 'PUBLISHED';
    if v_org is null or not private.can_manage(v_org) then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
    v_members := array(select member_id from public.event_members where event_id = v_event);
    v_title := 'Nova escala';

  elsif p_kind in ('rsvp_declined', 'rsvp_link_declined') then
    select * into v_line from public.event_members
      where id = case when p_kind = 'rsvp_declined' then p_id else private.rsvp_line(p_token) end
        and status = 'DECLINED';
    if v_line.id is null or (p_kind = 'rsvp_declined' and not private.is_own_member(v_line.member_id)) then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
    v_org := v_line.organization_id;
    v_event := v_line.event_id;
    v_to_managers := true;
    -- O motivo nunca vai na notificação.
    select m.name || ' não poderá ir (' || v_line.instrument || ')' into v_title
      from public.members m where m.id = v_line.member_id;

  elsif p_kind = 'function_changed' then
    -- Só a liderança, e só enquanto a pessoa ainda não respondeu à mudança.
    select em.* into v_line from public.event_members em
      join public.events e on e.id = em.event_id
      where em.id = p_id and em.previous_instrument is not null
        and e.status = 'PUBLISHED' and private.event_starts_at(e.id) > now();
    if v_line.id is null or not private.can_manage(v_line.organization_id) then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
    v_org := v_line.organization_id;
    v_event := v_line.event_id;
    v_members := array[v_line.member_id];
    v_title := 'Sua função mudou para ' || v_line.instrument || ': confirme de novo';

  elsif p_kind in ('substitution_requested', 'substitution_accepted', 'substitution_decided') then
    select * into v_sub from public.substitutions where id = p_id;
    v_org := v_sub.organization_id;
    v_event := v_sub.event_id;
    if p_kind = 'substitution_requested' and v_sub.status = 'PENDING'
       and private.is_own_member(v_sub.requester_member_id) then
      v_members := array[v_sub.substitute_member_id];
      v_title := 'Pedido de substituição';
    elsif p_kind = 'substitution_accepted' and v_sub.status = 'ACCEPTED'
       and private.is_own_member(v_sub.substitute_member_id) then
      v_to_managers := true;
      v_title := 'Substituição aguardando aprovação';
    elsif p_kind = 'substitution_decided' and v_sub.status in ('APPROVED', 'REJECTED')
       and private.can_manage(v_org) then
      v_members := array[v_sub.requester_member_id, v_sub.substitute_member_id];
      v_title := case when v_sub.status = 'APPROVED' then 'Substituição aprovada' else 'Substituição recusada' end;
    else
      raise exception 'not_allowed' using errcode = '42501';
    end if;
  else
    raise exception 'invalid_kind';
  end if;

  select e.title || ' · ' || to_char(e.date, 'DD/MM') || ' às ' || to_char(e.time, 'HH24:MI')
    into v_body from public.events e where e.id = v_event;

  return jsonb_build_object(
    'title', left(v_title, 120),
    'body', left(v_body, 250),
    'event_id', v_event,
    'targets', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from public.push_subscriptions s
      where s.user_id in (
        select m.user_id from public.members m
        where m.organization_id = v_org and m.user_id is not null
          and (m.id = any (v_members) or (v_to_managers and m.role in ('ADMIN', 'TEAM_LEADER')))
      )), '[]'::jsonb));
end;
$$;
