-- LeHoopIQ backend: every finished game, stored once and verified.
-- Written by the pipeline (scripts/pipeline/ingest.mjs) with the server key;
-- the site only reads. Row level security makes everything read-only to
-- the public.

create table if not exists teams (
  id          text primary key,          -- ESPN team id
  abbr        text not null,             -- ESPN abbreviation (NY, GS, UTAH...)
  name        text not null,
  short_name  text,
  updated_at  timestamptz not null default now()
);

create table if not exists games (
  id              text primary key,      -- ESPN event id
  season          int not null,          -- 2027 = the 2026-27 season
  season_type     int not null,          -- 2 regular season, 3 playoffs
  start_time      timestamptz not null,
  home_id         text not null references teams(id),
  away_id         text not null references teams(id),
  home_pts        int,
  away_pts        int,
  overtime        int not null default 0,
  neutral         boolean not null default false,
  final           boolean not null default false,
  engine_version  int,                   -- lineup engine that processed it
  processed_at    timestamptz
);
create index if not exists games_season_idx on games (season, season_type, start_time);

-- One row per team per game, with the lineup check result.
create table if not exists team_games (
  game_id      text not null references games(id) on delete cascade,
  team_id      text not null references teams(id),
  opponent_id  text not null references teams(id),
  home         boolean not null,
  pts          int not null,
  opp_pts      int not null,
  verified     boolean not null,         -- lineups matched the official box score
  problems     text[] not null default '{}',
  primary key (game_id, team_id)
);
create index if not exists team_games_team_idx on team_games (team_id);

-- Official box score lines.
create table if not exists player_games (
  game_id    text not null references games(id) on delete cascade,
  team_id    text not null references teams(id),
  player_id  text not null,
  name       text not null,
  starter    boolean not null,
  min int not null, pts int not null,
  fgm int not null, fga int not null, tpm int not null, tpa int not null, ftm int not null, fta int not null,
  oreb int not null, dreb int not null, reb int not null, ast int not null, stl int not null, blk int not null,
  tov int not null, pf int not null, pm int not null,
  primary key (game_id, player_id)
);
create index if not exists player_games_player_idx on player_games (player_id);
create index if not exists player_games_team_idx on player_games (team_id);

-- Every lineup that took the floor: time, points and possession counts.
create table if not exists stints (
  game_id  text not null references games(id) on delete cascade,
  team_id  text not null references teams(id),
  players  text[] not null,              -- sorted player ids
  secs     real not null,
  pf int not null, pa int not null,
  fga int not null, fgm int not null, tpa int not null, tpm int not null, fta int not null,
  oreb int not null, dreb int not null, tov int not null,
  o_fga int not null, o_fta int not null, o_oreb int not null, o_dreb int not null, o_tov int not null,
  primary key (game_id, team_id, players)
);
create index if not exists stints_team_idx on stints (team_id);

-- Every field goal attempt with its location (ESPN coordinates, feet).
create table if not exists shots (
  game_id    text not null references games(id) on delete cascade,
  seq        int not null,
  team_id    text not null references teams(id),
  player_id  text not null,
  x real not null, y real not null,
  made boolean not null, three boolean not null,
  primary key (game_id, seq)
);
create index if not exists shots_player_idx on shots (player_id);
create index if not exists shots_team_idx on shots (team_id);

-- Injury reports as they stood before tip-off, so the model can later be
-- tested with what was actually known at the time.
create table if not exists injury_snapshots (
  game_id      text not null references games(id) on delete cascade,
  team_id      text not null references teams(id),
  player_id    text not null,
  name         text,
  status       text not null,
  detail       text,
  captured_at  timestamptz not null,
  primary key (game_id, player_id, captured_at)
);

-- Our line before each game and how it turned out.
create table if not exists picks (
  game_id           text primary key references games(id) on delete cascade,
  recorded_at       timestamptz not null,
  our_margin        real not null,       -- home minus away
  our_total         real not null,
  our_home_win      real not null,
  vegas_provider    text,
  vegas_spread      real,                -- ESPN sign: home spread
  vegas_total       real,
  home_pts          int,
  away_pts          int
);

-- A log of every pipeline run, for monitoring.
create table if not exists pipeline_runs (
  id           bigserial primary key,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  ok           boolean,
  games_added  int not null default 0,
  verified     int not null default 0,
  notes        jsonb not null default '[]'
);

-- Public read, no public writes (the pipeline's server key bypasses RLS).
do $$
declare t text;
begin
  foreach t in array array['teams','games','team_games','player_games','stints','shots','injury_snapshots','picks','pipeline_runs'] loop
    execute format('alter table %I enable row level security', t);
    if not exists (select 1 from pg_policies where tablename = t and policyname = 'public read') then
      execute format('create policy "public read" on %I for select using (true)', t);
    end if;
  end loop;
end $$;
