-- League-wide numbers, rebuilt by scripts/pipeline/aggregate.mjs after each
-- pipeline run from verified lineup data only. Public read-only.

-- Every 2-, 3- and 5-man group that shared the floor this season.
create table if not exists league_units (
  season    int not null,
  size      int not null,
  team_id   text not null references teams(id),
  players   text[] not null,
  secs      real not null,
  games     int not null,
  pf int not null, pa int not null,
  poss real not null, opp_poss real not null,
  fga int not null, fgm int not null, tpm int not null,
  primary key (season, size, team_id, players)
);
create index if not exists league_units_rank_idx on league_units (season, size, secs);

-- Team ratings with each player on and off the court.
create table if not exists league_onoff (
  season     int not null,
  team_id    text not null references teams(id),
  player_id  text not null,
  name       text not null,
  on_secs real not null, on_pf int not null, on_pa int not null, on_poss real not null, on_opp_poss real not null,
  off_secs real not null, off_pf int not null, off_pa int not null, off_poss real not null, off_opp_poss real not null,
  primary key (season, team_id, player_id)
);

-- Team offense and defense per 100 possessions (verified games).
create table if not exists league_teams (
  season    int not null,
  team_id   text not null references teams(id),
  games     int not null,
  secs real not null, pf int not null, pa int not null, poss real not null, opp_poss real not null,
  primary key (season, team_id)
);

do $$
declare t text;
begin
  foreach t in array array['league_units','league_onoff','league_teams'] loop
    execute format('alter table %I enable row level security', t);
    if not exists (select 1 from pg_policies where tablename = t and policyname = 'public read') then
      execute format('create policy "public read" on %I for select using (true)', t);
    end if;
  end loop;
end $$;
