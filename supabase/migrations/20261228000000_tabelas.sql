-- 4worship, Fase 1: tabelas. Modelo em src/types/index.ts.
-- O app não guarda cifras nem letras: não há coluna para elas.
--
-- O RLS é ligado aqui, junto da criação: até o arquivo seguinte rodar,
-- ninguém lê nem grava nada pela API.

create schema if not exists private;

create type public.member_role as enum ('ADMIN', 'TEAM_LEADER', 'MUSICIAN');
create type public.event_status as enum ('DRAFT', 'PUBLISHED', 'COMPLETED');
create type public.attendance_status as enum ('PENDING', 'CONFIRMED', 'DECLINED');
create type public.day_of_week as enum
  ('DOMINGO_MANHA', 'DOMINGO_NOITE', 'TERCA', 'QUARTA', 'QUINTA', 'SEXTA', 'SABADO');

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  church_name text check (char_length(church_name) <= 160),
  city text not null default '' check (char_length(city) <= 120),
  -- Endereço https ou imagem pequena embutida (data URL), como o app faz hoje.
  logo_url text check (
    char_length(logo_url) <= 700000
    and (logo_url ~* '^https?://' or logo_url ~* '^data:image/(png|jpe?g|webp);base64,')
  ),
  created_at timestamptz not null default now()
);

-- Separado de organizations para só líderes e administradores lerem.
create table public.organization_invites (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  updated_at timestamptz not null default now()
);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  -- Vazio enquanto a pessoa foi cadastrada pelo líder e ainda não criou conta.
  user_id uuid references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  email text check (char_length(email) <= 254),
  phone text check (char_length(phone) <= 40),
  avatar_url text check (char_length(avatar_url) <= 2000 and avatar_url ~* '^https?://'),
  role public.member_role not null default 'MUSICIAN',
  instruments text[] not null default '{}' check (
    instruments <@ array[
      'Vocal Líder', 'Backing Vocal', 'Violão', 'Guitarra', 'Teclado / Piano', 'Baixo', 'Bateria',
      'Percussão', 'Saxofone', 'Mesa de Som (Áudio)', 'Transmissão / Live', 'Projeção / Mídia'
    ]::text[]
  ),
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, user_id),
  -- Sem conta, só pode ser músico: ninguém herda papel de liderança por cadastro.
  constraint members_sem_conta_e_musico check (user_id is not null or role = 'MUSICIAN')
);
create unique index members_email_por_igreja on public.members (organization_id, lower(email));
create index members_user_id on public.members (user_id);

create table public.songs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  artist text not null check (char_length(btrim(artist)) between 1 and 200),
  default_key text not null check (default_key ~ '^[A-G](#|b)?m?$'),
  bpm integer check (bpm between 20 and 400),
  time_signature text check (char_length(time_signature) <= 10),
  cifra_club_url text check (cifra_club_url ~* '^https?://([a-z0-9-]+\.)*cifraclub\.com\.br([/?#]|$)'),
  youtube_url text check (youtube_url ~* '^https?://' and char_length(youtube_url) <= 2000),
  spotify_url text check (spotify_url ~* '^https?://' and char_length(spotify_url) <= 2000),
  tags text[] not null default '{}',
  -- Observação curta de arranjo. O limite desencoraja colar letra ou cifra.
  technical_notes text check (char_length(technical_notes) <= 1000),
  -- Excluir do repertório = preencher esta data; as escalas antigas continuam inteiras.
  archived_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (organization_id, id)
);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  description text check (char_length(description) <= 2000),
  date date not null,
  time time not null,
  end_time time,
  location text not null default '' check (char_length(location) <= 200),
  leader_member_id uuid,
  leader_name text not null default '' check (char_length(leader_name) <= 120),
  status public.event_status not null default 'DRAFT',
  general_notes text check (char_length(general_notes) <= 2000),
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  -- A chave com organization_id impede apontar para alguém de outra igreja.
  foreign key (organization_id, leader_member_id)
    references public.members (organization_id, id) on delete set null (leader_member_id)
);
create index events_por_data on public.events (organization_id, date);

-- Escala: quem toca o quê em cada culto.
create table public.event_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  event_id uuid not null,
  member_id uuid not null,
  instrument text not null check (char_length(instrument) <= 40),
  status public.attendance_status not null default 'PENDING',
  decline_reason text check (char_length(decline_reason) <= 500),
  notified_at timestamptz,
  responded_at timestamptz,
  unique (event_id, member_id, instrument),
  foreign key (organization_id, event_id)
    references public.events (organization_id, id) on delete cascade,
  foreign key (organization_id, member_id)
    references public.members (organization_id, id) on delete cascade
);
create index event_members_por_pessoa on public.event_members (member_id);

create table public.setlist_songs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  event_id uuid not null,
  song_id uuid not null,
  assigned_key text not null check (assigned_key ~ '^[A-G](#|b)?m?$'),
  lead_singer_member_id uuid,
  position integer not null default 0,
  custom_notes text check (char_length(custom_notes) <= 500),
  foreign key (organization_id, event_id)
    references public.events (organization_id, id) on delete cascade,
  -- Sem cascata: música usada em escala é arquivada, não apagada.
  foreign key (organization_id, song_id)
    references public.songs (organization_id, id),
  foreign key (organization_id, lead_singer_member_id)
    references public.members (organization_id, id) on delete set null (lead_singer_member_id)
);
create index setlist_songs_por_culto on public.setlist_songs (event_id, position);

-- Indisponibilidade em data específica (User.blockedDates).
create table public.unavailability (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  member_id uuid not null,
  date date not null,
  reason text check (char_length(reason) <= 300),
  unique (member_id, date),
  foreign key (organization_id, member_id)
    references public.members (organization_id, id) on delete cascade
);

-- Disponibilidade semanal (User.weeklyAvailability).
create table public.weekly_availability (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  member_id uuid not null,
  day public.day_of_week not null,
  available boolean not null default true,
  notes text check (char_length(notes) <= 300),
  primary key (member_id, day),
  foreign key (organization_id, member_id)
    references public.members (organization_id, id) on delete cascade
);

-- Tentativas erradas de código de convite (limite contra adivinhação).
create table private.invite_attempts (
  user_id uuid not null references auth.users (id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index invite_attempts_por_usuario on private.invite_attempts (user_id, attempted_at);

alter table public.organizations enable row level security;
alter table public.organization_invites enable row level security;
alter table public.members enable row level security;
alter table public.songs enable row level security;
alter table public.events enable row level security;
alter table public.event_members enable row level security;
alter table public.setlist_songs enable row level security;
alter table public.unavailability enable row level security;
alter table public.weekly_availability enable row level security;
alter table private.invite_attempts enable row level security;
