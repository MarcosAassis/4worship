-- 4worship, Fase 4 (etapa A): exclusão de conta (LGPD), aceite dos termos e registro de erros.
-- Roda depois do arquivo 20261228000500. Não apaga dados ao ser rodado e pode ser rodado de novo.
-- Se rodar o 000300 outra vez, rode em seguida o 000500 e este.

-- ---------------------------------------------------------------- cadastro de conta excluída
-- O histórico das escalas passadas fica, sem os dados da pessoa. removed_at marca esse cadastro.

alter table public.members add column if not exists removed_at timestamptz;

-- Uma cópia antiga da tela não devolve nome nem contato a um cadastro excluído.
create or replace function private.freeze_removed_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.name := old.name;
  new.email := null;
  new.phone := null;
  new.avatar_url := null;
  new.instruments := '{}';
  new.user_id := null;
  new.role := 'MUSICIAN';
  new.removed_at := old.removed_at;
  return new;
end;
$$;
create or replace trigger members_removido before update on public.members
  for each row when (old.removed_at is not null) execute function private.freeze_removed_member();

create or replace function private.block_removed_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.members where id = new.member_id and removed_at is not null) then
    raise exception 'member_removed';
  end if;
  return new;
end;
$$;
create or replace trigger event_members_removido before insert or update of member_id on public.event_members
  for each row execute function private.block_removed_member();

create or replace function private.keep_removed_leader_name() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.members where id = new.leader_member_id and removed_at is not null) then
    new.leader_name := 'Conta excluída';
  end if;
  return new;
end;
$$;
create or replace trigger events_lider_removido before insert or update of leader_member_id, leader_name
  on public.events for each row execute function private.keep_removed_leader_name();

-- Igual à versão do 000300, mas a exclusão da própria conta apaga as datas mesmo com o período fechado.
create or replace function private.guard_unavailability() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_locked boolean := false;
begin
  if tg_op = 'DELETE' and coalesce(current_setting('app.account_deletion', true), '') = old.member_id::text then
    return old;
  end if;
  -- Sem usuário (painel do banco) passa. Cascata de quem saiu ou igreja apagada também.
  if auth.uid() is not null then
    if tg_op <> 'INSERT' then
      v_locked := exists (select 1 from public.members where id = old.member_id)
        and not private.can_manage(old.organization_id)
        and private.date_locked(old.organization_id, old.date);
    end if;
    if tg_op <> 'DELETE' then
      v_locked := v_locked or (not private.can_manage(new.organization_id)
        and private.date_locked(new.organization_id, new.date));
    end if;
    if v_locked then raise exception 'period_closed'; end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------- excluir a própria conta
-- Só apaga a conta de quem está logado. p_confirm_email: o e-mail da conta, digitado pela pessoa.
-- Erros: not_authenticated, confirmation_mismatch, last_admin (details = JSON com as igrejas).

create or replace function public.delete_my_account(p_confirm_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_user auth.users%rowtype;
  v_blockers jsonb;
  v_member public.members%rowtype;
  v_open uuid[];
begin
  select * into v_user from auth.users where id = v_uid;
  if v_user.id is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if lower(btrim(p_confirm_email)) is distinct from lower(v_user.email) then
    raise exception 'confirmation_mismatch';
  end if;

  -- Mesmas travas de create/join_organization e de quem troca papéis.
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));
  perform 1 from public.organizations
    where id in (select organization_id from public.members where user_id = v_uid)
    order by id for no key update;

  select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name) order by o.name) into v_blockers
  from public.members m join public.organizations o on o.id = m.organization_id
  where m.user_id = v_uid and m.role = 'ADMIN' and not exists (
    select 1 from public.members x
    where x.organization_id = m.organization_id and x.role = 'ADMIN' and x.id <> m.id);
  if v_blockers is not null then
    raise exception 'last_admin' using detail = v_blockers::text;
  end if;

  for v_member in select * from public.members where user_id = v_uid order by organization_id loop
    perform set_config('app.account_deletion', v_member.id::text, true);
    -- Cultos que ainda não aconteceram (ou rascunhos): a pessoa sai deles.
    select coalesce(array_agg(id), '{}') into v_open from public.events
      where organization_id = v_member.organization_id
        and (status = 'DRAFT' or private.event_starts_at(id) > now());

    delete from public.unavailability where member_id = v_member.id;
    delete from public.weekly_availability where member_id = v_member.id;
    delete from public.substitutions
      where requester_member_id = v_member.id or substitute_member_id = v_member.id;
    delete from public.event_members where member_id = v_member.id and event_id = any (v_open);
    delete from public.roster_private where member_id = v_member.id;
    delete from private.rsvp_tokens where member_id = v_member.id;
    update public.roster_private set no_show_by_member_id = null where no_show_by_member_id = v_member.id;
    update public.substitutions set decided_by_member_id = null where decided_by_member_id = v_member.id;
    update public.setlist_songs set lead_singer_member_id = null
      where lead_singer_member_id = v_member.id and event_id = any (v_open);
    update public.events set leader_member_id = null, leader_name = ''
      where leader_member_id = v_member.id and id = any (v_open);
    update public.events set leader_name = 'Conta excluída' where leader_member_id = v_member.id;

    if exists (select 1 from public.event_members where member_id = v_member.id)
       or exists (select 1 from public.setlist_songs where lead_singer_member_id = v_member.id)
       or exists (select 1 from public.events where leader_member_id = v_member.id) then
      -- Primeiro solta a conta: a trava de e-mail vale só para quem tem conta, e
      -- apagar o usuário com o vínculo apagaria o cadastro em cascata.
      update public.members set user_id = null, role = 'MUSICIAN' where id = v_member.id;
      update public.members
        set name = 'Conta excluída', email = null, phone = null, avatar_url = null,
            instruments = '{}', removed_at = now()
        where id = v_member.id;
    else
      delete from public.members where id = v_member.id;
    end if;
  end loop;
  perform set_config('app.account_deletion', '', true);

  -- Em cascata: sessões, identidades, notificações, aceites e contadores.
  delete from auth.users where id = v_uid;
end;
$$;

-- ---------------------------------------------------------------- aceite dos termos e da privacidade

create table if not exists public.terms_acceptances (
  user_id uuid not null references auth.users (id) on delete cascade,
  version text not null check (version ~ '^[A-Za-z0-9._-]{1,32}$'),
  accepted_at timestamptz not null default now(),
  primary key (user_id, version)
);
alter table public.terms_acceptances enable row level security;
revoke all on public.terms_acceptances from anon, authenticated;
grant select on public.terms_acceptances to authenticated;
grant all on public.terms_acceptances to service_role;
drop policy if exists terms_acceptances_ler on public.terms_acceptances;
create policy terms_acceptances_ler on public.terms_acceptances for select to authenticated
  using (user_id = (select auth.uid()));

-- Grava para a própria conta, com a hora do servidor. Repetir a versão mantém a primeira data.
create or replace function public.accept_terms(p_version text) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_at timestamptz;
begin
  if not exists (select 1 from auth.users where id = v_uid) then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if coalesce(p_version, '') !~ '^[A-Za-z0-9._-]{1,32}$' then
    raise exception 'invalid_version';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('termos' || v_uid::text, 0));
  select accepted_at into v_at from public.terms_acceptances where user_id = v_uid and version = p_version;
  if v_at is null then
    if (select count(*) from public.terms_acceptances where user_id = v_uid) >= 50 then
      raise exception 'too_many_attempts';
    end if;
    insert into public.terms_acceptances (user_id, version) values (v_uid, p_version)
      returning accepted_at into v_at;
  end if;
  return v_at;
end;
$$;

-- ---------------------------------------------------------------- registro de erros
-- Fica no esquema "private": só o dono do projeto lê, pelo painel. Não guarda quem foi.

create table if not exists private.error_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  logged_in boolean not null,
  source text,
  message text not null,
  stack text,
  path text,
  app_version text
);
create index if not exists error_log_por_data on private.error_log (created_at);

-- Só para o limite por conta; não liga a pessoa ao erro registrado.
create table if not exists private.error_rate (
  user_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default date_trunc('hour', now())
);
create index if not exists error_rate_por_usuario on private.error_rate (user_id, at);

alter table private.error_log enable row level security;
alter table private.error_rate enable row level security;
revoke all on private.error_log, private.error_rate from public, anon, authenticated;

-- Tira o que costuma carregar dado pessoal ou código de acesso, e corta no tamanho.
create or replace function private.scrub(p_text text, p_max integer) returns text
language plpgsql immutable set search_path = '' as $$
declare
  s text := left(p_text, 8000);
begin
  -- Tudo depois de ? ou # em endereços, e parâmetros soltos.
  s := regexp_replace(s, '(https?://[^[:space:]?#)]*)[?#][^[:space:])]*', '\1', 'g');
  s := regexp_replace(s, '[?#&][A-Za-z_]+=[^[:space:])&#]*', '', 'g');
  s := regexp_replace(s, 'eyJ[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]*)*', '[token]', 'g');
  s := regexp_replace(s, '(bearer)[[:space:]]+[^[:space:]"'']+', '\1 [token]', 'gi');
  s := regexp_replace(s, '(token|apikey|password|secret|senha)(["'']?[[:space:]]*[=:][[:space:]]*["'']?)[^[:space:]"'',&)}]+',
    '\1\2[removido]', 'gi');
  s := regexp_replace(s, '=\([^)]*\)', '=([removido])', 'g');
  s := regexp_replace(s, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[email]', 'g');
  s := regexp_replace(s, '[A-Za-z0-9_-]{32,}', '[id]', 'g');
  s := regexp_replace(s, '\+?[0-9][0-9 ().-]{7,}[0-9]', '[numero]', 'g');
  return nullif(btrim(left(s, p_max)), '');
end;
$$;

-- Devolve false quando não grava (limite ou mensagem vazia). Nunca dá erro para o app.
-- Por hora: 20 por conta, 200 somando as contas e 30 somando quem não está logado.
create or replace function public.log_error(
  p_message text,
  p_stack text default null,
  p_path text default null,
  p_app_version text default null,
  p_source text default null
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select id from auth.users where id = auth.uid());
  v_message text := private.scrub(p_message, 500);
  v_since timestamptz := now() - interval '1 hour';
begin
  -- Sem fila: numa enxurrada, o que não couber é descartado.
  if v_message is null or not pg_try_advisory_xact_lock(hashtextextended('registro-de-erros', 0)) then
    return false;
  end if;
  if (select count(*) from private.error_log where logged_in = (v_uid is not null) and created_at > v_since)
       >= (case when v_uid is null then 30 else 200 end) then
    return false;
  end if;
  if v_uid is not null then
    delete from private.error_rate where at < date_trunc('hour', now());
    if (select count(*) from private.error_rate where user_id = v_uid) >= 20 then
      return false;
    end if;
    insert into private.error_rate (user_id) values (v_uid);
  end if;

  delete from private.error_log where created_at < now() - interval '30 days';
  insert into private.error_log (logged_in, source, message, stack, path, app_version)
  values (v_uid is not null, private.scrub(p_source, 40), v_message, private.scrub(p_stack, 2000),
    private.scrub(split_part(split_part(left(p_path, 2000), '?', 1), '#', 1), 200),
    private.scrub(p_app_version, 40));
  return true;
end;
$$;

-- ---------------------------------------------------------------- quem pode executar

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function
  private.is_member(uuid), private.is_admin(uuid), private.can_manage(uuid), private.is_own_member(uuid)
  to authenticated;

revoke execute on function public.delete_my_account(text), public.accept_terms(text),
  public.log_error(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.delete_my_account(text), public.accept_terms(text) to authenticated;
grant execute on function public.log_error(text, text, text, text, text) to anon, authenticated;
