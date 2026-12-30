-- Um ministério pede mais vagas à igreja. Precisa da 002300. Não apaga dados e pode ser rodado de novo.
-- Vale mesmo com a cobrança desligada.

-- Um por ministério: o pendente ou o último respondido.
create table if not exists private.seat_requests (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  church_id uuid not null references public.churches (id) on delete cascade,
  amount integer not null check (amount between 1 and 1000),
  note text check (char_length(note) <= 200),
  requested_by uuid references auth.users (id) on delete set null,
  status text not null default 'PENDING' check (status in ('PENDING', 'APPROVED', 'DECLINED')),
  granted integer check (granted between 1 and 1000),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index if not exists seat_requests_por_igreja on private.seat_requests (church_id);
alter table private.seat_requests enable row level security;
revoke all on private.seat_requests from public, anon, authenticated;

-- Sair, ser desligado ou a igreja ser desfeita apaga o pedido.
create or replace function private.drop_seat_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.seat_requests where organization_id = new.id;
  return null;
end;
$$;
revoke execute on function private.drop_seat_request() from public, anon, authenticated;
create or replace trigger organizations_pedido_de_vagas after update of church_id on public.organizations
  for each row when (old.church_id is distinct from new.church_id) execute function private.drop_seat_request();

-- ---------------------------------------------------------------- o ministério

create or replace function public.request_more_seats(p_organization_id uuid, p_amount integer, p_note text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_church uuid;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not private.is_admin(p_organization_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select church_id into v_church from public.organizations where id = p_organization_id for no key update;
  if v_church is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_amount is null or p_amount not between 1 and 1000 then
    raise exception 'invalid_seats';
  end if;
  if char_length(v_note) > 200 then
    raise exception 'invalid_note';
  end if;
  if private.church_capacity(v_church) is null then
    raise exception 'church_unlimited';
  end if;
  insert into private.seat_requests (organization_id, church_id, amount, note, requested_by)
  values (p_organization_id, v_church, p_amount, v_note, auth.uid())
  on conflict (organization_id) do update set church_id = excluded.church_id, amount = excluded.amount,
    note = excluded.note, requested_by = excluded.requested_by, status = 'PENDING', granted = null,
    created_at = now(), decided_at = null;
end;
$$;

create or replace function public.organization_seat_request(p_organization_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('amount', r.amount, 'note', r.note, 'status', r.status, 'granted', r.granted,
    'created_at', r.created_at, 'decided_at', r.decided_at)
  from private.seat_requests r
  where r.organization_id = p_organization_id and private.is_admin(r.organization_id);
$$;

-- Cancela o pedido pendente ou dispensa o resultado.
create or replace function public.cancel_seat_request(p_organization_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin(p_organization_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  delete from private.seat_requests where organization_id = p_organization_id;
end;
$$;

-- ---------------------------------------------------------------- a igreja

-- Pedidos pendentes; qualquer papel na igreja vê.
create or replace function public.seat_requests(p_church_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.in_church(p_church_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
        'organization_id', o.id, 'name', o.name, 'amount', r.amount, 'note', r.note,
        'requested_by', (select m.name from public.members m
          where m.organization_id = o.id and m.user_id = r.requested_by),
        'seats', o.church_seats, 'used', private.seats_used(o.id), 'created_at', r.created_at)
      order by r.created_at, o.id), '[]'::jsonb)
    from private.seat_requests r
    join public.organizations o on o.id = r.organization_id and o.church_id = r.church_id
    where r.church_id = p_church_id and r.status = 'PENDING');
end;
$$;

-- p_seats = quantas vagas a mais são concedidas (no máximo as pedidas). Se não couber, nada muda
-- e o pedido continua pendente.
create or replace function public.approve_seat_request(p_organization_id uuid, p_seats integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_church uuid := (select church_id from public.organizations where id = p_organization_id);
  v_base integer;
  v_amount integer;
begin
  -- As mesmas travas, na mesma ordem, de set_ministry_seats.
  perform pg_advisory_xact_lock(hashtextextended('limite-igreja' || v_church::text, 0));
  select church_seats into v_base from public.organizations
    where id = p_organization_id and church_id = v_church for no key update;
  if not found or not exists (select 1 from public.church_admins
      where church_id = v_church and user_id = auth.uid() and role in ('ADMIN', 'MEMBER')) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select amount into v_amount from private.seat_requests
    where organization_id = p_organization_id and church_id = v_church and status = 'PENDING' for update;
  if v_amount is null then
    raise exception 'request_not_found';
  end if;
  if p_seats is null or p_seats not between 1 and v_amount then
    raise exception 'invalid_seats';
  end if;
  -- Sem limite na igreja, fixar um número só restringiria o ministério.
  if private.church_capacity(v_church) is null then
    raise exception 'church_unlimited';
  end if;
  -- O fixo atual ou, dividindo as livres, o que já usa; nunca menos do que usa.
  perform public.set_ministry_seats(p_organization_id,
    greatest(coalesce(v_base, 0), private.seats_used(p_organization_id)) + p_seats);
  update private.seat_requests set status = 'APPROVED', granted = p_seats, decided_at = now()
    where organization_id = p_organization_id;
end;
$$;

create or replace function public.decline_seat_request(p_organization_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_church uuid := (select church_id from public.organizations where id = p_organization_id);
begin
  if not exists (select 1 from public.church_admins
      where church_id = v_church and user_id = auth.uid() and role in ('ADMIN', 'MEMBER')) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update private.seat_requests set status = 'DECLINED', granted = null, decided_at = now()
    where organization_id = p_organization_id and church_id = v_church and status = 'PENDING';
  if not found then
    raise exception 'request_not_found';
  end if;
end;
$$;

revoke execute on function public.request_more_seats(uuid, integer, text), public.organization_seat_request(uuid),
  public.cancel_seat_request(uuid), public.seat_requests(uuid), public.approve_seat_request(uuid, integer),
  public.decline_seat_request(uuid) from public, anon;
grant execute on function public.request_more_seats(uuid, integer, text), public.organization_seat_request(uuid),
  public.cancel_seat_request(uuid), public.seat_requests(uuid), public.approve_seat_request(uuid, integer),
  public.decline_seat_request(uuid) to authenticated;
