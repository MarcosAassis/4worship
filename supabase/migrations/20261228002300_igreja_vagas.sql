-- Igreja, etapa 2: vagas da igreja, entrada de ministério com aprovação e prazo de 30 dias.
-- Roda depois do arquivo 20261228002200. Não apaga dados e pode ser rodado de novo.
-- Sem preço nem cobrança. Os limites só valem com a cobrança ligada (private.billing_settings).
-- Se um dia rodar de novo o 000700, o 000800 ou o 002200, rode este em seguida.

-- ---------------------------------------------------------------- tabelas
-- Plano e isenção da igreja: só o dono do projeto grava, pelo SQL Editor. Sem linha = grátis.
create table if not exists private.church_plans (
  church_id uuid primary key references public.churches (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'up_to_25', 'unlimited')),
  exempt boolean not null default false
);

-- Número fixo de vagas do ministério na igreja; vazio = divide as vagas livres.
-- Sem permissão de gravação pela API: só set_ministry_seats.
alter table public.organizations
  add column if not exists church_seats integer check (church_seats between 0 and 100000);

-- Pedido de um ministério para entrar em uma igreja: um por ministério.
create table if not exists private.church_requests (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  church_id uuid not null references public.churches (id) on delete cascade,
  requested_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists church_requests_por_igreja on private.church_requests (church_id);

-- Ministério de uma igreja paga ou isenta que foi desfeita: sem limite até a data.
create table if not exists private.church_grace (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  until timestamptz not null
);

alter table private.church_plans enable row level security;
alter table private.church_requests enable row level security;
alter table private.church_grace enable row level security;
revoke all on private.church_plans, private.church_requests, private.church_grace
  from public, anon, authenticated;

-- ---------------------------------------------------------------- entrar e sair de uma igreja

-- Vale para todos os caminhos (inclusive o "on delete set null"): o número fixo não acompanha
-- o ministério, e quem entra em uma igreja deixa para trás o pedido e o prazo.
create or replace function private.church_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.church_seats := null;
  if new.church_id is not null then
    delete from private.church_requests where organization_id = new.id;
    delete from private.church_grace where organization_id = new.id;
  end if;
  return new;
end;
$$;
create or replace trigger organizations_mudou_de_igreja before update of church_id on public.organizations
  for each row when (old.church_id is distinct from new.church_id) execute function private.church_changed();

-- Antes de apagar a igreja (pelo botão ou por ficar sem ADMIN): paga ou isenta dá 30 dias.
create or replace function private.grant_church_grace() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from private.church_plans
             where church_id = old.id and (exempt or plan <> 'free')) then
    insert into private.church_grace (organization_id, until)
    select id, now() + interval '30 days' from public.organizations where church_id = old.id
    on conflict (organization_id) do update set until = excluded.until;
  end if;
  return old;
end;
$$;
create or replace trigger churches_prazo before delete on public.churches
  for each row execute function private.grant_church_grace();

-- ---------------------------------------------------------------- contas das vagas

-- Capacidade da igreja; null = sem limite.
create or replace function private.church_capacity(p_church uuid) returns integer
language sql volatile security definer set search_path = '' as $$
  select case
    when p.exempt or p.plan = 'unlimited' then null
    when p.plan = 'up_to_25' then 25
    else 10
  end
  from (select 1) x left join private.church_plans p on p.church_id = p_church;
$$;

-- Vagas que o ministério usa. Em uma igreja, a mesma conta em vários ministérios usa uma só,
-- contada onde a pessoa entrou primeiro. Cadastro sem conta conta um cada.
create or replace function private.seats_used(p_org uuid) returns integer
language sql volatile security definer set search_path = '' as $$
  select count(*)::integer
  from public.organizations o join public.members m on m.organization_id = o.id
  where o.id = p_org and m.removed_at is null
    and not exists (
      select 1 from public.members x join public.organizations xo on xo.id = x.organization_id
      where xo.church_id = o.church_id and x.user_id = m.user_id and x.removed_at is null
        and (x.created_at, x.id) < (m.created_at, m.id));
$$;

-- O que o ministério já tem por conta própria (plano pago ou isenção): nunca fica com menos.
-- 0 = nada; 2147483647 = sem limite.
create or replace function private.own_floor(p_org uuid) returns integer
language sql volatile security definer set search_path = '' as $$
  select case
    when coalesce(private.exempt_until(p_org) > now(), false) then 2147483647
    else case private.current_plan(p_org) when 'unlimited' then 2147483647 when 'up_to_25' then 25 else 0 end
  end;
$$;

-- Quantas vagas da igreja o ministério pode usar; null = sem limite.
-- Com número fixo, é ele. Sem número, o que sobra das fixas menos o que os outros sem número usam.
-- Nos dois casos, nunca mais do que a capacidade menos o que todos os outros já usam (um número
-- fixado depois, um ministério aprovado cheio ou um plano menor não fazem o total crescer).
create or replace function private.church_room(p_org uuid) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_church uuid;
  v_seats integer;
  v_capacity integer;
  v_fixed bigint;
  v_others bigint;
  v_shared bigint;
begin
  select church_id, church_seats into v_church, v_seats from public.organizations where id = p_org;
  v_capacity := private.church_capacity(v_church);
  if v_capacity is null then
    return v_seats;
  end if;
  select coalesce(sum(o.church_seats), 0),
      coalesce(sum(u.n) filter (where o.id <> p_org), 0),
      coalesce(sum(u.n) filter (where o.id <> p_org and o.church_seats is null), 0)
    into v_fixed, v_others, v_shared
    from public.organizations o cross join lateral (select private.seats_used(o.id) as n) u
    where o.church_id = v_church;
  return least(
    coalesce(v_seats, greatest(v_capacity - v_fixed, 0) - v_shared),
    v_capacity - v_others);
end;
$$;

-- Redefine a do 000700: quantas pessoas o ministério pode ter; null = sem limite.
-- Ministério independente continua como era.
create or replace function private.people_limit(p_org uuid) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_floor integer;
  v_room integer;
begin
  if not (select enforce from private.billing_settings)
     or exists (select 1 from private.church_grace where organization_id = p_org and until > now()) then
    return null;
  end if;
  v_floor := private.own_floor(p_org);
  if v_floor = 2147483647 then
    return null;
  end if;
  if not exists (select 1 from public.organizations where id = p_org and church_id is not null) then
    return case when v_floor > 0 then v_floor else 10 end;
  end if;
  v_room := private.church_room(p_org);
  -- Quem usa a vaga de outro ministério soma às vagas deste.
  return case when v_room is not null
    then greatest(v_room + private.people_count(p_org) - private.seats_used(p_org), v_floor) end;
end;
$$;

-- Redefine a do 000700: em ministério de igreja, as entradas de todos eles ficam em fila,
-- e quem já está em outro ministério dela não ocupa outra vaga.
create or replace function private.check_people_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_church uuid;
  v_limit integer;
  v_people integer;
begin
  if not (select enforce from private.billing_settings) then
    return null;
  end if;
  select church_id into v_church from public.organizations where id = new.organization_id;
  perform pg_advisory_xact_lock(hashtextextended(
    coalesce('limite-igreja' || v_church::text, 'limite' || new.organization_id::text), 0));
  if new.user_id is not null and exists (
    select 1 from public.members m join public.organizations o on o.id = m.organization_id
    where o.church_id = v_church and m.user_id = new.user_id and m.id <> new.id and m.removed_at is null
  ) then
    return null;
  end if;
  -- Depois da trava, para enxergar quem entrou enquanto esperava.
  v_limit := private.people_limit(new.organization_id);
  if v_limit is null then
    return null;
  end if;
  -- A contagem já inclui quem está entrando.
  v_people := private.people_count(new.organization_id);
  if v_people > v_limit then
    raise exception 'plan_limit_reached'
      -- Independente: igual ao 000700. Na igreja, o limite mostrado não fica abaixo de quem já está.
      using detail = (case when v_church is null
        then jsonb_build_object('limit', v_limit, 'people', v_people - 1)
        else jsonb_build_object('limit', greatest(v_limit, v_people - 1), 'people', v_people - 1, 'church', true)
      end)::text;
  end if;
  return null;
end;
$$;

revoke execute on function private.church_changed(), private.grant_church_grace(), private.church_capacity(uuid),
  private.seats_used(uuid), private.own_floor(uuid), private.church_room(uuid), private.people_limit(uuid),
  private.check_people_limit() from public, anon, authenticated;

-- ---------------------------------------------------------------- comandos do dono do projeto (SQL Editor)

create or replace function private.set_church_plan(p_church_id uuid, p_plan text) returns text
language plpgsql set search_path = '' as $$
declare
  v_name text := (select name from public.churches where id = p_church_id);
begin
  if v_name is null then
    raise exception 'igreja não encontrada';
  end if;
  insert into private.church_plans (church_id, plan) values (p_church_id, p_plan)
  on conflict (church_id) do update set plan = excluded.plan;
  return v_name || ': plano ' || p_plan;
end;
$$;

create or replace function private.set_church_exemption(p_church_id uuid, p_exempt boolean) returns text
language plpgsql set search_path = '' as $$
declare
  v_name text := (select name from public.churches where id = p_church_id);
begin
  if v_name is null then
    raise exception 'igreja não encontrada';
  end if;
  insert into private.church_plans (church_id, exempt) values (p_church_id, p_exempt)
  on conflict (church_id) do update set exempt = excluded.exempt;
  return v_name || case when p_exempt then ': isenta, sem limite de vagas' else ': sem isenção' end;
end;
$$;

revoke execute on function private.set_church_plan(uuid, text), private.set_church_exemption(uuid, boolean)
  from public, anon, authenticated;

-- ---------------------------------------------------------------- funções chamadas pelo app

-- Redefine a do 002200: quem não é ADMIN da igreja só deixa o pedido. O retorno é o mesmo.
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
  if v_church is null then
    return null;
  end if;
  if private.is_church_admin(v_church) then
    update public.organizations set church_id = v_church where id = p_organization_id;
  else
    insert into private.church_requests (organization_id, church_id, requested_by)
    values (p_organization_id, v_church, auth.uid())
    on conflict (organization_id) do update
      set church_id = excluded.church_id, requested_by = excluded.requested_by, created_at = now();
  end if;
  return v_church;
end;
$$;

create or replace function public.organization_church_request(p_organization_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('church_id', c.id, 'name', c.name, 'created_at', r.created_at)
  from private.church_requests r join public.churches c on c.id = r.church_id
  where r.organization_id = p_organization_id and private.is_admin(r.organization_id);
$$;

create or replace function public.cancel_church_request(p_organization_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin(p_organization_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  delete from private.church_requests where organization_id = p_organization_id;
end;
$$;

-- Pedido de quem já não administra o ministério não aparece nem pode ser aprovado.
create or replace function public.church_requests(p_church_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.is_church_admin(p_church_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
        'organization_id', o.id, 'name', o.name, 'people', private.people_count(o.id),
        'new_seats', (select count(*) from public.members n
          where n.organization_id = o.id and n.removed_at is null and not exists (
            select 1 from public.members x join public.organizations xo on xo.id = x.organization_id
            where xo.church_id = p_church_id and x.user_id = n.user_id and x.removed_at is null)),
        'requested_by', m.name, 'created_at', r.created_at)
      order by r.created_at, o.id), '[]'::jsonb)
    from private.church_requests r
    join public.organizations o on o.id = r.organization_id
    join public.members m on m.organization_id = o.id and m.user_id = r.requested_by and m.role = 'ADMIN'
    where r.church_id = p_church_id);
end;
$$;

create or replace function public.approve_church_request(p_church_id uuid, p_organization_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.churches where id = p_church_id for no key update;
  if not private.is_church_admin(p_church_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform 1 from public.organizations where id = p_organization_id for no key update;
  -- Quem apaga o pedido leva: um cancelamento ao mesmo tempo não é atropelado.
  delete from private.church_requests r
    where r.organization_id = p_organization_id and r.church_id = p_church_id
      and private.is_admin_user(r.organization_id, r.requested_by);
  if not found then
    raise exception 'request_not_found';
  end if;
  update public.organizations set church_id = p_church_id where id = p_organization_id;
end;
$$;

create or replace function public.reject_church_request(p_church_id uuid, p_organization_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_church_admin(p_church_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  delete from private.church_requests where organization_id = p_organization_id and church_id = p_church_id;
  if not found then
    raise exception 'request_not_found';
  end if;
end;
$$;

create or replace function public.set_ministry_seats(p_organization_id uuid, p_seats integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_church uuid := (select church_id from public.organizations where id = p_organization_id);
  v_old integer;
  v_capacity integer;
begin
  -- A mesma trava das entradas de pessoas.
  perform pg_advisory_xact_lock(hashtextextended('limite-igreja' || v_church::text, 0));
  select church_seats into v_old from public.organizations
    where id = p_organization_id and church_id = v_church for no key update;
  if not found or not exists (select 1 from public.church_admins
      where church_id = v_church and user_id = auth.uid() and role in ('ADMIN', 'MEMBER')) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_seats is not null then
    -- O teto evita estourar a conta das somas.
    if p_seats < 0 or p_seats > 100000 then
      raise exception 'invalid_seats';
    end if;
    if p_seats < private.seats_used(p_organization_id) then
      raise exception 'seats_below_people';
    end if;
    -- Aumentar o que o ministério ocupa exige que caiba junto com os outros: de cada um, o maior
    -- entre o número fixo e o que já usa. Diminuir sempre pode.
    v_capacity := private.church_capacity(v_church);
    if p_seats > greatest(coalesce(v_old, 0), private.seats_used(p_organization_id))
       and p_seats + (select coalesce(sum(greatest(coalesce(church_seats, 0), private.seats_used(id))), 0)
         from public.organizations where church_id = v_church and id <> p_organization_id) > v_capacity then
      raise exception 'seats_exceed_capacity';
    end if;
  end if;
  update public.organizations set church_seats = p_seats where id = p_organization_id;
end;
$$;

-- Redefine a do 002200, com as vagas. available = vagas nem fixadas nem usadas.
-- De cada ministério conta o maior entre o número fixo e o que ele usa.
create or replace function public.my_churches() returns jsonb
language sql volatile security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id,
      'name', c.name,
      'code', case when a.role <> 'VIEWER' then k.code end,
      'role', a.role,
      'plan', coalesce(p.plan, 'free'),
      'exempt', coalesce(p.exempt, false),
      'capacity', private.church_capacity(c.id),
      'used', s.used,
      'reserved', s.reserved,
      'available', case when private.church_capacity(c.id) is not null
        then greatest(private.church_capacity(c.id) - s.taken, 0) end,
      'enforced', (select enforce from private.billing_settings),
      'total_people', (
        select count(distinct coalesce(m.user_id, m.id))
        from public.organizations o join public.members m on m.organization_id = o.id
        where o.church_id = c.id and m.removed_at is null),
      'organizations', (
        select coalesce(jsonb_agg(jsonb_build_object(
            'id', o.id,
            'name', o.name,
            'seats', o.church_seats,
            'used', private.seats_used(o.id),
            'people', private.people_count(o.id))
          order by o.name, o.id), '[]'::jsonb)
        from public.organizations o where o.church_id = c.id))
    order by c.name, c.id), '[]'::jsonb)
  from public.church_admins a
  join public.churches c on c.id = a.church_id
  join private.church_codes k on k.church_id = c.id
  left join private.church_plans p on p.church_id = c.id
  cross join lateral (
    select coalesce(sum(u.n), 0) as used,
      coalesce(sum(o.church_seats), 0) as reserved,
      coalesce(sum(greatest(coalesce(o.church_seats, 0), u.n)), 0) as taken
    from public.organizations o cross join lateral (select private.seats_used(o.id) as n) u
    where o.church_id = c.id) s
  where a.user_id = (select auth.uid());
$$;

-- Redefine a do 000800, dizendo de onde vem o limite. As permissões de execução continuam as mesmas.
create or replace function public.billing_status(p_organization_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_account private.billing_accounts%rowtype;
  v_result jsonb;
  v_church jsonb;
  v_limit integer;
  v_people integer;
  v_floor integer;
  v_room integer;
  v_grace timestamptz;
  v_source text := 'own';
begin
  if not private.is_member(p_organization_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_limit := private.people_limit(p_organization_id);
  v_people := private.people_count(p_organization_id);
  select until into v_grace from private.church_grace
    where organization_id = p_organization_id and until > now();
  select jsonb_build_object('id', c.id, 'name', c.name, 'seats', o.church_seats,
      'capacity', private.church_capacity(c.id), 'used', private.seats_used(o.id))
    into v_church
    from public.organizations o join public.churches c on c.id = o.church_id
    where o.id = p_organization_id;
  if v_grace is not null then
    v_source := 'grace';
  elsif v_church is not null then
    v_floor := private.own_floor(p_organization_id);
    v_room := private.church_room(p_organization_id);
    if v_floor < 2147483647 and (v_floor = 0 or v_room is null
        or v_room + v_people - private.seats_used(p_organization_id) > v_floor) then
      v_source := 'church';
    end if;
    -- Quando as vagas acabaram, o limite mostrado não fica abaixo de quem já está.
    if v_limit is not null then
      v_limit := greatest(v_limit, v_people);
    end if;
  end if;
  v_result := jsonb_build_object(
    'enforced', (select enforce from private.billing_settings),
    'plan', private.current_plan(p_organization_id),
    'limit', v_limit,
    'people', v_people,
    'exempt_until', private.exempt_until(p_organization_id),
    'can_manage_billing', private.is_admin(p_organization_id),
    'church', v_church,
    'limit_source', v_source,
    'grace_until', v_grace);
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

revoke execute on function public.join_church(uuid, text), public.organization_church_request(uuid),
  public.cancel_church_request(uuid), public.church_requests(uuid), public.approve_church_request(uuid, uuid),
  public.reject_church_request(uuid, uuid), public.set_ministry_seats(uuid, integer), public.my_churches()
  from public, anon;
grant execute on function public.join_church(uuid, text), public.organization_church_request(uuid),
  public.cancel_church_request(uuid), public.church_requests(uuid), public.approve_church_request(uuid, uuid),
  public.reject_church_request(uuid, uuid), public.set_ministry_seats(uuid, integer), public.my_churches()
  to authenticated;
