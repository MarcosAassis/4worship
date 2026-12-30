-- 4worship: músico não vê escala em rascunho; líder e administrador continuam vendo.
-- Roda depois do arquivo 20261228001800. Não apaga registros e pode ser rodado de novo.
-- Se rodar de novo o 000300, 000400 ou 001000, rode este em seguida.

-- ---------------------------------------------------------------- leitura
-- As consultas dentro das regras passam pelas regras da outra tabela: o que depende de uma
-- escala some junto com ela. Nada é apagado; ao publicar de novo, tudo volta a aparecer.

drop policy if exists events_ler on public.events;
create policy events_ler on public.events for select to authenticated
  using (private.can_manage(organization_id) or (status <> 'DRAFT' and private.is_member(organization_id)));

drop policy if exists event_members_ler on public.event_members;
create policy event_members_ler on public.event_members for select to authenticated
  using (private.can_manage(organization_id)
    or exists (select 1 from public.events e where e.id = event_members.event_id));

drop policy if exists setlist_songs_ler on public.setlist_songs;
create policy setlist_songs_ler on public.setlist_songs for select to authenticated
  using (private.can_manage(organization_id)
    or exists (select 1 from public.events e where e.id = setlist_songs.event_id));

drop policy if exists roster_private_ler on public.roster_private;
create policy roster_private_ler on public.roster_private for select to authenticated
  using (private.can_manage(organization_id) or (private.is_own_member(member_id)
    and exists (select 1 from public.event_members em where em.id = roster_private.event_member_id)));

drop policy if exists substitutions_ler on public.substitutions;
create policy substitutions_ler on public.substitutions for select to authenticated
  using (private.can_manage(organization_id) or (
    (private.is_own_member(requester_member_id) or private.is_own_member(substitute_member_id))
    and exists (select 1 from public.events e where e.id = substitutions.event_id)));

drop policy if exists substitution_reasons_ler on public.substitution_reasons;
create policy substitution_reasons_ler on public.substitution_reasons for select to authenticated
  using (private.can_manage(organization_id) or (private.is_own_member(member_id)
    and exists (select 1 from public.substitutions s where s.id = substitution_reasons.substitution_id)));

-- ---------------------------------------------------------------- resposta
-- Quem guardou o identificador de antes da escala voltar para rascunho não responde nem aceita.
-- Gatilhos, para valer também se uma função de um arquivo anterior for recriada.

create or replace function private.block_draft_answer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Sem usuário (painel do banco ou link, que já exige escala publicada) passa.
  if auth.uid() is not null and not private.can_manage(old.organization_id)
     and exists (select 1 from public.events where id = old.event_id and status = 'DRAFT') then
    raise exception 'not_published';
  end if;
  return new;
end;
$$;
create or replace trigger event_members_rascunho
  before update of status, decline_reason, responded_at on public.event_members
  for each row execute function private.block_draft_answer();
-- Cancelar o próprio pedido continua valendo.
create or replace trigger substitutions_rascunho before update of status on public.substitutions
  for each row when (new.status in ('ACCEPTED', 'DECLINED'))
  execute function private.block_draft_answer();

revoke execute on function private.block_draft_answer() from public, anon, authenticated;

-- ---------------------------------------------------------------- aviso no celular
-- Igual à do 001000, sem mandar escala em rascunho para quem é músico.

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
