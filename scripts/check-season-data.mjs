/**
 * Accuracy check for team pages, across all 30 teams:
 *   1. Player season totals built from our game box scores match ESPN's
 *      season stats (for players who spent the season with one team).
 *   2. On verified games, every player's plus-minus rebuilt from lineup data
 *      equals the official box score.
 *   3. Verified lineups cover every second of every game.
 * Exits with an error if anything is off, so a failed run shows on GitHub.
 *
 *   node scripts/check-season-data.mjs                      (live site)
 *   SITE=http://localhost:5180 node scripts/check-season-data.mjs
 */
import { playerTotals, togetherStats, unitStats } from '../src/teamStats.ts';

const SITE = process.env.SITE ?? 'https://lehoopiq.vercel.app';
const ENGINE_VERSION = 1; // keep in step with src/teamSeason.ts
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const getJSON = async url => { for (let i = 0; i < 4; i++) { try { const r = await fetch(url, { signal: AbortSignal.timeout(30000) }); if (r.ok) return r.json(); } catch { /* retry */ } await new Promise(r => setTimeout(r, 1000 * (i + 1))); } throw new Error(`Failed: ${url}`); };

const L = await getJSON('https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/statistics/byathlete?isqualified=false&page=1&limit=1000');
const names = Object.fromEntries(L.categories.map(c => [c.name, c.names]));
const league = new Map(L.athletes.map(a => {
  const v = (c, s) => a.categories.find(x => x.name === c).values[names[c].indexOf(s)];
  return [String(a.athlete.id), { team: a.athlete.teamShortName, gp: v('general', 'gamesPlayed'), pts: v('offensive', 'points'), ast: v('offensive', 'assists'), fgm: v('offensive', 'fieldGoalsMade'), fga: v('offensive', 'fieldGoalsAttempted') }];
}));
const teams = await getJSON(`${ESPN}/teams`);
const codes = teams.sports[0].leagues[0].teams.map(t => t.team.abbreviation.toLowerCase());

const problems = [];
let teamGames = 0, verified = 0, compared = 0, pmChecked = 0;
for (const code of codes) {
  const sch = await getJSON(`${ESPN}/teams/${code}/schedule`);
  const tid = String(sch.team.id), abbr = sch.team.abbreviation;
  const ids = sch.events.filter(e => e.seasonType?.type === 2 && e.competitions[0].status.type.completed).map(e => e.id);
  const games = [];
  for (const id of ids) {
    const g = await getJSON(`${SITE}/api/lineups/${id}?v=${ENGINE_VERSION}`);
    const m = g.teams?.[tid];
    if (!g.final || !m) { problems.push(`${abbr} game ${id} not available`); continue; }
    games.push({ id, verified: m.verified, overtime: g.overtime, players: m.players, oppPlayers: g.teams[m.opponent].players,
      stints: m.stints.map(([players, secs, pf, pa, fga, fgm, tpa, tpm, fta, oreb, dreb, tov, oFga, oFta, oOreb, oDreb, oTov]) => ({ players, secs, pf, pa, fga, fgm, tpa, tpm, fta, oreb, dreb, tov, oFga, oFta, oOreb, oDreb, oTov })) });
  }
  teamGames += games.length; verified += games.filter(g => g.verified).length;
  const v = games.filter(g => g.verified);
  for (const p of playerTotals(games)) {
    const e = league.get(p.id);
    if (e && e.team === abbr && e.gp === p.gp) {
      compared++;
      // ESPN's season page and box scores occasionally differ by one; allow that, flag more.
      const off = Math.abs(e.pts - p.pts) + Math.abs(e.ast - p.ast) + Math.abs(e.fgm - p.fgm) + Math.abs(e.fga - p.fga);
      if (off > 1) problems.push(`${abbr} ${p.name}: season totals differ from ESPN (${p.pts}/${p.ast}/${p.fgm}-${p.fga} vs ${e.pts}/${e.ast}/${e.fgm}-${e.fga})`);
    }
    const boxPm = v.reduce((s, g) => s + (g.players.find(b => b.id === p.id)?.pm ?? 0), 0);
    const { on } = togetherStats(games, [p.id]);
    pmChecked++;
    if (on.pf - on.pa !== boxPm) problems.push(`${abbr} ${p.name}: lineup +/- ${on.pf - on.pa} vs box ${boxPm}`);
  }
  const five = unitStats(games, 5).reduce((s, u) => s + u.secs, 0);
  const expect = v.reduce((s, g) => s + 2880 + 300 * g.overtime, 0);
  if (Math.abs(five - expect) > 1) problems.push(`${abbr}: lineups cover ${five}s of ${expect}s`);
}
console.log(`Teams ${codes.length} · team-games ${teamGames} · verified for lineups ${verified} (${((100 * verified) / teamGames).toFixed(1)}%) · players compared with ESPN ${compared} · +/- checks ${pmChecked}`);
if (verified / teamGames < 0.8) problems.push(`Only ${verified} of ${teamGames} team-games verified; ESPN data may have changed`);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('All checks passed.');
