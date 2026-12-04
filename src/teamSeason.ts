/**
 * A team's regular season, game by game: official box scores for both teams
 * and lineup data rebuilt from the play-by-play (api/_lineups.js). Lineup
 * numbers only come from games where the rebuild matched every player's
 * minutes and plus-minus in the official box score (`verified`).
 *
 * New games are picked up as soon as ESPN marks them final.
 */

/** Bump with ENGINE_VERSION in api/lineups/[id].js when the engine changes. */
const ENGINE_VERSION = 1;

export interface BoxLine {
  id: string; name: string; starter: boolean;
  min: number; pts: number; fgm: number; fga: number; tpm: number; tpa: number; ftm: number; fta: number;
  oreb: number; dreb: number; reb: number; ast: number; stl: number; blk: number; tov: number; pf: number; pm: number;
}

export interface Stint {
  players: string[];
  secs: number;
  pf: number; pa: number;
  fga: number; fgm: number; tpa: number; tpm: number; fta: number; oreb: number; dreb: number; tov: number;
  oFga: number; oFta: number; oOreb: number; oDreb: number; oTov: number;
}

export interface TeamGame {
  id: string;
  date: string;
  home: boolean;
  opp: { id: string; abbr: string; name: string };
  pts: number;
  oppPts: number;
  win: boolean;
  overtime: number;
  verified: boolean;
  players: BoxLine[];
  oppPlayers: BoxLine[];
  stints: Stint[];
}

interface ApiTeam {
  abbr: string; name: string; short: string; home: boolean; opponent: string; pts: number; oppPts: number; verified: boolean;
  players: BoxLine[];
  stints: [string[], number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number][];
}
interface ApiGame { id: string; final: boolean; date?: string; overtime?: number; teams?: Record<string, ApiTeam> }

const games = new Map<string, Promise<ApiGame>>();
function loadGame(id: string): Promise<ApiGame> {
  let p = games.get(id);
  if (!p) {
    p = fetch(`/api/lineups/${id}?v=${ENGINE_VERSION}`, { signal: AbortSignal.timeout(25000) })
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<ApiGame>; });
    p.catch(() => games.delete(id));
    games.set(id, p);
  }
  return p;
}

interface Schedule {
  team?: { id?: string };
  events?: { id: string; date: string; seasonType?: { type?: number }; competitions?: { status?: { type?: { completed?: boolean } } }[] }[];
}

export interface TeamSeason { teamId: string; games: TeamGame[]; missing: number; scheduled: number }

const seasons = new Map<string, Promise<TeamSeason>>();

/** Every finished regular-season game, oldest first. Games that fail to load are counted in `missing`. */
export function loadTeamSeason(espnCode: string, onProgress?: (done: number, total: number) => void): Promise<TeamSeason> {
  let p = seasons.get(espnCode);
  if (p) return p;
  p = (async () => {
    // Fast path: the whole season in one response from our database.
    try {
      const db = await fetch(`/api/team-season/${espnCode}`, { signal: AbortSignal.timeout(12000) });
      if (db.ok) {
        const data = await db.json() as TeamSeason & { source?: string };
        if (data.games?.length) return { teamId: data.teamId, games: data.games, missing: 0, scheduled: data.games.length };
      }
    } catch { /* fall back to building the season from ESPN */ }

    const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${espnCode}/schedule`, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(`ESPN ${r.status}`);
    const s: Schedule = await r.json();
    const teamId = String(s.team?.id ?? '');
    const ids = (s.events ?? [])
      .filter(e => e.seasonType?.type === 2 && e.competitions?.[0]?.status?.type?.completed)
      .map(e => e.id);
    const out: TeamGame[] = [];
    let missing = 0, done = 0;
    const queue = [...ids];
    await Promise.all(Array.from({ length: 6 }, async () => {
      while (queue.length) {
        const id = queue.shift()!;
        try {
          const g = await loadGame(id);
          const mine = g.teams?.[teamId];
          const theirs = mine && g.teams?.[mine.opponent];
          if (!g.final || !mine || !theirs) throw new Error('not ready');
          out.push({
            id, date: g.date ?? '', home: mine.home,
            opp: { id: mine.opponent, abbr: theirs.abbr, name: theirs.name },
            pts: mine.pts, oppPts: mine.oppPts, win: mine.pts > mine.oppPts, overtime: g.overtime ?? 0,
            verified: mine.verified,
            players: mine.players, oppPlayers: theirs.players,
            stints: mine.stints.map(([players, secs, pf, pa, fga, fgm, tpa, tpm, fta, oreb, dreb, tov, oFga, oFta, oOreb, oDreb, oTov]) =>
              ({ players, secs, pf, pa, fga, fgm, tpa, tpm, fta, oreb, dreb, tov, oFga, oFta, oOreb, oDreb, oTov })),
          });
        } catch {
          missing++;
        }
        onProgress?.(++done, ids.length);
      }
    }));
    out.sort((a, b) => a.date.localeCompare(b.date));
    return { teamId, games: out, missing, scheduled: ids.length };
  })();
  p.catch(() => seasons.delete(espnCode));
  seasons.set(espnCode, p);
  return p;
}
