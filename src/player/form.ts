/** A player's season game by game, from /api/league/player (our database of official box scores). */

export interface LogGame {
  id: string; date: string; home: boolean; team: string; opp: string; won: boolean; score: [number, number];
  starter: boolean; min: number; pts: number; fgm: number; fga: number; tpm: number; tpa: number; ftm: number; fta: number;
  reb: number; ast: number; stl: number; blk: number; tov: number; pf: number; pm: number;
}
export interface OnOff { team: string; onMinutes: number; offMinutes: number; onNet: number; offNet: number }
export interface PlayerLog { season: number; games: LogGame[]; onoff: OnOff | null }

export async function fetchPlayerLog(id: string): Promise<PlayerLog> {
  const r = await fetch(`/api/league/player?id=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(String(r.status));
  const d = await r.json();
  // Games the player was in uniform for but didn't play aren't counted, matching ESPN's games played.
  return { ...d, games: (d.games as LogGame[]).filter(g => g.min > 0) };
}

export interface Split { gp: number; min: number; pts: number; reb: number; ast: number; tpm: number; fg: number | null; three: number | null; pm: number }

export function split(games: LogGame[]): Split | null {
  const n = games.length;
  if (!n) return null;
  const sum = (k: keyof LogGame) => games.reduce((s, g) => s + (g[k] as number), 0);
  const fga = sum('fga'), tpa = sum('tpa');
  return {
    gp: n, min: sum('min') / n, pts: sum('pts') / n, reb: sum('reb') / n, ast: sum('ast') / n, tpm: sum('tpm') / n,
    fg: fga ? sum('fgm') / fga : null, three: tpa ? sum('tpm') / tpa : null, pm: sum('pm') / n,
  };
}

/**
 * Hot or cold: scoring over the last 5 games against the season average.
 * Only said when the gap is big (15%+ and at least 2 points) and the player
 * has enough games for the average to mean something.
 */
export function form(games: LogGame[]): { label: 'Hot' | 'Cold' | null; last5: Split; season: Split } | null {
  const season = split(games), last5 = split(games.slice(-5));
  if (!season || !last5 || games.length < 8) return null;
  const gap = last5.pts - season.pts;
  const big = Math.abs(gap) >= 2 && Math.abs(gap) / Math.max(season.pts, 1) >= 0.15;
  return { label: big ? (gap > 0 ? 'Hot' : 'Cold') : null, last5, season };
}
