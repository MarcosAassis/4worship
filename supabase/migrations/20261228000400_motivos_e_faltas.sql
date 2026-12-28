-- 4worship, Fase 2: motivo de ausência só para a liderança e a própria pessoa; registro de falta.
-- Roda depois do arquivo 20261228000300. Não apaga dados (só muda o motivo de lugar)
-- e pode ser rodado de novo.
--
-- As colunas antigas (event_members.decline_reason, unavailability.reason e
-- weekly_availability.notes) continuam existindo, para o app não quebrar, mas ficam
-- sempre vazias: o que for gravado nelas é levado para as tabelas abaixo.
-- Gravar '' apaga o texto; gravar null não muda nada.

-- ---------------------------------------------------------------- onde fica o que é reservado

create table if not exists public.roster_private (
  event_member_id uuid primary key references public.event_members (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  member_id uuid not null,
  decline_reason text check (char_length(decline_reason) <= 500),
  -- Falta: não compareceu e não avisou.
  no_show_at timestamptz,
  no_show_by_member_id uuid
);
create index if not exists roster_private_por_igreja on public.roster_private (organization_id, member_id);

create table if not exists public.unavailability_reasons (
  unavailability_id uuid primary key references public.unavailability (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  member_id uuid not null,
  reason text not null check (char_length(reason) <= 300)
);

create table if not exists public.weekly_availability_notes (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  member_id uuid not null,
  day public.day_of_week not null,
  notes text not null check (char_length(notes) <= 300),
  primary key (member_id, day),
  foreign key (member_id, day)
    references public.weekly_availability (member_id, day) on delete cascade
);

do $$
declare
  t text;
begin
  foreach t in array array['roster_private', 'unavailability_reasons', 'weekly_availability_notes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists %I on public.%I', t || '_ler', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (private.can_manage(organization_id) or private.is_own_member(member_id))',
      t || '_ler', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------- levar o texto para lá

create or replace function private.move_decline_reason() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    -- Linha passou para outra pessoa: motivo e falta eram da anterior.
    if new.member_id <> old.member_id then
      delete from public.roster_private where event_member_id = new.id;
    -- Nova resposta, ou deixou de ser recusa: o motivo antigo sai.
    elsif new.status <> 'DECLINED' or new.responded_at is distinct from old.responded_at then
      update public.roster_private set decline_reason = null where event_member_id = new.id;
    end if;
  end if;
  if new.decline_reason is not null then
    if new.status = 'DECLINED' then
      insert into public.roster_private (event_member_id, organization_id, member_id, decline_reason)
      values (new.id, new.organization_id, new.member_id, nullif(btrim(new.decline_reason), ''))
      on conflict (event_member_id) do update set decline_reason = excluded.decline_reason;
    end if;
    update public.event_members set decline_reason = null where id = new.id;
  end if;
  return null;
end;
$$;
create or replace trigger event_members_motivo
  after insert or update of decline_reason, status, member_id, responded_at on public.event_members
  for each row execute function private.move_decline_reason();

create or replace function private.move_unavailability_reason() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.reason is not null then
    if btrim(new.reason) = '' then
      delete from public.unavailability_reasons where unavailability_id = new.id;
    else
      insert into public.unavailability_reasons (unavailability_id, organization_id, member_id, reason)
      values (new.id, new.organization_id, new.member_id, btrim(new.reason))
      on conflict (unavailability_id) do update set reason = excluded.reason;
    end if;
    update public.unavailability set reason = null where id = new.id;
  end if;
  return null;
end;
$$;
create or replace trigger unavailability_motivo after insert or update of reason on public.unavailability
  for each row execute function private.move_unavailability_reason();

create or replace function private.move_weekly_notes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.notes is not null then
    if btrim(new.notes) = '' then
      delete from public.weekly_availability_notes where member_id = new.member_id and day = new.day;
    else
      insert into public.weekly_availability_notes (organization_id, member_id, day, notes)
      values (new.organization_id, new.member_id, new.day, btrim(new.notes))
      on conflict (member_id, day) do update set notes = excluded.notes;
    end if;
    update public.weekly_availability set notes = null where member_id = new.member_id and day = new.day;
  end if;
  return null;
end;
$$;
create or replace trigger weekly_availability_notas after insert or update of notes on public.weekly_availability
  for each row execute function private.move_weekly_notes();

-- Os textos que já existiam mudam de lugar (os gatilhos acima fazem o trabalho).
update public.event_members set decline_reason = decline_reason where decline_reason is not null;
update public.unavailability set reason = reason where reason is not null;
update public.weekly_availability set notes = notes where notes is not null;

-- ---------------------------------------------------------------- falta

create or replace function public.set_no_show(p_event_member_id uuid, p_no_show boolean default true)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_line public.event_members%rowtype;
  v_event public.events%rowtype;
begin
  select * into v_line from public.event_members where id = p_event_member_id for update;
  if v_line.id is null or not private.can_manage(v_line.organization_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_no_show is null then
    raise exception 'invalid_status';
  end if;
  if not p_no_show then
    update public.roster_private set no_show_at = null, no_show_by_member_id = null
      where event_member_id = v_line.id;
    return;
  end if;

  select * into v_event from public.events where id = v_line.event_id;
  if v_event.status = 'DRAFT' then
    raise exception 'not_published';
  end if;
  if v_event.date > private.today(v_line.organization_id) then
    raise exception 'future_date';
  end if;
  -- Quem recusou avisou.
  if v_line.status = 'DECLINED' then
    raise exception 'already_declined';
  end if;

  insert into public.roster_private (event_member_id, organization_id, member_id, no_show_at, no_show_by_member_id)
  values (v_line.id, v_line.organization_id, v_line.member_id, now(),
    (select id from public.members where organization_id = v_line.organization_id and user_id = auth.uid()))
  on conflict (event_member_id) do update
    set no_show_at = excluded.no_show_at, no_show_by_member_id = excluded.no_show_by_member_id;
end;
$$;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function
  private.is_member(uuid), private.is_admin(uuid), private.can_manage(uuid), private.is_own_member(uuid)
  to authenticated;
revoke execute on function public.set_no_show(uuid, boolean) from public, anon;
grant execute on function public.set_no_show(uuid, boolean) to authenticated;
