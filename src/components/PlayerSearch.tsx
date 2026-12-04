import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { fetchLeague, type SeasonStats } from '../espn';

/** Lowercase without accents, so "jokic" finds "Jokić". */
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Search box over every player with stats this season. */
export function PlayerSearch({ label, placeholder = 'Search players', exclude, onPick }: {
  label: string;
  placeholder?: string;
  exclude?: string;
  onPick: (player: SeasonStats) => void;
}) {
  const [players, setPlayers] = useState<SeasonStats[] | null>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let current = true;
    fetchLeague().then(all => { if (current) setPlayers(all); }).catch(() => { if (current) setPlayers([]); });
    return () => { current = false; };
  }, []);

  const results = useMemo(() => {
    const q = fold(query.trim());
    if (!q || !players) return [];
    return players
      .filter(p => p.id !== exclude && fold(p.name).includes(q))
      .sort((a, b) => Number(fold(b.name).startsWith(q)) - Number(fold(a.name).startsWith(q)) || b.min * b.gp - a.min * a.gp)
      .slice(0, 8);
  }, [query, players, exclude]);

  const pick = (p: SeasonStats) => { setQuery(''); setOpen(false); onPick(p); };

  return (
    <div
      ref={box}
      className="relative w-full"
      onBlur={e => { if (!box.current?.contains(e.relatedTarget as Node)) setOpen(false); }}
    >
      <label className="sr-only" htmlFor={`${listId}-input`}>{label}</label>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <input
        id={`${listId}-input`}
        type="search"
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls={listId}
        aria-activedescendant={open && results[active] ? `${listId}-${results[active].id}` : undefined}
        autoComplete="off"
        placeholder={players === null ? 'Loading players…' : placeholder}
        value={query}
        onChange={e => { setQuery(e.target.value); setOpen(true); setActive(0); }}
        onFocus={() => setOpen(true)}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive(i => Math.min(results.length - 1, i + 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => Math.max(0, i - 1)); }
          else if (e.key === 'Enter' && results[active]) { e.preventDefault(); pick(results[active]); }
          else if (e.key === 'Escape') setOpen(false);
        }}
        className="h-11 w-full rounded-full border bg-card pl-10 pr-4 text-base outline-none transition-shadow placeholder:text-muted-foreground focus:ring-2 focus:ring-brand sm:text-sm"
      />
      {open && results.length > 0 && (
        <ul id={listId} role="listbox" aria-label={label} className="absolute inset-x-0 top-full z-20 mt-2 max-h-80 overflow-auto rounded-2xl border bg-card p-1.5 shadow-lg">
          {results.map((p, i) => (
            <li
              key={p.id}
              id={`${listId}-${p.id}`}
              role="option"
              aria-selected={i === active}
              tabIndex={-1}
              onMouseDown={e => e.preventDefault()}
              onClick={() => pick(p)}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 ${i === active ? 'bg-muted' : ''}`}
            >
              {p.headshot
                ? <img src={p.headshot} alt="" className="size-8 shrink-0 rounded-full bg-muted object-cover" loading="lazy" />
                : <span className="size-8 shrink-0 rounded-full bg-muted" aria-hidden="true" />}
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{p.name}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{p.team}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
