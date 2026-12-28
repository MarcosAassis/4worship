-- 4worship, Fase 4 (etapa B): períodos de cobrança (mensal, trimestral, semestral e anual).
-- Roda depois do arquivo 20261228000700. Não apaga dados e pode ser rodado de novo.
-- Se um dia rodar o 000700 de novo, rode este em seguida.

alter table private.billing_accounts add column if not exists period text
  check (period in ('monthly', 'quarterly', 'semiannual', 'yearly'));

-- Antes deste arquivo só existia o preço mensal.
update private.billing_accounts set period = 'monthly' where period is null and plan is not null;

-- ---------------------------------------------------------------- o que o app lê
-- Igual à do 000700, mais o período. As permissões de execução continuam as mesmas.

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
      -- Só quem paga abre o portal.
      'is_payer', coalesce(v_account.payer_user_id = auth.uid(), false),
      'payer_left', v_account.subscription_id is not null
        and not private.is_admin_user(p_organization_id, v_account.payer_user_id),
      'payer_name', (select name from public.members
        where organization_id = p_organization_id and user_id = v_account.payer_user_id),
      'subscription', case when v_account.subscription_id is not null then jsonb_build_object(
        'status', v_account.status, 'plan', v_account.plan, 'period', v_account.period, 'trial_end', v_account.trial_end,
        'current_period_end', v_account.current_period_end, 'cancel_at', v_account.cancel_at) end);
  end if;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------- o que o servidor usa
-- Igual à do 000700; p_data passa a aceitar "period".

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
  v_admin boolean;
  v_accepted boolean;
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

  v_admin := private.is_admin_user(p_organization_id, v_payer);
  v_accepted := exists (select 1 from private.billing_accepted
    where organization_id = p_organization_id and subscription_id = v_sub);
  if v_old.subscription_id is distinct from v_sub and not v_admin and p_data ->> 'cancel_at' is null then
    if not v_accepted then
      return 'not_admin';
    end if;
    -- Já tinha sido aceita: não renova, mas o que foi pago vale.
    if v_status = any (v_alive) then
      perform private.queue_payer_left(p_data ->> 'customer_id', v_sub);
    end if;
    if v_old.status = any (v_alive) then
      return 'stale';
    end if;
  end if;

  if v_trial is not null and v_old.trial_used_at is null then
    update private.billing_accounts set trial_used_at = now() where organization_id = p_organization_id;
  end if;

  if v_old.subscription_id is distinct from v_sub then
    -- Uma assinatura já sem renovação não toma o lugar de outra: termina sozinha.
    if v_old.subscription_id is not null and p_data ->> 'cancel_at' is not null
       and (v_old.status = any (v_alive) or not v_admin) then
      return 'stale';
    end if;
    -- Outra valendo só barra se ainda vai renovar e quem paga por ela é administrador.
    if v_old.status = any (v_alive) and v_old.cancel_at is null
       and private.is_admin_user(p_organization_id, v_old.payer_user_id) then
      return case when v_status = any (v_alive) then 'duplicate' else 'stale' end;
    end if;
    if v_old.subscription_id is not null and not v_status = any (v_alive) then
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
    period = coalesce(p_data ->> 'period', case when v_old.subscription_id = v_sub then period end),
    current_period_end = to_timestamp((p_data ->> 'current_period_end')::double precision),
    cancel_at = to_timestamp((p_data ->> 'cancel_at')::double precision),
    trial_end = v_trial,
    payer_user_id = case when v_old.subscription_id = v_sub then coalesce(v_payer, payer_user_id) else v_payer end,
    observed_at = v_seen,
    updated_at = now()
  where organization_id = p_organization_id;
  insert into private.billing_accepted (subscription_id, organization_id) values (v_sub, p_organization_id)
  on conflict (subscription_id) do nothing;
  -- Quem assinou já não é administrador (perdeu o papel antes de o aviso chegar).
  if v_status = any (v_alive) and p_data ->> 'cancel_at' is null
     and not v_admin then
    perform private.queue_payer_left(p_data ->> 'customer_id', v_sub);
  end if;
  return 'ok';
end;
$$;
