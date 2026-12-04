import { buildGame } from '../_lineups.js';

/**
 * One finished game, ready for team pages: both teams' official box scores
 * and every lineup's time, points and possession counts, rebuilt from the
 * play-by-play and checked against the box score (see api/_lineups.js).
 *
 * Finished games never change, so they're cached for a year. The site asks
 * for ?v=<engine version>, so a fix to the engine gets fresh copies.
 */
export const ENGINE_VERSION = 1;

export default async function handler(req, res) {
  const id = String(req.query?.id ?? '');
  if (!/^\d{1,12}$/.test(id)) return res.status(400).json({ error: 'Bad game id' });

  let summary;
  try {
    const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${id}`, { signal: AbortSignal.timeout(15000) });
    if (r.status === 404) return res.status(404).json({ error: 'Game not found' });
    if (!r.ok) throw new Error(`ESPN ${r.status}`);
    summary = await r.json();
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: 'ESPN did not respond' });
  }

  const game = buildGame(summary);
  if (!game) {
    res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=60');
    return res.status(200).json({ id, final: false });
  }
  const comp = summary.header.competitions[0];
  const info = Object.fromEntries(comp.competitors.map(c => [String(c.team.id), {
    abbr: c.team.abbreviation, name: c.team.displayName, short: c.team.shortDisplayName ?? c.team.name ?? c.team.abbreviation,
  }]));
  const round = x => Math.round(x * 10) / 10;
  const teams = Object.fromEntries(Object.entries(game.teams).map(([tid, t]) => [tid, {
    ...info[tid],
    home: t.home, opponent: t.opponent, pts: t.pts, oppPts: t.oppPts, verified: t.verified,
    players: t.players,
    // [players, seconds, pts for, pts against, fga, fgm, 3pa, 3pm, fta, oreb, dreb, tov, opp fga, opp fta, opp oreb, opp dreb, opp tov]
    stints: t.stints.map(s => [s.players, round(s.secs), s.pf, s.pa, s.fga, s.fgm, s.tpa, s.tpm, s.fta, s.oreb, s.dreb, s.tov, s.oFga, s.oFta, s.oOreb, s.oDreb, s.oTov]),
  }]));

  res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=31536000, immutable');
  return res.status(200).json({ id, final: true, date: comp.date, overtime: Math.max(0, (summary.plays?.at(-1)?.period?.number ?? 4) - 4), teams });
}
