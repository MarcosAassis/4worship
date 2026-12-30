-- Número de vagas sob medida para uma igreja. Só o dono do projeto usa, pelo SQL Editor.
-- Vazio = vale o plano ou a isenção, como antes. Não apaga dados e pode ser rodado de novo.
-- Se a 002300 for rodada de novo, rode este arquivo em seguida.

alter table private.church_plans
  add column if not exists seats integer check (seats between 1 and 100000);

-- Capacidade da igreja; null = sem limite. O número sob medida vale antes do plano e da isenção.
create or replace function private.church_capacity(p_church uuid) returns integer
language sql volatile security definer set search_path = '' as $$
  select case
    when p.seats is not null then p.seats
    when p.exempt or p.plan = 'unlimited' then null
    when p.plan = 'up_to_25' then 25
    else 10
  end
  from (select 1) x left join private.church_plans p on p.church_id = p_church;
$$;

create or replace function private.set_church_seats(p_church_id uuid, p_seats integer) returns text
language plpgsql set search_path = '' as $$
declare
  v_name text := (select name from public.churches where id = p_church_id);
begin
  if v_name is null then
    raise exception 'igreja não encontrada';
  end if;
  insert into private.church_plans (church_id, seats) values (p_church_id, p_seats)
  on conflict (church_id) do update set seats = excluded.seats;
  return v_name || coalesce(': ' || p_seats || ' vagas', ': sem número sob medida');
end;
$$;

revoke execute on function private.church_capacity(uuid), private.set_church_seats(uuid, integer)
  from public, anon, authenticated;
