-- 4worship: pedir substituição sem indicar quem entra. Roda depois do arquivo 20261228002000.
-- Não apaga dados e pode ser rodado de novo. Se rodar o 000300, o 001000 ou o 001900 outra vez,
-- rode este em seguida.

alter table public.substitutions alter column substitute_member_id drop not null;

create or replace function public.request_substitution(
  p_event_member_id uuid,
  p_substitute_member_id uuid,
  p_reason text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_line public.event_members%rowtype;
  v_id uuid;
begin
  select * into v_line from public.event_members where id = p_event_member_id for update;
  if v_line.id is null or not private.is_own_member(v_line.member_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.events where id = v_line.event_id and status = 'PUBLISHED') then
    raise exception 'not_published';
  end if;
  if private.event_starts_at(v_line.event_id) <= now() then
    raise exception 'past_date';
  end if;
  -- Sem indicar ninguém (nulo), a liderança escolhe depois. Indicando, vale a regra de sempre.
  if p_substitute_member_id is not null then
    -- Precisa ter conta, porque é a própria pessoa que aceita.
    if p_substitute_member_id = v_line.member_id or not exists (
      select 1 from public.members
      where id = p_substitute_member_id and organization_id = v_line.organization_id and user_id is not null
    ) then
      raise exception 'invalid_substitute';
    end if;
    if exists (select 1 from public.event_members where event_id = v_line.event_id
               and member_id = p_substitute_member_id and instrument = v_line.instrument) then
      raise exception 'already_scheduled';
    end if;
  end if;
  if exists (select 1 from public.substitutions where event_member_id = v_line.id
             and status in ('PENDING', 'ACCEPTED')) then
    raise exception 'already_requested';
  end if;

  insert into public.substitutions (organization_id, event_id, event_member_id, requester_member_id,
    substitute_member_id, instrument)
  values (v_line.organization_id, v_line.event_id, v_line.id, v_line.member_id,
    p_substitute_member_id, v_line.instrument)
  returning id into v_id;
  if nullif(btrim(p_reason), '') is not null then
    insert into public.substitution_reasons (substitution_id, organization_id, member_id, reason)
    values (v_id, v_line.organization_id, v_line.member_id, left(btrim(p_reason), 500));
  end if;
  return v_id;
end;
$$;

create or replace function public.decide_substitution(p_substitution_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_sub public.substitutions%rowtype;
begin
  select * into v_sub from public.substitutions where id = p_substitution_id for update;
  if v_sub.id is null or not private.can_manage(v_sub.organization_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  -- Pedido sem pessoa indicada só pode ser recusado aqui; para aprovar, use assign_substitution.
  if p_approve is null or not (v_sub.status = 'ACCEPTED'
      or (v_sub.status = 'PENDING' and v_sub.substitute_member_id is null and not p_approve)) then
    raise exception 'invalid_status';
  end if;
  if p_approve and private.event_starts_at(v_sub.event_id) <= now() then
    raise exception 'past_date';
  end if;

  update public.substitutions
    set status = case when p_approve then 'APPROVED' else 'REJECTED' end,
        decided_at = now(),
        decided_by_member_id = (select id from public.members
          where organization_id = v_sub.organization_id and user_id = auth.uid())
    where id = v_sub.id;

  if p_approve then
    if exists (select 1 from public.event_members where event_id = v_sub.event_id
               and member_id = v_sub.substitute_member_id and instrument = v_sub.instrument) then
      raise exception 'already_scheduled';
    end if;
    update public.event_members
      set member_id = v_sub.substitute_member_id, status = 'CONFIRMED',
          responded_at = now(), notified_at = null
      where id = v_sub.event_member_id and member_id = v_sub.requester_member_id;
    if not found then raise exception 'roster_changed'; end if;
  end if;
end;
$$;

-- A liderança escolhe quem entra. A pessoa escolhida ainda precisa confirmar.
create or replace function public.assign_substitution(p_substitution_id uuid, p_member_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_sub public.substitutions%rowtype;
begin
  select * into v_sub from public.substitutions where id = p_substitution_id for update;
  if v_sub.id is null or not private.can_manage(v_sub.organization_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_sub.status <> 'PENDING' or v_sub.substitute_member_id is not null then
    raise exception 'invalid_status';
  end if;
  if private.event_starts_at(v_sub.event_id) <= now() then
    raise exception 'past_date';
  end if;
  if p_member_id is null or p_member_id = v_sub.requester_member_id or not exists (
    select 1 from public.members
    where id = p_member_id and organization_id = v_sub.organization_id and removed_at is null
  ) then
    raise exception 'invalid_substitute';
  end if;
  if exists (select 1 from public.event_members where event_id = v_sub.event_id
             and member_id = p_member_id and instrument = v_sub.instrument) then
    raise exception 'already_scheduled';
  end if;

  -- Antes de mexer na escala: a troca de pessoa cancela os pedidos ainda em aberto.
  update public.substitutions
    set status = 'APPROVED', substitute_member_id = p_member_id, decided_at = now(),
        decided_by_member_id = (select id from public.members
          where organization_id = v_sub.organization_id and user_id = auth.uid())
    where id = v_sub.id;
  update public.event_members
    set member_id = p_member_id, status = 'PENDING', responded_at = null, notified_at = null
    where id = v_sub.event_member_id and member_id = v_sub.requester_member_id;
  if not found then raise exception 'roster_changed'; end if;
end;
$$;
revoke execute on function public.assign_substitution(uuid, uuid) from public, anon;
grant execute on function public.assign_substitution(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------- aviso no celular
-- Igual à do 001900; pedido sem pessoa indicada avisa a liderança.

create or replace function public.push_targets(
  p_secret text,
  p_kind text,
  p_id uuid default null,
  p_token text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
  v_event uuid;
  v_line public.event_members%rowtype;
  v_sub public.substitutions%rowtype;
  v_members uuid[] := '{}';
  v_to_managers boolean := false;
  v_title text;
  v_body text;
  v_draft boolean;
begin
  perform private.check_push_secret(p_secret);

  if p_kind = 'event_published' then
    select organization_id, id into v_org, v_event from public.events where id = p_id and status = 'PUBLISHED';
    if v_org is null or not private.can_manage(v_org) then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
    v_members := array(select member_id from public.event_members where event_id = v_event);
    v_title := 'Nova escala';

  elsif p_kind in ('rsvp_declined', 'rsvp_link_declined') then
    select * into v_line from public.event_members
      where id = case when p_kind = 'rsvp_declined' then p_id else private.rsvp_line(p_token) end
        and status = 'DECLINED';
    if v_line.id is null or (p_kind = 'rsvp_declined' and not private.is_own_member(v_line.member_id)) then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
    v_org := v_line.organization_id;
    v_event := v_line.event_id;
    v_to_managers := true;
    -- O motivo nunca vai na notificação.
    select m.name || ' não poderá ir (' || v_line.instrument || ')' into v_title
      from public.members m where m.id = v_line.member_id;

  elsif p_kind = 'function_changed' then
    -- Só a liderança, e só enquanto a pessoa ainda não respondeu à mudança.
    select em.* into v_line from public.event_members em
      join public.events e on e.id = em.event_id
      where em.id = p_id and em.previous_instrument is not null
        and e.status = 'PUBLISHED' and private.event_starts_at(e.id) > now();
    if v_line.id is null or not private.can_manage(v_line.organization_id) then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
    v_org := v_line.organization_id;
    v_event := v_line.event_id;
    v_members := array[v_line.member_id];
    v_title := 'Sua função mudou para ' || v_line.instrument || ': confirme de novo';

  elsif p_kind in ('substitution_requested', 'substitution_accepted', 'substitution_decided') then
    select * into v_sub from public.substitutions where id = p_id;
    v_org := v_sub.organization_id;
    v_event := v_sub.event_id;
    if p_kind = 'substitution_requested' and v_sub.status = 'PENDING'
       and private.is_own_member(v_sub.requester_member_id) then
      -- Sem pessoa indicada, quem resolve é a liderança.
      if v_sub.substitute_member_id is null then
        v_to_managers := true;
      else
        v_members := array[v_sub.substitute_member_id];
      end if;
      v_title := 'Pedido de substituição';
    elsif p_kind = 'substitution_accepted' and v_sub.status = 'ACCEPTED'
       and private.is_own_member(v_sub.substitute_member_id) then
      v_to_managers := true;
      v_title := 'Substituição aguardando aprovação';
    elsif p_kind = 'substitution_decided' and v_sub.status in ('APPROVED', 'REJECTED')
       and private.can_manage(v_org) then
      v_members := array[v_sub.requester_member_id, v_sub.substitute_member_id];
      v_title := case when v_sub.status = 'APPROVED' then 'Substituição aprovada' else 'Substituição recusada' end;
    else
      raise exception 'not_allowed' using errcode = '42501';
    end if;
  else
    raise exception 'invalid_kind';
  end if;

  select e.title || ' · ' || to_char(e.date, 'DD/MM') || ' às ' || to_char(e.time, 'HH24:MI'), e.status = 'DRAFT'
    into v_body, v_draft from public.events e where e.id = v_event;

  return jsonb_build_object(
    'title', left(v_title, 120),
    'body', left(v_body, 250),
    'event_id', v_event,
    'targets', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from public.push_subscriptions s
      where s.user_id in (
        select m.user_id from public.members m
        where m.organization_id = v_org and m.user_id is not null
          and (m.id = any (v_members) or (v_to_managers and m.role in ('ADMIN', 'TEAM_LEADER')))
          -- Escala em rascunho: o título e a data só saem para a liderança.
          and (m.role in ('ADMIN', 'TEAM_LEADER') or not v_draft)
      )), '[]'::jsonb));
end;
$$;
