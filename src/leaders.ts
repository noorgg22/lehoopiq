export interface Leader {
  name: string;
  team: string;
  value: string;
  playerId: string;
  headshot: string;
}

export const LEADER_CATEGORIES = ['Points', 'Rebounds', 'Assists', 'Steals', 'Blocks'] as const;
export type LeaderCategory = (typeof LEADER_CATEGORIES)[number];

const ESPN_CATEGORY_MAP: Record<string, LeaderCategory> = {
  pointsPerGame: 'Points',
  reboundsPerGame: 'Rebounds',
  assistsPerGame: 'Assists',
  stealsPerGame: 'Steals',
  blocksPerGame: 'Blocks',
};

interface ESPNLeader {
  displayValue?: string;
  athlete?: {
    id?: string | number;
    displayName?: string;
    team?: { abbreviation?: string };
    headshot?: { href?: string };
  };
}

interface ESPNLeadersResponse {
  leaders?: { categories?: { name: string; leaders?: ESPNLeader[] }[] };
}

/** Top 10 players per category for the current season, from ESPN. */
export async function fetchLeaders(): Promise<Partial<Record<LeaderCategory, Leader[]>>> {
  const res = await fetch(
    'https://site.api.espn.com/apis/site/v3/sports/basketball/nba/leaders',
    { signal: AbortSignal.timeout(10000) },
  );
  if (!res.ok) throw new Error(`ESPN ${res.status}`);
  const data: ESPNLeadersResponse = await res.json();

  const parsed: Partial<Record<LeaderCategory, Leader[]>> = {};
  for (const cat of data.leaders?.categories ?? []) {
    const name = ESPN_CATEGORY_MAP[cat.name];
    if (!name) continue;
    parsed[name] = (cat.leaders ?? []).slice(0, 10).map(l => ({
      name: l.athlete?.displayName ?? '',
      team: l.athlete?.team?.abbreviation ?? '',
      value: l.displayValue ?? '',
      playerId: String(l.athlete?.id ?? ''),
      headshot: l.athlete?.headshot?.href ?? '',
    }));
  }
  return parsed;
}
