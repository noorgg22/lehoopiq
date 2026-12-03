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
  { key: 'paint', label: 'Paint (not at rim)' },
  { key: 'midRange', label: 'Mid-range' },
  { key: 'corner3', label: 'Corner 3' },
  { key: 'aboveBreak3', label: 'Above-the-break 3' },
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
