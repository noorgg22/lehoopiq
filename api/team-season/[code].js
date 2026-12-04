import { db } from '../_db.js';

/**
 * A team's whole regular season in one response, read from the database the
 * pipeline fills (scripts/pipeline/ingest.mjs): both teams' official box
 * scores and this team's verified lineup data for every finished game.
 * Same shape as src/teamSeason.ts builds game by game, so the site can use
 * either. Responds 503 when no database is configured; the site then falls
 * back to building the season from ESPN.
 */
export default async function handler(req, res) {
  const code = String(req.query?.code ?? '').toLowerCase();
  if (!/^[a-z]{2,4}$/.test(code)) return res.status(400).json({ error: 'Bad team code' });
  const sql = db();
  if (!sql) { res.setHeader('Cache-Control', 'no-store'); return res.status(503).json({ error: 'No database configured' }); }

  try {
    const [team] = await sql`select id, abbr, name from teams where lower(abbr) = ${code}`;
    if (!team) return res.status(404).json({ error: 'Team not found' });
    const [{ season }] = await sql`select max(season) as season from games where season_type = 2 and (home_id = ${team.id} or away_id = ${team.id})`;
    const tg = await sql`
      select tg.game_id, tg.opponent_id, tg.home, tg.pts, tg.opp_pts, tg.verified,
             g.start_time, g.overtime, o.abbr as opp_abbr, o.name as opp_name
      from team_games tg
      join games g on g.id = tg.game_id
      join teams o on o.id = tg.opponent_id
      where tg.team_id = ${team.id} and g.season = ${season} and g.season_type = 2 and g.final
      order by g.start_time`;
    const ids = tg.map(r => r.game_id);
    const [players, stints, last] = ids.length ? await Promise.all([
      sql`select game_id, team_id, player_id, name, starter, min, pts, fgm, fga, tpm, tpa, ftm, fta, oreb, dreb, reb, ast, stl, blk, tov, pf, pm
          from player_games where game_id in ${sql(ids)}`,
      sql`select game_id, players, secs, pf, pa, fga, fgm, tpa, tpm, fta, oreb, dreb, tov, o_fga, o_fta, o_oreb, o_dreb, o_tov
          from stints where team_id = ${team.id} and game_id in ${sql(ids)}`,
      sql`select max(finished_at) as at from pipeline_runs where ok`,
    ]) : [[], [], [{ at: null }]];

    const box = p => ({
      id: p.player_id, name: p.name, starter: p.starter, min: p.min, pts: p.pts, fgm: p.fgm, fga: p.fga, tpm: p.tpm, tpa: p.tpa,
      ftm: p.ftm, fta: p.fta, oreb: p.oreb, dreb: p.dreb, reb: p.reb, ast: p.ast, stl: p.stl, blk: p.blk, tov: p.tov, pf: p.pf, pm: p.pm,
    });
    const byGame = new Map(ids.map(id => [id, { mine: [], theirs: [], stints: [] }]));
    for (const p of players) byGame.get(p.game_id)[p.team_id === team.id ? 'mine' : 'theirs'].push(box(p));
    for (const s of stints) byGame.get(s.game_id).stints.push({
      players: s.players, secs: s.secs, pf: s.pf, pa: s.pa, fga: s.fga, fgm: s.fgm, tpa: s.tpa, tpm: s.tpm, fta: s.fta,
      oreb: s.oreb, dreb: s.dreb, tov: s.tov, oFga: s.o_fga, oFta: s.o_fta, oOreb: s.o_oreb, oDreb: s.o_dreb, oTov: s.o_tov,
    });

    const games = tg.map(r => {
      const g = byGame.get(r.game_id);
      return {
        id: r.game_id, date: new Date(r.start_time).toISOString(), home: r.home,
        opp: { id: r.opponent_id, abbr: r.opp_abbr, name: r.opp_name },
        pts: r.pts, oppPts: r.opp_pts, win: r.pts > r.opp_pts, overtime: r.overtime, verified: r.verified,
        players: g.mine, oppPlayers: g.theirs, stints: r.verified ? g.stints : [],
      };
    });

    // Fresh for a minute; after that the cached copy is served while a new one is fetched.
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=120, stale-while-revalidate=600');
    return res.status(200).json({ source: 'db', teamId: team.id, season, updated: last[0]?.at ?? null, games, missing: 0, scheduled: games.length });
  } catch (e) {
    console.error('team-season error', e);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(500).json({ error: 'Database error' });
  }
}
