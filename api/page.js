import { readFileSync } from 'node:fs';

/**
 * Serves index.html with a page's own title, description and preview image,
 * so links to a team, player, game or the League page show a proper card
 * in iMessage, WhatsApp, X and search results. The app itself is unchanged.
 * Any failure falls back to the plain index.html.
 *
 * vercel.json rewrites /teams/:code, /players/:id, /games/:id and /league here.
 */
const SITE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const BASE = 'https://lehoopiq.vercel.app';

let shell = null;
async function getShell(host) {
  if (shell) return shell;
  // On Vercel, read the built page (bundled via vercel.json includeFiles), which
  // also works on login-protected preview deployments.
  if (process.env.VERCEL) {
    try { shell = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8'); return shell; } catch { /* fall back to fetching it */ }
  }
  const proto = /^localhost|^127\./.test(host) ? 'http' : 'https';
  const r = await fetch(`${proto}://${host}/index.html`, { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`index.html ${r.status}`);
  shell = await r.text();
  return shell;
}

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const getJSON = url => fetch(url, { signal: AbortSignal.timeout(2500) }).then(r => (r.ok ? r.json() : null)).catch(() => null);
const og = q => `${BASE}/api/og?${new URLSearchParams(Object.entries(q).filter(([, v]) => v)).toString()}`;

async function metaFor(kind, id, path) {
  if (kind === 'guess') {
    return {
      title: 'Whose Shots? Daily NBA puzzle · LeHoopIQ',
      description: 'Name the NBA player from his shot chart in six guesses. A new player every day.',
      image: og({ title: 'Whose Shots?', kicker: 'Daily NBA puzzle', subtitle: 'Name the player from his shot chart in six guesses' }),
    };
  }
  if (kind === 'league') {
    return {
      title: 'NBA League Rankings · LeHoopIQ',
      description: 'Every team on one offense vs defense chart, the best lineups in the NBA and player impact rankings, updated every night.',
      image: og({ title: 'League Rankings', kicker: 'Updated every game night', subtitle: 'Team ratings, the best lineups in the NBA and player impact' }),
    };
  }
  if (kind === 'team' && /^[a-z]{2,4}$/i.test(id)) {
    const t = (await getJSON(`${SITE}/teams/${id.toLowerCase()}`))?.team;
    if (!t) return null;
    const record = t.record?.items?.find(i => i.type === 'total')?.summary;
    const logo = t.logos?.[0]?.href ?? `https://a.espncdn.com/i/teamlogos/nba/500/${t.abbreviation.toLowerCase()}.png`;
    return {
      title: `${t.displayName}${record ? ` (${record})` : ''} · LeHoopIQ`,
      description: `${t.displayName} box scores, best lineups and 3-man units, player on/off impact and shot charts for every game this season.`,
      image: og({ title: t.displayName, kicker: record ? `${record} this season` : 'This season', subtitle: 'Box scores, lineups & 3-man units, player on/off and shot charts', image: logo, accent: t.color ? `#${t.color}` : '' }),
    };
  }
  if (kind === 'player' && /^\d{1,10}$/.test(id)) {
    const a = (await getJSON(`https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/${id}`))?.athlete;
    if (!a) return null;
    const stats = (a.statsSummary?.statistics ?? []).filter(s => ['PTS', 'REB', 'AST'].includes(s.abbreviation)).map(s => `${s.displayValue} ${s.abbreviation}`).join(' · ');
    const kicker = [a.jersey && `#${a.jersey}`, a.position?.displayName, a.team?.abbreviation].filter(Boolean).join(' · ');
    return {
      title: `${a.displayName} · LeHoopIQ`,
      description: `${a.displayName}${a.team?.displayName ? ` (${a.team.displayName})` : ''}: ${stats ? `${stats} this season. ` : ''}Ratings, shot chart, career stats and honors.`,
      image: og({ title: a.displayName, kicker, subtitle: stats ? `${stats} this season` : 'Ratings, shot chart, career stats and honors', image: `https://a.espncdn.com/i/headshots/nba/players/full/${a.id}.png`, accent: a.team?.color ? `#${a.team.color}` : '' }),
    };
  }
  if (kind === 'game' && /^\d{1,12}$/.test(id)) {
    const s = await getJSON(`${SITE}/summary?event=${id}`);
    const c = s?.header?.competitions?.[0];
    if (!c) return null;
    const home = c.competitors.find(x => x.homeAway === 'home'), away = c.competitors.find(x => x.homeAway === 'away');
    const matchup = `${away.team.abbreviation} ${c.neutralSite ? 'vs' : '@'} ${home.team.abbreviation}`;
    const state = c.status.type.state;
    let subtitle;
    if (state === 'post') subtitle = `Final: ${away.team.abbreviation} ${away.score}, ${home.team.abbreviation} ${home.score}`;
    else if (state === 'in') subtitle = `Live: ${away.team.abbreviation} ${away.score}, ${home.team.abbreviation} ${home.score}`;
    else {
      const when = new Date(c.date).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });
      const line = (s.pickcenter ?? []).find(p => p.details);
      subtitle = `${when} ET${line ? ` · Vegas ${line.details}` : ''} · see our line`;
    }
    return {
      title: `${away.team.name ?? away.team.displayName} ${c.neutralSite ? 'vs' : 'at'} ${home.team.name ?? home.team.displayName} (${matchup}) · LeHoopIQ`,
      description: `${subtitle}. Our own line vs Vegas, injuries, team comparison and box scores.`,
      image: og({ title: matchup, kicker: state === 'pre' ? 'Our line vs Vegas' : 'Game analysis', subtitle, image: `https://a.espncdn.com/i/teamlogos/nba/500/${home.team.abbreviation.toLowerCase()}.png`, accent: home.team.color ? `#${home.team.color}` : '' }),
    };
  }
  return null;
}

function inject(html, meta, url) {
  const set = (re, value) => { html = html.replace(re, (_, a) => `${a}${esc(value)}"`); };
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(meta.title)}</title>`);
  set(/(<meta name="description" content=")[^"]*"/, meta.description);
  set(/(<meta property="og:title" content=")[^"]*"/, meta.title);
  set(/(<meta property="og:description" content=")[^"]*"/, meta.description);
  set(/(<meta property="og:image" content=")[^"]*"/, meta.image);
  set(/(<meta property="og:url" content=")[^"]*"/, url);
  set(/(<meta name="twitter:title" content=")[^"]*"/, meta.title);
  set(/(<meta name="twitter:description" content=")[^"]*"/, meta.description);
  set(/(<meta name="twitter:image" content=")[^"]*"/, meta.image);
  return html;
}

export default async function handler(req, res) {
  const host = req.headers?.host ?? 'lehoopiq.vercel.app';
  let html;
  try {
    html = await getShell(host);
  } catch {
    // Without the shell there is nothing to serve; send the browser to it.
    res.statusCode = 302;
    res.setHeader('Location', '/');
    return res.end();
  }
  const kind = String(req.query?.kind ?? ''), id = String(req.query?.id ?? '');
  const path = { team: `/teams/${id}`, player: `/players/${id}`, game: `/games/${id}`, league: '/league', guess: '/guess' }[kind] ?? '/';
  try {
    const meta = await metaFor(kind, id, path);
    if (meta) html = inject(html, meta, `${BASE}${path}`);
  } catch { /* fall back to the default preview */ }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=600, stale-while-revalidate=86400');
  return res.status(200).send(html);
}
