-- Schema fora da API pública do Supabase. O acesso é só pela Edge Function, com a conexão direta ao banco.
create schema buraco;

create table buraco.players (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_key text not null unique,
  pin_hash text not null,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);

create table buraco.sessions (
  token_hash text primary key,
  player_id uuid not null references buraco.players (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index sessions_player_id_idx on buraco.sessions (player_id);

create table buraco.tables (
  id uuid primary key default gen_random_uuid(),
  state jsonb not null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table buraco.table_members (
  table_id uuid not null references buraco.tables (id) on delete cascade,
  player_id uuid not null references buraco.players (id) on delete cascade,
  last_seen timestamptz not null,
  connected_since timestamptz not null,
  primary key (table_id, player_id)
);
create index table_members_player_id_idx on buraco.table_members (player_id);

create table buraco.matches (
  id uuid primary key default gen_random_uuid(),
  table_id uuid references buraco.tables (id) on delete set null,
  status text not null check (status in ('finished', 'annulled')),
  score_a integer not null,
  score_b integer not null,
  ended_at timestamptz not null
);
create index matches_table_id_idx on buraco.matches (table_id);

create table buraco.match_players (
  match_id uuid not null references buraco.matches (id) on delete cascade,
  player_id uuid not null references buraco.players (id) on delete cascade,
  team smallint not null check (team in (0, 1)),
  won boolean not null,
  primary key (match_id, player_id)
);
create index match_players_player_id_idx on buraco.match_players (player_id);

create table buraco.moves (
  id bigint generated always as identity primary key,
  table_id uuid not null references buraco.tables (id) on delete cascade,
  player_id uuid not null references buraco.players (id) on delete cascade,
  request_id uuid not null unique,
  version integer not null,
  command jsonb not null,
  created_at timestamptz not null default now()
);
create index moves_table_id_idx on buraco.moves (table_id);
create index moves_player_id_idx on buraco.moves (player_id);

-- Sem policies de propósito: nenhuma chave pública lê ou grava nada aqui.
alter table buraco.players enable row level security;
alter table buraco.sessions enable row level security;
alter table buraco.tables enable row level security;
alter table buraco.table_members enable row level security;
alter table buraco.matches enable row level security;
alter table buraco.match_players enable row level security;
alter table buraco.moves enable row level security;
