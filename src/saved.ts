import { useSyncExternalStore } from 'react';

/**
 * Favorites and saved player groups, kept on this device (localStorage).
 * Written so they can later sync to an account: everything goes through
 * read/write here, nothing else touches storage.
 */

export interface SavedGroup {
  id: string;
  team: string;          // ESPN team code, e.g. "okc"
  players: string[];     // ESPN player ids
  names: string[];       // display names when saved
  savedAt: string;
}

interface Saved { teams: string[]; groups: SavedGroup[] }

const KEY = 'lehoopiq:saved:v1';
const EVENT = 'lehoopiq:saved';
const EMPTY: Saved = { teams: [], groups: [] };

let cache: { raw: string | null; value: Saved } | null = null;

function read(): Saved {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { /* storage blocked */ }
  if (cache && cache.raw === raw) return cache.value;
  let value = EMPTY;
  try {
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && Array.isArray(parsed.teams) && Array.isArray(parsed.groups)) value = parsed;
  } catch { /* bad data: start fresh */ }
  cache = { raw, value };
  return value;
}

function write(next: Saved) {
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(onChange: () => void) {
  const handler = (e: Event) => { if (!(e instanceof StorageEvent) || e.key === KEY) onChange(); };
  window.addEventListener(EVENT, handler);
  window.addEventListener('storage', handler);
  return () => { window.removeEventListener(EVENT, handler); window.removeEventListener('storage', handler); };
}

export function useSaved(): Saved {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

export function toggleFavoriteTeam(code: string) {
  const s = read();
  const c = code.toLowerCase();
  write({ ...s, teams: s.teams.includes(c) ? s.teams.filter(t => t !== c) : [...s.teams, c] });
}

export function saveGroup(team: string, players: string[], names: string[]): SavedGroup {
  const s = read();
  const sorted = [...players].sort();
  const existing = s.groups.find(g => g.team === team && g.players.join() === sorted.join());
  if (existing) return existing;
  const group: SavedGroup = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, team, players: sorted, names, savedAt: new Date().toISOString() };
  write({ ...s, groups: [group, ...s.groups].slice(0, 50) });
  return group;
}

export function removeGroup(id: string) {
  const s = read();
  write({ ...s, groups: s.groups.filter(g => g.id !== id) });
}
