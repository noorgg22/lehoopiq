/**
 * League-wide shooting by court zone this regular season, from every finished
 * game's ESPN play-by-play. Player shot charts compare against these numbers.
 *
 *   node scripts/update-shot-zones.mjs
 *
 * Writes src/data/shotZones.json. Rerun every few weeks so the averages stay
 * current. The zone rules match zoneOf() in src/shots.ts.
 */
import { writeFile } from 'node:fs/promises';

const SITE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');

async function getJSON(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (res.ok) return await res.json();
    } catch { /* retry */ }
    await sleep(800 * (attempt + 1));
  }
  throw new Error(`Failed: ${url}`);
}

// Same as src/shots.ts. The rim sits at (25, 0.8) in ESPN's coordinates.
function zoneOf(x, y, three) {
  const across = Math.abs(x - 25);
  if (three) return y < 9.5 && across >= 20 ? 'corner3' : 'aboveBreak3';
  if (Math.hypot(across, y - 0.8) <= 4) return 'restricted';
  if (across <= 8 && y <= 14.5) return 'paint';
  return 'midRange';
}

// Same as areaOf() in src/shots.ts: 14 areas by distance and angle.
function areaOf(x, y, three) {
  const dx = x - 25, dy = y - 0.8;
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

const today = await getJSON(`${SITE}/scoreboard`);
const season = today.leagues?.[0]?.season;
if (season?.type?.type !== 2) throw new Error('Run this during the regular season.');
const end = new Date(); end.setUTCDate(end.getUTCDate() - 1);
const ids = [];
for (const d = new Date(season.startDate); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
  const board = await getJSON(`${SITE}/scoreboard?dates=${ymd(d)}`);
  for (const e of board.events ?? []) {
    if (e.competitions[0].status.type.completed && e.season?.type === 2) ids.push(e.id);
  }
  await sleep(120);
}
console.log(`Finished regular-season games: ${ids.length}`);

const zones = Object.fromEntries(['restricted', 'paint', 'midRange', 'corner3', 'aboveBreak3'].map(k => [k, { fgm: 0, fga: 0 }]));
const areas = {};
let games = 0, shots = 0, noLocation = 0;
const queue = [...ids];
await Promise.all(Array.from({ length: 4 }, async () => {
  while (queue.length) {
    const id = queue.shift();
    const s = await getJSON(`${SITE}/summary?event=${id}`).catch(() => null);
    if (!s) { console.warn(`Skipped game ${id}`); continue; }
    games++;
    for (const p of s.plays ?? []) {
      if (!p.shootingPlay || !(p.pointsAttempted >= 2)) continue;
      if (/heave/i.test(`${p.type?.text ?? ''} ${p.text ?? ''}`)) continue; // not counted in box scores
      const { x, y } = p.coordinate ?? {};
      if (!(x >= 0 && x <= 50 && y >= -6 && y <= 94)) { noLocation++; continue; }
      const z = zones[zoneOf(x, y, p.pointsAttempted === 3)];
      z.fga++; if (p.scoringPlay) z.fgm++;
      const a = (areas[areaOf(x, y, p.pointsAttempted === 3)] ??= { fgm: 0, fga: 0 });
      a.fga++; if (p.scoringPlay) a.fgm++;
      shots++;
    }
    await sleep(100);
  }
}));

const result = { updated: new Date().toISOString().slice(0, 10), games, shots, zones, areas };
console.log(JSON.stringify(result, null, 1), `\nShots without a location (left out): ${noLocation}`);
if (games < ids.length * 0.95) throw new Error('Too many games failed to load. shotZones.json was not updated.');
await writeFile(new URL('../src/data/shotZones.json', import.meta.url), `${JSON.stringify(result, null, 1)}\n`);
console.log('Saved src/data/shotZones.json');
