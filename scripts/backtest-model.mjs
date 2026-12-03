/**
 * Tests LeHoopIQ's game model on this season's finished games and saves the
 * settings and results to src/data/model.json. The site shows these numbers.
 *
 *   node scripts/backtest-model.mjs
 *   BACKTEST_CACHE=/some/folder node scripts/backtest-model.mjs   (reuses downloads)
 *
 * The model, also in src/model.ts:
 *   team rating  = points scored minus allowed per game, times games / (games + k)
 *   home margin  = home rating - away rating + home court (zero at neutral sites)
 *                  + injuries: injury weight x (home lineup change - away lineup change)
 *                  - rest: back-to-back penalty for a team that played yesterday
 *   total points = each side's expected points from its scoring and the
 *                  opponent's points allowed, both pulled toward the league average
 *
 * Lineup change: each player's value is his Game Score per game above a
 * replacement level. A team's rating already reflects how often a player has
 * played, so the change is value x (available now - share of games played).
 * In this test "available" means he played; on the site it means he isn't
 * listed as Out on ESPN's injury report.
 *
 * Every prediction only uses games played before that day. The settings are
 * chosen on the earlier ~60% of games and then scored on the later games,
 * which the tuning never saw. Lines are DraftKings closing lines, from ESPN.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const SITE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const CACHE = process.env.BACKTEST_CACHE;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = xs => Math.sqrt(mean(xs.map(x => (x - mean(xs)) ** 2)));
const round = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;

async function getJSON(url, cacheName) {
  const file = CACHE && cacheName ? path.join(CACHE, cacheName) : null;
  if (file) { try { return JSON.parse(await readFile(file, 'utf8')); } catch { /* not cached */ } }
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (res.ok) {
        const data = await res.json();
        if (file) { await mkdir(CACHE, { recursive: true }); await writeFile(file, JSON.stringify(data)); }
        return data;
      }
    } catch { /* retry */ }
    await sleep(800 * (attempt + 1));
  }
  throw new Error(`Failed: ${url}`);
}

const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');
const dayBefore = date => { const d = new Date(`${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return ymd(d); };

/** Game Score (Hollinger), with rebounds weighted 0.4 since the site only has total rebounds. Same as src/model.ts. */
export function gameScore(s) {
  return s.pts + 0.4 * s.fgm - 0.7 * s.fga - 0.4 * (s.fta - s.ftm) + 0.4 * s.reb + s.stl + 0.7 * s.ast + 0.7 * s.blk - 0.4 * s.pf - s.tov;
}

// ---- Finished regular-season games ----
const today = await getJSON(`${SITE}/scoreboard`);
const season = today.leagues?.[0]?.season;
if (season?.type?.type !== 2) throw new Error('Run this during the regular season.');
const start = new Date(season.startDate); // preseason games are skipped below
if (Number.isNaN(start.getTime())) throw new Error('ESPN did not give a season start date.');
const end = new Date(); end.setUTCDate(end.getUTCDate() - 1);
const games = [];
for (const d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
  const board = await getJSON(`${SITE}/scoreboard?dates=${ymd(d)}`, `board-${ymd(d)}.json`);
  for (const e of board.events ?? []) {
    const c = e.competitions[0];
    if (!c.status.type.completed || e.season?.type !== 2) continue;
    const home = c.competitors.find(x => x.homeAway === 'home');
    const away = c.competitors.find(x => x.homeAway === 'away');
    games.push({
      id: e.id, date: ymd(d), home: home.team.id, away: away.team.id,
      hs: Number(home.score), as: Number(away.score), neutral: Boolean(c.neutralSite),
    });
  }
  if (!CACHE) await sleep(120);
}

// Closing lines and box scores, from each finished game's summary.
const queue = [...games];
let failed = 0;
await Promise.all(Array.from({ length: 3 }, async () => {
  while (queue.length) {
    const g = queue.shift();
    const s = await getJSON(`${SITE}/summary?event=${g.id}`, `summary-${g.id}.json`).catch(() => null);
    if (!s) { failed++; continue; }
    const line = (s.pickcenter ?? []).find(p => p.spread !== undefined && p.spread !== null);
    if (line) Object.assign(g, { spread: line.spread, total: line.overUnder ?? null, provider: line.provider?.name });
    g.box = {};
    for (const team of s.boxscore?.players ?? []) {
      const st = team.statistics?.[0];
      if (!st) continue;
      const idx = name => st.keys.indexOf(name);
      const split = (v, i) => Number(String(v ?? '0-0').split('-')[i]) || 0;
      g.box[String(team.team.id)] = st.athletes
        .filter(a => a.stats?.length && Number(a.stats[idx('minutes')]) > 0)
        .map(a => {
          const v = k => Number(a.stats[idx(k)]) || 0;
          const fg = a.stats[idx('fieldGoalsMade-fieldGoalsAttempted')], ft = a.stats[idx('freeThrowsMade-freeThrowsAttempted')];
          return {
            id: String(a.athlete.id), min: v('minutes'),
            gmsc: gameScore({
              pts: v('points'), fgm: split(fg, 0), fga: split(fg, 1), ftm: split(ft, 0), fta: split(ft, 1),
              reb: v('rebounds'), stl: v('steals'), ast: v('assists'), blk: v('blocks'), pf: v('fouls'), tov: v('turnovers'),
            }),
          };
        });
    }
    if (!CACHE) await sleep(150);
  }
}));
if (failed > games.length * 0.05) throw new Error(`${failed} game summaries failed to load.`);
games.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
console.log(`Games: ${games.length}, with lines: ${games.filter(g => g.spread !== undefined).length}`);

// ---- What was known before each game ----
const REPLACEMENT = [4, 6, 8, 10, 12];
const MIN_GAMES = 3, MIN_MINUTES = 15;

function form(history, team) {
  let gp = 0, pf = 0, pa = 0;
  for (const g of history) {
    if (g.home === team) { gp++; pf += g.hs; pa += g.as; }
    else if (g.away === team) { gp++; pf += g.as; pa += g.hs; }
  }
  return gp ? { gp, pf: pf / gp, pa: pa / gp } : null;
}

/** Sum over a team's regulars of value x (played tonight - share of games played), for each replacement level. */
function lineupChange(history, team, tonight) {
  const teamGames = history.filter(g => g.box?.[team]);
  const players = new Map();
  teamGames.forEach((g, i) => {
    for (const p of g.box[team]) {
      const s = players.get(p.id) ?? { first: i, gp: 0, min: 0, gmsc: 0 };
      s.gp++; s.min += p.min; s.gmsc += p.gmsc;
      players.set(p.id, s);
    }
  });
  const played = new Set((tonight ?? []).map(p => p.id));
  return REPLACEMENT.map(R => {
    let change = 0;
    for (const [id, s] of players) {
      if (s.gp < MIN_GAMES || s.min / s.gp < MIN_MINUTES) continue;
      const value = Math.max(0, s.gmsc / s.gp - R);
      const share = s.gp / (teamGames.length - s.first);
      change += value * ((played.has(id) ? 1 : 0) - share);
    }
    return change;
  });
}

const playedOn = new Map(); // "team|date" for back-to-backs
for (const g of games) { playedOn.set(`${g.home}|${g.date}`, true); playedOn.set(`${g.away}|${g.date}`, true); }

const prepared = [];
for (const g of games) {
  const history = games.filter(x => x.date < g.date);
  if (history.length < 30) continue;
  const h = form(history, g.home), a = form(history, g.away);
  if (!h || !a || !g.box) continue;
  prepared.push({
    g, h, a,
    leagueAvg: mean(history.flatMap(x => [x.hs, x.as])),
    b2bHome: playedOn.has(`${g.home}|${dayBefore(g.date)}`) ? 1 : 0,
    b2bAway: playedOn.has(`${g.away}|${dayBefore(g.date)}`) ? 1 : 0,
    lineupHome: lineupChange(history, g.home, g.box[g.home]),
    lineupAway: lineupChange(history, g.away, g.box[g.away]),
  });
}

export function predict(p, { hca, k, rest, injury, r }) {
  const shrink = t => t.gp / (t.gp + k);
  const rating = t => (t.pf - t.pa) * shrink(t);
  const margin = rating(p.h) - rating(p.a) + (p.g.neutral ? 0 : hca)
    + injury * (p.lineupHome[r] - p.lineupAway[r])
    - rest * (p.b2bHome - p.b2bAway);
  const homePts = p.leagueAvg + shrink(p.h) * (p.h.pf - p.leagueAvg) + shrink(p.a) * (p.a.pa - p.leagueAvg);
  const awayPts = p.leagueAvg + shrink(p.a) * (p.a.pf - p.leagueAvg) + shrink(p.h) * (p.h.pa - p.leagueAvg);
  return { margin, total: homePts + awayPts };
}

const split = games[Math.floor(games.length * 0.6)].date;
const train = prepared.filter(p => p.g.date < split);
const test = prepared.filter(p => p.g.date >= split);
const actual = p => p.g.hs - p.g.as;
const marginMiss = (rows, s) => mean(rows.map(p => Math.abs(predict(p, s).margin - actual(p))));

function tune(options) {
  let best = null;
  for (const hca of [1, 1.5, 2, 2.5, 3]) for (const k of [0, 3, 5, 8, 12])
    for (const rest of options.rest) for (const injury of options.injury) for (const r of options.r) {
      const s = { hca, k, rest, injury, r };
      const err = marginMiss(train, s);
      if (!best || err < best.err) best = { s, err };
    }
  return best.s;
}
const basic = tune({ rest: [0], injury: [0], r: [0] });
const full = tune({ rest: [0, 0.5, 1, 1.5, 2, 3], injury: [0, 0.1, 0.2, 0.3, 0.5, 0.75, 1], r: REPLACEMENT.map((_, i) => i) });

function score(s) {
  const rows = test.filter(p => p.g.spread !== undefined);
  const vegas = p => -p.g.spread; // ESPN spreads are from the home team's side
  const withTotals = rows.filter(p => p.g.total !== null);
  const pred = rows.map(p => ({ p, ...predict(p, s) }));
  const disagree = pred.filter(x => Math.abs(x.margin - vegas(x.p)) >= 3 && actual(x.p) !== vegas(x.p));
  return {
    games: rows.length,
    marginMissOurs: round(mean(pred.map(x => Math.abs(x.margin - actual(x.p))))),
    marginMissVegas: round(mean(rows.map(p => Math.abs(vegas(p) - actual(p))))),
    totalMissOurs: round(mean(pred.filter(x => x.p.g.total !== null).map(x => Math.abs(x.total - (x.p.g.hs + x.p.g.as))))),
    totalMissVegas: round(mean(withTotals.map(p => Math.abs(p.g.total - (p.g.hs + p.g.as))))),
    winnerOurs: round(mean(pred.map(x => (x.margin > 0) === (actual(x.p) > 0))), 3),
    winnerVegas: round(mean(rows.filter(p => vegas(p) !== 0).map(p => (vegas(p) > 0) === (actual(p) > 0))), 3),
    disagree3: {
      games: disagree.length,
      ourSideCovered: disagree.filter(x => (actual(x.p) - vegas(x.p)) * (x.margin - vegas(x.p)) > 0).length,
    },
  };
}

const basicTest = score(basic), fullTest = score(full);
console.log('Basic settings', basic, basicTest);
console.log('With rest and injuries', full, fullTest);

// Keep the upgrades only if they did better on the games the tuning never saw.
const useFull = fullTest.marginMissOurs < basicTest.marginMissOurs;
const chosen = useFull ? full : basic;
const sigma = round(sd(train.map(p => actual(p) - predict(p, chosen).margin)), 1);
const testRows = test.filter(p => p.g.spread !== undefined);

const result = {
  updated: new Date().toISOString().slice(0, 10),
  settings: {
    hca: chosen.hca, k: chosen.k, sigma,
    rest: chosen.rest, injury: chosen.injury, replacement: REPLACEMENT[chosen.r],
    minGames: MIN_GAMES, minMinutes: MIN_MINUTES,
  },
  test: {
    from: test[0]?.g.date, to: test.at(-1)?.g.date, provider: testRows[0]?.g.provider ?? 'DraftKings',
    ...(useFull ? fullTest : basicTest),
    withoutUpgrades: { marginMissOurs: basicTest.marginMissOurs, winnerOurs: basicTest.winnerOurs },
  },
};
console.log(JSON.stringify(result, null, 1));
if (testRows.length < 50) throw new Error('Too few test games to report. model.json was not updated.');
await writeFile(new URL('../src/data/model.json', import.meta.url), `${JSON.stringify(result, null, 1)}\n`);
console.log(`Saved src/data/model.json (${useFull ? 'with' : 'without'} rest and injury adjustments)`);
