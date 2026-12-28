-- 4worship, Fase 1: correções da revisão de segurança.
-- Roda sobre o banco já criado pelos dois arquivos anteriores. Não apaga dados.
-- Pode ser rodado de novo sem problema.

-- Objetos criados daqui em diante nascem fechados: cada um precisa de grant explícito.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;
-- O "execute para todos" das funções só sai sem "in schema".
alter default privileges for role postgres revoke execute on functions from public;

-- ---------------------------------------------------------------- sempre um administrador
-- Vale para API, funções e painel. A trava na linha da igreja põe em fila duas saídas simultâneas.

create or replace function private.keep_one_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.organizations where id = old.organization_id for no key update;
  -- Sem a igreja, ela está sendo apagada inteira.
  if found and not exists (
    select 1 from public.members where organization_id = old.organization_id and role = 'ADMIN'
  ) then
    raise exception 'last_admin';
  end if;
  return null;
end;
$$;

create or replace trigger members_manter_admin_remover after delete on public.members
  for each row when (old.role = 'ADMIN') execute function private.keep_one_admin();
create or replace trigger members_manter_admin_alterar after update of role, organization_id on public.members
  for each row when (old.role = 'ADMIN') execute function private.keep_one_admin();

-- ---------------------------------------------------------------- e-mail de quem tem conta

create or replace function private.lock_account_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is distinct from old.email and lower(new.email) is distinct from
     (select lower(u.email) from auth.users u where u.id = new.user_id) then
    raise exception 'email_locked';
  end if;
  return new;
end;
$$;

create or replace trigger members_email_da_conta before update of email on public.members
  for each row when (old.user_id is not null) execute function private.lock_account_email();

revoke execute on function private.keep_one_admin(), private.lock_account_email()
  from public, anon, authenticated;

-- ---------------------------------------------------------------- limite por quem criou

alter table public.organizations
  add column if not exists created_by uuid references auth.users (id) on delete set null;
create index if not exists organizations_criador on public.organizations (created_by);

-- Igrejas já existentes: considera criador o administrador mais antigo.
update public.organizations o set created_by = (
  select m.user_id from public.members m
  where m.organization_id = o.id and m.role = 'ADMIN'
  order by m.created_at limit 1
)
where o.created_by is null;

create or replace function public.create_organization(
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
  if (select count(*) from public.organizations where created_by = v_uid) >= 5 then
    raise exception 'organization_limit';
  end if;

  insert into public.organizations (name, church_name, city, created_by)
  values (btrim(p_name), nullif(btrim(p_church_name), ''), coalesce(btrim(p_city), ''), v_uid)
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
