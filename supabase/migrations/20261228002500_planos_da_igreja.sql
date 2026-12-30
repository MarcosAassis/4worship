-- Planos da igreja: 10 (grátis), 25, 40, 50, 60 e ilimitado. Os planos dos ministérios não mudam.
-- Precisa da 002400. Não apaga dados e pode ser rodado de novo; se a 002300 ou a 002400 forem
-- rodadas de novo, rode este arquivo em seguida.

alter table private.church_plans drop constraint if exists church_plans_plan_check;
alter table private.church_plans add constraint church_plans_plan_check
  check (plan in ('free', 'up_to_25', 'up_to_40', 'up_to_50', 'up_to_60', 'unlimited'));

-- Capacidade da igreja; null = sem limite. O número sob medida vale antes do plano e da isenção.
create or replace function private.church_capacity(p_church uuid) returns integer
language sql volatile security definer set search_path = '' as $$
  select case
    when p.seats is not null then p.seats
    when p.exempt or p.plan = 'unlimited' then null
    when p.plan = 'up_to_25' then 25
    when p.plan = 'up_to_40' then 40
    when p.plan = 'up_to_50' then 50
    when p.plan = 'up_to_60' then 60
    else 10
  end
  from (select 1) x left join private.church_plans p on p.church_id = p_church;
$$;

revoke execute on function private.church_capacity(uuid) from public, anon, authenticated;
