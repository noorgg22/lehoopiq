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
 * The model matches src/model.ts and src/pages/GamePage.tsx: same inputs
 * (ESPN standings, league stats, injury report, last five games) and the
 * settings in src/data/model.json.
 */
import { readFile, writeFile } from 'node:fs/promises';

const SITE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const FILE = new URL('../src/data/picks.json', import.meta.url);
const MODEL = JSON.parse(await readFile(new URL('../src/data/model.json', import.meta.url), 'utf8'));
const sleep = ms => new Promise(r => setTimeout(r, ms));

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

const nyDate = iso => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const round1 = x => Math.round(x * 10) / 10;

/* ---- Same model as the site ---- */

function normalCdf(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const y = 1 - t * Math.exp(-(x * x) / 2) * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  return x >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

const gameScore = p => {
  const g = Math.max(1, p.gp);
  return p.pts + (0.4 * p.fgm - 0.7 * p.fga - 0.4 * (p.fta - p.ftm)) / g + 0.4 * p.reb + p.stl + 0.7 * p.ast + 0.7 * p.blk - 0.4 * p.pf - p.tov;
};

function lineupChange(abbr, teamGames, league, outIds) {
  const { injury = 0, replacement = 0, minGames = 3, minMinutes = 15 } = MODEL.settings;
  let points = 0;
  for (const p of league) {
    if (p.team !== abbr || p.gp < minGames || p.min < minMinutes) continue;
    const value = Math.max(0, gameScore(p) - replacement);
    const share = Math.min(1, p.gp / Math.max(1, teamGames));
    points += injury * value * ((outIds.has(p.id) ? 0 : 1) - share);
  }
  return points;
}

function predict(home, away, neutral, all, extras) {
  const { hca, k, sigma, rest: restWeight = 0 } = MODEL.settings;
  const leagueAverage = all.reduce((s, t) => s + t.pf * t.gp, 0) / Math.max(1, all.reduce((s, t) => s + t.gp, 0));
  const shrink = t => t.gp / (t.gp + k);
  const rating = t => (t.pf - t.pa) * shrink(t);
  const lineup = extras.homeLineup - extras.awayLineup;
  const rest = -restWeight * ((extras.homeB2B ? 1 : 0) - (extras.awayB2B ? 1 : 0));
  const margin = rating(home) - rating(away) + (neutral ? 0 : hca) + lineup + rest;
  const homePoints = leagueAverage + shrink(home) * (home.pf - leagueAverage) + shrink(away) * (away.pa - leagueAverage);
  const awayPoints = leagueAverage + shrink(away) * (away.pf - leagueAverage) + shrink(home) * (home.pa - leagueAverage);
  return { margin, total: homePoints + awayPoints, homeWinChance: normalCdf(margin / sigma) };
}

/* ---- Inputs ---- */

async function teamForm(season) {
  const data = await getJSON(`https://site.api.espn.com/apis/v2/sports/basketball/nba/standings?season=${season}`);
  const teams = new Map();
  for (const conf of data.children ?? []) for (const e of conf.standings?.entries ?? []) {
    const stat = name => e.stats.find(s => s.name === name)?.value ?? 0;
    const gp = stat('wins') + stat('losses');
    if (gp > 0) teams.set(String(e.team.id), { gp, pf: stat('avgPointsFor'), pa: stat('avgPointsAgainst') });
  }
  return teams;
}

async function leagueStats() {
  const data = await getJSON('https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/statistics/byathlete?isqualified=false&page=1&limit=1000');
  const names = new Map((data.categories ?? []).map(c => [c.name, c.names]));
  return (data.athletes ?? []).map(({ athlete, categories }) => {
    const v = (cat, stat) => {
      const i = names.get(cat)?.indexOf(stat) ?? -1;
      const value = categories.find(c => c.name === cat)?.values[i];
      return typeof value === 'number' && Number.isFinite(value) ? value : 0;
    };
    return {
      id: String(athlete.id), team: athlete.teamShortName ?? '',
      gp: v('general', 'gamesPlayed'), min: v('general', 'avgMinutes'),
      pts: v('offensive', 'avgPoints'), reb: v('general', 'avgRebounds'), ast: v('offensive', 'avgAssists'),
      stl: v('defensive', 'avgSteals'), blk: v('defensive', 'avgBlocks'), tov: v('offensive', 'avgTurnovers'), pf: v('general', 'avgFouls'),
      fgm: v('offensive', 'fieldGoalsMade'), fga: v('offensive', 'fieldGoalsAttempted'),
      ftm: v('offensive', 'freeThrowsMade'), fta: v('offensive', 'freeThrowsAttempted'),
    };
  });
}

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
    const comp = s.header.competitions[0];
    if (comp.status.type.state !== 'pre') continue;
    const home = comp.competitors.find(c => c.homeAway === 'home');
    const away = comp.competitors.find(c => c.homeAway === 'away');
    const h = form.get(String(home.team.id)), a = form.get(String(away.team.id));
    if (!h || !a) continue;
    const side = c => {
      const id = String(c.team.id);
      const outIds = new Set((s.injuries?.find(x => String(x.team.id) === id)?.injuries ?? [])
        .filter(i => ['out', 'suspension'].includes(String(i.status).toLowerCase())).map(i => String(i.athlete.id)));
      const recent = s.lastFiveGames?.find(x => String(x.team.id) === id)?.events ?? [];
      const day = new Date(`${nyDate(comp.date)}T12:00:00Z`); day.setUTCDate(day.getUTCDate() - 1);
      return {
        lineup: lineupChange(c.team.abbreviation, form.get(id).gp, league, outIds),
        b2b: recent.some(ev => nyDate(ev.gameDate) === day.toISOString().slice(0, 10)),
      };
    };
    const hs = side(home), as = side(away);
    const p = predict(h, a, Boolean(comp.neutralSite), [...form.values()], { homeLineup: hs.lineup, awayLineup: as.lineup, homeB2B: hs.b2b, awayB2B: as.b2b });
    const line = (s.pickcenter ?? []).find(x => typeof x.spread === 'number');
    picks.set(e.id, {
      id: e.id, date: nyDate(comp.date), tipoff: comp.date,
      away: away.team.abbreviation, home: home.team.abbreviation,
      recordedAt: new Date().toISOString(),
      ours: { margin: round1(p.margin), total: round1(p.total), homeWinChance: Math.round(p.homeWinChance * 1000) / 1000 },
      vegas: line ? { provider: line.provider?.name ?? 'DraftKings', spread: line.spread, total: line.overUnder ?? null } : null,
    });
    recorded++;
    console.log(`${away.team.abbreviation} @ ${home.team.abbreviation}: ${home.team.abbreviation} ${p.margin >= 0 ? '+' : ''}${round1(p.margin)}, total ${round1(p.total)}`);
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
