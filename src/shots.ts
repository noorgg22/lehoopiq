import zoneData from './data/shotZones.json';

/**
 * A player's shot locations this regular season, from ESPN's play-by-play.
 * Each game comes from /api/game-shots/{id}, which the server caches, so a
 * profile only downloads a few KB per game.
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

export interface PlayerShots { shots: Shot[]; games: number; missingGames: number }

export async function fetchPlayerShots(athleteId: string): Promise<PlayerShots> {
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

  const shots: Shot[] = [];
  let games = 0, missingGames = 0;
  const queue = [...ids];
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (queue.length) {
      const id = queue.shift()!;
      try {
        const r = await fetch(`/api/game-shots/${id}`, { signal: AbortSignal.timeout(20000) });
        if (!r.ok) throw new Error(String(r.status));
        const game: { shots: [string, number, number, number, number][] } = await r.json();
        for (const [who, x, y, made, three] of game.shots) {
          if (who === athleteId) shots.push({ x, y, made: made === 1, three: three === 1 });
        }
        games++;
      } catch {
        missingGames++;
      }
    }
  }));
  return { shots, games, missingGames };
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
