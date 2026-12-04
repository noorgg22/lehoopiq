import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Share2 } from 'lucide-react';
import { BlurFade, PageHeader, Tabs } from '../components/kit';
import { fileSafe, shareCanvas } from '../share';
import {
  fetchImpact, fetchLastNight, fetchTonight, fetchUnits, impactCaption, impactImage, lastNightBestCaption, lastNightBestImage,
  lineupsCaption, lineupsImage, linesCaption, linesImage, scoresCaption, scoresImage, titleOddsCaption, titleOddsImage, type LastNight,
} from '../studio';
import { fetchOdds } from '../standings/odds';

type Kind = 'best' | 'scores' | 'lines' | 'odds' | 'lineups' | 'impact';
const TABS: readonly { value: Kind; label: string }[] = [
  { value: 'best', label: "Last night's best" },
  { value: 'scores', label: 'Scores' },
  { value: 'lines', label: 'Us vs Vegas' },
  { value: 'odds', label: 'Title odds' },
  { value: 'lineups', label: 'Best lineups' },
  { value: 'impact', label: 'Impact' },
];

interface Post { canvas: HTMLCanvasElement; preview: string; caption: string; filename: string }

// Last night's data feeds two posts, so load it once.
let lastNight: Promise<LastNight | null> | null = null;
const getLastNight = () => (lastNight ??= fetchLastNight());

async function makePost(kind: Kind): Promise<Post | null> {
  const done = (canvas: HTMLCanvasElement, caption: string, name: string): Post =>
    ({ canvas, preview: canvas.toDataURL('image/jpeg', 0.85), caption, filename: `lehoopiq-${fileSafe(name)}.png` });
  if (kind === 'best' || kind === 'scores') {
    const n = await getLastNight();
    if (!n) return null;
    return kind === 'best'
      ? done(await lastNightBestImage(n), lastNightBestCaption(n), `best ${n.date}`)
      : done(await scoresImage(n), scoresCaption(n), `scores ${n.date}`);
  }
  if (kind === 'lines') {
    const t = await fetchTonight();
    return t && done(await linesImage(t), linesCaption(t), `lines ${t.date}`);
  }
  if (kind === 'odds') {
    const o = await fetchOdds();
    return done(await titleOddsImage(o), titleOddsCaption(o), 'title odds');
  }
  if (kind === 'lineups') {
    const u = await fetchUnits();
    return u?.units?.length ? done(await lineupsImage(u), lineupsCaption(u), 'best lineups') : null;
  }
  const m = await fetchImpact();
  return m?.players?.length ? done(await impactImage(m), impactCaption(m), 'impact') : null;
}

const EMPTY: Record<Kind, string> = {
  best: 'No finished games in the last few days.',
  scores: 'No finished games in the last few days.',
  odds: "The odds aren't available right now. Please try again in a minute.",
  lines: "No games left to start today with a Vegas line. Check back on a game day before tip-off.",
  lineups: "The lineup data isn't available right now. Please try again in a minute.",
  impact: "The impact data isn't available right now. Please try again in a minute.",
};

export default function StudioPage() {
  const [kind, setKind] = useState<Kind>('best');
  const [posts, setPosts] = useState<Partial<Record<Kind, Post | null>>>({});
  const [failed, setFailed] = useState<Partial<Record<Kind, boolean>>>({});
  const [status, setStatus] = useState('');
  const [copied, setCopied] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const started = useRef(new Set<Kind>());

  useEffect(() => {
    if (started.current.has(kind)) return;
    started.current.add(kind);
    makePost(kind)
      .then(p => setPosts(s => ({ ...s, [kind]: p })))
      .catch(e => { console.error('Studio error:', e); started.current.delete(kind); setFailed(s => ({ ...s, [kind]: true })); });
  }, [kind, attempt]);

  const post = posts[kind];
  const loading = post === undefined && !failed[kind];

  const share = async () => {
    if (!post) return;
    setStatus('');
    try {
      const r = await shareCanvas(post.canvas, post.filename, 'LeHoopIQ');
      if (r === 'downloaded') setStatus('Image downloaded.');
    } catch { setStatus("The image couldn't be saved. Please try again."); }
  };
  const copy = async () => {
    if (!post) return;
    try { await navigator.clipboard.writeText(post.caption); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { setStatus('Copying failed. Select the caption text and copy it instead.'); }
  };
  const retry = () => { setFailed(s => ({ ...s, [kind]: false })); setAttempt(a => a + 1); };

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Post Studio" subtitle="Ready-to-post images for TikTok and Instagram, made from today's real numbers. Pick one, save it, copy the caption." />
      <BlurFade delay={0.06} className="flex flex-col gap-6">
        <Tabs label="Post type" tabs={TABS} value={kind} onChange={k => { setKind(k); setStatus(''); setCopied(false); }} />
        <div className="grid items-start gap-6 md:grid-cols-[minmax(0,360px)_1fr]">
          <div className="mx-auto w-full max-w-[360px] overflow-hidden rounded-3xl border bg-[#0E0F12] shadow-lg" style={{ aspectRatio: '9 / 16' }}>
            {post ? <img src={post.preview} alt={`Preview of the ${TABS.find(t => t.value === kind)?.label} post`} className="size-full object-cover" />
              : <div className="flex size-full items-center justify-center p-8 text-center text-sm text-white/70">
                  {loading ? 'Making your image…' : failed[kind] ? "This image couldn't be made." : EMPTY[kind]}
                </div>}
          </div>
          <div className="flex flex-col gap-4">
            {failed[kind] && <button type="button" onClick={retry} className="w-fit rounded-full border px-4 py-2 text-sm font-medium hover:bg-muted">Try again</button>}
            {post && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={share} className="inline-flex items-center gap-2 rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-hover">
                    <Share2 className="size-4" aria-hidden="true" /> Save or share image
                  </button>
                  <button type="button" onClick={copy} className="inline-flex items-center gap-2 rounded-full border bg-card px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-muted">
                    {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />} {copied ? 'Caption copied' : 'Copy caption'}
                  </button>
                  <span className="text-xs text-muted-foreground" aria-live="polite">{status}</span>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="caption" className="text-sm font-semibold">Caption</label>
                  <textarea id="caption" readOnly value={post.caption} rows={Math.min(15, post.caption.split('\n').length + 2)}
                    className="w-full resize-y rounded-2xl border bg-card p-4 text-sm leading-relaxed" />
                </div>
                <p className="text-xs text-muted-foreground">On iPhone, tap <span className="font-medium text-foreground">Save or share image</span>, then <span className="font-medium text-foreground">Save Image</span> to put it in Photos. The image is 1080 × 1920, TikTok and Instagram Story size.</p>
              </>
            )}
          </div>
        </div>
      </BlurFade>
    </div>
  );
}
