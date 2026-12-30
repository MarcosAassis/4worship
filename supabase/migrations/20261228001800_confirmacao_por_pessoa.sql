-- 4worship: quem está em duas funções na escala confirma uma vez só. Roda depois do arquivo 20261228001700.
-- Não apaga registros e pode ser rodado de novo. Se rodar de novo o 000300, 000500, 001000, 001200
-- ou 001600, rode este em seguida.

-- A linha e as outras funções da mesma pessoa na mesma escala, travadas sempre na mesma ordem.
create or replace function private.person_lines(p_line uuid) returns setof uuid
language sql security definer set search_path = '' as $$
  select em.id from public.event_members em
    join public.event_members mine on mine.event_id = em.event_id and mine.member_id = em.member_id
  where mine.id = p_line
  order by em.id
  for update of em;
$$;

create or replace function public.respond_to_event(
  p_event_member_id uuid,
  p_status public.attendance_status,
  p_reason text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_line public.event_members%rowtype;
  v_lines uuid[];
begin
  if p_status is null or p_status = 'PENDING' then
    raise exception 'invalid_status';
  end if;
  select * into v_line from public.event_members where id = p_event_member_id;
  if v_line.id is null or not private.is_own_member(v_line.member_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if private.event_starts_at(v_line.event_id) <= now() and not private.can_manage(v_line.organization_id) then
    raise exception 'event_started';
  end if;
  v_lines := array(select private.person_lines(v_line.id));
  update public.event_members
    set status = p_status,
        decline_reason = case when p_status = 'DECLINED' then left(nullif(btrim(p_reason), ''), 500) end,
        responded_at = now()
    where id = any (v_lines);
end;
$$;

create or replace function public.respond_rsvp(
  p_token text,
  p_status public.attendance_status,
  p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_line uuid := private.rsvp_line(p_token);
  v_lines uuid[];
begin
  if v_line is null then
    return jsonb_build_object('ok', false, 'error', 'invalid_link');
  end if;
  if p_status is null or p_status = 'PENDING' then
    raise exception 'invalid_status';
  end if;
  v_lines := array(select private.person_lines(v_line));
  update public.event_members
    set status = p_status,
        decline_reason = case when p_status = 'DECLINED' then left(nullif(btrim(p_reason), ''), 500) end,
        responded_at = clock_timestamp()
    where id = any (v_lines);
  return jsonb_build_object('ok', true, 'status', p_status);
end;
$$;

-- ---------------------------------------------------------------- página do link
-- Igual à do 001600, com todas as funções da pessoa. A situação segue a mesma regra do app.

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
    'instrument', p.instruments,
    'status', p.status,
    'previous_instrument', p.previous,
    'ministry_type', o.type,
    'event', jsonb_build_object(
      'title', e.title, 'date', e.date, 'time', to_char(e.time, 'HH24:MI'),
      'end_time', to_char(e.end_time, 'HH24:MI'), 'location', e.location,
      'leader_name', e.leader_name, 'time_zone', o.time_zone, 'purpose', e.purpose,
      'rehearsal_date', e.rehearsal_date, 'rehearsal_time', to_char(e.rehearsal_time, 'HH24:MI'),
      'rehearsal_location', e.rehearsal_location),
    'setlist', coalesce((
      select jsonb_agg(jsonb_build_object(
          'title', s.title, 'artist', s.artist, 'key', ss.assigned_key,
          'cifra_club_url', s.cifra_club_url, 'youtube_url', s.youtube_url)
        order by ss.position, ss.id)
      from public.setlist_songs ss join public.songs s on s.id = ss.song_id
      where ss.event_id = e.id
        and (o.type = 'music' or (o.type = 'dance' and e.purpose = 'presentation'))), '[]'::jsonb))
  into v_result
  from public.event_members em
  join public.events e on e.id = em.event_id
  join public.members m on m.id = em.member_id
  join public.organizations o on o.id = em.organization_id
  cross join lateral (
    select
      string_agg(l.instrument, ', ' order by l.instrument) as instruments,
      case when bool_or(l.status = 'PENDING' and l.previous_instrument is not null) then 'PENDING'
           when bool_or(l.status = 'DECLINED') then 'DECLINED'
           when bool_or(l.status = 'PENDING') then 'PENDING'
           else 'CONFIRMED' end as status,
      case when bool_or(l.previous_instrument is not null)
           then string_agg(coalesce(l.previous_instrument, l.instrument), ', ' order by l.instrument) end as previous
    from public.event_members l
    where l.event_id = em.event_id and l.member_id = em.member_id
  ) p
  where em.id = v_line;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------- o link é da pessoa
-- Se a função do link sai e a pessoa continua na escala com outra, o link passa para ela.

create or replace function private.move_rsvp_links() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update private.rsvp_tokens t set event_member_id = other.id, instrument = other.instrument
    from (select id, instrument from public.event_members
          where event_id = old.event_id and member_id = old.member_id and id <> old.id
          order by id limit 1) other
    where t.event_member_id = old.id and t.member_id = old.member_id;
  return old;
end;
$$;
create or replace trigger event_members_link_da_pessoa before delete on public.event_members
  for each row execute function private.move_rsvp_links();

revoke execute on function private.person_lines(uuid), private.move_rsvp_links()
  from public, anon, authenticated;
