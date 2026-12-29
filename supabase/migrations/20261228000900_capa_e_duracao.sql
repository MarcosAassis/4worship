-- 4worship: capa e duração das músicas e gravação da ordem do culto. Pode rodar mais de uma vez.
-- A capa é só o endereço da imagem no CDN do Spotify; o app não guarda o arquivo.

alter table public.songs add column if not exists cover_url text;
alter table public.songs add column if not exists duration_seconds integer;

alter table public.songs drop constraint if exists songs_cover_url_check;
alter table public.songs add constraint songs_cover_url_check
  check (cover_url ~ '^https://i\.scdn\.co/image/[A-Za-z0-9]{1,100}$');

alter table public.songs drop constraint if exists songs_duration_seconds_check;
alter table public.songs add constraint songs_duration_seconds_check
  check (duration_seconds between 1 and 7200);

-- As permissões de escrita em songs são por coluna; a leitura já vale para a tabela.
grant insert (cover_url, duration_seconds), update (cover_url, duration_seconds)
  on public.songs to authenticated;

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
  if v_org is null or not private.can_manage(v_org) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- Uma gravação por culto de cada vez; quem espera enxerga o resultado da anterior.
  perform 1 from public.events where id = p_event_id for update;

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

-- A API passa a enxergar as colunas e a função sem esperar.
notify pgrst, 'reload schema';
