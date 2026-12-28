-- 4worship, Fase 2: link de confirmação, período de restrições, substituição,
-- notificações, envio de e-mail e datas. Roda depois dos três arquivos anteriores.
-- Não apaga dados e pode ser rodado de novo.

-- ---------------------------------------------------------------- datas e fuso

alter table public.organizations
  add column if not exists time_zone text not null default 'America/Sao_Paulo';
grant update (time_zone) on public.organizations to authenticated;

create or replace function private.check_time_zone() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.time_zone) then
    raise exception 'invalid_time_zone';
  end if;
  return new;
end;
$$;
create or replace trigger organizations_fuso before insert or update of time_zone on public.organizations
  for each row execute function private.check_time_zone();

-- Instante em que o culto começa, no fuso da igreja.
create or replace function private.event_starts_at(p_event uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select (e.date + e.time) at time zone o.time_zone
  from public.events e join public.organizations o on o.id = e.organization_id
  where e.id = p_event;
$$;

create or replace function private.today(p_org uuid) returns date
language sql stable security definer set search_path = '' as $$
  select (now() at time zone o.time_zone)::date from public.organizations o where o.id = p_org;
$$;

-- ---------------------------------------------------------------- publicação

alter table public.events add column if not exists published_at timestamptz;
update public.events set published_at = created_at where published_at is null and status <> 'DRAFT';

create or replace function private.guard_publication() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_past boolean := new.date < private.today(new.organization_id);
begin
  if tg_op = 'INSERT' then
    -- Histórico importado: culto que já passou entra como concluído.
    if new.status = 'PUBLISHED' and v_past then new.status := 'COMPLETED'; end if;
  else
    -- Uma cópia antiga da tela não devolve a escala para rascunho: use unpublish_event.
    if old.status <> 'DRAFT' and new.status = 'DRAFT'
       and coalesce(current_setting('app.unpublish', true), '') <> new.id::text then
      new.status := old.status;
    end if;
    if new.status = 'PUBLISHED' and v_past and (old.status <> 'PUBLISHED' or new.date <> old.date) then
      raise exception 'past_date';
    end if;
  end if;

  if new.status = 'DRAFT' then
    new.published_at := null;
  elsif tg_op = 'INSERT' then
    new.published_at := now();
  else
    new.published_at := coalesce(old.published_at, now());
  end if;
  return new;
end;
$$;
create or replace trigger events_publicacao before insert or update of status, date on public.events
  for each row execute function private.guard_publication();

create or replace function public.unpublish_event(p_event_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from public.events where id = p_event_id;
  if v_org is null or not private.can_manage(v_org) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform set_config('app.unpublish', p_event_id::text, true);
  update public.events set status = 'DRAFT' where id = p_event_id;
  perform set_config('app.unpublish', '', true);
end;
$$;

-- ---------------------------------------------------------------- link de confirmação
-- Só o resumo (hash) do código é guardado. Ninguém lê esta tabela pela API.

create table if not exists private.rsvp_tokens (
  token_hash bytea primary key,
  event_member_id uuid not null references public.event_members (id) on delete cascade,
  -- Se a linha da escala passar para outra pessoa ou função, o link morre.
  member_id uuid not null,
  instrument text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '90 days'
);
create index if not exists rsvp_tokens_por_linha on private.rsvp_tokens (event_member_id, created_at);
alter table private.rsvp_tokens enable row level security;

create or replace function private.token_hash(p_token text) returns bytea
language sql immutable set search_path = '' as $$
  select sha256(convert_to(coalesce(p_token, ''), 'UTF8'));
$$;

-- Devolve o código uma única vez. Vale até o culto começar, no máximo 90 dias.
create or replace function public.create_rsvp_link(p_event_member_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_line public.event_members%rowtype;
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  select * into v_line from public.event_members where id = p_event_member_id for update;
  if v_line.id is null or not private.can_manage(v_line.organization_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if private.event_starts_at(v_line.event_id) <= now() then
    raise exception 'past_date';
  end if;

  insert into private.rsvp_tokens (token_hash, event_member_id, member_id, instrument)
  values (private.token_hash(v_token), v_line.id, v_line.member_id, v_line.instrument);

  -- Guarda no máximo 5 links por linha (reenvios).
  delete from private.rsvp_tokens where event_member_id = v_line.id and (expires_at < now() or token_hash not in (
    select token_hash from private.rsvp_tokens where event_member_id = v_line.id
    order by created_at desc limit 5));
  return v_token;
end;
$$;

create or replace function public.revoke_rsvp_links(p_event_member_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from public.event_members where id = p_event_member_id;
  if v_org is null or not private.can_manage(v_org) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  delete from private.rsvp_tokens where event_member_id = p_event_member_id;
end;
$$;

-- Linha da escala de um código válido: não vencido, culto publicado e ainda não começado.
create or replace function private.rsvp_line(p_token text) returns uuid
language sql stable security definer set search_path = '' as $$
  select em.id
  from private.rsvp_tokens t
  join public.event_members em
    on em.id = t.event_member_id and em.member_id = t.member_id and em.instrument = t.instrument
  join public.events e on e.id = em.event_id
  where t.token_hash = private.token_hash(p_token)
    and t.expires_at > now()
    and e.status = 'PUBLISHED'
    and private.event_starts_at(e.id) > now();
$$;

-- Sem login: só o necessário para responder. Nada de e-mail, telefone, motivos ou identificadores.
create or replace function public.view_rsvp(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_line uuid := private.rsvp_line(p_token);
  v_result jsonb;
begin
  if v_line is null then
    return jsonb_build_object('ok', false, 'error', 'invalid_link');
  end if;
  select jsonb_build_object(
    'ok', true,
    'organization_name', o.name,
    'church_name', o.church_name,
    'member_name', m.name,
    'instrument', em.instrument,
    'status', em.status,
    'event', jsonb_build_object(
      'title', e.title, 'date', e.date, 'time', to_char(e.time, 'HH24:MI'),
      'end_time', to_char(e.end_time, 'HH24:MI'), 'location', e.location,
      'leader_name', e.leader_name, 'time_zone', o.time_zone),
    'setlist', coalesce((
      select jsonb_agg(jsonb_build_object(
          'title', s.title, 'artist', s.artist, 'key', ss.assigned_key,
          'cifra_club_url', s.cifra_club_url, 'youtube_url', s.youtube_url)
        order by ss.position, ss.id)
      from public.setlist_songs ss join public.songs s on s.id = ss.song_id
      where ss.event_id = e.id), '[]'::jsonb))
  into v_result
  from public.event_members em
  join public.events e on e.id = em.event_id
  join public.members m on m.id = em.member_id
  join public.organizations o on o.id = em.organization_id
  where em.id = v_line;
  return v_result;
end;
$$;

create or replace function public.respond_rsvp(
  p_token text,
  p_status public.attendance_status,
  p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_line uuid := private.rsvp_line(p_token);
begin
  if v_line is null then
    return jsonb_build_object('ok', false, 'error', 'invalid_link');
  end if;
  if p_status is null or p_status = 'PENDING' then
    raise exception 'invalid_status';
  end if;
  update public.event_members
    set status = p_status,
        decline_reason = case when p_status = 'DECLINED' then left(nullif(btrim(p_reason), ''), 500) end,
        responded_at = clock_timestamp()
    where id = v_line;
  return jsonb_build_object('ok', true, 'status', p_status);
end;
$$;

-- ---------------------------------------------------------------- período de restrições
-- Enquanto aberto, o músico marca as datas em que não pode. Fechado o período,
-- só líder e administrador alteram as datas dentro dele.

create table if not exists public.availability_periods (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  title text not null default '' check (char_length(title) <= 120),
  starts_on date not null,
  ends_on date not null,
  -- Prazo opcional: passado este momento, o período conta como fechado.
  closes_at timestamptz,
  -- Preenchido quando o líder fecha. Vazio de novo = reaberto.
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on - starts_on <= 366)
);
create index if not exists availability_periods_por_igreja
  on public.availability_periods (organization_id, starts_on);

alter table public.availability_periods enable row level security;
revoke all on public.availability_periods from anon, authenticated;
grant select, delete on public.availability_periods to authenticated;
grant insert (id, organization_id, title, starts_on, ends_on, closes_at, closed_at)
  on public.availability_periods to authenticated;
grant update (title, starts_on, ends_on, closes_at, closed_at) on public.availability_periods to authenticated;
grant all on public.availability_periods to service_role;

drop policy if exists availability_periods_ler on public.availability_periods;
create policy availability_periods_ler on public.availability_periods for select to authenticated
  using (private.is_member(organization_id));
drop policy if exists availability_periods_cadastrar on public.availability_periods;
create policy availability_periods_cadastrar on public.availability_periods for insert to authenticated
  with check (private.can_manage(organization_id));
drop policy if exists availability_periods_alterar on public.availability_periods;
create policy availability_periods_alterar on public.availability_periods for update to authenticated
  using (private.can_manage(organization_id)) with check (private.can_manage(organization_id));
drop policy if exists availability_periods_remover on public.availability_periods;
create policy availability_periods_remover on public.availability_periods for delete to authenticated
  using (private.can_manage(organization_id));

-- Trancada: há período cobrindo a data e nenhum deles está aberto.
create or replace function private.date_locked(p_org uuid, p_date date) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    bool_and(closed_at is not null or coalesce(closes_at <= now(), false)), false)
  from public.availability_periods
  where organization_id = p_org and p_date between starts_on and ends_on;
$$;

create or replace function private.guard_unavailability() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_locked boolean := false;
begin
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
create or replace trigger unavailability_periodo before insert or update or delete on public.unavailability
  for each row execute function private.guard_unavailability();

-- ---------------------------------------------------------------- substituição
-- Pedido do escalado, aceite do substituto, aprovação da liderança.
-- A gravação é só pelas funções abaixo.

create table if not exists public.substitutions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  event_id uuid not null,
  event_member_id uuid not null references public.event_members (id) on delete cascade,
  requester_member_id uuid not null,
  substitute_member_id uuid not null,
  instrument text not null,
  status text not null default 'PENDING'
    check (status in ('PENDING', 'ACCEPTED', 'APPROVED', 'REJECTED', 'DECLINED', 'CANCELLED')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  decided_at timestamptz,
  decided_by_member_id uuid,
  foreign key (organization_id, event_id)
    references public.events (organization_id, id) on delete cascade,
  foreign key (organization_id, requester_member_id)
    references public.members (organization_id, id) on delete cascade,
  foreign key (organization_id, substitute_member_id)
    references public.members (organization_id, id) on delete cascade
);
create unique index if not exists substitutions_uma_ativa on public.substitutions (event_member_id)
  where status in ('PENDING', 'ACCEPTED');
create index if not exists substitutions_por_igreja on public.substitutions (organization_id, created_at);

-- O motivo fica à parte: o substituto vê o pedido, mas não o motivo.
create table if not exists public.substitution_reasons (
  substitution_id uuid primary key references public.substitutions (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  member_id uuid not null,
  reason text not null check (char_length(reason) <= 500)
);

alter table public.substitutions enable row level security;
alter table public.substitution_reasons enable row level security;
revoke all on public.substitutions, public.substitution_reasons from anon, authenticated;
grant select on public.substitutions, public.substitution_reasons to authenticated;
grant all on public.substitutions, public.substitution_reasons to service_role;

drop policy if exists substitutions_ler on public.substitutions;
create policy substitutions_ler on public.substitutions for select to authenticated
  using (
    private.can_manage(organization_id)
    or private.is_own_member(requester_member_id)
    or private.is_own_member(substitute_member_id)
  );
drop policy if exists substitution_reasons_ler on public.substitution_reasons;
create policy substitution_reasons_ler on public.substitution_reasons for select to authenticated
  using (private.can_manage(organization_id) or private.is_own_member(member_id));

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

create or replace function public.respond_substitution(p_substitution_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_sub public.substitutions%rowtype;
begin
  select * into v_sub from public.substitutions where id = p_substitution_id for update;
  if v_sub.id is null or not private.is_own_member(v_sub.substitute_member_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_sub.status <> 'PENDING' or p_accept is null then
    raise exception 'invalid_status';
  end if;
  if private.event_starts_at(v_sub.event_id) <= now() then
    raise exception 'past_date';
  end if;
  update public.substitutions
    set status = case when p_accept then 'ACCEPTED' else 'DECLINED' end,
        accepted_at = case when p_accept then now() end
    where id = v_sub.id;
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
  if v_sub.status <> 'ACCEPTED' or p_approve is null then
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

create or replace function public.cancel_substitution(p_substitution_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_sub public.substitutions%rowtype;
begin
  select * into v_sub from public.substitutions where id = p_substitution_id for update;
  if v_sub.id is null or not (
    private.is_own_member(v_sub.requester_member_id) or private.can_manage(v_sub.organization_id)
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_sub.status not in ('PENDING', 'ACCEPTED') then
    raise exception 'invalid_status';
  end if;
  update public.substitutions set status = 'CANCELLED', decided_at = now() where id = v_sub.id;
end;
$$;

-- A liderança mudou a linha da escala por fora: o pedido em aberto perde o sentido.
create or replace function private.cancel_stale_substitutions() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.member_id <> old.member_id or new.instrument <> old.instrument then
    update public.substitutions set status = 'CANCELLED', decided_at = now()
      where event_member_id = old.id and status in ('PENDING', 'ACCEPTED');
  end if;
  return null;
end;
$$;
create or replace trigger event_members_substituicao after update of member_id, instrument on public.event_members
  for each row execute function private.cancel_stale_substitutions();

-- ---------------------------------------------------------------- envio de e-mail
-- O servidor chama esta função com o login de quem pediu, antes de cada envio.
-- Ela confere o papel, escolhe o destinatário e conta o limite diário.

create table if not exists private.email_sends (
  user_id uuid not null references auth.users (id) on delete cascade,
  organization_id uuid not null,
  recipient_hash bytea not null,
  sent_at timestamptz not null default now()
);
create index if not exists email_sends_por_usuario on private.email_sends (user_id, sent_at);
alter table private.email_sends enable row level security;

-- Sem p_event_member_id: e-mail de teste para a própria conta.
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

  perform pg_advisory_xact_lock(hashtextextended('email' || v_uid::text, 0));
  delete from private.email_sends where user_id = v_uid and sent_at < now() - interval '1 day';
  -- 200 por conta por dia; 10 por dia para o mesmo endereço.
  if (select count(*) from private.email_sends where user_id = v_uid) >= 200
     or (select count(*) from private.email_sends where user_id = v_uid and recipient_hash = v_hash) >= 10 then
    return jsonb_build_object('ok', false, 'error', 'daily_limit');
  end if;
  insert into private.email_sends (user_id, organization_id, recipient_hash)
  values (v_uid, p_organization_id, v_hash);

  return jsonb_build_object('ok', true, 'email', v_email, 'name', v_name);
end;
$$;

-- ---------------------------------------------------------------- notificações (web push)

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Só serviços de push conhecidos: o servidor nunca chama um endereço qualquer.
  endpoint text not null unique check (char_length(endpoint) <= 1000 and endpoint ~
    '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)/'),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_+/=-]{40,200}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_+/=-]{10,100}$'),
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_por_usuario on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;

drop policy if exists push_subscriptions_ler on public.push_subscriptions;
create policy push_subscriptions_ler on public.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists push_subscriptions_remover on public.push_subscriptions;
create policy push_subscriptions_remover on public.push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()));

-- O aparelho passa a ser da conta que está usando agora.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (v_uid, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
  delete from public.push_subscriptions where user_id = v_uid and id not in (
    select id from public.push_subscriptions where user_id = v_uid order by created_at desc limit 10);
end;
$$;

-- Segredo que só o servidor conhece. Sem ele, ninguém lê os aparelhos dos outros.
create table if not exists private.server_config (
  name text primary key,
  value_hash bytea not null
);
alter table private.server_config enable row level security;

-- Rodar uma vez no SQL Editor:  select private.set_push_secret('um-texto-longo-e-aleatorio');
create or replace function private.set_push_secret(p_secret text) returns void
language plpgsql set search_path = '' as $$
begin
  if char_length(coalesce(p_secret, '')) < 32 then
    raise exception 'secret_too_short';
  end if;
  insert into private.server_config (name, value_hash)
  values ('push_secret', private.token_hash(p_secret))
  on conflict (name) do update set value_hash = excluded.value_hash;
end;
$$;

create or replace function private.check_push_secret(p_secret text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.server_config
                 where name = 'push_secret' and value_hash = private.token_hash(p_secret)) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
end;
$$;

-- Confere se o fato aconteceu e se quem pede participou dele; devolve texto e aparelhos.
-- p_id é o culto, a linha da escala ou a substituição; p_token só no aviso de recusa pelo link.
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

  elsif p_kind in ('substitution_requested', 'substitution_accepted', 'substitution_decided') then
    select * into v_sub from public.substitutions where id = p_id;
    v_org := v_sub.organization_id;
    v_event := v_sub.event_id;
    if p_kind = 'substitution_requested' and v_sub.status = 'PENDING'
       and private.is_own_member(v_sub.requester_member_id) then
      v_members := array[v_sub.substitute_member_id];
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

  select e.title || ' · ' || to_char(e.date, 'DD/MM') || ' às ' || to_char(e.time, 'HH24:MI')
    into v_body from public.events e where e.id = v_event;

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
      )), '[]'::jsonb));
end;
$$;

-- Aparelho que o serviço de push diz não existir mais.
create or replace function public.remove_push_subscription(p_secret text, p_endpoint text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_push_secret(p_secret);
  delete from public.push_subscriptions where endpoint = p_endpoint;
end;
$$;

-- ---------------------------------------------------------------- quem pode executar

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function
  private.is_member(uuid), private.is_admin(uuid), private.can_manage(uuid), private.is_own_member(uuid)
  to authenticated;

do $$
declare
  f text;
begin
  -- Só com login.
  foreach f in array array[
    'public.unpublish_event(uuid)',
    'public.create_rsvp_link(uuid)',
    'public.revoke_rsvp_links(uuid)',
    'public.request_substitution(uuid, uuid, text)',
    'public.respond_substitution(uuid, boolean)',
    'public.decide_substitution(uuid, boolean)',
    'public.cancel_substitution(uuid)',
    'public.reserve_email(uuid, uuid)',
    'public.save_push_subscription(text, text, text)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  -- Também sem login: protegidas pelo código do link ou pelo segredo do servidor.
  foreach f in array array[
    'public.view_rsvp(text)',
    'public.respond_rsvp(text, public.attendance_status, text)',
    'public.push_targets(text, text, uuid, text)',
    'public.remove_push_subscription(text, text)'
  ] loop
    execute format('revoke execute on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end;
$$;
