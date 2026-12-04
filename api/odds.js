import { SITE, getJSON } from './_model.js';
import { loadRemaining, loadTeams, simulate } from './_odds.js';

/**
 * Playoff and title odds for every team, from 20,000 simulated seasons
 * (api/_odds.js). Recomputed at most every few hours.
 *
 * Response: { updated, season, sims, remaining, teams: [{ id, abbr, name, conf, w, l,
 *   rating, projW, games, playoffs, top6, playIn, seed1, round2, confFinals, finals, title }] }
 */
export default async function handler(req, res) {
  try {
    const board = await getJSON(`${SITE}/scoreboard`);
    const season = board.leagues?.[0]?.season?.year;
    if (!season) throw new Error('No season');
    const teams = await loadTeams(season);
    if (teams.length !== 30) throw new Error(`Expected 30 teams, got ${teams.length}`);
    const remaining = await loadRemaining(teams);
    const sims = 20000;
    const result = simulate(teams, remaining, { sims, seed: Number(new Date().toISOString().slice(0, 10).replace(/-/g, '')) });
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=10800, stale-while-revalidate=86400');
    return res.status(200).json({ updated: new Date().toISOString(), season, sims, remaining: remaining.length, teams: result });
  } catch (e) {
    console.error('odds', e);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: 'Could not compute the odds right now' });
  }
}
