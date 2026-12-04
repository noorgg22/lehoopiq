/**
 * "Whose Shots?" daily puzzle: loading it and remembering each player's
 * progress and streak in this browser.
 */

export const MAX_GUESSES = 6;

export interface Hint { label: string; value: string; team?: string }
export interface Answer { id: string; name: string; hints: Hint[] }
export interface Puzzle { number: number; date: string; games: number; fga: number; fgm: number; shots: [number, number, number, number][]; answer: Answer }

export async function fetchPuzzle(): Promise<Puzzle> {
  const r = await fetch('/api/guess', { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(String(r.status));
  const raw = await r.json();
  const bytes = Uint8Array.from(atob(raw.answer), c => c.charCodeAt(0));
  return { ...raw, answer: JSON.parse(new TextDecoder().decode(bytes)) };
}

/** One day's play: the ids guessed, in order. */
export interface Day { guesses: string[]; names: string[]; won: boolean; done: boolean }
type Saved = Record<string, Day>;
const KEY = 'whose-shots-v1';

function read(): Saved {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Saved; } catch { return {}; }
}
export function loadDay(number: number): Day {
  return read()[number] ?? { guesses: [], names: [], won: false, done: false };
}
export function saveDay(number: number, day: Day) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...read(), [number]: day })); } catch { /* private mode: progress just isn't kept */ }
}

/** Played, won, and the current streak of wins on consecutive puzzles ending today. */
export function stats(today: number) {
  const all = read();
  const finished = Object.entries(all).filter(([, d]) => d.done);
  let streak = 0;
  for (let n = today; all[n]?.won; n--) streak++;
  return { played: finished.length, won: finished.filter(([, d]) => d.won).length, streak };
}

export function shareText(p: Puzzle, day: Day) {
  const marks = day.guesses.map((id, i) => (day.won && i === day.guesses.length - 1 ? '🟩' : '🟥')).join('');
  return `Whose Shots? #${p.number} 🏀\n${marks} ${day.won ? `${day.guesses.length}/${MAX_GUESSES}` : `X/${MAX_GUESSES}`}\nlehoopiq.vercel.app/guess`;
}
