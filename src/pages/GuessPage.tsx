import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, Search, X } from 'lucide-react';
import { BlurFade, Card, Empty, Loading, PageHeader, Photo } from '../components/kit';
import { ShotChart } from '../components/ShotChart';
import { fetchLeague, type SeasonStats } from '../espn';
import { MAX_GUESSES, fetchPuzzle, loadDay, saveDay, shareText, stats, type Day, type Puzzle } from '../guess';
import { provideShots } from '../shots';
import { headshotUrl, logoUrl } from '../team/color';

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export default function GuessPage() {
  const [puzzle, setPuzzle] = useState<Puzzle | null | undefined>(undefined);
  const [day, setDay] = useState<Day | null>(null);
  const [players, setPlayers] = useState<SeasonStats[]>([]);
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetchPuzzle()
      .then(p => {
        provideShots(`puzzle-${p.number}`, { shots: p.shots.map(([x, y, m, t]) => ({ x, y, made: m === 1, three: t === 1 })), games: p.games, missingGames: 0 });
        setDay(loadDay(p.number));
        setPuzzle(p);
      })
      .catch(() => setPuzzle(null));
    fetchLeague().then(setPlayers).catch(() => {});
  }, []);

  const matches = useMemo(() => {
    const q = fold(query.trim());
    if (q.length < 2) return [];
    return players
      .filter(p => fold(p.name).includes(q) && !day?.guesses.includes(p.id))
      .sort((a, b) => Number(fold(b.name).startsWith(q)) - Number(fold(a.name).startsWith(q)) || b.min * b.gp - a.min * a.gp)
      .slice(0, 6);
  }, [query, players, day]);

  if (puzzle === undefined || (puzzle && !day)) return <div className="flex flex-col gap-8"><Header /><Loading label="Loading today's puzzle..." /></div>;
  if (puzzle === null || !day) return <div className="flex flex-col gap-8"><Header /><Empty>Today's puzzle couldn't be loaded. Please try again soon.</Empty></div>;

  const wrong = day.guesses.length - (day.won ? 1 : 0);
  const hints = day.done ? puzzle.answer.hints : puzzle.answer.hints.slice(0, wrong);
  const guess = (p: SeasonStats) => {
    if (day.done) return;
    const guesses = [...day.guesses, p.id], names = [...day.names, p.name];
    const won = p.id === puzzle.answer.id;
    const next = { guesses, names, won, done: won || guesses.length >= MAX_GUESSES };
    setDay(next); saveDay(puzzle.number, next); setQuery('');
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(shareText(puzzle, day)); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the text is also shown on the page */ }
  };
  const record = day.done ? stats(puzzle.number) : null;

  return (
    <div className="flex flex-col gap-8">
      <Header number={puzzle.number} />

      <BlurFade delay={0.04}>
        <ShotChart
          compact
          source={`given:puzzle-${puzzle.number}`}
          title="Whose shots are these?"
          name="The mystery player's shot chart"
          controls={<p className="text-sm text-muted-foreground">Every shot he has taken this season. {MAX_GUESSES} guesses; each miss reveals a hint.</p>}
        />
      </BlurFade>

      <BlurFade delay={0.06} className="flex flex-col gap-4">
        {day.done ? (
          <Card className="flex flex-col items-center gap-3 p-6 text-center">
            <span className={`text-sm font-semibold uppercase tracking-widest ${day.won ? 'text-brand-text' : 'text-muted-foreground'}`}>
              {day.won ? `Got it in ${day.guesses.length}` : 'Not today'}
            </span>
            <Photo sources={[headshotUrl(puzzle.answer.id)]} alt="" className="size-24 rounded-full bg-muted object-cover ring-4 ring-muted" />
            <Link to={`/players/${puzzle.answer.id}`} className="font-display text-2xl font-bold hover:underline">{puzzle.answer.name}</Link>
            {record && (
              <p className="text-sm text-muted-foreground">
                Played {record.played} · won {record.won} · streak {record.streak}
              </p>
            )}
            <pre className="whitespace-pre-wrap rounded-xl bg-muted px-4 py-3 text-left text-sm">{shareText(puzzle, day)}</pre>
            <button type="button" onClick={copy} className="inline-flex items-center gap-2 rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-hover">
              {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />} {copied ? 'Copied' : 'Copy result'}
            </button>
            <p className="text-xs text-muted-foreground">A new player every day at midnight ET.</p>
          </Card>
        ) : (
          <div className="relative flex flex-col gap-2">
            <label htmlFor="guess" className="text-sm font-semibold">Guess {day.guesses.length + 1} of {MAX_GUESSES}</label>
            <div className="flex items-center gap-2 rounded-full border bg-card px-4">
              <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <input id="guess" type="text" value={query} onChange={e => setQuery(e.target.value)} autoComplete="off" enterKeyHint="search"
                placeholder={players.length ? 'Type a player\'s name' : 'Loading players...'}
                onKeyDown={e => { if (e.key === 'Enter' && matches[0]) { e.preventDefault(); guess(matches[0]); } }}
                className="h-12 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground" />
            </div>
            {matches.length > 0 && (
              <ul className="flex flex-col divide-y overflow-hidden rounded-2xl border bg-card shadow-lg" aria-label="Players">
                {matches.map(p => (
                  <li key={p.id}>
                    <button type="button" onClick={() => guess(p)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-muted">
                      <Photo sources={[p.headshot ?? headshotUrl(p.id)]} alt="" className="size-9 shrink-0 rounded-full bg-muted object-cover" />
                      <span className="flex min-w-0 flex-col"><span className="truncate font-medium">{p.name}</span><span className="text-xs text-muted-foreground">{p.team}</span></span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {hints.length > 0 && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {hints.map(h => (
              <Card key={h.label} className="flex items-center gap-3 p-4">
                {h.team && <img src={logoUrl(h.team)} alt="" className="size-9 object-contain" />}
                <span className="flex flex-col">
                  <span className="text-xs text-muted-foreground">{h.label}</span>
                  <span className="font-display text-lg font-bold">{h.value}</span>
                </span>
              </Card>
            ))}
          </div>
        )}

        {day.names.length > 0 && (
          <ol className="flex flex-col gap-2" aria-label="Your guesses">
            {day.names.map((name, i) => {
              const right = day.won && i === day.names.length - 1;
              return (
                <li key={day.guesses[i]} className="flex items-center gap-3 rounded-xl border bg-card px-4 py-2.5 text-sm">
                  <span className={`flex size-6 items-center justify-center rounded-full text-white ${right ? 'bg-[rgb(46_178_116)]' : 'bg-[rgb(239_96_86)]'}`}>
                    {right ? <Check className="size-4" aria-hidden="true" /> : <X className="size-4" aria-hidden="true" />}
                  </span>
                  <span className="font-medium">{name}</span>
                  <span className="sr-only">{right ? 'correct' : 'wrong'}</span>
                </li>
              );
            })}
          </ol>
        )}
      </BlurFade>
    </div>
  );
}

function Header({ number }: { number?: number }) {
  return <PageHeader title={number ? `Whose Shots? #${number}` : 'Whose Shots?'} subtitle="A daily puzzle: name the NBA player from his shot chart." />;
}
