import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { fetchLeague, type SeasonStats } from '../espn';
import { NBA_TEAM_LIST } from '../teams';

/** Lowercase without accents, so "jokic" finds "Jokić". */
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Search any team or player from every page: a floating button (top right)
 * that opens a search sheet. "/" or Cmd/Ctrl+K opens it on a keyboard.
 */
export function GlobalSearch() {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [players, setPlayers] = useState<SeasonStats[] | null>(null);
  const [active, setActive] = useState(0);

  const open = () => {
    dialog.current?.showModal();
    setTimeout(() => input.current?.focus(), 0);
    if (!players) fetchLeague().then(setPlayers).catch(() => setPlayers([]));
  };
  const close = () => { dialog.current?.close(); setQuery(''); setActive(0); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) { e.preventDefault(); open(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const results = useMemo(() => {
    const q = fold(query.trim());
    if (!q) return [];
    const teams = NBA_TEAM_LIST
      .filter(t => fold(t.name).includes(q) || t.abbr.toLowerCase() === q || t.espn === q)
      .slice(0, 4)
      .map(t => ({ key: `t${t.id}`, to: `/teams/${t.abbr.toLowerCase()}`, title: t.name, sub: 'Team', img: `https://a.espncdn.com/i/teamlogos/nba/500/${t.espn}.png`, round: false }));
    const ppl = (players ?? [])
      .filter(p => fold(p.name).includes(q))
      .sort((a, b) => Number(fold(b.name).startsWith(q)) - Number(fold(a.name).startsWith(q)) || b.min * b.gp - a.min * a.gp)
      .slice(0, 8)
      .map(p => ({ key: `p${p.id}`, to: `/players/${p.id}`, title: p.name, sub: `${p.team} · ${p.pts.toFixed(1)} PPG`, img: p.headshot, round: true }));
    return [...teams, ...ppl];
  }, [query, players]);

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-label="Search teams and players"
        className="fixed right-4 z-40 flex size-11 items-center justify-center rounded-full border bg-card shadow-lg transition-colors hover:bg-muted"
        style={{ top: 'calc(1rem + env(safe-area-inset-top, 0px))' }}
      >
        <Search className="size-5" aria-hidden="true" />
      </button>
      <dialog
        ref={dialog}
        aria-label="Search"
        onClose={() => { setQuery(''); setActive(0); }}
        onClick={e => { if (e.target === e.currentTarget) close(); }}
        className="m-0 mx-auto mt-[calc(1rem+env(safe-area-inset-top,0px))] w-[calc(100%-2rem)] max-w-lg rounded-2xl border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm"
      >
        <div className="flex items-center gap-2 border-b px-4">
          <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            ref={input}
            type="text"
            enterKeyHint="search"
            value={query}
            onChange={e => { setQuery(e.target.value); setActive(0); }}
            onKeyDown={e => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive(i => Math.min(results.length - 1, i + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => Math.max(0, i - 1)); }
              else if (e.key === 'Enter' && results[active]) { e.preventDefault(); document.getElementById(`search-${results[active].key}`)?.click(); }
            }}
            placeholder={players === null ? 'Search teams and players…' : 'Search teams and players'}
            aria-label="Search teams and players"
            autoComplete="off"
            className="h-14 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
          />
          <button type="button" onClick={close} aria-label="Close search" className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground">
            <X className="size-5" />
          </button>
        </div>
        {query.trim() && (
          <ul className="max-h-[60dvh] overflow-y-auto p-2" role="listbox" aria-label="Results">
            {results.length === 0 ? (
              <li className="px-3 py-6 text-center text-sm text-muted-foreground">{players === null ? 'Loading players…' : 'No teams or players match.'}</li>
            ) : results.map((r, i) => (
              <li key={r.key} role="option" aria-selected={i === active}>
                <Link
                  id={`search-${r.key}`}
                  to={r.to}
                  onClick={close}
                  onMouseEnter={() => setActive(i)}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2.5 ${i === active ? 'bg-muted' : ''}`}
                >
                  {r.img
                    ? <img src={r.img} alt="" className={`size-9 shrink-0 bg-muted object-cover ${r.round ? 'rounded-full' : 'rounded-md object-contain'}`} />
                    : <span className="size-9 shrink-0 rounded-full bg-muted" />}
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">{r.title}</span>
                    <span className="text-xs text-muted-foreground">{r.sub}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </dialog>
    </>
  );
}
