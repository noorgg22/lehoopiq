import { seasonLabel } from './espn';
import { parseBox, type LiveSummary } from './game/live';
import { BRAND, CARD, DISPLAY, BODY, MUTED, PAD, SIZE, TEXT, brandRow, circleImage, fontsReady, footer, loadImage, roundRect, start, text } from './share';
import { headshotUrl, logoUrl } from './team/color';
import { colorForAbbr } from './team/teamColors';
import { oddsText, type Odds } from './standings/odds';

/**
 * Post Studio: ready-to-post 1080 x 1920 images built from the day's real
 * data (last night's best, scores, our lines vs Vegas, best lineups, impact),
 * each with a caption to copy.
 */

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const CW = SIZE.w - PAD * 2;

/** YYYYMMDD and a label for a New York calendar day, offset from today. */
function nyDay(offset: number) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return { ymd: d.toISOString().slice(0, 10).replace(/-/g, ''), label: d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) };
}

const getJSON = (url: string) => fetch(url).then(r => (r.ok ? r.json() : null)).catch(() => null);
const signed = (x: number, digits = 1) => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(digits)}`;
/** A team color that stays visible on the dark image background: very dark colors are lightened. */
function onDark(abbr: string) {
  const c = colorForAbbr(abbr);
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c);
  if (!m) return c;
  const [r, g, b] = [m[1], m[2], m[3]].map(h => parseInt(h, 16));
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const gray = Math.max(r, g, b) - Math.min(r, g, b) < 24;
  if (lum >= (gray ? 0.5 : 0.16)) return c;
  const mix = (v: number) => Math.round(v + (255 - v) * 0.45);
  return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`;
}
const lastName = (name: string) => name.split(' ').slice(1).join(' ') || name;

/* ---------- Last night: scores and best performers ---------- */

export interface FinalGame { id: string; away: { id: string; abbr: string; score: number }; home: { id: string; abbr: string; score: number }; overtime: number }
export interface Performer {
  id: string; name: string; team: string; opp: string; home: boolean; won: boolean; teamScore: number; oppScore: number;
  pts: number; reb: number; ast: number; stl: number; blk: number; fgm: number; fga: number; tpm: number; gameScore: number;
}
export interface LastNight { date: string; games: FinalGame[]; performers: Performer[] }

/** The most recent day (up to 4 days back) with finished games, with every player's line. */
export async function fetchLastNight(): Promise<LastNight | null> {
  for (let offset = -1; offset >= -4; offset--) {
    const day = nyDay(offset);
    const board = await getJSON(`${ESPN}/scoreboard?dates=${day.ymd}`);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const finals = (board?.events ?? []).filter((e: any) => e.competitions?.[0]?.status?.type?.completed);
    if (!finals.length) continue;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const games: FinalGame[] = finals.map((e: any) => {
      const c = e.competitions[0];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const side = (h: string) => { const t = c.competitors.find((x: any) => x.homeAway === h); return { id: String(t.team.id), abbr: t.team.abbreviation, score: Number(t.score) }; };
      return { id: String(e.id), away: side('away'), home: side('home'), overtime: Math.max(0, Number(c.status?.period ?? 4) - 4) };
    });
    const summaries = await Promise.all(games.map(g => getJSON(`${ESPN}/summary?event=${g.id}`) as Promise<LiveSummary | null>));
    const performers: Performer[] = [];
    games.forEach((g, i) => {
      const box = summaries[i] ? parseBox(summaries[i]!) : {};
      for (const [us, them, home] of [[g.home, g.away, true], [g.away, g.home, false]] as const) {
        for (const p of box[us.id] ?? []) {
          if (!p.min) continue;
          // Hollinger's Game Score: one number for a whole box score line.
          const gameScore = p.pts + 0.4 * p.fgm - 0.7 * p.fga - 0.4 * (p.fta - p.ftm) + 0.7 * p.oreb + 0.3 * p.dreb + p.stl + 0.7 * p.ast + 0.7 * p.blk - 0.4 * p.pf - p.tov;
          performers.push({
            id: p.id, name: p.name, team: us.abbr, opp: them.abbr, home, won: us.score > them.score, teamScore: us.score, oppScore: them.score,
            pts: p.pts, reb: p.reb, ast: p.ast, stl: p.stl, blk: p.blk, fgm: p.fgm, fga: p.fga, tpm: p.tpm, gameScore,
          });
        }
      }
    });
    performers.sort((a, b) => b.pts - a.pts || b.gameScore - a.gameScore);
    return { date: day.label, games, performers };
  }
  return null;
}

const statLine = (p: Performer) => [
  `${p.reb} REB`, `${p.ast} AST`, p.stl >= 3 ? `${p.stl} STL` : '', p.blk >= 3 ? `${p.blk} BLK` : '', `${p.fgm}/${p.fga} FG`, p.tpm >= 3 ? `${p.tpm} 3PM` : '',
].filter(Boolean).join(' · ');
const resultLine = (p: Performer) => `${p.team} · ${p.won ? 'W' : 'L'} ${p.teamScore}-${p.oppScore} ${p.home ? 'vs' : '@'} ${p.opp}`;

function header(ctx: CanvasRenderingContext2D, title: string, subtitle: string) {
  text(ctx, title, PAD, 290, `700 92px ${DISPLAY}`, TEXT, 'left', CW);
  text(ctx, subtitle, PAD, 350, `500 32px ${BODY}`, MUTED, 'left', CW);
}

/** A headshot with a ring in the team's color. */
function ringed(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, x: number, y: number, size: number, team: string) {
  ctx.beginPath(); ctx.arc(x + size / 2, y + size / 2, size / 2 + 6, 0, Math.PI * 2);
  ctx.fillStyle = onDark(team); ctx.fill();
  circleImage(ctx, img, x, y, size);
}

export async function lastNightBestImage(n: LastNight): Promise<HTMLCanvasElement> {
  await fontsReady();
  const [canvas, ctx] = start();
  await brandRow(ctx, n.date);
  header(ctx, "Last night's best", `Top scorers from ${n.games.length} ${n.games.length === 1 ? 'game' : 'games'}`);
  const top = n.performers.slice(0, 5);
  const photos = await Promise.all(top.map(p => loadImage(headshotUrl(p.id))));
  let y = 410;
  top.forEach((p, i) => {
    const h = 258;
    roundRect(ctx, PAD, y, CW, h, 36, CARD);
    text(ctx, String(i + 1), PAD + 40, y + 76, `700 40px ${DISPLAY}`, i === 0 ? BRAND : MUTED, 'center');
    ringed(ctx, photos[i], PAD + 76, y + 44, 170, p.team);
    const x = PAD + 290, w = CW - 290 - 230;
    text(ctx, p.name, x, y + 98, `700 50px ${DISPLAY}`, TEXT, 'left', w);
    text(ctx, resultLine(p), x, y + 146, `500 28px ${BODY}`, MUTED, 'left', w);
    text(ctx, statLine(p), x, y + 194, `700 28px ${BODY}`, TEXT, 'left', w);
    text(ctx, String(p.pts), PAD + CW - 40, y + 160, `700 116px ${DISPLAY}`, i === 0 ? BRAND : TEXT, 'right');
    text(ctx, 'PTS', PAD + CW - 40, y + 206, `600 26px ${BODY}`, MUTED, 'right');
    y += h + 18;
  });
  footer(ctx, ['Full box scores and shot charts at lehoopiq.vercel.app']);
  return canvas;
}

export function lastNightBestCaption(n: LastNight) {
  const top = n.performers.slice(0, 5);
  return [
    `Last night's best performers (${n.date}) 🔥`,
    ...top.map((p, i) => `${i + 1}. ${p.name} (${p.team}): ${p.pts} PTS, ${p.reb} REB, ${p.ast} AST`),
    '',
    'Who had the best night? 👇',
    '#NBA #basketball #nbastats #hoops',
  ].join('\n');
}

export async function scoresImage(n: LastNight): Promise<HTMLCanvasElement> {
  await fontsReady();
  const [canvas, ctx] = start();
  await brandRow(ctx, n.date);
  header(ctx, "Last night's scores", `${n.games.length} ${n.games.length === 1 ? 'game' : 'games'} · final`);
  const logos = new Map<string, HTMLImageElement | null>();
  await Promise.all([...new Set(n.games.flatMap(g => [g.away.abbr, g.home.abbr]))].map(async a => logos.set(a, await loadImage(logoUrl(a)))));
  const cols = n.games.length > 7 ? 2 : 1, gap = 18;
  const w = (CW - gap * (cols - 1)) / cols;
  const rows = Math.ceil(n.games.length / cols);
  const h = Math.min(cols === 1 ? 300 : 176, (1760 - 410) / rows - gap);
  const big = cols === 1 ? Math.min(1.6, h / 190) : 1;
  n.games.forEach((g, i) => {
    const x = PAD + (i % cols) * (w + gap), y = 410 + Math.floor(i / cols) * (h + gap);
    roundRect(ctx, x, y, w, h, 28, CARD);
    const logo = Math.min(60 * big, h * 0.34);
    [g.away, g.home].forEach((t, k) => {
      const won = t.score > (k ? g.away.score : g.home.score);
      const cy = y + h * (k ? 0.72 : 0.3);
      const img = logos.get(t.abbr);
      if (img) ctx.drawImage(img, x + 26, cy - logo / 2, logo, logo);
      text(ctx, t.abbr, x + 44 + logo, cy + 14 * big, `${won ? 700 : 500} ${Math.round((cols === 1 ? 44 : 38) * big)}px ${DISPLAY}`, won ? TEXT : MUTED);
      text(ctx, String(t.score), x + w - 32, cy + 17 * big, `${won ? 700 : 500} ${Math.round((cols === 1 ? 52 : 44) * big)}px ${DISPLAY}`, won ? TEXT : MUTED, 'right');
    });
    if (g.overtime) text(ctx, g.overtime === 1 ? 'OT' : `${g.overtime}OT`, x + w / 2, y + h / 2 + 10, `700 24px ${BODY}`, BRAND, 'center');
  });
  footer(ctx, ['Box scores, game flow and play-by-play at lehoopiq.vercel.app']);
  return canvas;
}

export function scoresCaption(n: LastNight) {
  return [
    `NBA scores from ${n.date} 🏀`,
    ...n.games.map(g => `${g.away.abbr} ${g.away.score}, ${g.home.abbr} ${g.home.score}${g.overtime ? ` (${g.overtime === 1 ? 'OT' : `${g.overtime}OT`})` : ''}`),
    '',
    '#NBA #basketball #nbascores #hoops',
  ].join('\n');
}

/* ---------- Tonight: our line vs Vegas ---------- */

export interface LineGame { id: string; away: string; home: string; time: string; ours: string; vegas: string; gap: number; favorite: string; winChance: number }
export interface Tonight { date: string; games: LineGame[] }

const half = (x: number) => Math.round(x * 2) / 2;
const lineText = (homeMargin: number, home: string, away: string) => { const m = half(homeMargin); return m === 0 ? 'Even' : `${m > 0 ? home : away} -${Math.abs(m)}`; };

/** Tonight's games that haven't started, with our line and DraftKings' (same numbers as the home page). */
export async function fetchTonight(): Promise<Tonight | null> {
  const day = nyDay(0);
  const [board, lines] = await Promise.all([getJSON(`${ESPN}/scoreboard?dates=${day.ymd}`), getJSON('/api/lines')]);
  const ours = lines?.games ?? {};
  const games: LineGame[] = [];
  for (const e of board?.events ?? []) {
    const c = e.competitions?.[0];
    const l = ours[e.id];
    if (c?.status?.type?.state !== 'pre' || !l?.vegas) continue;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const abbr = (h: string) => c.competitors.find((x: any) => x.homeAway === h).team.abbreviation as string;
    const home = abbr('home'), away = abbr('away');
    games.push({
      id: String(e.id), away, home,
      time: new Date(e.date).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }) + ' ET',
      ours: lineText(l.margin, home, away), vegas: lineText(-l.vegas.spread, home, away),
      gap: Math.abs(half(l.margin) + l.vegas.spread),
      favorite: l.homeWinChance >= 0.5 ? home : away, winChance: Math.round(Math.max(l.homeWinChance, 1 - l.homeWinChance) * 100),
    });
  }
  return games.length ? { date: day.label, games } : null;
}

export async function linesImage(t: Tonight): Promise<HTMLCanvasElement> {
  await fontsReady();
  const [canvas, ctx] = start();
  await brandRow(ctx, t.date);
  header(ctx, 'Our line vs Vegas', "Tonight's games · our model next to DraftKings");
  const shown = t.games.slice(0, 9);
  const biggest = shown.reduce((a, b) => (b.gap > a.gap ? b : a), shown[0]);
  const logos = new Map<string, HTMLImageElement | null>();
  await Promise.all([...new Set(shown.flatMap(g => [g.away, g.home]))].map(async a => logos.set(a, await loadImage(logoUrl(a)))));
  const colOurs = PAD + CW * 0.63, colVegas = PAD + CW * 0.87;
  text(ctx, 'LeHoopIQ', colOurs, 430, `700 28px ${BODY}`, BRAND, 'center');
  text(ctx, 'Vegas', colVegas, 430, `700 28px ${BODY}`, MUTED, 'center');
  const gap = 16, h = Math.min(250, (1700 - 460) / shown.length - gap);
  let y = 460;
  for (const g of shown) {
    roundRect(ctx, PAD, y, CW, h, 28, CARD);
    if (g === biggest && g.gap >= 2) { ctx.lineWidth = 4; ctx.strokeStyle = BRAND; ctx.beginPath(); ctx.roundRect(PAD + 2, y + 2, CW - 4, h - 4, 26); ctx.stroke(); }
    const logo = Math.min(64, h * 0.42), mid = y + h / 2;
    [g.away, g.home].forEach((a, k) => { const img = logos.get(a); if (img) ctx.drawImage(img, PAD + 24 + k * (logo + 6), mid - logo / 2 - 14, logo, logo); });
    const tx = PAD + 40 + logo * 2 + 12;
    const roomy = h >= 200, tw = colOurs - tx - 100;
    text(ctx, `${g.away} @ ${g.home}`, tx, mid - (roomy ? 30 : 4), `700 38px ${DISPLAY}`, TEXT, 'left', tw);
    text(ctx, g.gap >= 2 ? `${g.time} · ${g.gap} pts apart` : g.time, tx, mid + (roomy ? 12 : 36), `${g.gap >= 2 ? 700 : 500} 24px ${BODY}`, g.gap >= 2 ? BRAND : MUTED, 'left', tw);
    if (roomy) text(ctx, `${g.favorite} ${g.winChance}% to win`, tx, mid + 52, `500 24px ${BODY}`, MUTED, 'left', tw);
    text(ctx, g.ours, colOurs, mid + 14, `700 40px ${DISPLAY}`, BRAND, 'center', CW * 0.22);
    text(ctx, g.vegas, colVegas, mid + 14, `600 36px ${DISPLAY}`, TEXT, 'center', CW * 0.2);
    y += h + gap;
  }
  if (t.games.length > shown.length) text(ctx, `+${t.games.length - shown.length} more games at lehoopiq.vercel.app`, SIZE.w / 2, y + 30, `500 28px ${BODY}`, MUTED, 'center');
  footer(ctx, ['lehoopiq.vercel.app', 'For entertainment only, not betting advice. 21+. Gambling problem? Call 1-800-GAMBLER.']);
  return canvas;
}

export function linesCaption(t: Tonight) {
  const biggest = [...t.games].sort((a, b) => b.gap - a.gap)[0];
  return [
    `Our model vs Vegas for tonight's NBA games (${t.date}) 📊`,
    ...t.games.map(g => `${g.away} @ ${g.home}: us ${g.ours} (${g.favorite} ${g.winChance}% to win), Vegas ${g.vegas}`),
    '',
    biggest && biggest.gap >= 2 ? `Biggest disagreement: ${biggest.away} @ ${biggest.home} (${biggest.gap} pts apart). Who's right? 👇` : 'Who has it right, us or Vegas? 👇',
    'For entertainment only, not betting advice. 21+',
    '#NBA #basketball #nbastats #nbapicks',
  ].join('\n');
}

/* ---------- Best lineups and player impact (from our database) ---------- */

export interface Units { season: number; min: number; names: Record<string, string>; units: { team: string; players: string[]; minutes: number; games: number; net: number }[] }
export const fetchUnits = (): Promise<Units | null> => getJSON('/api/league/units?size=5');

export async function lineupsImage(u: Units): Promise<HTMLCanvasElement> {
  await fontsReady();
  const [canvas, ctx] = start();
  await brandRow(ctx, seasonLabel(u.season));
  header(ctx, 'Best lineups in the NBA', `5-man lineups by net rating · at least ${u.min} minutes together`);
  const top = u.units.slice(0, 5);
  const photos = await Promise.all(top.map(x => Promise.all(x.players.map(id => loadImage(headshotUrl(id))))));
  const logos = await Promise.all(top.map(x => loadImage(logoUrl(x.team))));
  let y = 410;
  top.forEach((x, i) => {
    const h = 254;
    roundRect(ctx, PAD, y, CW, h, 36, CARD);
    x.players.forEach((id, k) => {
      const px = PAD + 28 + k * 128;
      ringed(ctx, photos[i][k], px + 6, y + 34, 108, x.team);
      text(ctx, lastName(u.names[id] ?? ''), px + 60, y + 196, `600 22px ${BODY}`, TEXT, 'center', 122);
    });
    const rx = PAD + CW - 32;
    if (logos[i]) ctx.drawImage(logos[i]!, rx - 56, y + 26, 56, 56);
    text(ctx, signed(x.net), rx, y + 154, `700 68px ${DISPLAY}`, i === 0 ? BRAND : TEXT, 'right');
    text(ctx, 'net rating', rx, y + 190, `500 24px ${BODY}`, MUTED, 'right');
    text(ctx, `${Math.round(x.minutes)} min · ${x.games} games`, rx, y + 224, `500 22px ${BODY}`, MUTED, 'right');
    y += h + 18;
  });
  footer(ctx, ['Net rating: points scored minus allowed per 100 possessions', 'Every lineup for every team at lehoopiq.vercel.app']);
  return canvas;
}

export function lineupsCaption(u: Units) {
  return [
    `The best 5-man lineups in the NBA this season 🔥 (at least ${u.min} minutes together)`,
    ...u.units.slice(0, 5).map((x, i) => `${i + 1}. ${x.team}: ${x.players.map(id => lastName(u.names[id] ?? '')).join(', ')} (${signed(x.net)} net rating)`),
    '',
    'Which one surprises you? 👇',
    '#NBA #basketball #nbastats #hoops',
  ].join('\n');
}

export interface Impact { season: number; min: number; players: { id: string; name: string; team: string; onMinutes: number; onNet: number; offNet: number; swing: number }[] }
export const fetchImpact = (): Promise<Impact | null> => getJSON('/api/league/impact');

export async function impactImage(m: Impact): Promise<HTMLCanvasElement> {
  await fontsReady();
  const [canvas, ctx] = start();
  await brandRow(ctx, seasonLabel(m.season));
  header(ctx, 'Who matters most', 'Team net rating with each player on the court vs off');
  const top = m.players.slice(0, 6);
  const photos = await Promise.all(top.map(p => loadImage(headshotUrl(p.id))));
  let y = 410;
  top.forEach((p, i) => {
    const h = 206;
    roundRect(ctx, PAD, y, CW, h, 32, CARD);
    ringed(ctx, photos[i], PAD + 34, y + 34, 138, p.team);
    const x = PAD + 206, w = CW - 206 - 290;
    text(ctx, p.name, x, y + 84, `700 44px ${DISPLAY}`, TEXT, 'left', w);
    text(ctx, `${p.team} · ${Math.round(p.onMinutes)} min`, x, y + 126, `500 26px ${BODY}`, MUTED, 'left', w);
    text(ctx, `On ${signed(p.onNet)} · Off ${signed(p.offNet)}`, x, y + 166, `700 26px ${BODY}`, TEXT, 'left', w);
    text(ctx, signed(p.swing), PAD + CW - 36, y + 120, `700 76px ${DISPLAY}`, i === 0 ? BRAND : TEXT, 'right');
    text(ctx, 'swing', PAD + CW - 36, y + 160, `500 24px ${BODY}`, MUTED, 'right');
    y += h + 16;
  });
  footer(ctx, ['Net rating per 100 possessions, from every play this season', 'lehoopiq.vercel.app']);
  return canvas;
}

export function impactCaption(m: Impact) {
  return [
    'Who matters most to their team? 📊 How much better each team is with these players on the court vs off:',
    ...m.players.slice(0, 6).map((p, i) => `${i + 1}. ${p.name} (${p.team}): ${signed(p.swing)}`),
    '',
    'Anyone missing? 👇',
    '#NBA #basketball #nbastats #hoops',
  ].join('\n');
}

/* ---------- Title odds (from the season simulation) ---------- */

export async function titleOddsImage(o: Odds): Promise<HTMLCanvasElement> {
  await fontsReady();
  const [canvas, ctx] = start();
  await brandRow(ctx, seasonLabel(o.season));
  header(ctx, 'Who wins the title?', `Championship odds from ${o.sims.toLocaleString()} simulated seasons`);
  const top = [...o.teams].sort((a, b) => b.title - a.title).slice(0, 10);
  const logos = await Promise.all(top.map(t => loadImage(logoUrl(t.abbr))));
  const max = Math.max(top[0]?.title ?? 0.01, 0.01);
  const h = 118, gap = 14;
  let y = 410;
  top.forEach((t, i) => {
    roundRect(ctx, PAD, y, CW, h, 28, CARD);
    text(ctx, String(i + 1), PAD + 40, y + h / 2 + 12, `700 34px ${DISPLAY}`, i === 0 ? BRAND : MUTED, 'center');
    if (logos[i]) ctx.drawImage(logos[i]!, PAD + 76, y + (h - 72) / 2, 72, 72);
    text(ctx, t.abbr, PAD + 168, y + 54, `700 40px ${DISPLAY}`, TEXT);
    text(ctx, `${t.w}-${t.l} · proj ${Math.round(t.projW)} wins`, PAD + 168, y + 92, `500 24px ${BODY}`, MUTED);
    const bx = PAD + 440, bw = CW - 440 - 170;
    roundRect(ctx, bx, y + h / 2 - 9, bw, 18, 9, 'rgba(255,255,255,0.08)');
    roundRect(ctx, bx, y + h / 2 - 9, Math.max(18, (t.title / max) * bw), 18, 9, onDark(t.abbr));
    text(ctx, oddsText(t.title), PAD + CW - 32, y + h / 2 + 18, `700 52px ${DISPLAY}`, i === 0 ? BRAND : TEXT, 'right');
    y += h + gap;
  });
  footer(ctx, ['Same team ratings as our game lines · full playoff odds at lehoopiq.vercel.app']);
  return canvas;
}

export function titleOddsCaption(o: Odds) {
  return [
    `Who wins the NBA title? 🏆 We simulated the rest of the season ${o.sims.toLocaleString()} times:`,
    ...[...o.teams].sort((a, b) => b.title - a.title).slice(0, 8).map((t, i) => `${i + 1}. ${t.abbr}: ${oddsText(t.title)}`),
    '',
    'Who are we sleeping on? 👇',
    '#NBA #basketball #nbastats #nbaplayoffs',
  ].join('\n');
}
