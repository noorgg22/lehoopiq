import { SITE, getJSON, leagueStats, lineFor, teamForm } from './_model.js';

/**
 * Our line for every game on today's ESPN scoreboard that hasn't started,
 * computed with the same model as the game pages (api/_model.js). Cached for
 * five minutes so the home page can show every line in one request.
 *
 * Response: { updated, games: { [eventId]: { margin, total, homeWinChance,
 *   homePoints, awayPoints, home, away, vegas } } }
 */
export default async function handler(req, res) {
  try {
    const board = await getJSON(`${SITE}/scoreboard`);
    const season = board.leagues?.[0]?.season?.year;
    const upcoming = (board.events ?? []).filter(e => e.competitions?.[0]?.status?.type?.state === 'pre');
    const games = {};
    if (upcoming.length && season) {
      const [form, league] = await Promise.all([teamForm(season), leagueStats()]);
      const queue = [...upcoming];
      await Promise.all(Array.from({ length: 5 }, async () => {
        while (queue.length) {
          const e = queue.shift();
          const summary = await getJSON(`${SITE}/summary?event=${e.id}`).catch(() => null);
          const line = summary && lineFor(summary, form, league);
          if (line) games[e.id] = line;
        }
      }));
    }
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=900');
    return res.status(200).json({ updated: new Date().toISOString(), games });
  } catch (e) {
    console.error('lines error', e);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: 'Could not build lines' });
  }
}
