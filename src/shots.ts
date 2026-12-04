import zoneData from './data/shotZones.json';

/**
 * A player's shot locations this regular season, from ESPN's play-by-play.
 * Each game comes from /api/shots/{id}, which the server caches, so a
 * chart only downloads a few KB per game.
 *
 * ESPN coordinates are in feet: x runs 0 to 50 across the court and y runs
 * away from the basket, with the rim at about (25, 0.8). Locations are
 * rounded to the nearest foot.
 */

export const RIM = { x: 25, y: 0.8 };

export interface Shot { x: number; y: number; made: boolean; three: boolean }

export type ZoneKey = 'restricted' | 'paint' | 'midRange' | 'corner3' | 'aboveBreak3';

export const ZONES: { key: ZoneKey; label: string }[] = [
  { key: 'restricted', label: 'At the rim' },
  { key: 'paint', label: 'In the paint' },
  { key: 'midRange', label: 'Mid-range' },
  { key: 'corner3', label: 'Corner 3' },
  { key: 'aboveBreak3', label: 'Above-break 3' },
];

/** Same rules as scripts/update-shot-zones.mjs. */
export function zoneOf(s: Pick<Shot, 'x' | 'y' | 'three'>): ZoneKey {
  const across = Math.abs(s.x - RIM.x);
  if (s.three) return s.y < 9.5 && across >= 20 ? 'corner3' : 'aboveBreak3';
  if (Math.hypot(across, s.y - RIM.y) <= 4) return 'restricted';
  if (across <= 8 && s.y <= 14.5) return 'paint';
  return 'midRange';
}

/** League-wide field goal percentage in each zone this season. */
export const LEAGUE = {
  updated: zoneData.updated,
  games: zoneData.games,
  pct: Object.fromEntries(
    Object.entries(zoneData.zones).map(([k, z]) => [k, z.fga ? z.fgm / z.fga : 0]),
  ) as Record<ZoneKey, number>,
};

interface GameLog {
  seasonTypes?: { displayName?: string; categories?: { type?: string; events?: { eventId: string }[] }[] }[];
}
interface Schedule {
  team?: { id?: string };
  events?: { id: string; seasonType?: { type?: number }; competitions?: { status?: { type?: { completed?: boolean } } }[] }[];
}

export interface PlayerShots { shots: Shot[]; games: number; missingGames: number }

type GameShots = [athlete: string, team: string, x: number, y: number, made: number, three: number][];

/** Loads each game's shots once per visit, however many charts use it. */
const games = new Map<string, Promise<GameShots>>();
function gameShots(id: string): Promise<GameShots> {
  let p = games.get(id);
  if (!p) {
    p = fetch(`/api/shots/${id}`, { signal: AbortSignal.timeout(20000) })
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((g: { final?: boolean; shots: GameShots }) => {
        if (g.final === false) games.delete(id); // a live game: fetch fresh shots next time
        return g.shots;
      });
    p.catch(() => games.delete(id)); // let a later visit try again
    games.set(id, p);
  }
  return p;
}

/** Gathers shots across games, six at a time, keeping the ones `pick` wants. */
async function collect(ids: string[], pick: (row: GameShots[number]) => boolean): Promise<PlayerShots> {
  const shots: Shot[] = [];
  let played = 0, missingGames = 0;
  const queue = [...ids];
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (queue.length) {
      const id = queue.shift()!;
      try {
        for (const row of await gameShots(id)) {
          if (pick(row)) shots.push({ x: row[2], y: row[3], made: row[4] === 1, three: row[5] === 1 });
        }
        played++;
      } catch {
        missingGames++;
      }
    }
  }));
  return { shots, games: played, missingGames };
}

async function playerShots(athleteId: string): Promise<PlayerShots> {
  const res = await fetch(
    `https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/${athleteId}/gamelog`,
    { signal: AbortSignal.timeout(10000) },
  );
  if (!res.ok) throw new Error(`ESPN ${res.status}`);
  const log: GameLog = await res.json();
  const regular = log.seasonTypes?.find(t => /regular season/i.test(t.displayName ?? ''));
  const ids = [...new Set((regular?.categories ?? [])
    .filter(c => c.type === 'event')
    .flatMap(c => (c.events ?? []).map(e => e.eventId)))];
  return collect(ids, row => row[0] === athleteId);
}

const schedules = new Map<string, Promise<{ teamId: string; ids: string[] }>>();
function teamGames(espnCode: string) {
  let p = schedules.get(espnCode);
  if (!p) {
    p = fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${espnCode}/schedule`, { signal: AbortSignal.timeout(10000) })
      .then(r => { if (!r.ok) throw new Error(`ESPN ${r.status}`); return r.json(); })
      .then((s: Schedule) => {
        const teamId = String(s.team?.id ?? '');
        if (!teamId) throw new Error('No team id');
        const ids = (s.events ?? [])
          .filter(e => e.seasonType?.type === 2 && e.competitions?.[0]?.status?.type?.completed)
          .map(e => e.id);
        return { teamId, ids };
      });
    p.catch(() => schedules.delete(espnCode));
    schedules.set(espnCode, p);
  }
  return p;
}

/**
 * Chart sources, named by key so a chart reloads only when its subject changes:
 *   player:{espnAthleteId}
 *   team:{espnCode}:offense   the team's own shots
 *   team:{espnCode}:defense   opponents' shots against the team
 *   game:{gameId}:{teamId}[:{athleteId}]   one team's (or one player's) shots in one game
 *   given:{name}   shots handed over with provideShots (e.g. the daily puzzle)
 */
const provided = new Map<string, PlayerShots>();
/** Makes `given:{name}` show these shots. */
export function provideShots(name: string, data: PlayerShots) { provided.set(name, data); }

export async function loadShots(key: string): Promise<PlayerShots> {
  const [kind, id, side] = key.split(':');
  if (kind === 'given') { const d = provided.get(id); if (!d) throw new Error('No shots given'); return d; }
  if (kind === 'player') return playerShots(id);
  if (kind === 'team') {
    const { teamId, ids } = await teamGames(id);
    return collect(ids, row => (side === 'defense' ? row[1] !== teamId : row[1] === teamId));
  }
  if (kind === 'game') {
    const athlete = key.split(':')[3];
    return collect([id], row => row[1] === side && (!athlete || row[0] === athlete));
  }
  throw new Error(`Unknown shot source: ${key}`);
}

/* ---- 14 court areas, by distance and angle, for the zone chart ---- */

export type AreaKey =
  | 'rim' | 'shortL' | 'shortC' | 'shortR'
  | 'baselineL' | 'longL' | 'longC' | 'longR' | 'baselineR'
  | 'corner3L' | 'three3L' | 'three3C' | 'three3R' | 'corner3R';

export const AREA_KEYS: AreaKey[] = [
  'rim', 'shortL', 'shortC', 'shortR', 'baselineL', 'longL', 'longC', 'longR', 'baselineR',
  'corner3L', 'three3L', 'three3C', 'three3R', 'corner3R',
];

/** Same rules as scripts/update-shot-zones.mjs. `three` comes from the play itself. */
export function areaOf(x: number, y: number, three: boolean): AreaKey {
  const dx = x - RIM.x, dy = y - RIM.y;
  const angle = (Math.atan2(dx, dy) * 180) / Math.PI; // 0 = straight out from the rim
  const side = dx < 0 ? 'L' : 'R';
  if (three) {
    if (y < 9.5 && Math.abs(dx) >= 20) return `corner3${side}`;
    return Math.abs(angle) <= 22.5 ? 'three3C' : `three3${side}`;
  }
  const d = Math.hypot(dx, dy);
  if (d < 8) return 'rim';
  if (d < 16) return Math.abs(angle) <= 35 ? 'shortC' : `short${side}`;
  if (Math.abs(angle) > 67.5) return `baseline${side}`;
  return Math.abs(angle) <= 22.5 ? 'longC' : `long${side}`;
}

/** League-wide field goal percentage in each area this season. */
export const LEAGUE_AREAS = Object.fromEntries(
  Object.entries(zoneData.areas).map(([k, a]) => [k, a.fga ? a.fgm / a.fga : 0]),
) as Record<AreaKey, number>;
