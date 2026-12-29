-- Dados FICTÍCIOS, somente para o ambiente local (supabase db reset).
-- Não rode no projeto da nuvem.

insert into public.organizations (id, name, church_name, city)
values ('00000000-0000-4000-8000-000000000001', 'Ministério Exemplo', 'Igreja Fictícia', 'Cidade Modelo');

insert into public.organization_invites (organization_id, code)
values ('00000000-0000-4000-8000-000000000001', private.new_invite_code());

insert into public.members (id, organization_id, name, email, instruments) values
  ('00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001',
   'Pessoa Exemplo Um', 'um@example.com', array['Vocal Líder']),
  ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000001',
   'Pessoa Exemplo Dois', 'dois@example.com', array['Bateria']);

insert into public.songs (id, organization_id, title, artist, default_key, bpm, tags) values
  ('00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000001',
   'Canção de Exemplo', 'Banda Fictícia', 'G', 72, array['Adoração']);

insert into public.events (id, organization_id, title, date, time, location)
values ('00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000001',
   'Culto de Exemplo', current_date + 7, '19:00', 'Salão principal');

insert into public.event_members (organization_id, event_id, member_id, instrument) values
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000031',
   '00000000-0000-4000-8000-000000000011', 'Vocal Líder');

insert into public.setlist_songs (organization_id, event_id, song_id, assigned_key, position) values
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000031',
   '00000000-0000-4000-8000-000000000021', 'G', 1);

-- No local, o agendamento não chama o servidor da internet.
select private.set_server_url('');
