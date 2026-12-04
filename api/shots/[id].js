import { extractShots } from '../_shots.js';

/**
 * Every field goal attempt in one NBA game, with where it was taken, from
 * ESPN's play-by-play. A game's play-by-play is about 400 KB, and this sends
 * back only the shots (a few KB). Finished games never change, so they are
 * cached for a year and each game is only fetched from ESPN once.
 *
 * Response: { final, shots: [[athleteId, teamId, x, y, made, three], ...] }
 * (This replaced /api/game-shots, which had no team id, so old cached
 * responses can't mix with the new format.)
 * x is 0 to 50 feet across the court; y is feet from the rim's line (negative between the rim and the baseline), with the
 * rim at about (25, 0.8). Free throws and end-of-quarter heaves are left out,
 * matching the official box score.
 */
export default async function handler(req, res) {
  const id = String(req.query?.id ?? '');
  if (!/^\d{1,12}$/.test(id)) return res.status(400).json({ error: 'Bad game id' });

  let data;
  try {
    const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${id}`, {
      signal: AbortSignal.timeout(15000),
    });
    if (r.status === 404) return res.status(404).json({ error: 'Game not found' });
    if (!r.ok) throw new Error(`ESPN ${r.status}`);
    data = await r.json();
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: 'ESPN did not respond' });
  }

  const final = Boolean(data.header?.competitions?.[0]?.status?.type?.completed);
  const shots = extractShots(data);

  res.setHeader('Cache-Control', final
    ? 'public, max-age=86400, s-maxage=31536000, immutable'
    : 'public, max-age=30, s-maxage=60');
  return res.status(200).json({ final, shots });
}
