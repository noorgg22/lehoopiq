import type { SeasonStats } from './espn';

/**
 * Percentile ratings. Each one is a single real stat compared with every
 * qualified player, so any rating can be checked against the box scores.
 */

export const MIN_MINUTES = 15;

/** Played in at least half as many games as the league leader, at 15+ minutes a game. */
export function minGames(league: SeasonStats[]): number {
  const most = Math.max(0, ...league.map(p => p.gp));
  return Math.max(1, Math.ceil(most / 2));
}

export const trueShooting = (p: SeasonStats) =>
  p.fga + p.fta > 0 ? p.pts * p.gp / (2 * (p.fga + 0.44 * p.fta)) : null;

export interface RatingDef {
  key: string;
  label: string;
  color: string;
  value: (p: SeasonStats) => number | null;
  format: (v: number) => string;
  /** Minimum volume for a percentage to count. */
  enough?: (p: SeasonStats) => boolean;
  enoughText?: string;
}

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const perGame = (v: number) => v.toFixed(1);

export const RATINGS: RatingDef[] = [
  { key: 'pts', label: 'Scoring', color: 'var(--brand-text)', value: p => p.pts, format: perGame },
  { key: 'ts', label: 'True Shooting', color: 'var(--brand-text)', value: trueShooting, format: pct },
  {
    key: 'tp', label: '3PT Shooting', color: 'var(--cool)', value: p => (p.tpa ? p.tpm / p.tpa : null), format: pct,
    enough: p => p.tpa / p.gp >= 1, enoughText: 'at least 1 three-point attempt a game',
  },
  {
    key: 'ft', label: 'Free Throws', color: 'var(--cool)', value: p => (p.fta ? p.ftm / p.fta : null), format: pct,
    enough: p => p.fta / p.gp >= 1, enoughText: 'at least 1 free throw attempt a game',
  },
  { key: 'reb', label: 'Rebounding', color: 'var(--gold)', value: p => p.reb, format: perGame },
  { key: 'ast', label: 'Playmaking', color: 'var(--gold)', value: p => p.ast, format: perGame },
  { key: 'stl', label: 'Steals', color: 'var(--muted-foreground)', value: p => p.stl, format: perGame },
  { key: 'blk', label: 'Blocks', color: 'var(--muted-foreground)', value: p => p.blk, format: perGame },
];

export interface Rating {
  def: RatingDef;
  value: number;
  /** 0 to 100: the share of other qualified players this player is ahead of. Null without enough volume. */
  percentile: number | null;
}

export interface Ratings {
  qualified: boolean;
  pool: number;
  minGames: number;
  ratings: Rating[];
}

export function rate(player: SeasonStats, league: SeasonStats[]): Ratings {
  const games = minGames(league);
  const qualifies = (p: SeasonStats) => p.gp >= games && p.min >= MIN_MINUTES;
  const pool = league.filter(qualifies);
  const qualified = qualifies(player);

  const ratings = RATINGS.flatMap<Rating>(def => {
    const value = def.value(player);
    if (value === null) return [];
    if (!qualified || (def.enough && !def.enough(player))) return [{ def, value, percentile: null }];
    const others = pool
      .filter(p => p.id !== player.id && (!def.enough || def.enough(p)))
      .map(def.value)
      .filter((v): v is number => v !== null);
    if (others.length === 0) return [{ def, value, percentile: null }];
    const below = others.filter(v => v < value).length;
    const tied = others.filter(v => v === value).length;
    return [{ def, value, percentile: Math.round((100 * (below + tied / 2)) / others.length) }];
  });

  return { qualified, pool: pool.length, minGames: games, ratings };
}
