-- Buraco online: banco de dados para a VPS (PostgreSQL 13 ou mais novo).
--
-- Como usar:
--   1. Conecte como administrador (postgres) no banco onde o jogo vai ficar.
--   2. Rode este arquivo inteiro, uma vez. Se algo falhar, nada fica pela metade.
--   3. Defina a senha do usuário do jogo, trocando o texto entre aspas:
--        alter role buraco_app password 'UMA_SENHA_FORTE_E_LONGA';
--
-- O servidor do jogo entra como buraco_app, que só lê e grava as tabelas do jogo.
-- Enquanto a senha não for definida, esse usuário não consegue entrar por senha.

begin;

do $$
begin
  if not exists (select from pg_roles where rolname = 'buraco_app') then
    create role buraco_app login;
  end if;
  execute format('grant connect on database %I to buraco_app', current_database());
end
$$;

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

-- O usuário do jogo lê e grava, mas não cria, altera nem apaga tabelas.
grant usage on schema buraco to buraco_app;
grant select, insert, update, delete on all tables in schema buraco to buraco_app;

-- Só buraco_app enxerga as linhas; qualquer outro usuário comum não vê nada.
alter table buraco.players enable row level security;
create policy jogo on buraco.players to buraco_app using (true) with check (true);
alter table buraco.sessions enable row level security;
create policy jogo on buraco.sessions to buraco_app using (true) with check (true);
alter table buraco.tables enable row level security;
create policy jogo on buraco.tables to buraco_app using (true) with check (true);
alter table buraco.table_members enable row level security;
create policy jogo on buraco.table_members to buraco_app using (true) with check (true);
alter table buraco.matches enable row level security;
create policy jogo on buraco.matches to buraco_app using (true) with check (true);
alter table buraco.match_players enable row level security;
create policy jogo on buraco.match_players to buraco_app using (true) with check (true);
alter table buraco.moves enable row level security;
create policy jogo on buraco.moves to buraco_app using (true) with check (true);

commit;
