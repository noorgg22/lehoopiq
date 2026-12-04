/**
 * Rebuilds the league-wide tables (league_units, league_onoff, league_teams)
 * for the current season from verified lineup data, using the same math as
 * team pages (src/teamStats.ts), so the numbers match exactly.
 *
 *   node scripts/pipeline/aggregate.mjs
 *
 * Runs after ingest.mjs in the pipeline. Rebuilding takes a few seconds and
 * replaces the season's rows in one transaction.
 */
import postgres from 'postgres';
import { togetherStats, unitStats } from '../../src/teamStats.ts';

const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL_NON_POOLING ?? process.env.POSTGRES_URL;
if (!url) throw new Error('Set DATABASE_URL (or POSTGRES_URL).');
const local = /localhost|127\.0\.0\.1/.test(url);
const sql = postgres(url, { ssl: local ? false : 'require', max: 2, onnotice: () => {}, prepare: false });
const MIN_SECS = 60; // groups with under a minute together aren't stored

try {
  const [{ season }] = await sql`select max(season) as season from games where final and season_type = 2`;
  const verified = await sql`
    select tg.game_id, tg.team_id from team_games tg join games g on g.id = tg.game_id
    where g.season = ${season} and g.season_type = 2 and tg.verified`;
  const stints = await sql`
    select s.* from stints s join team_games tg using (game_id, team_id) join games g on g.id = s.game_id
    where g.season = ${season} and g.season_type = 2 and tg.verified`;
  const names = new Map((await sql`
    select distinct on (player_id) player_id, name from player_games pg join games g on g.id = pg.game_id
    where g.season = ${season} order by player_id, g.start_time desc`).map(r => [r.player_id, r.name]));

  // Team -> games -> stints, in the shape src/teamStats.ts expects.
  const teams = new Map();
  for (const v of verified) {
    if (!teams.has(v.team_id)) teams.set(v.team_id, new Map());
    teams.get(v.team_id).set(v.game_id, { id: v.game_id, verified: true, stints: [] });
  }
  for (const s of stints) {
    teams.get(s.team_id)?.get(s.game_id)?.stints.push({
      players: s.players, secs: s.secs, pf: s.pf, pa: s.pa, fga: s.fga, fgm: s.fgm, tpa: s.tpa, tpm: s.tpm, fta: s.fta,
      oreb: s.oreb, dreb: s.dreb, tov: s.tov, oFga: s.o_fga, oFta: s.o_fta, oOreb: s.o_oreb, oDreb: s.o_dreb, oTov: s.o_tov,
    });
  }

  const units = [], onoff = [], teamRows = [];
  for (const [teamId, gameMap] of teams) {
    const games = [...gameMap.values()];
    for (const size of [2, 3, 5]) {
      for (const u of unitStats(games, size)) {
        if (u.secs < MIN_SECS) continue;
        units.push({
          season, size, team_id: teamId, players: u.players, secs: u.secs, games: u.games, pf: u.pf, pa: u.pa,
          poss: u.poss, opp_poss: u.oppPoss, fga: u.fga, fgm: u.fgm, tpm: u.tpm,
        });
      }
    }
    const all = togetherStats(games, []).on;
    teamRows.push({ season, team_id: teamId, games: games.length, secs: all.secs, pf: all.pf, pa: all.pa, poss: all.poss, opp_poss: all.oppPoss });
    const ids = [...new Set(games.flatMap(g => g.stints.flatMap(s => s.players)))];
    for (const id of ids) {
      const { on, off } = togetherStats(games, [id]);
      if (on.secs < MIN_SECS) continue;
      onoff.push({
        season, team_id: teamId, player_id: id, name: names.get(id) ?? id,
        on_secs: on.secs, on_pf: on.pf, on_pa: on.pa, on_poss: on.poss, on_opp_poss: on.oppPoss,
        off_secs: off.secs, off_pf: off.pf, off_pa: off.pa, off_poss: off.poss, off_opp_poss: off.oppPoss,
      });
    }
  }

  const chunks = (rows, n = 800) => Array.from({ length: Math.ceil(rows.length / n) }, (_, i) => rows.slice(i * n, i * n + n));
  await sql.begin(async tx => {
    await tx`delete from league_units where season = ${season}`;
    await tx`delete from league_onoff where season = ${season}`;
    await tx`delete from league_teams where season = ${season}`;
    for (const c of chunks(units)) await tx`insert into league_units ${tx(c)}`;
    for (const c of chunks(onoff)) await tx`insert into league_onoff ${tx(c)}`;
    if (teamRows.length) await tx`insert into league_teams ${tx(teamRows)}`;
  });
  console.log(`League tables for ${season}: ${units.length} groups, ${onoff.length} on/off rows, ${teamRows.length} teams.`);
} finally {
  await sql.end();
}
