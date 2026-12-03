import modelData from './data/model.json';
import { getCurrentSeasonYear } from './season';

/**
 * LeHoopIQ's game line. Same model and settings as scripts/backtest-model.mjs,
 * which tests it on this season's finished games and writes data/model.json.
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
}

export function predictGame(home: TeamForm, away: TeamForm, neutral: boolean, all: TeamForm[]): Prediction {
  const { hca, k, sigma } = MODEL.settings;
  const leagueAverage = all.reduce((s, t) => s + t.pf * t.gp, 0) / Math.max(1, all.reduce((s, t) => s + t.gp, 0));
  const shrink = (t: TeamForm) => t.gp / (t.gp + k);
  const rating = (t: TeamForm) => (t.pf - t.pa) * shrink(t);
  const homeCourt = neutral ? 0 : hca;
  const margin = rating(home) - rating(away) + homeCourt;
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
