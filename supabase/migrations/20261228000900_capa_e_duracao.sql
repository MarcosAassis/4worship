-- 4worship: capa do álbum e duração das músicas. Pode rodar mais de uma vez.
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

-- A API passa a enxergar as colunas sem esperar.
notify pgrst, 'reload schema';
