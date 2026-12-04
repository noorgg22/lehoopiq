import { AREA_KEYS, LEAGUE, ZONES, type AreaKey, type ZoneKey } from './shots';
import { COLS, COURT_PATHS, H, LEVELS, ROWS, W, areaImage, css, labelSpot, rgbOf, type Level } from './court';

/**
 * Share images, 1080 x 1920 (TikTok and Instagram story size), drawn on a
 * canvas in the site's style. Phones get the share sheet; computers download.
 */

export const SIZE = { w: 1080, h: 1920 };
export const PAD = 72;
export const BG = '#0E0F12';
export const CARD = '#191B20';
export const TEXT = '#FFFFFF';
export const MUTED = 'rgba(255,255,255,0.62)';
export const BRAND = '#4CC79C';
export const DISPLAY = '"Clash Display", Satoshi, system-ui, sans-serif';
export const BODY = 'Satoshi, system-ui, sans-serif';

export async function fontsReady() {
  await Promise.all([
    document.fonts.load(`700 80px ${DISPLAY}`), document.fonts.load(`600 40px ${DISPLAY}`),
    document.fonts.load(`500 32px ${BODY}`), document.fonts.load(`700 32px ${BODY}`),
  ]).catch(() => {});
}

export function loadImage(src: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function start(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE.w; canvas.height = SIZE.h;
  const ctx = canvas.getContext('2d')!;
  const glow = ctx.createRadialGradient(SIZE.w / 2, 0, 0, SIZE.w / 2, 0, SIZE.h * 0.8);
  glow.addColorStop(0, '#16241F'); glow.addColorStop(1, BG);
  ctx.fillStyle = glow; ctx.fillRect(0, 0, SIZE.w, SIZE.h);
  return [canvas, ctx];
}

export function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, font: string, color = TEXT, align: CanvasTextAlign = 'left', maxWidth?: number) {
  ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
  // Shrink long text to fit instead of cutting it off.
  if (maxWidth) {
    let size = Number(/(\d+)px/.exec(font)?.[1] ?? 32);
    while (ctx.measureText(value).width > maxWidth && size > 18) { size -= 2; ctx.font = font.replace(/\d+px/, `${size}px`); }
  }
  ctx.fillText(value, x, y);
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = fill; ctx.fill();
}

export function circleImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, x: number, y: number, size: number, cover = true) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  ctx.fillStyle = CARD; ctx.fill();
  if (img) {
    ctx.clip();
    const scale = cover ? Math.max(size / img.width, size / img.height) : Math.min(size / img.width, size / img.height) * 0.78;
    const w = img.width * scale, h = img.height * scale;
    ctx.drawImage(img, x + (size - w) / 2, y + (size - h) / 2, w, h);
  }
  ctx.restore();
}

export async function brandRow(ctx: CanvasRenderingContext2D, right: string) {
  const logo = await loadImage('/logo.png');
  circleImage(ctx, logo, PAD, PAD, 64);
  text(ctx, 'LeHoopIQ', PAD + 84, PAD + 44, `700 36px ${DISPLAY}`);
  text(ctx, right, SIZE.w - PAD, PAD + 44, `500 30px ${BODY}`, MUTED, 'right');
}

export function footer(ctx: CanvasRenderingContext2D, lines: string[]) {
  let y = SIZE.h - PAD - (lines.length - 1) * 40;
  for (const line of lines) { text(ctx, line, SIZE.w / 2, y, `500 28px ${BODY}`, MUTED, 'center', SIZE.w - PAD * 2); y += 40; }
}

/* ---------- Shot chart ---------- */

export interface ShotImage {
  title: string;
  subtitle: string;
  image?: string | null;
  /** Logos sit inside the circle; headshots fill it. */
  imageIsLogo?: boolean;
  season: string;
  stats: string;
  areas: Record<AreaKey, { fgm: number; fga: number }>;
  levels: Record<AreaKey, Level>;
  zones: Record<ZoneKey, { fgm: number; fga: number }>;
  defense: boolean;
}

export async function shotImage(o: ShotImage): Promise<HTMLCanvasElement> {
  await fontsReady();
  const [canvas, ctx] = start();
  await brandRow(ctx, o.season);

  // Header
  const photo = await loadImage(o.image);
  circleImage(ctx, photo, PAD, 200, 180, !o.imageIsLogo);
  text(ctx, o.title, PAD + 216, 278, `700 72px ${DISPLAY}`, TEXT, 'left', SIZE.w - PAD * 2 - 216);
  text(ctx, o.subtitle, PAD + 216, 330, `500 32px ${BODY}`, MUTED, 'left', SIZE.w - PAD * 2 - 216);
  text(ctx, o.stats, PAD + 216, 376, `700 32px ${BODY}`, BRAND, 'left', SIZE.w - PAD * 2 - 216);

  // Court
  const cw = SIZE.w - PAD * 2, ch = (cw * H) / W, cy = 440;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(PAD, cy, cw, ch, 36); ctx.clip();
  ctx.fillStyle = CARD; ctx.fillRect(PAD, cy, cw, ch);
  const areas = document.createElement('canvas');
  areas.width = COLS; areas.height = ROWS;
  areas.getContext('2d')!.putImageData(areaImage(o.levels, o.defense), 0, 0);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(areas, PAD, cy, cw, ch);
  const k = cw / W;
  ctx.translate(PAD, cy); ctx.scale(k, k);
  ctx.strokeStyle = 'white'; ctx.lineCap = 'round';
  for (const p of COURT_PATHS) {
    ctx.globalAlpha = p.opacity ?? 0.75; ctx.lineWidth = p.width; ctx.setLineDash(p.dash ?? []);
    ctx.stroke(new Path2D(p.d));
  }
  ctx.globalAlpha = 1; ctx.setLineDash([]);
  for (const key of AREA_KEYS) {
    const { fgm, fga } = o.areas[key];
    const w = 66, h = 42;
    const { x, y } = labelSpot(key, w, h);
    roundRect(ctx, x - w / 2, y - h / 2, w, h, 10, 'rgba(15,17,21,0.66)');
    ctx.textAlign = 'center'; ctx.fillStyle = 'white';
    ctx.font = `700 15px ${BODY}`; ctx.fillText(`${fgm}/${fga}`, x, y - 3);
    ctx.font = `500 13px ${BODY}`; ctx.globalAlpha = 0.85;
    ctx.fillText(fga ? `${((fgm / fga) * 100).toFixed(1)}%` : '—', x, y + 14);
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  // Legend
  let lx = PAD, ly = cy + ch + 56;
  ctx.font = `500 26px ${BODY}`;
  for (const l of ['above', 'even', 'below', 'few'] as Level[]) {
    const label = o.defense ? LEVELS[l].defenseLabel : LEVELS[l].label;
    const w = 34 + ctx.measureText(label).width + 30;
    if (lx + w > SIZE.w - PAD) { lx = PAD; ly += 44; }
    roundRect(ctx, lx, ly - 22, 22, 22, 6, css(rgbOf(l, o.defense), l === 'few' ? 0.45 : 0.95));
    text(ctx, label, lx + 34, ly - 2, `500 26px ${BODY}`, MUTED);
    lx += w;
  }

  // Zone rows
  let ry = ly + 50;
  const rowH = 82;
  for (const z of ZONES) {
    const t = o.zones[z.key];
    const league = LEAGUE.pct[z.key];
    roundRect(ctx, PAD, ry, cw, rowH - 12, 20, CARD);
    text(ctx, z.label, PAD + 28, ry + 46, `500 30px ${BODY}`, MUTED);
    text(ctx, t.fga ? `${((t.fgm / t.fga) * 100).toFixed(1)}%` : '—', PAD + cw * 0.56, ry + 48, `600 38px ${DISPLAY}`, TEXT, 'right');
    text(ctx, `${t.fgm}/${t.fga}`, PAD + cw * 0.58, ry + 46, `500 26px ${BODY}`, MUTED);
    if (t.fga >= 10) {
      const diff = t.fgm / t.fga - league;
      const level: Level = diff < -0.03 ? 'below' : diff > 0.03 ? 'above' : 'even';
      const label = `${diff >= 0 ? '+' : '−'}${Math.abs(diff * 100).toFixed(1)} vs league`;
      ctx.font = `700 24px ${BODY}`;
      const bw = ctx.measureText(label).width + 28;
      roundRect(ctx, PAD + cw - 24 - bw, ry + 17, bw, 38, 19, css(rgbOf(level, o.defense)));
      text(ctx, label, PAD + cw - 24 - bw / 2, ry + 44, `700 24px ${BODY}`, '#fff', 'center');
    }
    ry += rowH;
  }

  footer(ctx, ['lehoopiq.vercel.app', 'Shot locations from ESPN play-by-play · colors vs league average in each area']);
  return canvas;
}

/* ---------- Game line ---------- */

export interface GameImage {
  when: string;
  away: { abbr: string; name: string; logo?: string | null; record?: string };
  home: { abbr: string; name: string; logo?: string | null; record?: string };
  neutral: boolean;
  provider: string;
  rows: { label: string; ours: string; theirs: string }[];
  /** Short notes on what moved the line. */
  notes: string[];
  takeaway: string | null;
}

export async function gameImage(o: GameImage): Promise<HTMLCanvasElement> {
  await fontsReady();
  const [canvas, ctx] = start();
  await brandRow(ctx, 'Game line');

  text(ctx, o.when, SIZE.w / 2, 250, `500 32px ${BODY}`, MUTED, 'center', SIZE.w - PAD * 2);
  const [awayLogo, homeLogo] = await Promise.all([loadImage(o.away.logo), loadImage(o.home.logo)]);
  const size = 240, col = (SIZE.w - PAD * 2) / 2;
  const team = (t: GameImage['home'], img: HTMLImageElement | null, cx: number) => {
    if (img) ctx.drawImage(img, cx - size / 2, 300, size, size);
    text(ctx, t.abbr, cx, 600, `700 64px ${DISPLAY}`, TEXT, 'center');
    text(ctx, t.record ? `${t.name} · ${t.record}` : t.name, cx, 646, `500 28px ${BODY}`, MUTED, 'center', col - 20);
  };
  team(o.away, awayLogo, PAD + col / 2);
  team(o.home, homeLogo, PAD + col * 1.5);
  text(ctx, o.neutral ? 'vs' : '@', SIZE.w / 2, 440, `600 48px ${DISPLAY}`, MUTED, 'center');

  // Line table
  const tw = SIZE.w - PAD * 2;
  let y = 720;
  roundRect(ctx, PAD, y, tw, 90 + o.rows.length * 120, 36, CARD);
  text(ctx, 'LeHoopIQ', PAD + tw * 0.62, y + 60, `700 30px ${BODY}`, BRAND, 'center');
  text(ctx, o.provider, PAD + tw * 0.87, y + 60, `700 30px ${BODY}`, MUTED, 'center');
  y += 90;
  for (const r of o.rows) {
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(PAD + 36, y, tw - 72, 2);
    text(ctx, r.label, PAD + 40, y + 74, `500 32px ${BODY}`, MUTED, 'left', tw * 0.42);
    text(ctx, r.ours, PAD + tw * 0.62, y + 78, `600 50px ${DISPLAY}`, BRAND, 'center', tw * 0.24);
    text(ctx, r.theirs, PAD + tw * 0.87, y + 78, `600 44px ${DISPLAY}`, TEXT, 'center', tw * 0.22);
    y += 120;
  }

  y += 80;
  if (o.takeaway) { text(ctx, o.takeaway, SIZE.w / 2, y, `600 40px ${DISPLAY}`, TEXT, 'center', tw); y += 76; }
  if (o.notes.length) { text(ctx, 'How we got there', PAD, y, `700 30px ${BODY}`, TEXT); y += 54; }
  for (const n of o.notes.slice(0, 7)) {
    text(ctx, n, PAD, y, `500 30px ${BODY}`, MUTED, 'left', tw);
    y += 50;
  }

  footer(ctx, ['lehoopiq.vercel.app', 'For entertainment only, not betting advice. 21+. Gambling problem? Call 1-800-GAMBLER.']);
  return canvas;
}

/* ---------- Sharing ---------- */

/** Opens the share sheet where it can take images, otherwise downloads the PNG. */
export async function shareCanvas(canvas: HTMLCanvasElement, filename: string, title: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not make the image');
  const file = new File([blob], filename, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return 'downloaded';
}

export const fileSafe = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
