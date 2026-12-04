import { db } from './_db.js';
import { getJSON } from './_model.js';

/**
 * "Whose Shots?": one mystery player a day, guessed from his shot chart.
 * Everyone gets the same player on the same New York day. The pool is every
 * player with at least 220 shots this regular season, in a fixed shuffled
 * order, so puzzles don't follow any pattern a player could spot.
 *
 * Response: { number, date, games, fga, fgm, shots: [[x, y, made, three]], answer }
 * `answer` holds the name and hints, encoded so they aren't readable at a
 * glance in the page's network tab (this is a game, not a secret).
 */
const FIRST_DAY = '2026-12-04';
const EAST = new Set(['ATL', 'BOS', 'BKN', 'CHA', 'CHI', 'CLE', 'DET', 'IND', 'MIA', 'MIL', 'NY', 'ORL', 'PHI', 'TOR', 'WSH']);

const nyToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

function shuffled(items, seed) {
  let a = seed >>> 0;
  const rand = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

export default async function handler(req, res) {
  const sql = db();
  if (!sql) return res.status(503).json({ error: 'No database' });
  try {
    const date = nyToday();
    const number = Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${FIRST_DAY}T12:00:00Z`)) / 864e5) + 1;
    const [{ season }] = await sql`select max(season) as season from games where season_type = 2`;
    // Only games before today began in New York, so the puzzle can't change during the day.
    const before = sql`(${date}::timestamp at time zone 'America/New_York')`;
    const pool = await sql`
      select pg.player_id, max(pg.name) as name, sum(pg.fga)::int as fga, count(*)::int as games, round(avg(pg.pts)::numeric, 1)::float as ppg
      from player_games pg join games g on g.id = pg.game_id
      where g.season = ${season} and g.season_type = 2 and pg.min > 0 and g.start_time < ${before}
      group by pg.player_id having sum(pg.fga) >= 220
      order by pg.player_id`;
    if (!pool.length) throw new Error('Empty pool');
    const order = shuffled(pool, 20270101);
    const pick = order[(number - 1) % order.length];

    const shots = await sql`
      select s.x, s.y, s.made, s.three from shots s join games g on g.id = s.game_id
      where s.player_id = ${pick.player_id} and g.season = ${season} and g.season_type = 2 and g.start_time < ${before}`;
    const [latest] = await sql`
      select t.abbr from player_games pg join games g on g.id = pg.game_id join teams t on t.id = pg.team_id
      where pg.player_id = ${pick.player_id} and g.start_time < ${before} order by g.start_time desc limit 1`;
    const athlete = (await getJSON(`https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/${pick.player_id}`).catch(() => null))?.athlete;
    const team = latest?.abbr ?? athlete?.team?.abbreviation ?? '';

    const answer = {
      id: pick.player_id, name: athlete?.displayName ?? pick.name,
      hints: [
        athlete?.position?.displayName ? { label: 'Position', value: athlete.position.displayName } : null,
        { label: 'Conference', value: EAST.has(team) ? 'East' : 'West' },
        { label: 'Points per game', value: pick.ppg.toFixed(1) },
        { label: 'Team', value: team, team },
        athlete?.jersey ? { label: 'Jersey', value: `#${athlete.jersey}` } : { label: 'First name starts with', value: (athlete?.displayName ?? pick.name).charAt(0) },
      ].filter(Boolean),
    };
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=600, stale-while-revalidate=600');
    return res.status(200).json({
      number, date, games: pick.games, fga: shots.length, fgm: shots.filter(s => s.made).length,
      shots: shots.map(s => [s.x, s.y, s.made ? 1 : 0, s.three ? 1 : 0]),
      answer: Buffer.from(JSON.stringify(answer)).toString('base64'),
    });
  } catch (e) {
    console.error('guess', e);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: 'The puzzle could not be loaded' });
  }
}
