-- Entrar com Google: quem não tem senha também consegue excluir a própria conta.
-- Não apaga registros e pode ser rodado de novo. Se rodar o 000600 de novo, rode este em seguida.

-- O app pergunta para saber se pede a senha ou a confirmação pelo Google. Só sobre a própria conta.
create or replace function public.has_password() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users where id = auth.uid() and coalesce(encrypted_password, '') <> '')
$$;
revoke execute on function public.has_password() from public, anon;
grant execute on function public.has_password() to authenticated;

-- Igual à do 000600, mudando só a exigência de login recente.
create or replace function public.delete_my_account(p_confirm_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_user auth.users%rowtype;
  v_blockers jsonb;
  v_member public.members%rowtype;
  v_open uuid[];
begin
  select * into v_user from auth.users where id = v_uid;
  if v_user.id is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  -- A forma e a hora do login vêm no token, assinado pelo Auth. Renovar o token não muda a hora.
  -- Quem tem senha precisa dela. Só quem não tem (conta do Google) vale o login pelo provedor.
  if not exists (
    select 1 from jsonb_array_elements(
      case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end) a
    where a ->> 'method' = case when coalesce(v_user.encrypted_password, '') = '' then 'oauth' else 'password' end
      and to_timestamp((a ->> 'timestamp')::double precision) > now() - interval '5 minutes'
  ) then
    raise exception 'reauth_required';
  end if;
  if lower(btrim(p_confirm_email)) is distinct from lower(v_user.email) then
    raise exception 'confirmation_mismatch';
  end if;

  -- Mesmas travas de create/join_organization e de quem troca papéis.
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));
  perform 1 from public.organizations
    where id in (select organization_id from public.members where user_id = v_uid)
    order by id for no key update;

  select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name) order by o.name) into v_blockers
  from public.members m join public.organizations o on o.id = m.organization_id
  where m.user_id = v_uid and m.role = 'ADMIN' and not exists (
    select 1 from public.members x
    where x.organization_id = m.organization_id and x.role = 'ADMIN' and x.id <> m.id);
  if v_blockers is not null then
    raise exception 'last_admin' using detail = v_blockers::text;
  end if;

  for v_member in select * from public.members where user_id = v_uid order by organization_id loop
    perform set_config('app.account_deletion', v_member.id::text, true);
    -- Cultos que ainda não aconteceram (ou rascunhos): a pessoa sai deles.
    select coalesce(array_agg(id), '{}') into v_open from public.events
      where organization_id = v_member.organization_id
        and (status = 'DRAFT' or private.event_starts_at(id) > now());

    delete from public.unavailability where member_id = v_member.id;
    delete from public.weekly_availability where member_id = v_member.id;
    delete from public.substitutions
      where requester_member_id = v_member.id or substitute_member_id = v_member.id;
    delete from public.event_members where member_id = v_member.id and event_id = any (v_open);
    delete from public.roster_private where member_id = v_member.id;
    delete from private.rsvp_tokens where member_id = v_member.id;
    update public.roster_private set no_show_by_member_id = null where no_show_by_member_id = v_member.id;
    update public.substitutions set decided_by_member_id = null where decided_by_member_id = v_member.id;
    update public.setlist_songs set lead_singer_member_id = null
      where lead_singer_member_id = v_member.id and event_id = any (v_open);
    update public.events set leader_member_id = null, leader_name = ''
      where leader_member_id = v_member.id and id = any (v_open);
    update public.events set leader_name = 'Conta excluída' where leader_member_id = v_member.id;
    -- Cultos de uma passagem anterior pela equipe, já sem vínculo com o cadastro.
    update public.events set leader_name = 'Conta excluída'
      where organization_id = v_member.organization_id and leader_member_id is null
        and lower(btrim(leader_name)) = lower(btrim(v_member.name));

    if exists (select 1 from public.event_members where member_id = v_member.id)
       or exists (select 1 from public.setlist_songs where lead_singer_member_id = v_member.id)
       or exists (select 1 from public.events where leader_member_id = v_member.id) then
      -- Primeiro solta a conta: a trava de e-mail vale só para quem tem conta, e
      -- apagar o usuário com o vínculo apagaria o cadastro em cascata.
      update public.members set user_id = null, role = 'MUSICIAN' where id = v_member.id;
      update public.members
        set name = 'Conta excluída', email = null, phone = null, avatar_url = null,
            instruments = '{}', removed_at = now()
        where id = v_member.id;
    else
      delete from public.members where id = v_member.id;
    end if;
  end loop;
  perform set_config('app.account_deletion', '', true);

  -- Registro de auditoria do login (guarda e-mail e IP). Sem permissão, a exclusão segue.
  begin
    delete from auth.audit_log_entries
      where payload ->> 'actor_id' = v_uid::text
        or payload -> 'traits' ->> 'user_id' = v_uid::text
        or lower(payload ->> 'actor_username') = lower(v_user.email)
        or lower(payload -> 'traits' ->> 'user_email') = lower(v_user.email);
  exception when insufficient_privilege or undefined_table or undefined_column then
    raise warning 'auditoria do login não apagada';
  end;

  -- Em cascata: sessões, identidades, notificações, aceites e contadores.
  delete from auth.users where id = v_uid;
end;
$$;
revoke execute on function public.delete_my_account(text) from public, anon;
grant execute on function public.delete_my_account(text) to authenticated;
