-- 4worship: aviso no celular de ensaio marcado/alterado/cancelado, de recado novo em Avisos e
-- lembrete na véspera (culto e ensaio). Roda depois do 001600.
-- Não apaga registros da equipe e pode ser rodado de novo.
-- push_targets (001000) não muda.

-- ---------------------------------------------------------------- guardado só para não repetir

-- O que já foi avisado sobre o ensaio de cada escala publicada.
create table if not exists private.push_marks (
  event_id uuid primary key references public.events (id) on delete cascade,
  announced jsonb,
  changed_by uuid references auth.users (id) on delete set null,
  changed_at timestamptz not null default now()
);
-- Um aviso por pessoa, assunto e dia.
create table if not exists private.push_sent (
  kind text not null,
  ref uuid not null,
  day date not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (kind, ref, day, user_id)
);
-- Passe de uso único que o agendamento entrega ao servidor. Só o resumo fica guardado.
create table if not exists private.push_tickets (
  ticket_hash bytea primary key,
  expires_at timestamptz not null
);
-- Endereço do servidor que o agendamento chama. Não é segredo.
create table if not exists private.push_settings (
  id boolean primary key default true check (id),
  server_url text not null
);
insert into private.push_settings (server_url) values ('https://fourworship.onrender.com')
on conflict (id) do nothing;

alter table private.push_marks enable row level security;
alter table private.push_sent enable row level security;
alter table private.push_tickets enable row level security;
alter table private.push_settings enable row level security;
revoke all on private.push_marks, private.push_sent, private.push_tickets, private.push_settings
  from public, anon, authenticated;

-- Só para trocar de endereço: select private.set_server_url('https://...');  ('' desliga os lembretes)
create or replace function private.set_server_url(p_url text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_url text := rtrim(btrim(coalesce(p_url, '')), '/');
begin
  if v_url <> '' and v_url !~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?$'
     and v_url !~ '^http://(localhost|host\.docker\.internal|127\.0\.0\.1|172\.[0-9.]+)(:[0-9]+)?$' then
    raise exception 'invalid_url';
  end if;
  update private.push_settings set server_url = v_url;
end;
$$;

-- ---------------------------------------------------------------- ensaio

create or replace function private.rehearsal_state(p_date date, p_time time, p_location text) returns jsonb
language sql immutable set search_path = '' as $$
  select case when p_date is not null then
    jsonb_build_object('date', p_date, 'time', to_char(p_time, 'HH24:MI'), 'location', coalesce(p_location, '')) end;
$$;

-- Ao publicar, o ensaio vai no convite: é o ponto de partida. Depois, a marca guarda o que a
-- equipe já sabe até o aviso sair; voltar ao que era antes não avisa nada.
create or replace function private.mark_rehearsal() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_new jsonb := private.rehearsal_state(new.rehearsal_date, new.rehearsal_time, new.rehearsal_location);
  v_old jsonb;
begin
  if new.status <> 'PUBLISHED' then
    delete from private.push_marks where event_id = new.id;
  elsif tg_op = 'INSERT' or old.status <> 'PUBLISHED' then
    insert into private.push_marks (event_id, announced) values (new.id, v_new)
    on conflict (event_id) do update set announced = excluded.announced;
  else
    v_old := private.rehearsal_state(old.rehearsal_date, old.rehearsal_time, old.rehearsal_location);
    if v_old is distinct from v_new then
      insert into private.push_marks (event_id, announced, changed_by) values (new.id, v_old, auth.uid())
      on conflict (event_id) do update set changed_by = excluded.changed_by, changed_at = now();
    end if;
  end if;
  return null;
end;
$$;
create or replace trigger events_marca_ensaio
  after insert or update of status, rehearsal_date, rehearsal_time, rehearsal_location on public.events
  for each row execute function private.mark_rehearsal();

-- "30/12 às 20:00, Sala 2"
create or replace function private.rehearsal_text(p_date date, p_time time, p_location text) returns text
language sql immutable set search_path = '' as $$
  select to_char(p_date, 'DD/MM') || coalesce(' às ' || to_char(p_time, 'HH24:MI'), '')
    || coalesce(', ' || nullif(btrim(p_location), ''), '');
$$;

create or replace function private.push_message(p_title text, p_body text, p_event uuid, p_users uuid[])
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'title', left(p_title, 120), 'body', left(p_body, 250), 'event_id', p_event,
    'targets', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from public.push_subscriptions s where s.user_id = any (p_users)), '[]'::jsonb));
$$;

-- A mudança de ensaio ainda não avisada, marcando como avisada. null = nada a dizer.
create or replace function private.claim_rehearsal(p_event uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_mark private.push_marks%rowtype;
  v_event public.events%rowtype;
  v_now jsonb;
  v_today date;
begin
  -- Dois pedidos ao mesmo tempo: o segundo espera e já encontra avisado.
  select * into v_mark from private.push_marks where event_id = p_event for update;
  if not found then return null; end if;
  select * into v_event from public.events where id = p_event;
  if v_event.status <> 'PUBLISHED' or private.event_starts_at(p_event) <= now() then return null; end if;
  v_now := private.rehearsal_state(v_event.rehearsal_date, v_event.rehearsal_time, v_event.rehearsal_location);
  if v_now is not distinct from v_mark.announced then return null; end if;
  update private.push_marks set announced = v_now where event_id = p_event;
  -- Ensaio que já passou (arrumação de cadastro) não avisa.
  v_today := private.today(v_event.organization_id);
  if coalesce(v_event.rehearsal_date, (v_mark.announced ->> 'date')::date) < v_today then return null; end if;

  return private.push_message(
    case when v_now is null then 'Ensaio cancelado'
      when v_mark.announced is null then 'Ensaio marcado'
      else 'Ensaio alterado' end,
    v_event.title || ' · ' || to_char(v_event.date, 'DD/MM')
      || coalesce(' · Ensaio: ' || private.rehearsal_text(
        v_event.rehearsal_date, v_event.rehearsal_time, v_event.rehearsal_location), ''),
    p_event,
    array(
      select distinct m.user_id from public.event_members em
      join public.members m on m.id = em.member_id
      where em.event_id = p_event and m.user_id is not null and m.removed_at is null
        and m.user_id is distinct from v_mark.changed_by));
end;
$$;

-- Chamada pelo servidor com o login de quem mudou o ensaio.
create or replace function public.push_rehearsal(p_secret text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
begin
  perform private.check_push_secret(p_secret);
  select organization_id into v_org from public.events where id = p_id and status = 'PUBLISHED';
  if v_org is null or not private.can_manage(v_org) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return coalesce(private.claim_rehearsal(p_id), private.push_message('', '', p_id, '{}'));
end;
$$;

-- ---------------------------------------------------------------- recado novo

-- Só o autor, logo depois de publicar, e uma vez só.
create or replace function public.push_notice(p_secret text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_notice public.notices%rowtype;
  v_group text;
  v_first integer;
begin
  perform private.check_push_secret(p_secret);
  select * into v_notice from public.notices where id = p_id and created_at > now() - interval '1 hour';
  if v_notice.id is null or not private.can_manage(v_notice.organization_id)
     or not coalesce(private.is_own_member(v_notice.author_member_id), false) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  insert into private.push_sent (kind, ref, day, user_id)
  values ('notice', p_id, v_notice.created_at::date, auth.uid())
  on conflict do nothing;
  get diagnostics v_first = row_count;
  select name into v_group from public.organizations where id = v_notice.organization_id;
  return private.push_message(
    'Novo aviso · ' || v_group,
    case when char_length(v_notice.body) > 140 then left(v_notice.body, 139) || '…' else v_notice.body end,
    null,
    case when v_first = 0 then '{}'::uuid[] else array(
      select m.user_id from public.members m
      where m.organization_id = v_notice.organization_id and m.user_id is not null
        and m.removed_at is null and m.user_id <> auth.uid()) end);
end;
$$;

-- ---------------------------------------------------------------- lembrete da véspera

-- Quem ainda falta lembrar agora: das 18:00 às 22:00 da véspera, no fuso da igreja.
create or replace function private.reminder_candidates()
returns table (kind text, event_id uuid, day date, user_id uuid)
language sql stable security definer set search_path = '' as $$
  with due as (
    select e.id, 'event' as kind, e.date as day
    from public.events e join public.organizations o on o.id = e.organization_id
    where e.status = 'PUBLISHED' and e.date = (now() at time zone o.time_zone)::date + 1
      and (now() at time zone o.time_zone)::time >= '18:00' and (now() at time zone o.time_zone)::time < '22:00'
    union all
    -- Ensaio no mesmo dia do culto já vai no lembrete do culto.
    select e.id, 'rehearsal', e.rehearsal_date
    from public.events e join public.organizations o on o.id = e.organization_id
    where e.status = 'PUBLISHED' and e.rehearsal_date = (now() at time zone o.time_zone)::date + 1
      and e.rehearsal_date < e.date
      and (now() at time zone o.time_zone)::time >= '18:00' and (now() at time zone o.time_zone)::time < '22:00'
  )
  select distinct d.kind, d.id, d.day, m.user_id
  from due d
  join public.event_members em on em.event_id = d.id and em.status <> 'DECLINED'
  join public.members m on m.id = em.member_id and m.user_id is not null and m.removed_at is null
  where exists (select 1 from public.push_subscriptions s where s.user_id = m.user_id)
    and not exists (select 1 from private.push_sent x
      where x.kind = d.kind and x.ref = d.id and x.day = d.day and x.user_id = m.user_id);
$$;

-- Mudança de ensaio que o app não chegou a avisar (fechou antes), parada há 3 minutos.
create or replace function private.pending_rehearsals() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select k.event_id from private.push_marks k join public.events e on e.id = k.event_id
  where e.status = 'PUBLISHED' and k.changed_by is not null and k.changed_at < now() - interval '3 minutes'
    and k.announced is distinct from
      private.rehearsal_state(e.rehearsal_date, e.rehearsal_time, e.rehearsal_location)
    and private.event_starts_at(e.id) > now();
$$;

-- O servidor busca tudo o que está na hora. Quem sai daqui já fica marcado como avisado: uma
-- nova tentativa não repete.
create or replace function public.push_sweep(p_secret text, p_ticket text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_messages jsonb := '[]';
  v_one jsonb;
  v_row record;
  v_event public.events%rowtype;
begin
  perform private.check_push_secret(p_secret);
  delete from private.push_tickets
    where ticket_hash = private.token_hash(p_ticket) and expires_at > now();
  if not found then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  for v_row in
    with claimed as (
      insert into private.push_sent (kind, ref, day, user_id)
      select c.kind, c.event_id, c.day, c.user_id from private.reminder_candidates() c
      order by c.event_id, c.kind limit 300
      on conflict do nothing
      returning push_sent.kind, push_sent.ref, push_sent.user_id
    )
    select kind, ref, array_agg(user_id) as users from claimed group by kind, ref
  loop
    select * into v_event from public.events where id = v_row.ref;
    if v_row.kind = 'event' then
      v_one := private.push_message(
        'Lembrete: é amanhã',
        v_event.title || ' · ' || to_char(v_event.date, 'DD/MM') || ' às ' || to_char(v_event.time, 'HH24:MI')
          || case when v_event.rehearsal_date > private.today(v_event.organization_id)
              then ' · Ensaio: ' || private.rehearsal_text(
                v_event.rehearsal_date, v_event.rehearsal_time, v_event.rehearsal_location)
              else '' end,
        v_row.ref, v_row.users);
    else
      v_one := private.push_message(
        'Lembrete: ensaio amanhã',
        v_event.title || ' (' || to_char(v_event.date, 'DD/MM') || ') · Ensaio: '
          || private.rehearsal_text(
            v_event.rehearsal_date, v_event.rehearsal_time, v_event.rehearsal_location),
        v_row.ref, v_row.users);
    end if;
    v_messages := v_messages || v_one;
  end loop;

  for v_row in select p as id from private.pending_rehearsals() p limit 50 loop
    v_one := private.claim_rehearsal(v_row.id);
    if v_one is not null then v_messages := v_messages || v_one; end if;
  end loop;
  return v_messages;
end;
$$;

-- Roda a cada 5 minutos. Só chama o servidor quando há o que enviar (no plano gratuito ele dorme;
-- se a primeira chamada se perder enquanto ele acorda, a próxima resolve).
create or replace function private.push_tick() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_ticket text;
begin
  delete from private.push_tickets where expires_at <= now();
  delete from private.push_sent where sent_at < now() - interval '30 days';
  -- O histórico do agendamento cresceria sem fim (uma linha a cada 5 minutos).
  begin
    execute 'delete from cron.job_run_details where end_time < now() - interval ''7 days''
      and jobid in (select jobid from cron.job where jobname = ''4worship-avisos'')';
  exception when others then null;
  end;
  select server_url into v_url from private.push_settings;
  if coalesce(v_url, '') = '' then return; end if;
  if not exists (select 1 from private.reminder_candidates())
     and not exists (select 1 from private.pending_rehearsals()) then
    return;
  end if;
  v_ticket := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into private.push_tickets values (private.token_hash(v_ticket), now() + interval '15 minutes');
  execute 'select net.http_post(url := $1, body := $2, timeout_milliseconds := 60000)'
    using v_url || '/api/push/sweep', jsonb_build_object('ticket', v_ticket);
end;
$$;

-- ---------------------------------------------------------------- quem pode executar

revoke execute on function private.set_server_url(text), private.rehearsal_state(date, time, text),
  private.mark_rehearsal(), private.rehearsal_text(date, time, text),
  private.push_message(text, text, uuid, uuid[]), private.claim_rehearsal(uuid),
  private.reminder_candidates(), private.pending_rehearsals(), private.push_tick()
  from public, anon, authenticated;
revoke execute on function public.push_rehearsal(text, uuid), public.push_notice(text, uuid),
  public.push_sweep(text, text) from public, anon, authenticated;
grant execute on function public.push_rehearsal(text, uuid), public.push_notice(text, uuid) to authenticated;
-- O agendamento não tem login: valem o segredo do servidor e o passe de uso único.
grant execute on function public.push_sweep(text, text) to anon;

-- ---------------------------------------------------------------- agendamento
-- Sem pg_cron ou pg_net, o resto do arquivo vale; a linha 29 do conferir.sql fica "false".

do $$
begin
  create extension if not exists pg_cron;
  create extension if not exists pg_net;
  perform cron.schedule('4worship-avisos', '*/5 * * * *', 'select private.push_tick()');
exception when others then
  raise notice 'lembretes não agendados (pg_cron/pg_net): %', sqlerrm;
end;
$$;

notify pgrst, 'reload schema';
