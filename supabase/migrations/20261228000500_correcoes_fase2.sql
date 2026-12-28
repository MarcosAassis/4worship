-- 4worship, Fase 2: correções da revisão. Roda depois do arquivo 20261228000400.
-- Não apaga dados e pode ser rodado de novo. Se rodar o 000300 outra vez, rode este em seguida.

-- ---------------------------------------------------------------- limite de envio de e-mail
-- Conta ou igreja com menos de 7 dias tem cota bem menor, e o limite por destinatário
-- vale entre contas. As contas novas têm um balde próprio por destinatário: criar
-- várias contas não multiplica os envios nem bloqueia os convites das igrejas antigas.

alter table private.email_sends add column if not exists is_new boolean not null default true;
create index if not exists email_sends_por_destinatario on private.email_sends (recipient_hash, sent_at);
create index if not exists email_sends_por_igreja on private.email_sends (organization_id, sent_at);

create or replace function public.reserve_email(
  p_organization_id uuid,
  p_event_member_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_user auth.users%rowtype;
  v_email text;
  v_name text;
  v_hash bytea;
  v_new boolean;
  v_limit integer;
  v_since timestamptz := now() - interval '1 day';
begin
  if not private.can_manage(p_organization_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_user from auth.users where id = v_uid;
  if v_user.email_confirmed_at is null then
    raise exception 'email_not_confirmed' using errcode = '42501';
  end if;

  if p_event_member_id is null then
    v_email := v_user.email;
    select name into v_name from public.members
      where organization_id = p_organization_id and user_id = v_uid;
  else
    select m.email, m.name into v_email, v_name
    from public.event_members em
    join public.events e on e.id = em.event_id
    join public.members m on m.id = em.member_id
    where em.id = p_event_member_id and em.organization_id = p_organization_id
      and e.status = 'PUBLISHED' and private.event_starts_at(e.id) > now();
    if not found then
      return jsonb_build_object('ok', false, 'error', 'not_sendable');
    end if;
  end if;
  if coalesce(v_email, '') !~ '^[^[:space:]@<>,;]+@[^[:space:]@<>,;]+\.[^[:space:]@<>,;]+$' then
    return jsonb_build_object('ok', false, 'error', 'no_email');
  end if;
  v_hash := sha256(convert_to(lower(v_email), 'UTF8'));

  v_new := v_user.created_at > now() - interval '7 days' or exists (
    select 1 from public.organizations where id = p_organization_id and created_at > now() - interval '7 days');
  v_limit := case when v_new then 30 else 200 end;

  perform pg_advisory_xact_lock(hashtextextended('email-conta' || v_uid::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('email-igreja' || p_organization_id::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('email-destino' || encode(v_hash, 'hex'), 0));
  delete from private.email_sends where sent_at < v_since;

  if (select count(*) from private.email_sends where user_id = v_uid and sent_at >= v_since) >= v_limit
     or (select count(*) from private.email_sends
         where organization_id = p_organization_id and sent_at >= v_since) >= v_limit then
    return jsonb_build_object('ok', false, 'error', 'daily_limit');
  end if;
  -- Mesmo endereço: 5 por dia somando todas as contas novas; nas demais, 10 por conta e 20 no total.
  if (select count(*) from private.email_sends
      where recipient_hash = v_hash and is_new = v_new and sent_at >= v_since)
       >= (case when v_new then 5 else 20 end)
     or (select count(*) from private.email_sends
         where recipient_hash = v_hash and user_id = v_uid and sent_at >= v_since) >= 10 then
    return jsonb_build_object('ok', false, 'error', 'recipient_limit');
  end if;

  insert into private.email_sends (user_id, organization_id, recipient_hash, is_new)
  values (v_uid, p_organization_id, v_hash, v_new);
  return jsonb_build_object('ok', true, 'email', v_email, 'name', v_name);
end;
$$;

-- ---------------------------------------------------------------- resposta só antes do culto
-- A liderança continua podendo alterar a presença a qualquer momento.

create or replace function public.respond_to_event(
  p_event_member_id uuid,
  p_status public.attendance_status,
  p_reason text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_line public.event_members%rowtype;
begin
  if p_status is null or p_status = 'PENDING' then
    raise exception 'invalid_status';
  end if;
  select * into v_line from public.event_members where id = p_event_member_id for update;
  if v_line.id is null or not private.is_own_member(v_line.member_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if private.event_starts_at(v_line.event_id) <= now() and not private.can_manage(v_line.organization_id) then
    raise exception 'event_started';
  end if;
  update public.event_members
    set status = p_status,
        decline_reason = case when p_status = 'DECLINED' then left(nullif(btrim(p_reason), ''), 500) end,
        responded_at = now()
    where id = v_line.id;
end;
$$;

-- "Não pode" é aviso: a falta registrada antes sai.
create or replace function private.clear_no_show() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.roster_private set no_show_at = null, no_show_by_member_id = null
    where event_member_id = new.id;
  return null;
end;
$$;
create or replace trigger event_members_falta after update of status on public.event_members
  for each row when (new.status = 'DECLINED') execute function private.clear_no_show();

update public.roster_private p set no_show_at = null, no_show_by_member_id = null
  from public.event_members em
  where em.id = p.event_member_id and em.status = 'DECLINED' and p.no_show_at is not null;

revoke execute on function private.clear_no_show() from public, anon, authenticated;
