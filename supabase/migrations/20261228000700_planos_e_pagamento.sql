-- 4worship, Fase 4 (etapa B): planos, assinatura (Stripe) e limite de pessoas.
-- Roda depois do arquivo 20261228000600. Não apaga dados e pode ser rodado de novo.
-- A cobrança dos limites nasce DESLIGADA: só o dono do projeto liga, pelo SQL Editor.

-- ---------------------------------------------------------------- chave geral e isenções
-- Tudo no esquema "private", que a API não expõe.

create table if not exists private.billing_settings (
  id boolean primary key default true check (id),
  enforce boolean not null default false,
  -- Primeiro dia em que a cobrança foi ligada: as isenções contam a partir dele.
  enforced_since timestamptz
);
insert into private.billing_settings (id) values (true) on conflict (id) do nothing;

create table if not exists private.billing_exemptions (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  months integer not null check (months between 1 and 1200),
  granted_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- assinatura de cada igreja
-- Só as funções abaixo gravam, e só com o segredo do servidor.

create table if not exists private.billing_accounts (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  customer_id text unique,
  subscription_id text,
  status text,
  plan text check (plan in ('up_to_25', 'unlimited')),
  current_period_end timestamptz,
  cancel_at timestamptz,
  trial_end timestamptz,
  -- Um teste grátis por igreja.
  trial_used_at timestamptz,
  -- Quem pagou: se a conta for excluída, a renovação é cancelada.
  payer_user_id uuid references auth.users (id) on delete set null,
  observed_at bigint not null default 0,
  updated_at timestamptz not null default now()
);

-- Fila do que o servidor precisa desfazer no Stripe.
create table if not exists private.billing_jobs (
  id bigint generated always as identity primary key,
  action text not null check (action in ('church_deleted', 'payer_deleted')),
  customer_id text,
  subscription_id text,
  created_at timestamptz not null default now()
);

alter table private.billing_settings enable row level security;
alter table private.billing_exemptions enable row level security;
alter table private.billing_accounts enable row level security;
alter table private.billing_jobs enable row level security;
revoke all on private.billing_settings, private.billing_exemptions, private.billing_accounts,
  private.billing_jobs from public, anon, authenticated;

create or replace function private.queue_church_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Só quando a igreja foi apagada; limpar a tabela à mão não cancela nada.
  if old.customer_id is not null
     and not exists (select 1 from public.organizations where id = old.organization_id) then
    insert into private.billing_jobs (action, customer_id, subscription_id)
    values ('church_deleted', old.customer_id, old.subscription_id);
  end if;
  return null;
end;
$$;
create or replace trigger billing_accounts_igreja_apagada after delete on private.billing_accounts
  for each row execute function private.queue_church_deleted();

create or replace function private.queue_payer_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.subscription_id is not distinct from old.subscription_id and new.customer_id is not null then
    insert into private.billing_jobs (action, customer_id, subscription_id)
    values ('payer_deleted', new.customer_id, new.subscription_id);
  end if;
  return null;
end;
$$;
create or replace trigger billing_accounts_pagador_excluido after update of payer_user_id on private.billing_accounts
  for each row when (old.payer_user_id is not null and new.payer_user_id is null)
  execute function private.queue_payer_deleted();

-- ---------------------------------------------------------------- limite de pessoas
-- "Pessoas" = cadastros da equipe que não são de conta excluída.

create or replace function private.people_count(p_org uuid) returns integer
language sql volatile security definer set search_path = '' as $$
  select count(*)::integer from public.members where organization_id = p_org and removed_at is null;
$$;

create or replace function private.exempt_until(p_org uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  -- Antes de ligar a cobrança o prazo ainda não começou a contar.
  select greatest(coalesce(s.enforced_since, now()), e.granted_at) + make_interval(months => e.months)
  from private.billing_exemptions e cross join private.billing_settings s
  where e.organization_id = p_org;
$$;

-- Plano vigente. Pagamento atrasado (past_due) mantém o plano enquanto o Stripe tenta de novo.
create or replace function private.current_plan(p_org uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select plan from private.billing_accounts
    where organization_id = p_org and status in ('trialing', 'active', 'past_due')), 'free');
$$;

-- null = sem limite.
create or replace function private.people_limit(p_org uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select case
    when not (select enforce from private.billing_settings) then null
    when coalesce(private.exempt_until(p_org) > now(), false) then null
    else case private.current_plan(p_org) when 'unlimited' then null when 'up_to_25' then 25 else 10 end
  end;
$$;

-- Só barra gente nova: ninguém que já está na equipe é removido ou bloqueado.
create or replace function private.check_people_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_limit integer;
  v_people integer;
begin
  v_limit := private.people_limit(new.organization_id);
  if v_limit is null then
    return new;
  end if;
  -- Duas entradas ao mesmo tempo ficam em fila.
  perform pg_advisory_xact_lock(hashtextextended('limite' || new.organization_id::text, 0));
  v_people := private.people_count(new.organization_id);
  if v_people >= v_limit then
    raise exception 'plan_limit_reached'
      using detail = jsonb_build_object('limit', v_limit, 'people', v_people)::text;
  end if;
  return new;
end;
$$;
create or replace trigger members_limite_plano before insert on public.members
  for each row execute function private.check_people_limit();

-- ---------------------------------------------------------------- comandos do dono do projeto (SQL Editor)

create or replace function private.set_billing_enforcement(p_on boolean) returns text
language plpgsql set search_path = '' as $$
begin
  update private.billing_settings
    set enforce = p_on,
        enforced_since = case when p_on then coalesce(enforced_since, now()) else enforced_since end;
  return case when p_on then 'limites LIGADOS' else 'limites desligados' end;
end;
$$;

create or replace function private.grant_billing_exemption(p_organization_id uuid, p_months integer default 12)
returns text
language plpgsql set search_path = '' as $$
declare
  v_name text;
begin
  select name into v_name from public.organizations where id = p_organization_id;
  if v_name is null then
    raise exception 'igreja não encontrada';
  end if;
  insert into private.billing_exemptions (organization_id, months) values (p_organization_id, p_months)
  on conflict (organization_id) do update set months = excluded.months;
  return v_name || ': isenta por ' || p_months || ' meses, contados de quando os limites forem ligados';
end;
$$;

-- Segredo que só o servidor conhece (mesmo esquema das notificações).
create or replace function private.set_billing_secret(p_secret text) returns void
language plpgsql set search_path = '' as $$
begin
  if char_length(coalesce(p_secret, '')) < 32 then
    raise exception 'secret_too_short';
  end if;
  insert into private.server_config (name, value_hash)
  values ('billing_secret', private.token_hash(p_secret))
  on conflict (name) do update set value_hash = excluded.value_hash;
end;
$$;

create or replace function private.check_billing_secret(p_secret text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.server_config
                 where name = 'billing_secret' and value_hash = private.token_hash(p_secret)) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------------- o que o app lê

create or replace function public.billing_status(p_organization_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_account private.billing_accounts%rowtype;
  v_result jsonb;
begin
  if not private.is_member(p_organization_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_result := jsonb_build_object(
    'enforced', (select enforce from private.billing_settings),
    'plan', private.current_plan(p_organization_id),
    'limit', private.people_limit(p_organization_id),
    'people', private.people_count(p_organization_id),
    'exempt_until', private.exempt_until(p_organization_id),
    'can_manage_billing', private.is_admin(p_organization_id));
  if private.is_admin(p_organization_id) then
    select * into v_account from private.billing_accounts where organization_id = p_organization_id;
    v_result := v_result || jsonb_build_object(
      'trial_available', v_account.trial_used_at is null,
      'has_customer', v_account.customer_id is not null,
      'subscription', case when v_account.subscription_id is not null then jsonb_build_object(
        'status', v_account.status, 'plan', v_account.plan, 'trial_end', v_account.trial_end,
        'current_period_end', v_account.current_period_end, 'cancel_at', v_account.cancel_at) end);
  end if;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------- o que o servidor usa

-- Com o login de um administrador da igreja e o segredo do servidor.
create or replace function public.billing_checkout_context(p_secret text, p_organization_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_account private.billing_accounts%rowtype;
begin
  perform private.check_billing_secret(p_secret);
  if not private.is_admin(p_organization_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_account from private.billing_accounts where organization_id = p_organization_id;
  return jsonb_build_object(
    'name', (select name from public.organizations where id = p_organization_id),
    'email', (select email from auth.users where id = auth.uid()),
    'people', private.people_count(p_organization_id),
    'customer_id', v_account.customer_id,
    'trial_used', v_account.trial_used_at is not null);
end;
$$;

create or replace function public.billing_set_customer(p_secret text, p_organization_id uuid, p_customer_id text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_billing_secret(p_secret);
  if not private.is_admin(p_organization_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  -- Cliente novo (a chave passou de teste para real): o que era do antigo deixa de valer.
  update private.billing_accounts set subscription_id = null, status = null, plan = null,
    current_period_end = null, cancel_at = null, trial_end = null, trial_used_at = null,
    payer_user_id = null, observed_at = 0
  where organization_id = p_organization_id and customer_id <> p_customer_id;
  insert into private.billing_accounts (organization_id, customer_id) values (p_organization_id, p_customer_id)
  on conflict (organization_id) do update set customer_id = excluded.customer_id, updated_at = now();
end;
$$;

-- Grava a situação atual de uma assinatura, lida pelo servidor no Stripe.
-- p_data: customer_id, subscription_id, status, plan, current_period_end, cancel_at, trial_end
-- (datas em segundos), payer_user_id, observed_at (hora da leitura, em milissegundos).
-- Devolve: ok, stale (leitura velha), orphan (a igreja não existe: cancelar) ou
-- duplicate (a igreja já tem outra assinatura valendo: cancelar esta).
create or replace function public.billing_apply(p_secret text, p_organization_id uuid, p_data jsonb)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_old private.billing_accounts%rowtype;
  v_sub text := p_data ->> 'subscription_id';
  v_status text := p_data ->> 'status';
  v_seen bigint := (p_data ->> 'observed_at')::bigint;
  v_trial timestamptz := to_timestamp((p_data ->> 'trial_end')::double precision);
  v_payer uuid := (select id from auth.users where id = (p_data ->> 'payer_user_id')::uuid);
  v_alive constant text[] := array['trialing', 'active', 'past_due', 'unpaid', 'paused'];
  v_dead constant text[] := array['canceled', 'incomplete_expired'];
begin
  perform private.check_billing_secret(p_secret);
  if v_sub is null or v_status is null or v_seen is null then
    raise exception 'invalid_request';
  end if;
  perform 1 from public.organizations where id = p_organization_id for key share;
  if not found then
    return 'orphan';
  end if;

  insert into private.billing_accounts (organization_id) values (p_organization_id)
  on conflict (organization_id) do nothing;
  select * into v_old from private.billing_accounts where organization_id = p_organization_id for update;

  if v_trial is not null and v_old.trial_used_at is null then
    update private.billing_accounts set trial_used_at = now() where organization_id = p_organization_id;
  end if;

  if v_old.subscription_id is distinct from v_sub then
    if v_old.status = any (v_alive) then
      return case when v_status = any (v_alive) then 'duplicate' else 'stale' end;
    end if;
    if v_old.subscription_id is not null and v_status = any (v_dead) then
      return 'stale';
    end if;
  -- Uma leitura mais antiga não desfaz a mais nova, e assinatura cancelada não volta.
  elsif v_seen < v_old.observed_at or (v_old.status = any (v_dead) and not v_status = any (v_dead)) then
    return 'stale';
  end if;

  update private.billing_accounts set
    customer_id = coalesce(p_data ->> 'customer_id', customer_id),
    subscription_id = v_sub,
    status = v_status,
    -- Preço que o servidor não conhece não apaga o plano da mesma assinatura.
    plan = coalesce(p_data ->> 'plan', case when v_old.subscription_id = v_sub then plan end),
    current_period_end = to_timestamp((p_data ->> 'current_period_end')::double precision),
    cancel_at = to_timestamp((p_data ->> 'cancel_at')::double precision),
    trial_end = v_trial,
    payer_user_id = case when v_old.subscription_id = v_sub then coalesce(v_payer, payer_user_id) else v_payer end,
    observed_at = v_seen,
    updated_at = now()
  where organization_id = p_organization_id;
  return 'ok';
end;
$$;

create or replace function public.billing_jobs_pending(p_secret text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_billing_secret(p_secret);
  return coalesce((select jsonb_agg(to_jsonb(j) order by j.id)
    from (select id, action, customer_id, subscription_id from private.billing_jobs order by id limit 50) j),
    '[]'::jsonb);
end;
$$;

create or replace function public.billing_job_done(p_secret text, p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_billing_secret(p_secret);
  delete from private.billing_jobs where id = p_id;
end;
$$;

-- ---------------------------------------------------------------- quem pode executar

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function
  private.is_member(uuid), private.is_admin(uuid), private.can_manage(uuid), private.is_own_member(uuid)
  to authenticated;

revoke execute on function public.billing_status(uuid), public.billing_checkout_context(text, uuid),
  public.billing_set_customer(text, uuid, text), public.billing_apply(text, uuid, jsonb),
  public.billing_jobs_pending(text), public.billing_job_done(text, bigint)
  from public, anon, authenticated;
grant execute on function public.billing_status(uuid), public.billing_checkout_context(text, uuid),
  public.billing_set_customer(text, uuid, text) to authenticated;
-- Sem login (o aviso do Stripe não tem usuário): protegidas pelo segredo do servidor.
grant execute on function public.billing_apply(text, uuid, jsonb), public.billing_jobs_pending(text),
  public.billing_job_done(text, bigint) to anon, authenticated;
