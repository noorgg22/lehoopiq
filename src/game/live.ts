import type { BoxLine } from '../teamSeason';

/**
 * Helpers for the live Game Center, reading ESPN's game summary: box scores,
 * a play-by-play timeline with win probability and score margin, and runs.
 */

export interface EspnPlay {
  id: string;
  text?: string;
  type?: { text?: string };
  period?: { number?: number };
  clock?: { displayValue?: string };
  homeScore?: number;
  awayScore?: number;
  scoringPlay?: boolean;
  scoreValue?: number;
  team?: { id?: string };
}

interface EspnBoxTeam {
  team: { id: string };
  statistics?: { keys: string[]; athletes: { athlete: { id: string; displayName: string }; starter?: boolean; stats?: string[] }[] }[];
}

export interface LiveSummary {
  plays?: EspnPlay[];
  winprobability?: { playId: string; homeWinPercentage: number }[];
  boxscore?: { players?: EspnBoxTeam[] };
}

const periodLength = (p: number) => (p <= 4 ? 720 : 300);
/** Seconds since tip-off. */
export function elapsed(period: number, clock: string | undefined): number {
  const v = String(clock ?? '0');
  const left = v.includes(':') ? Number(v.split(':')[0]) * 60 + Number(v.split(':')[1]) : Number(v);
  let before = 0;
  for (let p = 1; p < period; p++) before += periodLength(p);
  return before + periodLength(period) - (Number.isFinite(left) ? left : 0);
}
export const gameLength = (periods: number) => Array.from({ length: Math.max(4, periods) }, (_, i) => periodLength(i + 1)).reduce((a, b) => a + b, 0);

/** Official box score lines by team id. */
export function parseBox(summary: LiveSummary): Record<string, BoxLine[]> {
  const out: Record<string, BoxLine[]> = {};
  for (const t of summary.boxscore?.players ?? []) {
    const st = t.statistics?.[0];
    if (!st) continue;
    const idx = (k: string) => st.keys.indexOf(k);
    const split = (v: string | undefined, i: number) => Number(String(v ?? '0-0').split('-')[i]) || 0;
    out[String(t.team.id)] = st.athletes.filter(a => a.stats?.length).map(a => {
      const v = (k: string) => Number(a.stats![idx(k)]) || 0;
      const fg = a.stats![idx('fieldGoalsMade-fieldGoalsAttempted')];
      const tp = a.stats![idx('threePointFieldGoalsMade-threePointFieldGoalsAttempted')];
      const ft = a.stats![idx('freeThrowsMade-freeThrowsAttempted')];
      return {
        id: String(a.athlete.id), name: a.athlete.displayName, starter: Boolean(a.starter),
        min: v('minutes'), pts: v('points'), fgm: split(fg, 0), fga: split(fg, 1), tpm: split(tp, 0), tpa: split(tp, 1), ftm: split(ft, 0), fta: split(ft, 1),
        oreb: v('offensiveRebounds'), dreb: v('defensiveRebounds'), reb: v('rebounds'), ast: v('assists'), stl: v('steals'), blk: v('blocks'),
        tov: v('turnovers'), pf: v('fouls'), pm: v('plusMinus'),
      };
    });
  }
  return out;
}

export interface FlowPoint { t: number; margin: number; homeWin: number | null; period: number; clock: string }

/** One point per play: elapsed time, home margin and home win chance (when ESPN has it). */
export function flow(summary: LiveSummary): FlowPoint[] {
  const wp = new Map((summary.winprobability ?? []).map(w => [w.playId, w.homeWinPercentage]));
  const pts: FlowPoint[] = [];
  for (const p of summary.plays ?? []) {
    const period = p.period?.number ?? 1;
    const h = Number(p.homeScore), a = Number(p.awayScore);
    if (!Number.isFinite(h) || !Number.isFinite(a)) continue;
    pts.push({ t: elapsed(period, p.clock?.displayValue), margin: h - a, homeWin: wp.get(p.id) ?? null, period, clock: p.clock?.displayValue ?? '' });
  }
  return pts.sort((x, y) => x.t - y.t);
}

export interface Run { teamId: string; points: number; allowed: number; period: number; startClock: string; endClock: string }

/** Each team's biggest scoring run (points scored while the other side scored at most `allowed`). */
export function biggestRuns(summary: LiveSummary, teamIds: string[]): Run[] {
  const scores = (summary.plays ?? []).filter(p => p.scoringPlay && Number(p.scoreValue) > 0 && p.team?.id);
  return teamIds.map(teamId => {
    let best: Run | null = null;
    for (let i = 0; i < scores.length; i++) {
      if (String(scores[i].team?.id) !== teamId) continue;
      let pts = 0, allowed = 0;
      for (let j = i; j < scores.length; j++) {
        const mine = String(scores[j].team?.id) === teamId;
        if (!mine) { allowed += Number(scores[j].scoreValue); if (allowed > 0) break; }
        else pts += Number(scores[j].scoreValue);
        if (!best || pts > best.points) {
          best = { teamId, points: pts, allowed, period: scores[i].period?.number ?? 1, startClock: scores[i].clock?.displayValue ?? '', endClock: scores[j].clock?.displayValue ?? '' };
        }
      }
    }
    return best;
  }).filter((r): r is Run => r !== null);
}
