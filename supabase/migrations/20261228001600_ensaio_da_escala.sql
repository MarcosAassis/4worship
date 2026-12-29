-- 4worship: ensaio da escala (dia, horário e local, todos opcionais). Roda depois do 001500.
-- Não apaga registros e pode ser rodado de novo.
-- Se rodar o 001000 ou o 001200 outra vez, rode este em seguida (eles refazem a página do link).
-- Mudar o ensaio não mexe nas confirmações.

alter table public.events add column if not exists rehearsal_date date;
alter table public.events add column if not exists rehearsal_time time;
alter table public.events add column if not exists rehearsal_location text;
-- Sem dia não existe ensaio: horário e local sozinhos são recusados.
alter table public.events drop constraint if exists events_rehearsal_check;
alter table public.events add constraint events_rehearsal_check check (
  (rehearsal_date is not null or (rehearsal_time is null and rehearsal_location is null))
  and char_length(rehearsal_location) <= 120
);
grant insert (rehearsal_date, rehearsal_time, rehearsal_location),
  update (rehearsal_date, rehearsal_time, rehearsal_location) on public.events to authenticated;

-- O app pergunta por esta função para saber se pode mostrar os campos.
create or replace function public.has_rehearsal() returns boolean
language sql immutable set search_path = '' as $$ select true $$;

revoke execute on function public.has_rehearsal() from public, anon;
grant execute on function public.has_rehearsal() to authenticated;

-- ---------------------------------------------------------------- página do link
-- Igual à do 001200, mais o ensaio.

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
  where em.id = v_line;
  return v_result;
end;
$$;
