import { AREA_KEYS, RIM, areaOf, type AreaKey } from './shots';

/**
 * Court drawing shared by the on-page shot chart and the share image:
 * geometry, colors, the area map and court markings.
 */

/* ---- Court geometry, in feet (ESPN coordinates) ---- */
export const S = 10; // SVG units per foot
export const BASE = RIM.y - 5.25; // baseline: the rim's center is 5.25 ft in from it
export const TOP = 32; // how far up the court the chart shows
export const X = (x: number) => x * S;
export const Y = (y: number) => (y - BASE) * S;
export const W = 50 * S;
export const H = Y(TOP);
export const CORNER_Y = RIM.y + Math.sqrt(23.75 ** 2 - 22 ** 2); // where the 3-point arc meets the corner lines

/** Is a spot on the court behind the 3-point line? */
function behindArc(x: number, y: number) {
  const across = Math.abs(x - RIM.x);
  return y < CORNER_Y ? across > 22 : Math.hypot(x - RIM.x, y - RIM.y) > 23.75;
}

/* ---- Colors: compared with the league average in the same area ---- */
export type Level = 'below' | 'even' | 'above' | 'few';
export const MIN_SHOTS = 5;
export const BAND = 0.03; // within 3 points of the league average counts as average
const RED: [number, number, number] = [239, 96, 86];
const GREEN: [number, number, number] = [46, 178, 116];
export const LEVELS: Record<Level, { label: string; defenseLabel: string; rgb: [number, number, number]; defenseRgb: [number, number, number] }> = {
  below: { label: 'Below league avg', defenseLabel: 'Held below league avg', rgb: RED, defenseRgb: GREEN },
  even: { label: 'Around league avg', defenseLabel: 'Around league avg', rgb: [242, 186, 64], defenseRgb: [242, 186, 64] },
  above: { label: 'Above league avg', defenseLabel: 'Allowed above league avg', rgb: GREEN, defenseRgb: RED },
  few: { label: `Under ${MIN_SHOTS} shots`, defenseLabel: `Under ${MIN_SHOTS} shots`, rgb: [148, 152, 164], defenseRgb: [148, 152, 164] },
};
/** On defense the numbers are opponents' shooting, so low is good and the colors flip. */
export const rgbOf = (level: Level, defense: boolean) => (defense ? LEVELS[level].defenseRgb : LEVELS[level].rgb);
export const css = ([r, g, b]: [number, number, number], a = 1) => `rgb(${r} ${g} ${b} / ${a})`;
export function levelOf(fgm: number, fga: number, league: number): Level {
  if (fga < MIN_SHOTS) return 'few';
  const diff = fgm / fga - league;
  return diff < -BAND ? 'below' : diff > BAND ? 'above' : 'even';
}

/* ---- The area map, drawn pixel by pixel so it matches areaOf() exactly ---- */
const PX = 12; // canvas pixels per foot
export const COLS = 50 * PX;
export const ROWS = Math.round((TOP - BASE) * PX);
const GAP = 2; // pixels of gap between areas

interface AreaMap { at: Uint8Array; centers: Record<AreaKey, { x: number; y: number }> }

export const AREA_MAP: AreaMap = (() => {
  const at = new Uint8Array(COLS * ROWS);
  const sums = AREA_KEYS.map(() => ({ x: 0, y: 0, n: 0 }));
  for (let row = 0; row < ROWS; row++) {
    const y = BASE + (row + 0.5) / PX;
    for (let col = 0; col < COLS; col++) {
      const x = (col + 0.5) / PX;
      const i = AREA_KEYS.indexOf(areaOf(x, y, behindArc(x, y)));
      at[row * COLS + col] = i;
      sums[i].x += x; sums[i].y += y; sums[i].n++;
    }
  }
  const centers = Object.fromEntries(AREA_KEYS.map((k, i) => [k, { x: sums[i].x / sums[i].n, y: sums[i].y / sums[i].n }])) as AreaMap['centers'];
  // The rim area's middle sits on the hoop; its label reads better just in front of it.
  centers.rim = { x: RIM.x, y: RIM.y + 4.2 };
  // The corner 3 and baseline areas are narrow and side by side, so their
  // labels are stacked: corner lower down, baseline mid-range near the baseline.
  for (const side of ['L', 'R'] as const) {
    centers[`corner3${side}`] = { ...centers[`corner3${side}`], y: CORNER_Y - 1.6 };
    centers[`baseline${side}`] = { ...centers[`baseline${side}`], y: RIM.y - 1.8 };
  }
  return { at, centers };
})();

/** The colored areas as a COLS x ROWS image, with see-through gaps between areas. */
export function areaImage(levels: Record<AreaKey, Level>, defense: boolean): ImageData {
  const img = new ImageData(COLS, ROWS);
  const { at } = AREA_MAP;
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const i = at[row * COLS + col];
      let edge = false;
      for (let d = 1; d <= GAP && !edge; d++) {
        if ((col + d < COLS && at[row * COLS + col + d] !== i) || (col - d >= 0 && at[row * COLS + col - d] !== i)
          || (row + d < ROWS && at[(row + d) * COLS + col] !== i) || (row - d >= 0 && at[(row - d) * COLS + col] !== i)) edge = true;
      }
      if (edge) continue; // leave a gap so the card shows through
      const level = levels[AREA_KEYS[i]];
      const [r, g, b] = rgbOf(level, defense);
      img.data.set([r, g, b, level === 'few' ? 90 : 225], (row * COLS + col) * 4);
    }
  }
  return img;
}


const arc = (r: number, sweep: 0 | 1) => `A${r * S},${r * S} 0 0 ${sweep}`;
/** Court markings as SVG path data in chart units, shared with the share image. */
export const COURT_PATHS: { d: string; width: number; dash?: number[]; opacity?: number }[] = [
  { d: `M${X(17)},${Y(BASE)} V${Y(BASE + 19)} H${X(33)} V${Y(BASE)}`, width: 2 },
  { d: `M${X(19)},${Y(BASE + 19)} ${arc(6, 0)} ${X(31)},${Y(BASE + 19)}`, width: 2 },
  { d: `M${X(19)},${Y(BASE + 19)} ${arc(6, 1)} ${X(31)},${Y(BASE + 19)}`, width: 2, dash: [5, 6] },
  { d: `M${X(3)},${Y(BASE)} L${X(3)},${Y(CORNER_Y)} ${arc(23.75, 0)} ${X(47)},${Y(CORNER_Y)} L${X(47)},${Y(BASE)}`, width: 3 },
  { d: `M${X(22)},${Y(BASE + 4)} H${X(28)}`, width: 3, opacity: 0.9 },
  { d: `M${X(RIM.x) - 0.75 * S},${Y(RIM.y)} a${0.75 * S},${0.75 * S} 0 1 0 ${1.5 * S},0 a${0.75 * S},${0.75 * S} 0 1 0 ${-1.5 * S},0`, width: 2.5, opacity: 0.9 },
];

/** Where each area's label goes, kept inside the court. */
export function labelSpot(k: AreaKey, w: number, h: number) {
  const c = AREA_MAP.centers[k];
  return {
    x: Math.min(W - w / 2 - 4, Math.max(w / 2 + 4, X(c.x))),
    y: Math.min(H - h / 2 - 4, Math.max(h / 2 + 4, Y(c.y))),
  };
}

