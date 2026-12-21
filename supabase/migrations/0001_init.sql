-- Buraco online: tabelas do jogo, para o Supabase (também o instalado em VPS).
-- Rode inteiro, uma vez, no SQL Editor. Se algo falhar, nada fica pela metade.
-- Não altera nenhuma tabela que já exista: tudo aqui começa com buraco_.
begin;

create table public.buraco_players (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_key text not null unique,
  pin_hash text not null,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);

create table public.buraco_sessions (
  token_hash text primary key,
  player_id uuid not null references public.buraco_players (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index buraco_sessions_player_id_idx on public.buraco_sessions (player_id);

create table public.buraco_tables (
  id uuid primary key default gen_random_uuid(),
  state jsonb not null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.buraco_table_members (
  table_id uuid not null references public.buraco_tables (id) on delete cascade,
  player_id uuid not null references public.buraco_players (id) on delete cascade,
  last_seen timestamptz not null,
  connected_since timestamptz not null,
  primary key (table_id, player_id)
);
create index buraco_table_members_player_id_idx on public.buraco_table_members (player_id);

create table public.buraco_matches (
  id uuid primary key default gen_random_uuid(),
  table_id uuid references public.buraco_tables (id) on delete set null,
  status text not null check (status in ('finished', 'annulled')),
  score_a integer not null,
  score_b integer not null,
  ended_at timestamptz not null
);
create index buraco_matches_table_id_idx on public.buraco_matches (table_id);

create table public.buraco_match_players (
  match_id uuid not null references public.buraco_matches (id) on delete cascade,
  player_id uuid not null references public.buraco_players (id) on delete cascade,
  team smallint not null check (team in (0, 1)),
  won boolean not null,
  primary key (match_id, player_id)
);
create index buraco_match_players_player_id_idx on public.buraco_match_players (player_id);

create table public.buraco_moves (
  id bigint generated always as identity primary key,
  table_id uuid not null references public.buraco_tables (id) on delete cascade,
  player_id uuid not null references public.buraco_players (id) on delete cascade,
  request_id uuid not null unique,
  version integer not null,
  command jsonb not null,
  created_at timestamptz not null default now()
);
create index buraco_moves_table_id_idx on public.buraco_moves (table_id);
create index buraco_moves_player_id_idx on public.buraco_moves (player_id);

-- O acesso é só pelo servidor do jogo, com a conexão direta ao banco.
-- RLS ligado e sem policies, de propósito: nenhuma chave da API lê ou grava nada aqui.
alter table public.buraco_players enable row level security;
alter table public.buraco_sessions enable row level security;
alter table public.buraco_tables enable row level security;
alter table public.buraco_table_members enable row level security;
alter table public.buraco_matches enable row level security;
alter table public.buraco_match_players enable row level security;
alter table public.buraco_moves enable row level security;

do $$
declare
  t text;
  r text;
begin
  foreach t in array array['players', 'sessions', 'tables', 'table_members', 'matches', 'match_players', 'moves'] loop
    -- O SQL Editor pode rodar como supabase_admin; a função do jogo entra como postgres.
    execute format('alter table public.%I owner to postgres', 'buraco_' || t);
    -- O Supabase libera tabelas novas de public para as chaves da API; aqui não.
    for r in select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role') loop
      execute format('revoke all on public.%I from %I', 'buraco_' || t, r);
    end loop;
  end loop;
end
$$;

commit;
