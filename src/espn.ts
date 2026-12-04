/**
 * Player and team data from ESPN. Everything uses ESPN's IDs, so links,
 * photos and stats always refer to the same person. These endpoints allow
 * browser requests, so the site doesn't need its own server for them.
 */

const SITE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const ATHLETES = 'https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba';

async function getJSON<T>(url: string): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`ESPN ${res.status}`);
  return res.json() as Promise<T>;
}

/** Turns "12.3", "45.6" or "-" into a number, or null when there isn't one. */
export function num(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || !/^-?\d+(\.\d+)?$/.test(value.trim())) return null;
  return Number(value);
}

/** 2027 -> "2026-27". ESPN names seasons by the year they end. */
export const seasonLabel = (endYear: number) => `${endYear - 1}-${String(endYear % 100).padStart(2, '0')}`;

// ---------- Player profile ----------

export interface Athlete {
  id: string;
  name: string;
  active: boolean;
  headshot: string | null;
  jersey: string | null;
  position: string | null;
  height: string | null;
  weight: string | null;
  age: number | null;
  birthPlace: string | null;
  draft: string | null;
  experience: string | null;
  team: { id: string; name: string; abbr: string } | null;
}

interface ESPNAthleteResponse {
  athlete?: {
    id: string; displayName: string; active?: boolean; jersey?: string;
    headshot?: { href?: string }; position?: { displayName?: string };
    displayHeight?: string; displayWeight?: string; age?: number; displayBirthPlace?: string;
    displayDraft?: string; displayExperience?: string;
    team?: { id: string; displayName: string; abbreviation: string };
  };
}

export async function fetchAthlete(id: string): Promise<Athlete | null> {
  let data: ESPNAthleteResponse;
  try {
    data = await getJSON<ESPNAthleteResponse>(`${ATHLETES}/athletes/${encodeURIComponent(id)}`);
  } catch (e) {
    if (e instanceof Error && e.message === 'ESPN 404') return null;
    throw e;
  }
  const a = data.athlete;
  if (!a) return null;
  const active = a.active === true;
  return {
    id: String(a.id),
    name: a.displayName,
    active,
    headshot: a.headshot?.href ?? null,
    jersey: a.jersey ?? null,
    position: a.position?.displayName ?? null,
    height: a.displayHeight ?? null,
    weight: a.displayWeight ?? null,
    // ESPN keeps counting for players who have died, so only show it for active players.
    age: active ? a.age ?? null : null,
    birthPlace: a.displayBirthPlace ?? null,
    draft: a.displayDraft ?? null,
    experience: active ? a.displayExperience ?? null : null,
    // For inactive players this is only their last team.
    team: active && a.team ? { id: String(a.team.id), name: a.team.displayName, abbr: a.team.abbreviation } : null,
  };
}

// ---------- Career stats ----------

export interface SeasonLine {
  year: number;
  team: string; // abbreviation, or "TOT" for a season split between teams
  isTotal: boolean;
  gp: number | null;
  gs: number | null;
  min: number | null;
  fgm: number | null; fga: number | null; fgPct: number | null;
  tpm: number | null; tpa: number | null; tpPct: number | null;
  ftm: number | null; fta: number | null; ftPct: number | null;
  oreb: number | null; dreb: number | null; reb: number | null;
  ast: number | null; stl: number | null; blk: number | null;
  pf: number | null; tov: number | null; pts: number | null;
}

export interface Career {
  /** One row per team per season, plus a "TOT" row when a player was traded. */
  rows: SeasonLine[];
  /** ESPN's career per-game averages. */
  career: SeasonLine | null;
  /** True only when the seasons listed add up to the career total. */
  complete: boolean;
  gamesListed: number;
  gamesTotal: number | null;
}

interface ESPNStatsResponse {
  teams?: Record<string, { id: string; abbreviation: string }>;
  categories?: {
    name: string;
    names: string[];
    totals?: string[];
    statistics?: { season: { year: number }; teamId?: string; teamSlug?: string; stats: string[] }[];
  }[];
}

function readLine(names: string[], stats: string[]): Omit<SeasonLine, 'year' | 'team' | 'isTotal'> {
  const v: Record<string, string> = Object.fromEntries(names.map((n, i) => [n, stats[i]]));
  const pair = (key: string) => (v[key] ?? '').split('-').map(num) as [number | null, number | null];
  const [fgm, fga] = pair('avgFieldGoalsMade-avgFieldGoalsAttempted');
  const [tpm, tpa] = pair('avgThreePointFieldGoalsMade-avgThreePointFieldGoalsAttempted');
  const [ftm, fta] = pair('avgFreeThrowsMade-avgFreeThrowsAttempted');
  return {
    gp: num(v.gamesPlayed), gs: num(v.gamesStarted), min: num(v.avgMinutes),
    fgm, fga, fgPct: num(v.fieldGoalPct),
    tpm, tpa, tpPct: num(v.threePointFieldGoalPct),
    ftm, fta, ftPct: num(v.freeThrowPct),
    oreb: num(v.avgOffensiveRebounds), dreb: num(v.avgDefensiveRebounds), reb: num(v.avgRebounds),
    ast: num(v.avgAssists), stl: num(v.avgSteals), blk: num(v.avgBlocks),
    pf: num(v.avgFouls), tov: num(v.avgTurnovers), pts: num(v.avgPoints),
  };
}

export async function fetchCareer(id: string): Promise<Career> {
  const data = await getJSON<ESPNStatsResponse>(`${ATHLETES}/athletes/${encodeURIComponent(id)}/stats`);
  const averages = data.categories?.find(c => c.name === 'averages');
  if (!averages) return { rows: [], career: null, complete: false, gamesListed: 0, gamesTotal: null };

  const abbr = new Map(Object.values(data.teams ?? {}).map(t => [String(t.id), t.abbreviation]));
  const rows: SeasonLine[] = (averages.statistics ?? []).map(r => ({
    year: r.season.year,
    team: r.teamId ? abbr.get(String(r.teamId)) ?? '—' : 'TOT',
    isTotal: !r.teamId,
    ...readLine(averages.names, r.stats),
  }));

  // Count each season once: the "TOT" row if there is one, otherwise the single team row.
  const bySeason = new Map<number, SeasonLine[]>();
  for (const r of rows) bySeason.set(r.year, [...(bySeason.get(r.year) ?? []), r]);
  let gamesListed = 0;
  for (const season of bySeason.values()) {
    const total = season.find(r => r.isTotal);
    gamesListed += total ? total.gp ?? 0 : season.reduce((sum, r) => sum + (r.gp ?? 0), 0);
  }
  const career = averages.totals ? { year: 0, team: '', isTotal: true, ...readLine(averages.names, averages.totals) } : null;
  const gamesTotal = career?.gp ?? null;

  return {
    rows: rows.sort((a, b) => b.year - a.year || Number(a.isTotal) - Number(b.isTotal)),
    career,
    complete: rows.length > 0 && gamesTotal !== null && gamesListed === gamesTotal,
    gamesListed,
    gamesTotal,
  };
}

// ---------- Awards ----------

export interface Award {
  name: string;
  /** Season end years, oldest first. */
  years: number[];
}

interface ESPNBioResponse {
  awards?: { name: string; seasons?: string[] }[];
}

export async function fetchAwards(id: string): Promise<Award[]> {
  const data = await getJSON<ESPNBioResponse>(`${ATHLETES}/athletes/${encodeURIComponent(id)}/bio`);
  return (data.awards ?? []).map(a => ({
    name: a.name,
    years: (a.seasons ?? []).map(Number).filter(Number.isFinite).sort((x, y) => x - y),
  }));
}

// ---------- This season, league-wide ----------

export interface SeasonStats {
  id: string;
  name: string;
  team: string;
  headshot: string | null;
  gp: number;
  min: number;
  pts: number; reb: number; ast: number; stl: number; blk: number; tov: number;
  /** Fouls per game. */
  pf: number;
  /** Shooting numbers are season totals; the stats above are per game. */
  fgm: number; fga: number; tpm: number; tpa: number; ftm: number; fta: number;
  doubleDoubles: number; tripleDoubles: number;
}

interface ESPNLeagueResponse {
  categories?: { name: string; names: string[] }[];
  athletes?: {
    athlete: { id: string; displayName: string; teamShortName?: string; headshot?: { href?: string } };
    categories: { name: string; values: number[] }[];
  }[];
}

let league: Promise<SeasonStats[]> | null = null;

/** Every player with stats this regular season. Loaded once per visit. */
export function fetchLeague(): Promise<SeasonStats[]> {
  league ??= getJSON<ESPNLeagueResponse>(`${ATHLETES}/statistics/byathlete?isqualified=false&page=1&limit=1000`)
    .then(data => {
      const names = new Map((data.categories ?? []).map(c => [c.name, c.names]));
      return (data.athletes ?? []).map(({ athlete, categories }) => {
        const v = (category: string, stat: string) => {
          const i = names.get(category)?.indexOf(stat) ?? -1;
          const value = categories.find(c => c.name === category)?.values[i];
          return typeof value === 'number' && Number.isFinite(value) ? value : 0;
        };
        return {
          id: String(athlete.id),
          name: athlete.displayName,
          team: athlete.teamShortName ?? '',
          headshot: athlete.headshot?.href ?? null,
          gp: v('general', 'gamesPlayed'),
          min: v('general', 'avgMinutes'),
          pts: v('offensive', 'avgPoints'),
          reb: v('general', 'avgRebounds'),
          ast: v('offensive', 'avgAssists'),
          stl: v('defensive', 'avgSteals'),
          blk: v('defensive', 'avgBlocks'),
          tov: v('offensive', 'avgTurnovers'),
          pf: v('general', 'avgFouls'),
          fgm: v('offensive', 'fieldGoalsMade'),
          fga: v('offensive', 'fieldGoalsAttempted'),
          tpm: v('offensive', 'threePointFieldGoalsMade'),
          tpa: v('offensive', 'threePointFieldGoalsAttempted'),
          ftm: v('offensive', 'freeThrowsMade'),
          fta: v('offensive', 'freeThrowsAttempted'),
          doubleDoubles: v('general', 'doubleDouble'),
          tripleDoubles: v('general', 'tripleDouble'),
        };
      });
    })
    .catch(e => {
      league = null; // Allow a retry later.
      throw e;
    });
  return league;
}

// ---------- Teams ----------

export interface RosterPlayer {
  id: string;
  name: string;
  headshot: string | null;
  jersey: string | null;
  position: string | null;
  height: string | null;
  weight: string | null;
  experience: number | null;
}

interface ESPNRosterResponse {
  athletes?: {
    id: string; displayName: string; jersey?: string; headshot?: { href?: string };
    position?: { abbreviation?: string }; displayHeight?: string; displayWeight?: string;
    experience?: { years?: number };
  }[];
}

export async function fetchRoster(espnTeam: string): Promise<RosterPlayer[]> {
  const data = await getJSON<ESPNRosterResponse>(`${SITE}/teams/${encodeURIComponent(espnTeam)}/roster`);
  return (data.athletes ?? [])
    .map(a => ({
      id: String(a.id),
      name: a.displayName,
      headshot: a.headshot?.href ?? null,
      jersey: a.jersey ?? null,
      position: a.position?.abbreviation ?? null,
      height: a.displayHeight ?? null,
      weight: a.displayWeight ?? null,
      experience: a.experience?.years ?? null,
    }))
    .sort((a, b) => a.name.split(' ').slice(-1)[0].localeCompare(b.name.split(' ').slice(-1)[0]));
}

export interface TeamSummary {
  record: string | null;
  arena: string | null;
  /** Like "5th in Western Conference". */
  standing: string | null;
  homeRecord: string | null;
  awayRecord: string | null;
}

interface ESPNTeamResponse {
  team?: {
    record?: { items?: { type?: string; summary?: string }[] };
    franchise?: { venue?: { fullName?: string } };
    standingSummary?: string;
  };
}

export async function fetchTeamSummary(espnTeam: string): Promise<TeamSummary> {
  const data = await getJSON<ESPNTeamResponse>(`${SITE}/teams/${encodeURIComponent(espnTeam)}`);
  return {
    record: data.team?.record?.items?.find(i => i.type === 'total')?.summary ?? null,
    arena: data.team?.franchise?.venue?.fullName ?? null,
    standing: data.team?.standingSummary ?? null,
    homeRecord: data.team?.record?.items?.find(i => i.type === 'home')?.summary ?? null,
    awayRecord: data.team?.record?.items?.find(i => i.type === 'road')?.summary ?? null,
  };
}
