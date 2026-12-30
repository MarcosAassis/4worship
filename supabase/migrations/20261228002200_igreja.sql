-- Igreja: camada opcional acima dos ministérios ("organizations" continua sendo o ministério).
-- Não apaga dados e pode ser rodado de novo. Sem preço, cobrança ou limite de pessoas.
-- O responsável pela igreja vê só nomes e quantidades: nenhuma regra de acesso dos
-- ministérios muda.

create table if not exists public.churches (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  created_at timestamptz not null default now()
);

-- Os responsáveis pela igreja. ADMIN faz tudo; MEMBER acompanha, vê o código e pode sair;
-- VIEWER (visualizador) só vê, sem o código, e pode sair.
create table if not exists public.church_admins (
  church_id uuid not null references public.churches (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'ADMIN' check (role in ('ADMIN', 'MEMBER', 'VIEWER')),
  primary key (church_id, user_id)
);
create index if not exists church_admins_por_usuario on public.church_admins (user_id);

-- Vazio = ministério independente.
alter table public.organizations
  add column if not exists church_id uuid references public.churches (id) on delete set null;
create index if not exists organizations_igreja on public.organizations (church_id);

-- O código fica fora da API: só ADMIN e MEMBER da igreja o recebem, por my_churches.
create table if not exists private.church_codes (
  church_id uuid primary key references public.churches (id) on delete cascade,
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{10}$')
);

-- Convite para ser responsável: uso único, 7 dias. Só o resumo do código é guardado.
create table if not exists private.church_admin_invites (
  code_hash bytea primary key,
  church_id uuid not null references public.churches (id) on delete cascade,
  created_by uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('ADMIN', 'MEMBER', 'VIEWER')),
  expires_at timestamptz not null default now() + interval '7 days'
);
create index if not exists church_admin_invites_por_igreja on private.church_admin_invites (church_id);

-- Sem regra nenhuma: a API não lê nem grava; tudo passa pelas funções abaixo.
alter table public.churches enable row level security;
alter table public.church_admins enable row level security;
alter table private.church_codes enable row level security;
alter table private.church_admin_invites enable row level security;
revoke all on public.churches, public.church_admins, private.church_codes, private.church_admin_invites
  from public, anon, authenticated;
grant all on public.churches, public.church_admins to service_role;

-- ---------------------------------------------------------------- apoio

create or replace function private.new_church_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea := uuid_send(gen_random_uuid());
  result text := '';
  i int;
begin
  -- Os bytes 6 e 8 do UUID não são aleatórios, por isso ficam de fora.
  foreach i in array array[0, 1, 2, 3, 4, 5, 10, 11, 12, 13] loop
    result := result || substr(alphabet, get_byte(bytes, i) % length(alphabet) + 1, 1);
  end loop;
  return result;
end;
$$;

create or replace function private.is_church_admin(p_church uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.church_admins
    where church_id = p_church and user_id = (select auth.uid()) and role = 'ADMIN');
$$;

-- Qualquer papel.
create or replace function private.in_church(p_church uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.church_admins
    where church_id = p_church and user_id = (select auth.uid()));
$$;

-- Quem vai digitar um código: precisa estar logado e dentro do limite de erros, que é o
-- mesmo do convite de ministério, somado a ele: 10 por hora. A trava põe as tentativas em fila.
create or replace function private.code_attempt_user() returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select id from auth.users where id = auth.uid());
begin
  if v_uid is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));
  delete from private.invite_attempts
    where user_id = v_uid and attempted_at < now() - interval '1 hour';
  if (select count(*) from private.invite_attempts where user_id = v_uid) >= 10 then
    raise exception 'too_many_attempts';
  end if;
  return v_uid;
end;
$$;

-- Código sem espaços nem traços, em maiúsculas.
create or replace function private.clean_code(p_code text) returns text
language sql immutable set search_path = '' as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[^a-zA-Z0-9]', '', 'g'));
$$;

-- Igreja do código digitado. Código errado devolve null (sem erro), para a tentativa ficar registrada.
create or replace function private.church_by_code(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.code_attempt_user();
  v_church uuid;
begin
  select church_id into v_church from private.church_codes where code = private.clean_code(p_code);
  if v_church is null then
    insert into private.invite_attempts (user_id) values (v_uid);
  end if;
  return v_church;
end;
$$;

-- Sem nenhum ADMIN (conta excluída, inclusive pelo painel), a igreja é desfeita: os ministérios
-- voltam a ser independentes, sem perder nada, e MEMBER e VIEWER perdem o vínculo.
-- Pelo app, o último ADMIN não sai nem é rebaixado (veja as funções abaixo).
create or replace function private.keep_church_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.role = 'ADMIN' then
    return null;
  end if;
  -- Quem deixa de ser ADMIN não recupera o papel por um convite que ele mesmo gerou.
  delete from private.church_admin_invites where church_id = old.church_id and created_by = old.user_id;
  -- A trava põe em fila duas saídas simultâneas.
  perform 1 from public.churches where id = old.church_id for update;
  if found and not exists (
    select 1 from public.church_admins where church_id = old.church_id and role = 'ADMIN'
  ) then
    delete from public.churches where id = old.church_id;
  end if;
  return null;
end;
$$;
create or replace trigger church_admins_ultimo after delete or update of role on public.church_admins
  for each row when (old.role = 'ADMIN') execute function private.keep_church_admin();

revoke execute on function private.new_church_code(), private.is_church_admin(uuid),
  private.in_church(uuid), private.code_attempt_user(), private.clean_code(text), private.church_by_code(text),
  private.keep_church_admin() from public, anon, authenticated;

-- ---------------------------------------------------------------- funções chamadas pelo app

create or replace function public.create_church(p_name text, p_organization_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select id from auth.users where id = auth.uid());
  v_name text := btrim(coalesce(p_name, ''));
  v_church uuid;
begin
  if v_uid is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if char_length(v_name) not between 1 and 120 then
    raise exception 'invalid_name';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));
  if p_organization_id is not null then
    if not private.is_admin(p_organization_id) then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
    perform 1 from public.organizations where id = p_organization_id for no key update;
    if exists (select 1 from public.organizations where id = p_organization_id and church_id is not null) then
      raise exception 'already_in_church';
    end if;
  end if;
  -- Contra abuso: até 5 igrejas por conta, como nos ministérios.
  if (select count(*) from public.church_admins where user_id = v_uid and role = 'ADMIN') >= 5 then
    raise exception 'church_limit';
  end if;

  insert into public.churches (name) values (v_name) returning id into v_church;
  insert into public.church_admins (church_id, user_id) values (v_church, v_uid);
  insert into private.church_codes (church_id, code) values (v_church, private.new_church_code());
  update public.organizations set church_id = v_church where id = p_organization_id;
  return v_church;
end;
$$;

-- Só para responsáveis, em qualquer papel; o visualizador não recebe o código. total_people conta uma vez quem tem conta e está em dois ministérios;
-- cadastro sem conta conta em cada um.
create or replace function public.my_churches() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id,
      'name', c.name,
      'code', case when a.role <> 'VIEWER' then k.code end,
      'role', a.role,
      'total_people', (
        select count(distinct coalesce(m.user_id, m.id))
        from public.organizations o join public.members m on m.organization_id = o.id
        where o.church_id = c.id and m.removed_at is null),
      'organizations', (
        select coalesce(jsonb_agg(jsonb_build_object(
            'id', o.id,
            'name', o.name,
            'people', (select count(*) from public.members m
              where m.organization_id = o.id and m.removed_at is null))
          order by o.name, o.id), '[]'::jsonb)
        from public.organizations o where o.church_id = c.id))
    order by c.name, c.id), '[]'::jsonb)
  from public.church_admins a
  join public.churches c on c.id = a.church_id
  join private.church_codes k on k.church_id = c.id
  where a.user_id = (select auth.uid());
$$;

create or replace function public.organization_church(p_organization_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'name', c.name, 'is_church_admin', private.is_church_admin(c.id))
  from public.organizations o join public.churches c on c.id = o.church_id
  where o.id = p_organization_id and private.is_member(o.id);
$$;

create or replace function public.preview_church(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_church uuid := private.church_by_code(p_code);
begin
  return (select name from public.churches where id = v_church);
end;
$$;

create or replace function public.join_church(p_organization_id uuid, p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_church uuid;
begin
  if not private.is_admin(p_organization_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  -- A trava do usuário vem antes da do ministério, na mesma ordem das outras funções.
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0));
  perform 1 from public.organizations where id = p_organization_id for no key update;
  if exists (select 1 from public.organizations where id = p_organization_id and church_id is not null) then
    raise exception 'already_in_church';
  end if;

  v_church := private.church_by_code(p_code);
  if v_church is not null then
    update public.organizations set church_id = v_church where id = p_organization_id;
  end if;
  return v_church;
end;
$$;

create or replace function public.leave_church(p_organization_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_church uuid;
begin
  select church_id into v_church from public.organizations
    where id = p_organization_id for no key update;
  if not (private.is_admin(p_organization_id) or private.is_church_admin(v_church)) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.organizations set church_id = null where id = p_organization_id;
end;
$$;

create or replace function public.reset_church_code(p_church_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_code text := private.new_church_code();
begin
  if not private.is_church_admin(p_church_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update private.church_codes set code = v_code where church_id = p_church_id;
  return v_code;
end;
$$;

-- ---------------------------------------------------------------- mais de um responsável

-- O responsável não precisa ser de ministério nenhum (uma secretária, por exemplo).
-- Só nomes: nenhum e-mail ou telefone. O nome vem do cadastro em um ministério da igreja ou,
-- sem ele, do nome da conta.
create or replace function public.church_admin_list(p_church_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.in_church(p_church_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return jsonb_build_object('admins', (
    select coalesce(jsonb_agg(jsonb_build_object('user_id', x.user_id, 'name', x.name, 'role', x.role,
        'is_me', x.user_id = auth.uid())
      order by x.role, x.name, x.user_id), '[]'::jsonb)
    from (
      select a.user_id, a.role, coalesce(
          (select m.name from public.members m join public.organizations o on o.id = m.organization_id
            where o.church_id = p_church_id and m.user_id = a.user_id and m.removed_at is null
            order by o.name, o.id limit 1),
          (select left(coalesce(nullif(btrim(u.raw_user_meta_data ->> 'name'), ''),
              nullif(btrim(u.raw_user_meta_data ->> 'full_name'), '')), 120)
            from auth.users u where u.id = a.user_id),
          'Sem nome') as name
      from public.church_admins a where a.church_id = p_church_id) x));
end;
$$;

create or replace function public.create_church_admin_invite(p_church_id uuid, p_role text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  -- 12 letras e números (60 bits), do mesmo alfabeto dos outros códigos.
  v_code text := private.new_church_code() || substr(private.new_church_code(), 1, 2);
begin
  -- A trava na linha da igreja põe em fila as mudanças de responsáveis.
  perform 1 from public.churches where id = p_church_id for no key update;
  if not private.is_church_admin(p_church_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('ADMIN', 'MEMBER', 'VIEWER') then
    raise exception 'invalid_role';
  end if;
  insert into private.church_admin_invites (code_hash, church_id, created_by, role)
  values (private.token_hash(v_code), p_church_id, auth.uid(), p_role);
  -- Ficam no máximo os 10 convites mais novos; os vencidos saem.
  delete from private.church_admin_invites where church_id = p_church_id and (expires_at <= now()
    or code_hash not in (
      select code_hash from private.church_admin_invites where church_id = p_church_id
      order by expires_at desc limit 10));
  return v_code;
end;
$$;

create or replace function public.preview_church_admin_invite(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.code_attempt_user();
  v_invite jsonb;
begin
  select jsonb_build_object('name', c.name, 'role', i.role) into v_invite
    from private.church_admin_invites i join public.churches c on c.id = i.church_id
    where i.code_hash = private.token_hash(private.clean_code(p_code)) and i.expires_at > now();
  if v_invite is null then
    insert into private.invite_attempts (user_id) values (v_uid);
  end if;
  return v_invite;
end;
$$;

-- Qualquer conta, com ou sem ministério. Código errado, usado ou vencido devolve null.
create or replace function public.accept_church_admin_invite(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.code_attempt_user();
  v_hash bytea := private.token_hash(private.clean_code(p_code));
  v_church uuid;
  v_role text;
begin
  select church_id into v_church from private.church_admin_invites
    where code_hash = v_hash and expires_at > now();
  perform 1 from public.churches where id = v_church for no key update;
  -- Quem já está na igreja não muda de papel nem gasta o convite: papel só muda por um ADMIN.
  if private.in_church(v_church) then
    return v_church;
  end if;
  -- Uso único: só quem consegue apagar o convite entra.
  v_church := null;
  delete from private.church_admin_invites where code_hash = v_hash and expires_at > now()
    returning church_id, role into v_church, v_role;
  if v_church is null then
    insert into private.invite_attempts (user_id) values (v_uid);
  else
    insert into public.church_admins (church_id, user_id, role) values (v_church, v_uid, v_role);
  end if;
  return v_church;
end;
$$;

-- ADMIN tira qualquer um; os outros papéis, só a si mesmos.
create or replace function public.remove_church_admin(p_church_id uuid, p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_role text;
begin
  perform 1 from public.churches where id = p_church_id for update;
  select role into v_role from public.church_admins where church_id = p_church_id and user_id = p_user_id;
  if v_role is null or not (private.is_church_admin(p_church_id)
    or (p_user_id = auth.uid() and private.in_church(p_church_id))) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_role = 'ADMIN' and
     (select count(*) from public.church_admins where church_id = p_church_id and role = 'ADMIN') = 1 then
    raise exception 'last_church_admin';
  end if;
  delete from public.church_admins where church_id = p_church_id and user_id = p_user_id;
end;
$$;

create or replace function public.set_church_admin_role(p_church_id uuid, p_user_id uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_role text;
begin
  perform 1 from public.churches where id = p_church_id for update;
  select role into v_role from public.church_admins where church_id = p_church_id and user_id = p_user_id;
  if v_role is null or not private.is_church_admin(p_church_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('ADMIN', 'MEMBER', 'VIEWER') then
    raise exception 'invalid_role';
  end if;
  if v_role = 'ADMIN' and p_role <> 'ADMIN' and
     (select count(*) from public.church_admins where church_id = p_church_id and role = 'ADMIN') = 1 then
    raise exception 'last_church_admin';
  end if;
  update public.church_admins set role = p_role where church_id = p_church_id and user_id = p_user_id;
end;
$$;

-- Cancela todos os convites de responsável ainda não usados.
create or replace function public.revoke_church_admin_invites(p_church_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- A trava na linha da igreja põe em fila com quem está criando ou aceitando um convite.
  perform 1 from public.churches where id = p_church_id for no key update;
  if not private.is_church_admin(p_church_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  delete from private.church_admin_invites where church_id = p_church_id;
end;
$$;

-- Apaga a igreja. Os ministérios voltam a ser independentes sem perder nada; responsáveis,
-- código e convites saem em cascata.
create or replace function public.delete_church(p_church_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.churches where id = p_church_id for update;
  if not private.is_church_admin(p_church_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  delete from public.churches where id = p_church_id;
end;
$$;

revoke execute on function public.create_church(text, uuid), public.my_churches(),
  public.organization_church(uuid), public.preview_church(text), public.join_church(uuid, text),
  public.leave_church(uuid), public.reset_church_code(uuid), public.church_admin_list(uuid),
  public.create_church_admin_invite(uuid, text), public.preview_church_admin_invite(text),
  public.accept_church_admin_invite(text), public.remove_church_admin(uuid, uuid),
  public.set_church_admin_role(uuid, uuid, text), public.delete_church(uuid),
  public.revoke_church_admin_invites(uuid) from public, anon;
grant execute on function public.create_church(text, uuid), public.my_churches(),
  public.organization_church(uuid), public.preview_church(text), public.join_church(uuid, text),
  public.leave_church(uuid), public.reset_church_code(uuid), public.church_admin_list(uuid),
  public.create_church_admin_invite(uuid, text), public.preview_church_admin_invite(text),
  public.accept_church_admin_invite(text), public.remove_church_admin(uuid, uuid),
  public.set_church_admin_role(uuid, uuid, text), public.delete_church(uuid),
  public.revoke_church_admin_invites(uuid) to authenticated;
