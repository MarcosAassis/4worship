-- 4worship: tipo do ministério (música, teatro, mídia, dança ou outros). Roda depois do 001100.
-- Quem já existe vira "music". Não apaga registros e pode ser rodado de novo.
-- Se rodar o 001000 ou o 001100 outra vez, rode este em seguida.

alter table public.organizations add column if not exists type text not null default 'music';
alter table public.organizations drop constraint if exists organizations_type_check;
alter table public.organizations add constraint organizations_type_check
  check (type in ('music', 'theater', 'media', 'dance', 'other'));

-- Só a dança usa: apresentação leva músicas, culto não precisa.
alter table public.events add column if not exists purpose text not null default 'service';
alter table public.events drop constraint if exists events_purpose_check;
alter table public.events add constraint events_purpose_check check (purpose in ('service', 'presentation'));
grant insert (purpose), update (purpose) on public.events to authenticated;

-- Funções de todos os tipos juntas: mudar o tipo nunca invalida o que já está gravado.
alter table public.members drop constraint if exists members_instruments_check;
alter table public.members add constraint members_instruments_check check (
  instruments <@ array[
    'Vocal Líder', 'Backing Vocal', 'Violão', 'Guitarra', 'Teclado / Piano', 'Baixo', 'Bateria',
    'Percussão', 'Saxofone', 'Violino', 'Flauta', 'Trompete', 'Mesa de Som (Áudio)', 'Transmissão / Live',
    'Projeção / Mídia', 'Iluminação', 'Fotografia', 'Vídeo', 'Ministro', 'Líder', 'Pastor',
    'Coordenador Musical', 'Diretor', 'Ator/Atriz', 'Roteiro', 'Figurino', 'Cenário', 'Sonoplastia',
    'Redes Sociais', 'Coreógrafo', 'Dançarino(a)', 'Coordenador', 'Apoio', 'Recepção'
  ]::text[]
);

-- ---------------------------------------------------------------- criar e mudar o tipo
-- A coluna type não tem permissão de gravação: só por estas funções.

create or replace function public.create_ministry(
  p_name text,
  p_type text,
  p_church_name text default null,
  p_city text default '',
  p_member_name text default null,
  p_phone text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
begin
  -- Mesmas regras de sempre (login, limite de ministérios, código, administrador).
  v_org := public.create_organization(p_name, p_church_name, p_city, p_member_name, p_phone);
  update public.organizations set type = p_type where id = v_org;
  return v_org;
end;
$$;

-- Só o administrador. Nada é apagado: o que o novo tipo não mostra continua gravado.
create or replace function public.set_ministry_type(p_organization_id uuid, p_type text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(private.is_admin(p_organization_id), false) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.organizations set type = p_type where id = p_organization_id;
end;
$$;

-- O app pergunta por esta função para saber se pode oferecer os tipos.
create or replace function public.has_ministry_types() returns boolean
language sql immutable set search_path = '' as $$ select true $$;

revoke execute on function public.create_ministry(text, text, text, text, text, text),
  public.set_ministry_type(uuid, text), public.has_ministry_types() from public, anon;
grant execute on function public.create_ministry(text, text, text, text, text, text),
  public.set_ministry_type(uuid, text), public.has_ministry_types() to authenticated;

-- ---------------------------------------------------------------- página do link
-- Igual à do 001000, mais o tipo; as músicas só saem quando a escala usa.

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
      'leader_name', e.leader_name, 'time_zone', o.time_zone, 'purpose', e.purpose),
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
