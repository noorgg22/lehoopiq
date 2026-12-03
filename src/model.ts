import modelData from './data/model.json';
import { getCurrentSeasonYear } from './season';
import type { SeasonStats } from './espn';

/**
 * LeHoopIQ's game line. Same model and settings as scripts/backtest-model.mjs,
 * which tests it on this season's finished games and writes data/model.json.
 * Rest and injury adjustments are only used when that test showed they helped
 * (their weights are 0 otherwise).
 */

export const MODEL = modelData;

export interface TeamForm {
  id: string;
  gp: number;
  /** Points scored and allowed per game this season. */
  pf: number;
  pa: number;
}

interface ESPNStandings {
  children?: { standings?: { entries?: { team: { id: string }; stats: { name: string; value?: number }[] }[] } }[];
}

/** Every team's scoring this season, from ESPN's standings. */
export async function fetchTeamForm(): Promise<Map<string, TeamForm>> {
  const res = await fetch(
    `https://site.api.espn.com/apis/v2/sports/basketball/nba/standings?season=${getCurrentSeasonYear()}`,
    { signal: AbortSignal.timeout(10000) },
  );
  if (!res.ok) throw new Error(`ESPN ${res.status}`);
  const data: ESPNStandings = await res.json();
  const teams = new Map<string, TeamForm>();
  for (const conf of data.children ?? []) {
    for (const entry of conf.standings?.entries ?? []) {
      const stat = (name: string) => entry.stats.find(s => s.name === name)?.value ?? 0;
      const gp = stat('wins') + stat('losses');
      if (gp > 0) teams.set(String(entry.team.id), { id: String(entry.team.id), gp, pf: stat('avgPointsFor'), pa: stat('avgPointsAgainst') });
    }
  }
  return teams;
}

/** Chance that a normal variable falls below x (standard normal CDF). */
function normalCdf(x: number): number {
  // Abramowitz and Stegun 7.1.26; error below 0.0000002.
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const y = 1 - t * Math.exp(-(x * x) / 2) * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  return x >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

/** Game Score per game (Hollinger), with rebounds weighted 0.4. Same as the test script. */
export function gameScore(p: SeasonStats): number {
  const g = Math.max(1, p.gp);
  return p.pts + (0.4 * p.fgm - 0.7 * p.fga - 0.4 * (p.fta - p.ftm)) / g
    + 0.4 * p.reb + p.stl + 0.7 * p.ast + 0.7 * p.blk - 0.4 * p.pf - p.tov;
}

export interface LineupPlayer {
  id: string;
  name: string;
  /** Game Score per game above replacement level. */
  value: number;
  /** Share of the team's games he has played. */
  share: number;
  out: boolean;
  /** Points this player moves the team's rating today. */
  effect: number;
}

/**
 * How today's lineup differs from the one behind the team's season numbers.
 * A regular who is out costs the team the games he usually plays; one who is
 * back after missing games adds the games he missed. `outIds` come from
 * ESPN's injury report (Out or suspended).
 */
export function lineupChange(teamAbbr: string, teamGames: number, league: SeasonStats[], outIds: Set<string>) {
  const { injury = 0, replacement = 0, minGames = 3, minMinutes = 15 } = MODEL.settings as Partial<typeof MODEL.settings>;
  const players: LineupPlayer[] = league
    .filter(p => p.team === teamAbbr && p.gp >= minGames && p.min >= minMinutes)
    .map(p => {
      const value = Math.max(0, gameScore(p) - replacement);
      const share = Math.min(1, p.gp / Math.max(1, teamGames));
      const out = outIds.has(p.id);
      return { id: p.id, name: p.name, value, share, out, effect: injury * value * ((out ? 0 : 1) - share) };
    })
    .filter(p => p.value > 0);
  return { points: players.reduce((sum, p) => sum + p.effect, 0), players };
}

export interface Extras {
  homeLineup?: number;
  awayLineup?: number;
  homeBackToBack?: boolean;
  awayBackToBack?: boolean;
}

export interface Prediction {
  /** Home points minus away points. */
  margin: number;
  total: number;
  homePoints: number;
  awayPoints: number;
  homeWinChance: number;
  homeRating: number;
  awayRating: number;
  homeCourt: number;
  leagueAverage: number;
  /** Home minus away lineup change, in points. */
  lineup: number;
  /** Home minus away rest penalty, in points (negative hurts the home team). */
  rest: number;
}

export function predictGame(home: TeamForm, away: TeamForm, neutral: boolean, all: TeamForm[], extras: Extras = {}): Prediction {
  const { hca, k, sigma } = MODEL.settings;
  const restWeight = (MODEL.settings as { rest?: number }).rest ?? 0;
  const leagueAverage = all.reduce((s, t) => s + t.pf * t.gp, 0) / Math.max(1, all.reduce((s, t) => s + t.gp, 0));
  const shrink = (t: TeamForm) => t.gp / (t.gp + k);
  const rating = (t: TeamForm) => (t.pf - t.pa) * shrink(t);
  const homeCourt = neutral ? 0 : hca;
  const lineup = (extras.homeLineup ?? 0) - (extras.awayLineup ?? 0);
  const rest = -restWeight * ((extras.homeBackToBack ? 1 : 0) - (extras.awayBackToBack ? 1 : 0));
  const margin = rating(home) - rating(away) + homeCourt + lineup + rest;
  const homePoints = leagueAverage + shrink(home) * (home.pf - leagueAverage) + shrink(away) * (away.pa - leagueAverage);
  const awayPoints = leagueAverage + shrink(away) * (away.pf - leagueAverage) + shrink(home) * (home.pa - leagueAverage);
  return {
    margin,
    total: homePoints + awayPoints,
    homePoints,
    awayPoints,
    homeWinChance: normalCdf(margin / sigma),
    homeRating: rating(home),
    awayRating: rating(away),
    homeCourt,
    leagueAverage,
    lineup,
    rest,
  };
}

/** Win chance implied by two American moneylines, with the sportsbook's cut removed. */
export function impliedHomeChance(homeML?: number | null, awayML?: number | null): number | null {
  if (!homeML || !awayML) return null;
  const p = (ml: number) => (ml < 0 ? -ml / (-ml + 100) : 100 / (ml + 100));
  const h = p(homeML), a = p(awayML);
  return h / (h + a);
}

/** Rounds to the nearest half point, the way lines are posted. */
export const toHalf = (x: number) => Math.round(x * 2) / 2;
