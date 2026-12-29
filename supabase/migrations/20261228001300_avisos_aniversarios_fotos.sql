-- 4worship: avisos do grupo, aniversários (só dia e mês) e foto de perfil. Roda depois do 001200.
-- Não apaga registros ao ser rodado e pode ser rodado de novo.

-- ---------------------------------------------------------------- avisos

create table if not exists public.notices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  -- Preenchido pelo banco. Vazio quando o autor deixou a equipe.
  author_member_id uuid,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now(),
  foreign key (organization_id, author_member_id)
    references public.members (organization_id, id) on delete set null (author_member_id)
);
create index if not exists notices_por_data on public.notices (organization_id, created_at desc);
alter table public.notices enable row level security;
revoke all on public.notices from anon, authenticated;
grant select, delete on public.notices to authenticated;
grant insert (id, organization_id, body) on public.notices to authenticated;
grant all on public.notices to service_role;

-- Autor e hora vêm do login, nunca do aparelho. Cada grupo guarda os 100 mais recentes.
create or replace function private.sign_notice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.body := btrim(new.body);
  new.author_member_id := (
    select id from public.members where organization_id = new.organization_id and user_id = auth.uid());
  new.created_at := now();
  return new;
end;
$$;
create or replace trigger notices_autor before insert on public.notices
  for each row execute function private.sign_notice();

create or replace function private.trim_notices() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.notices where id in (
    select id from public.notices where organization_id = new.organization_id
    order by created_at desc, id desc offset 100);
  return null;
end;
$$;
create or replace trigger notices_limite after insert on public.notices
  for each row execute function private.trim_notices();

drop policy if exists notices_ler on public.notices;
create policy notices_ler on public.notices for select to authenticated
  using (private.is_member(organization_id));
drop policy if exists notices_publicar on public.notices;
create policy notices_publicar on public.notices for insert to authenticated
  with check (private.can_manage(organization_id));
drop policy if exists notices_apagar on public.notices;
create policy notices_apagar on public.notices for delete to authenticated
  using (private.can_manage(organization_id));

-- ---------------------------------------------------------------- aniversários
-- Só dia e mês. Cada um informa o seu; o administrador pode apagar.

create table if not exists public.member_birthdays (
  member_id uuid primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  month smallint not null check (month between 1 and 12),
  day smallint not null,
  check (day between 1 and case when month = 2 then 29 when month in (4, 6, 9, 11) then 30 else 31 end),
  foreign key (organization_id, member_id)
    references public.members (organization_id, id) on delete cascade
);
alter table public.member_birthdays enable row level security;
revoke all on public.member_birthdays from anon, authenticated;
grant select, delete on public.member_birthdays to authenticated;
grant insert (member_id, organization_id, month, day) on public.member_birthdays to authenticated;
grant update (month, day) on public.member_birthdays to authenticated;
grant all on public.member_birthdays to service_role;

drop policy if exists member_birthdays_ler on public.member_birthdays;
create policy member_birthdays_ler on public.member_birthdays for select to authenticated
  using (private.is_member(organization_id));
drop policy if exists member_birthdays_informar on public.member_birthdays;
create policy member_birthdays_informar on public.member_birthdays for insert to authenticated
  with check (private.is_own_member(member_id));
drop policy if exists member_birthdays_alterar on public.member_birthdays;
create policy member_birthdays_alterar on public.member_birthdays for update to authenticated
  using (private.is_own_member(member_id)) with check (private.is_own_member(member_id));
drop policy if exists member_birthdays_apagar on public.member_birthdays;
create policy member_birthdays_apagar on public.member_birthdays for delete to authenticated
  using (private.is_own_member(member_id) or private.is_admin(organization_id));

-- ---------------------------------------------------------------- foto de perfil
-- O arquivo fica no bucket privado "member-photos", em <igreja>/<cadastro>/<código>.jpg.
-- A tabela diz qual arquivo é a foto atual. Arquivo que ela não cita é sobra, para apagar.

create table if not exists public.member_photos (
  member_id uuid primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  path text not null unique,
  check (starts_with(path, organization_id::text || '/' || member_id::text || '/')
    and path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'),
  foreign key (organization_id, member_id)
    references public.members (organization_id, id) on delete cascade
);
alter table public.member_photos enable row level security;
revoke all on public.member_photos from anon, authenticated;
grant select, delete on public.member_photos to authenticated;
grant insert (member_id, organization_id, path) on public.member_photos to authenticated;
grant update (path) on public.member_photos to authenticated;
grant all on public.member_photos to service_role;

drop policy if exists member_photos_ler on public.member_photos;
create policy member_photos_ler on public.member_photos for select to authenticated
  using (private.is_member(organization_id));
drop policy if exists member_photos_enviar on public.member_photos;
create policy member_photos_enviar on public.member_photos for insert to authenticated
  with check (private.is_own_member(member_id));
drop policy if exists member_photos_trocar on public.member_photos;
create policy member_photos_trocar on public.member_photos for update to authenticated
  using (private.is_own_member(member_id)) with check (private.is_own_member(member_id));
drop policy if exists member_photos_apagar on public.member_photos;
create policy member_photos_apagar on public.member_photos for delete to authenticated
  using (private.is_own_member(member_id) or private.is_admin(organization_id));

-- O próprio servidor de arquivos confere o tamanho e o tipo declarado.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('member-photos', 'member-photos', false, 307200, array['image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- A igreja (p_part 1) ou o cadastro (p_part 2) de um nome de arquivo; vazio se o nome não segue o formato.
create or replace function private.photo_part(p_name text, p_part integer) returns uuid
language sql immutable set search_path = '' as $$
  select case when p_name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$'
    then split_part(p_name, '/', p_part)::uuid end;
$$;

create or replace function private.photo_in_use(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.member_photos where path = p_name);
$$;

-- Envio: só para o próprio cadastro, e no máximo 5 arquivos guardados por cadastro.
create or replace function private.can_upload_photo(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
      select 1 from public.members m
      where m.id = private.photo_part(p_name, 2) and m.organization_id = private.photo_part(p_name, 1)
        and m.user_id = (select auth.uid()))
    and (select count(*) from storage.objects o
      where o.bucket_id = 'member-photos'
        and starts_with(o.name, split_part(p_name, '/', 1) || '/' || split_part(p_name, '/', 2) || '/')) < 5;
$$;

-- Ver: a equipe vê as fotos em uso; uma sobra, só quem a enviou ou a liderança (para apagar).
-- Apagar: a própria pessoa e o administrador; sobras, quem enviou (mesmo já fora da equipe) ou a liderança.
drop policy if exists member_photos_objeto_ler on storage.objects;
create policy member_photos_objeto_ler on storage.objects for select to authenticated
  using (bucket_id = 'member-photos' and (
    (private.photo_in_use(name) and private.is_member(private.photo_part(name, 1)))
    or (not private.photo_in_use(name)
      and (owner_id = (select auth.uid())::text or private.can_manage(private.photo_part(name, 1))))));
drop policy if exists member_photos_objeto_enviar on storage.objects;
create policy member_photos_objeto_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'member-photos' and private.can_upload_photo(name));
drop policy if exists member_photos_objeto_apagar on storage.objects;
create policy member_photos_objeto_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'member-photos' and (
    private.is_own_member(private.photo_part(name, 2))
    or private.is_admin(private.photo_part(name, 1))
    or (not private.photo_in_use(name)
      and (owner_id = (select auth.uid())::text or private.can_manage(private.photo_part(name, 1))))));

-- Sobras que quem chama pode apagar. As recentes ficam de fora: podem ser um envio em andamento.
create or replace function public.photo_leftovers() returns setof text
language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
  where o.bucket_id = 'member-photos' and o.created_at < now() - interval '10 minutes'
    and not private.photo_in_use(o.name)
    and (o.owner_id = (select auth.uid())::text or private.can_manage(private.photo_part(o.name, 1)))
  limit 100;
$$;

-- ---------------------------------------------------------------- exclusão de conta
-- Vale para delete_my_account (000600) sem redefini-la.

-- Cadastro que fica no histórico como "Conta excluída": aniversário e foto saem.
create or replace function private.forget_member_extras() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.member_birthdays where member_id = new.id;
  delete from public.member_photos where member_id = new.id;
  delete from public.notices where author_member_id = new.id;
  return null;
end;
$$;
create or replace trigger members_extras_excluidos after update on public.members
  for each row when (old.removed_at is null and new.removed_at is not null)
  execute function private.forget_member_extras();

-- Cadastro sem histórico é apagado: os avisos da pessoa saem junto, só na exclusão da conta.
-- (Aniversário e foto saem em cascata.) Quem apenas sai da equipe deixa os avisos.
create or replace function private.forget_member_notices() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('app.account_deletion', true) = old.id::text then
    delete from public.notices where author_member_id = old.id;
  end if;
  return old;
end;
$$;
create or replace trigger members_avisos_excluidos before delete on public.members
  for each row execute function private.forget_member_notices();

-- O app pergunta por esta função para saber se mostra avisos, aniversários e fotos.
create or replace function public.has_group_extras() returns boolean
language sql immutable set search_path = '' as $$ select true $$;

-- ---------------------------------------------------------------- quem pode executar

revoke execute on function private.sign_notice(), private.trim_notices(), private.forget_member_extras(),
  private.forget_member_notices(), private.photo_part(text, integer), private.photo_in_use(text),
  private.can_upload_photo(text) from public, anon, authenticated;
grant execute on function private.photo_part(text, integer), private.photo_in_use(text),
  private.can_upload_photo(text) to authenticated;
revoke execute on function public.photo_leftovers(), public.has_group_extras() from public, anon;
grant execute on function public.photo_leftovers(), public.has_group_extras() to authenticated;
