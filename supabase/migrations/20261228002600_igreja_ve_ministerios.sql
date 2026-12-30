-- ADMIN e MEMBER da igreja veem os ministérios ligados a ela, só para leitura: escalas publicadas,
-- ensaios, repertório, equipe, datas de indisponibilidade e faltas. Sem contatos e sem o texto
-- dos motivos. VIEWER não vê.
-- Precisa da 002200. Não apaga dados e pode ser rodado de novo.
-- Nenhuma regra de acesso existente muda: as funções abaixo devolvem só os campos listados, e não
-- há o que alterar por elas.

-- Quem chama é ADMIN ou MEMBER da igreja em que o ministério está agora.
create or replace function private.oversees(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organizations o join public.church_admins a on a.church_id = o.church_id
    where o.id = p_org and a.user_id = (select auth.uid()) and a.role in ('ADMIN', 'MEMBER'));
$$;
revoke execute on function private.oversees(uuid) from public, anon;
grant execute on function private.oversees(uuid) to authenticated;

-- Escalas publicadas e concluídas (rascunho nunca), com escalados e músicas. As 200 de data mais recente.
create or replace function public.church_view_events(p_organization_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.oversees(p_organization_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', e.id, 'title', e.title, 'description', e.description, 'date', e.date, 'time', e.time,
        'end_time', e.end_time, 'location', e.location, 'leader_member_id', e.leader_member_id,
        'leader_name', e.leader_name, 'status', e.status, 'general_notes', e.general_notes,
        'purpose', e.purpose, 'rehearsal_date', e.rehearsal_date, 'rehearsal_time', e.rehearsal_time,
        'rehearsal_location', e.rehearsal_location,
        'team', (
          select coalesce(jsonb_agg(jsonb_build_object(
              'member_id', m.id, 'name', m.name, 'instrument', l.instrument, 'status', l.status,
              'no_show', p.no_show_at is not null, 'no_show_at', p.no_show_at)
            order by l.instrument, m.name, l.id), '[]'::jsonb)
          from public.event_members l
          join public.members m on m.id = l.member_id
          left join public.roster_private p on p.event_member_id = l.id
          where l.event_id = e.id),
        'songs', (
          select coalesce(jsonb_agg(jsonb_build_object(
              'song_id', s.id, 'position', x.position, 'title', s.title, 'artist', s.artist,
              'key', x.assigned_key, 'lead_singer_name', m.name, 'notes', x.custom_notes, 'bpm', s.bpm,
              'time_signature', s.time_signature, 'cifra_club_url', s.cifra_club_url,
              'youtube_url', s.youtube_url, 'spotify_url', s.spotify_url, 'cover_url', s.cover_url,
              'duration_seconds', s.duration_seconds)
            order by x.position, x.id), '[]'::jsonb)
          from public.setlist_songs x
          join public.songs s on s.id = x.song_id
          left join public.members m on m.id = x.lead_singer_member_id
          where x.event_id = e.id))
      order by e.date, e.time, e.id), '[]'::jsonb)
    from (
      select * from public.events
      where organization_id = p_organization_id and status in ('PUBLISHED', 'COMPLETED')
      order by date desc, time desc, id limit 200) e);
end;
$$;

create or replace function public.church_view_songs(p_organization_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.oversees(p_organization_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id, 'title', s.title, 'artist', s.artist, 'default_key', s.default_key, 'bpm', s.bpm,
        'time_signature', s.time_signature, 'cifra_club_url', s.cifra_club_url,
        'youtube_url', s.youtube_url, 'spotify_url', s.spotify_url, 'tags', s.tags,
        'technical_notes', s.technical_notes, 'cover_url', s.cover_url,
        'duration_seconds', s.duration_seconds)
      order by s.title, s.id), '[]'::jsonb)
    from public.songs s where s.organization_id = p_organization_id and s.archived_at is null);
end;
$$;

-- blocked_dates: só as datas em que a pessoa não pode, nunca o que ela escreveu.
create or replace function public.church_view_team(p_organization_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.oversees(p_organization_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', m.id, 'name', m.name, 'instruments', m.instruments, 'role', m.role,
        'avatar_url', m.avatar_url, 'photo_path', f.path,
        'blocked_dates', (select coalesce(jsonb_agg(u.date order by u.date), '[]'::jsonb)
          from public.unavailability u where u.member_id = m.id))
      order by m.name, m.id), '[]'::jsonb)
    from public.members m left join public.member_photos f on f.member_id = m.id
    where m.organization_id = p_organization_id and m.removed_at is null);
end;
$$;

revoke execute on function public.church_view_events(uuid), public.church_view_songs(uuid),
  public.church_view_team(uuid) from public, anon;
grant execute on function public.church_view_events(uuid), public.church_view_songs(uuid),
  public.church_view_team(uuid) to authenticated;

-- Regra nova, só de leitura, para as fotos em uso no armazenamento privado.
drop policy if exists member_photos_objeto_igreja on storage.objects;
create policy member_photos_objeto_igreja on storage.objects for select to authenticated
  using (bucket_id = 'member-photos' and private.photo_in_use(name)
    and private.oversees(private.photo_part(name, 1)));
