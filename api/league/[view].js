import { db } from '../_db.js';

/**
 * League-wide numbers from the tables scripts/pipeline/aggregate.mjs builds
 * (verified lineup data only). Ratings are points per 100 possessions.
 *
 *   /api/league/teams                               every team's offense, defense, net
 *   /api/league/units?size=3&min=150&order=best     top 2/3/5-man groups (order: best|worst|minutes)
 *   /api/league/impact?min=300&order=best           on/off net rating swing by player
 */
const MIN_DEFAULT = { 2: 300, 3: 150, 5: 50 };
const NET = sql => sql`(pf / nullif(poss, 0) * 100 - pa / nullif(opp_poss, 0) * 100)`;

export default async function handler(req, res) {
  const sql = db();
  if (!sql) { res.setHeader('Cache-Control', 'no-store'); return res.status(503).json({ error: 'No database configured' }); }
  const view = String(req.query?.view ?? '');
  try {
    const [{ season }] = await sql`select max(season) as season from league_teams`;
    let body;
    if (view === 'teams') {
      const rows = await sql`
        select t.id, t.abbr, t.name, lt.games, lt.secs, lt.pf, lt.pa, lt.poss, lt.opp_poss
        from league_teams lt join teams t on t.id = lt.team_id where lt.season = ${season}`;
      body = { teams: rows.map(r => ({ id: r.id, abbr: r.abbr, name: r.name, games: r.games, minutes: r.secs / 60,
        off: (r.pf / r.poss) * 100, def: (r.pa / r.opp_poss) * 100, net: (r.pf / r.poss - r.pa / r.opp_poss) * 100,
        pace: ((r.poss + r.opp_poss) / 2) / (r.secs / 60) * 48 })) };
    } else if (view === 'units') {
      const size = [2, 3, 5].includes(Number(req.query.size)) ? Number(req.query.size) : 5;
      const min = Math.max(0, Number(req.query.min ?? MIN_DEFAULT[size]) || 0);
      const order = ['best', 'worst', 'minutes'].includes(req.query.order) ? req.query.order : 'best';
      const sort = order === 'minutes' ? sql`secs desc` : order === 'worst' ? sql`${NET(sql)} asc` : sql`${NET(sql)} desc`;
      const rows = await sql`
        select u.team_id, t.abbr, u.players, u.secs, u.games, u.pf, u.pa, u.poss, u.opp_poss, u.fga, u.fgm, u.tpm
        from league_units u join teams t on t.id = u.team_id
        where u.season = ${season} and u.size = ${size} and u.secs >= ${min * 60}
        order by ${sort} limit 30`;
      const ids = [...new Set(rows.flatMap(r => r.players))];
      const names = ids.length ? await sql`select distinct on (player_id) player_id, name from league_onoff where season = ${season} and player_id in ${sql(ids)}` : [];
      const [{ count }] = await sql`select count(*)::int as count from league_units where season = ${season} and size = ${size} and secs >= ${min * 60}`;
      body = { size, min, order, total: count, names: Object.fromEntries(names.map(n => [n.player_id, n.name])),
        units: rows.map(r => ({ team: r.abbr, players: r.players, minutes: r.secs / 60, games: r.games, pm: r.pf - r.pa,
          off: (r.pf / r.poss) * 100, def: (r.pa / r.opp_poss) * 100, net: (r.pf / r.poss - r.pa / r.opp_poss) * 100,
          efg: r.fga ? (r.fgm + 0.5 * r.tpm) / r.fga : null })) };
    } else if (view === 'impact') {
      const min = Math.max(0, Number(req.query.min ?? 300) || 0);
      const order = req.query.order === 'worst' ? 'worst' : 'best';
      const swing = sql`((on_pf / nullif(on_poss,0) - on_pa / nullif(on_opp_poss,0)) - (off_pf / nullif(off_poss,0) - off_pa / nullif(off_opp_poss,0))) * 100`;
      const rows = await sql`
        select o.*, t.abbr from league_onoff o join teams t on t.id = o.team_id
        where o.season = ${season} and o.on_secs >= ${min * 60} and o.off_secs >= ${120 * 60}
        order by ${swing} ${order === 'worst' ? sql`asc` : sql`desc`} nulls last limit 30`;
      body = { min, order, players: rows.map(r => {
        const onNet = (r.on_pf / r.on_poss - r.on_pa / r.on_opp_poss) * 100, offNet = (r.off_pf / r.off_poss - r.off_pa / r.off_opp_poss) * 100;
        return { id: r.player_id, name: r.name, team: r.abbr, onMinutes: r.on_secs / 60, offMinutes: r.off_secs / 60,
          onNet, offNet, swing: onNet - offNet, onOff: (r.on_pf / r.on_poss) * 100, onDef: (r.on_pa / r.on_opp_poss) * 100 };
      }) };
    } else if (view === 'player') {
      // One player's regular season, game by game, plus his on/off numbers.
      const id = String(req.query.id ?? '');
      if (!/^\d{1,12}$/.test(id)) return res.status(400).json({ error: 'Bad player id' });
      const rows = await sql`
        select g.id as game_id, g.start_time, g.final, tg.home, tg.pts as team_pts, tg.opp_pts, t.abbr as team, o.abbr as opp,
               pg.starter, pg.min, pg.pts, pg.fgm, pg.fga, pg.tpm, pg.tpa, pg.ftm, pg.fta, pg.oreb, pg.dreb, pg.reb, pg.ast, pg.stl, pg.blk, pg.tov, pg.pf, pg.pm
        from player_games pg
        join games g on g.id = pg.game_id
        join team_games tg on tg.game_id = pg.game_id and tg.team_id = pg.team_id
        join teams t on t.id = pg.team_id join teams o on o.id = tg.opponent_id
        where pg.player_id = ${id} and g.season = ${season} and g.season_type = 2 and g.final
        order by g.start_time`;
      const [onoff] = await sql`select o.*, t.abbr from league_onoff o join teams t on t.id = o.team_id where o.season = ${season} and o.player_id = ${id} order by o.on_secs desc limit 1`;
      body = {
        games: rows.map(r => ({
          id: r.game_id, date: r.start_time, home: r.home, team: r.team, opp: r.opp, won: r.team_pts > r.opp_pts, score: [r.team_pts, r.opp_pts],
          starter: r.starter, min: r.min, pts: r.pts, fgm: r.fgm, fga: r.fga, tpm: r.tpm, tpa: r.tpa, ftm: r.ftm, fta: r.fta,
          reb: r.reb, ast: r.ast, stl: r.stl, blk: r.blk, tov: r.tov, pf: r.pf, pm: r.pm,
        })),
        onoff: onoff && onoff.on_poss > 0 && onoff.off_poss > 0 ? {
          team: onoff.abbr, onMinutes: onoff.on_secs / 60, offMinutes: onoff.off_secs / 60,
          onNet: (onoff.on_pf / onoff.on_poss - onoff.on_pa / onoff.on_opp_poss) * 100,
          offNet: (onoff.off_pf / onoff.off_poss - onoff.off_pa / onoff.off_opp_poss) * 100,
        } : null,
      };
    } else {
      return res.status(404).json({ error: 'Unknown view' });
    }
    res.setHeader('Cache-Control', 'public, max-age=120, s-maxage=600, stale-while-revalidate=3600');
    return res.status(200).json({ season, ...body });
  } catch (e) {
    console.error('league error', e);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(500).json({ error: 'Database error' });
  }
}
