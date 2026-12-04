/**
 * Saves LeHoopIQ's line for today's games before tip-off and grades earlier
 * picks once their games are final. Writes src/data/picks.json, which the
 * site shows as our season record.
 *
 *   node scripts/record-picks.mjs
 *
 * GitHub Actions runs this a few times a day (.github/workflows/picks.yml).
 * A game's line is updated on each run until it tips off, so the saved line
 * is the last one made before the game. Started games are never changed.
 *
 * The model lives in api/_model.js (shared with api/lines.js) and matches
 * src/model.ts and src/pages/GamePage.tsx: same inputs (ESPN standings,
 * league stats, injury report, last five games) and src/data/model.json.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { SITE, getJSON, leagueStats, lineFor, nyDate, teamForm } from '../api/_model.js';

const FILE = new URL('../src/data/picks.json', import.meta.url);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const round1 = x => Math.round(x * 10) / 10;

/* ---- Run ---- */

let saved;
try { saved = JSON.parse(await readFile(FILE, 'utf8')); } catch { saved = { picks: [] }; }
const picks = new Map(saved.picks.map(p => [p.id, p]));

const board = await getJSON(`${SITE}/scoreboard`);
const season = board.leagues?.[0]?.season;
const upcoming = (board.events ?? []).filter(e => e.season?.type === 2 && e.competitions[0].status.type.state === 'pre');
let recorded = 0;
if (upcoming.length) {
  const [form, league] = await Promise.all([teamForm(season.year), leagueStats()]);
  for (const e of upcoming) {
    const s = await getJSON(`${SITE}/summary?event=${e.id}`);
    const p = lineFor(s, form, league);
    if (!p) continue;
    const comp = s.header.competitions[0];
    picks.set(e.id, {
      id: e.id, date: nyDate(comp.date), tipoff: comp.date,
      away: p.away.abbr, home: p.home.abbr,
      recordedAt: new Date().toISOString(),
      ours: { margin: round1(p.margin), total: round1(p.total), homeWinChance: Math.round(p.homeWinChance * 1000) / 1000 },
      vegas: p.vegas ? { provider: p.vegas.provider, spread: p.vegas.spread, total: p.vegas.total } : null,
    });
    recorded++;
    console.log(`${p.away.abbr} @ ${p.home.abbr}: ${p.home.abbr} ${p.margin >= 0 ? '+' : ''}${round1(p.margin)}, total ${round1(p.total)}`);
    await sleep(200);
  }
}

// Grade picks whose games are now final.
let graded = 0;
for (const p of picks.values()) {
  if (p.result) continue;
  if (Date.parse(p.tipoff) > Date.now()) continue;
  const s = await getJSON(`${SITE}/summary?event=${p.id}`).catch(() => null);
  const comp = s?.header?.competitions?.[0];
  if (!comp?.status?.type?.completed) continue;
  const score = side => Number(comp.competitors.find(c => c.homeAway === side)?.score);
  p.result = { home: score('home'), away: score('away') };
  graded++;
  await sleep(200);
}

const all = [...picks.values()].sort((x, y) => x.tipoff.localeCompare(y.tipoff) || x.id.localeCompare(y.id));
await writeFile(FILE, `${JSON.stringify({ updated: new Date().toISOString(), picks: all }, null, 1)}\n`);
console.log(`Recorded ${recorded} upcoming games, graded ${graded}. ${all.length} picks saved.`);
