-- 4worship: foto e aniversário acompanham a pessoa nos grupos dela. Roda depois do 001300.
-- Não apaga registros e pode ser rodado de novo.
-- Cada grupo continua com a própria cópia; quem copia é o aparelho da pessoa. Aqui fica só a anotação
-- do que o administrador removeu, para a cópia automática não repor naquele grupo.

create table if not exists public.member_extra_removals (
  member_id uuid not null,
  organization_id uuid not null,
  kind text not null check (kind in ('photo', 'birthday')),
  primary key (member_id, kind),
  foreign key (organization_id, member_id)
    references public.members (organization_id, id) on delete cascade
);
alter table public.member_extra_removals enable row level security;
revoke all on public.member_extra_removals from anon, authenticated;
grant select, delete on public.member_extra_removals to authenticated;
grant all on public.member_extra_removals to service_role;

drop policy if exists member_extra_removals_ler on public.member_extra_removals;
create policy member_extra_removals_ler on public.member_extra_removals for select to authenticated
  using (private.is_own_member(member_id));
-- A própria pessoa apaga a anotação quando envia de novo.
drop policy if exists member_extra_removals_apagar on public.member_extra_removals;
create policy member_extra_removals_apagar on public.member_extra_removals for delete to authenticated
  using (private.is_own_member(member_id));

-- Só conta quando outra pessoa apagou de um cadastro que continua na equipe.
create or replace function private.note_extra_removal() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.member_extra_removals (member_id, organization_id, kind)
  select id, organization_id, tg_argv[0] from public.members
  where id = old.member_id and removed_at is null and user_id is not null and user_id <> auth.uid()
  on conflict do nothing;
  return null;
end;
$$;
revoke execute on function private.note_extra_removal() from public, anon, authenticated;
create or replace trigger member_photos_removida after delete on public.member_photos
  for each row execute function private.note_extra_removal('photo');
create or replace trigger member_birthdays_removido after delete on public.member_birthdays
  for each row execute function private.note_extra_removal('birthday');
