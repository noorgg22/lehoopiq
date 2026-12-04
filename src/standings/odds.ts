/** Playoff odds from /api/odds (20,000 simulated seasons). */

export interface OddsTeam {
  id: string; abbr: string; name: string; conf: 'East' | 'West'; w: number; l: number; rating: number; projW: number; games: number;
  playoffs: number; top6: number; playIn: number; seed1: number; round2: number; confFinals: number; finals: number; title: number;
}
export interface Odds { updated: string; season: number; sims: number; remaining: number; teams: OddsTeam[] }

/** "54%", with the ends written honestly: a simulation can't promise 0 or 100. */
export function oddsText(x: number) {
  if (x >= 0.995) return '>99%';
  if (x < 0.005) return '<1%';
  return `${Math.round(x * 100)}%`;
}

let cache: Promise<Odds> | null = null;
export function fetchOdds(): Promise<Odds> {
  cache ??= fetch('/api/odds', { signal: AbortSignal.timeout(30000) }).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
  cache.catch(() => { cache = null; });
  return cache;
}

