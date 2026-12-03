/**
 * Rebuilds src/data/honors.json: All-Star selections and championships.
 * ESPN's awards list doesn't include either one.
 *
 * Run after the All-Star Game and after the Finals:
 *   node scripts/update-honors.mjs
 *
 * Covers players on current rosters, players with stats this season, and the
 * linked legends. A player is saved only if every check passes:
 *   1. The Wikipedia page's birth date matches ESPN's.
 *   2. Every "4×" style count matches the number of years listed.
 *   3. All-Star years match Wikipedia's separate "List of NBA All-Stars".
 *   4. For each title, ESPN has the player on that season's champion.
 * Anyone who fails is left out, and the site says it couldn't confirm them.
 */
import { readFile, writeFile } from 'node:fs/promises';

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const ATHLETES = 'https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba';
const WIKI = 'https://en.wikipedia.org/w/api.php';
const USER_AGENT = 'nba-stats-site-data-check/1.0';

const root = new URL('../', import.meta.url);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const normalize = s =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();

async function getJSON(url, headers = {}) {
  let error;
  for (let attempt = 0; attempt < 6; attempt++) {
    let wait = 700 * (attempt + 1);
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
      if (res.ok) return await res.json();
      error = new Error(`${res.status} ${url}`);
      if (res.status === 404) break;
      if (res.status === 429 || res.status === 503) {
        // Wait as long as the site asks.
        wait = Math.max(Number(res.headers.get('retry-after')) || 0, 15 * (attempt + 1)) * 1000;
      }
    } catch (e) {
      error = e;
    }
    await sleep(wait);
  }
  throw error;
}

const wiki = params =>
  getJSON(`${WIKI}?${new URLSearchParams({ format: 'json', formatversion: '2', maxlag: '5', ...params })}`, {
    'User-Agent': USER_AGENT,
  });

async function mapLimit(items, limit, fn) {
  const queue = [...items];
  await Promise.all(Array.from({ length: limit }, async () => {
    while (queue.length) await fn(queue.shift());
  }));
}

/** Expands "2012, 2014-2016" style text, after wiki links and templates are removed. */
function expandYears(text, { allStar = false } = {}) {
  const plain = text
    .replace(/\{\{\s*(?:nbafy|nasg|baafy)\s*\|\s*(\d{4})[^{}]*\}\}/gi, '$1')
    .replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1')
    .replace(/&ndash;|\{\{ndash\}\}|\{\{en dash\}\}/gi, '–');
  const years = new Set();
  for (const [, from, to] of plain.matchAll(/\b((?:19|20)\d{2})(?:\s*[–-]\s*((?:19|20)\d{2}))?\b/g)) {
    for (let y = Number(from); y <= Number(to ?? from); y++) {
      if (!(allStar && y === 1999)) years.add(y); // The 1999 game wasn't played.
    }
  }
  return [...years].sort((a, b) => a - b);
}

/** Playing honors from the infobox, or an { error } when they can't be read safely. */
function parseHonors(wikitext) {
  if (!/\{\{\s*Infobox basketball biography/i.test(wikitext)) return { error: 'no basketball infobox' };
  const start = wikitext.search(/\|\s*highlights\s*=/);
  if (start < 0) return { allStar: [], champion: [] };
  const rest = wikitext.slice(start);
  const end = rest.slice(1).search(/\n\s*\|\s*[a-z_0-9]+\s*=|\n\}\}/i);
  const text = (end < 0 ? rest : rest.slice(0, end + 1))
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>/g, '')
    // Titles won as a coach or executive aren't playing honors.
    .split(/\n[^\n]*\bAs (?:an? )?(?:assistant|head|coach|executive|general|front|owner|president)/i)[0];

  const read = (label, options) => {
    const lines = text.split('\n').filter(l => label.test(l) && !/MVP|Contest|Challenge|Rising/.test(l.split('(')[0]));
    if (lines.length === 0) return [];
    if (lines.length > 1) return null;
    const line = lines[0];
    const labelEnd = line.search(label) + line.match(label)[0].length;
    const years = expandYears(line.slice(labelEnd).split('{{efn')[0], options);
    const count = Number(line.match(/(\d+)\s*(?:×|x|&times;)/)?.[1] ?? 1);
    return years.length === count ? years : null;
  };

  const champion = read(/(?<![A-Z])(?:NBA|BAA(?:\/NBA)?) champions?\]\]/);
  const allStar = read(/(?<![A-Z])NBA All-Star(?: Game)?\]\]/, { allStar: true });
  if (!champion || !allStar) return { error: 'years do not match the listed count' };
  return { allStar, champion };
}

function parseBirthDate(wikitext) {
  const m = wikitext.match(/\{\{\s*(?:birth[ -]date(?: and age)?|bda|dob)\s*\|(?:\s*[md]f\s*=\s*\w+\s*\|)*\s*(\d{4})\s*\|\s*(\d{1,2})\s*\|\s*(\d{1,2})/i);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : null;
}

// ---- Players to check ----
const players = new Map(); // ESPN ID -> { name, dob }
const { sports } = await getJSON(`${ESPN}/teams?limit=40`);
const teams = sports[0].leagues[0].teams.map(t => t.team);
const teamName = new Map(teams.map(t => [String(t.id), t.displayName]));
if (teams.length !== 30) throw new Error(`Expected 30 teams, found ${teams.length}`);

for (const team of teams) {
  const { athletes } = await getJSON(`${ESPN}/teams/${team.id}/roster`);
  for (const a of athletes) players.set(String(a.id), { name: a.displayName });
}
const pool = await getJSON(`${ATHLETES}/statistics/byathlete?isqualified=false&page=1&limit=1000`);
for (const { athlete } of pool.athletes) players.set(String(athlete.id), { name: athlete.displayName });
const franchises = await readFile(new URL('src/data/franchises.ts', root), 'utf8');
for (const [, id] of franchises.matchAll(/espnId: '(\d+)'/g)) if (!players.has(id)) players.set(id, {});

await mapLimit([...players], 5, async ([id, player]) => {
  try {
    const { athlete } = await getJSON(`${ATHLETES}/athletes/${id}`);
    const [d, m, y] = (athlete.displayDOB ?? '').split('/');
    player.name = athlete.displayName;
    player.dob = y ? `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` : null;
  } catch {
    player.problem = 'ESPN profile unavailable';
  }
});
console.log(`Players to check: ${players.size}`);

// ---- League lists used as cross-checks ----
const allStarPage = (await wiki({ action: 'parse', page: 'List of NBA All-Stars', prop: 'wikitext|revid' })).parse;
const allStarList = new Map(); // normalized name -> [years, ...] (more than one if players share a name)
for (const row of allStarPage.wikitext.split(/\n\|-/)) {
  const m = row.match(/\{\{\s*sortname\s*\|([^|{}]*)\|([^|{}]*)[^{}]*\}\}([\s\S]*)/i);
  if (!m) continue;
  const [, count, selections] = m[3].match(/\|\|\s*(?:align="?center"?\s*\|)?\s*(\d+)\s*\|\|([\s\S]*?)\|\|/) ?? [];
  if (!selections) continue;
  const years = expandYears(selections, { allStar: true });
  const key = normalize(`${m[1]} ${m[2]}`);
  allStarList.set(key, [...(allStarList.get(key) ?? []), { years, count: Number(count) }]);
}
console.log(`All-Star list: ${allStarList.size} names (revision ${allStarPage.revid})`);

const finalsPage = (await wiki({ action: 'parse', page: 'List of NBA champions', prop: 'wikitext|revid' })).parse;
const finals = new Map(); // year -> { champion, runnerUp }
for (const line of finalsPage.wikitext.split('\n')) {
  const year = Number(line.match(/^\|[^|]*\|\s*(?:\{\{nbafy\|(\d{4})\}\}|\[\[(\d{4}) BAA Finals)/)?.slice(1).find(Boolean));
  const cells = [...line.matchAll(/\|\s*('*)\[\[\d{4}[–-]\d{2,4} ([^\]|]+?) season(?:\|[^\]]*)?\]\]/g)];
  const score = line.match(/\|\s*([0-4])[–-]([0-4])\s*\|\|/);
  if (!year || cells.length < 2 || !score || finals.has(year)) continue;
  const [first, second] = cells.map(([, quotes, name]) => ({ name, bold: quotes.length === 3 || quotes.length === 5 }));
  const firstWon = Number(score[1]) > Number(score[2]);
  // The winner is also in bold. If that disagrees with the score, don't use the row.
  if (first.bold !== firstWon || second.bold === firstWon) {
    console.log(`  ! ${year} Finals: the score and the highlighted champion disagree`);
    continue;
  }
  finals.set(year, { champion: (firstWon ? first : second).name, runnerUp: (firstWon ? second : first).name });
}
console.log(`Finals: ${finals.size} seasons, ${Math.min(...finals.keys())}-${Math.max(...finals.keys())} (revision ${finalsPage.revid})`);

// ---- Wikipedia pages ----
const found = new Map(); // ESPN ID -> { title, revision, wikitext }
const titleOptions = [
  p => p.name,
  p => `${p.name} (basketball)`,
  p => `${p.name} (basketball, born ${p.dob?.slice(0, 4)})`,
  p => p.name.replace(/ (Jr\.|Sr\.|II|III|IV)$/, ''),
];
for (const makeTitle of titleOptions) {
  const todo = [...players].filter(([id, p]) => !found.has(id) && p.dob && !p.problem);
  for (let i = 0; i < todo.length; i += 40) {
    const batch = todo.slice(i, i + 40);
    const { query } = await wiki({
      action: 'query', prop: 'revisions', rvprop: 'content|ids', rvslots: 'main', redirects: '1',
      titles: [...new Set(batch.map(([, p]) => makeTitle(p)))].join('|'),
    });
    const follow = new Map([...(query.normalized ?? []), ...(query.redirects ?? [])].map(r => [r.from, r.to]));
    const pages = new Map(query.pages.map(p => [p.title, p]));
    for (const [id, player] of batch) {
      let title = makeTitle(player);
      for (let hop = 0; hop < 4 && follow.has(title); hop++) title = follow.get(title);
      const revision = pages.get(title)?.revisions?.[0];
      const wikitext = revision?.slots.main.content;
      if (wikitext && /Infobox basketball biography/i.test(wikitext) && parseBirthDate(wikitext) === player.dob) {
        found.set(id, { title, revision: revision.revid, wikitext });
      }
    }
    await sleep(3000); // Go easy on Wikipedia.
  }
}

// ---- Checks ----
const clean = s => s.replace(/^LA /, 'Los Angeles ');
const result = {};
const skipped = [];
await mapLimit([...players], 5, async ([id, player]) => {
  const skip = reason => skipped.push(`${player.name ?? id} (${id}): ${reason}`);
  if (player.problem) return skip(player.problem);
  if (!player.dob) return skip('no birth date on ESPN');
  const page = found.get(id);
  if (!page) return skip('no Wikipedia page with a matching birth date');
  const honors = parseHonors(page.wikitext);
  if (honors.error) return skip(honors.error);

  const keys = new Set([player.name, page.title.replace(/ \(.*\)$/, '')].map(normalize));
  const listed = [...keys].flatMap(k => allStarList.get(k) ?? []);
  if (honors.allStar.length > 0) {
    const match = listed.some(l => l.years.join() === honors.allStar.join() && l.years.length === l.count);
    if (!match) return skip(`All-Star years differ: ${honors.allStar} vs ${listed.map(l => `${l.count}: ${l.years}`).join(' / ') || 'not listed'}`);
  } else if (listed.length > 0 && new Set(listed).size > 0) {
    // A different player can share the name, so leave this one unconfirmed.
    return skip('name is on the All-Star list but their page lists none');
  }

  if (honors.champion.length > 0) {
    let stats;
    try {
      stats = await getJSON(`${ATHLETES}/athletes/${id}/stats`);
    } catch {
      return skip('could not check titles against ESPN');
    }
    const names = new Map(Object.values(stats.teams ?? {}).map(t => [String(t.id), t.displayName]));
    for (const year of honors.champion) {
      const champion = finals.get(year)?.champion;
      const rows = stats.categories?.[0]?.statistics.filter(r => r.season.year === year && r.teamId) ?? [];
      const teamNames = rows.flatMap(r => [
        names.get(String(r.teamId)), teamName.get(String(r.teamId)), (r.teamSlug ?? '').replace(/-/g, ' '),
      ]).filter(Boolean).map(n => normalize(clean(n)));
      if (!champion || !teamNames.includes(normalize(clean(champion)))) {
        return skip(`${year} title not confirmed (champion ${champion ?? 'unknown'}; ESPN has ${[...new Set(teamNames)].join(', ') || 'no team'})`);
      }
    }
  }
  result[id] = { name: player.name, allStar: honors.allStar, champion: honors.champion, wiki: page.title, revision: page.revision };
});

const confirmed = Object.keys(result).length;
console.log(`Confirmed: ${confirmed}, left out: ${skipped.length}`);
for (const line of skipped.sort()) console.log(`  - ${line}`);
if (process.env.HONORS_DEBUG) {
  await writeFile(process.env.HONORS_DEBUG, JSON.stringify({ finals: Object.fromEntries(finals) }, null, 1));
}
if (finals.size < 75 || allStarList.size < 400 || confirmed < players.size * 0.6) {
  throw new Error('Too little data passed the checks. A source may have changed, so honors.json was not updated.');
}

const sorted = Object.fromEntries(Object.entries(result).sort(([a], [b]) => Number(a) - Number(b)));
await writeFile(
  new URL('src/data/honors.json', root),
  `${JSON.stringify({ updated: new Date().toISOString().slice(0, 10), throughFinals: Math.max(...finals.keys()), players: sorted }, null, 1)}\n`,
);
console.log('Saved src/data/honors.json');
