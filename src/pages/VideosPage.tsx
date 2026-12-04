import { ArrowRight, ArrowUpRight, ImagePlus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BlurFade, PageHeader } from '../components/kit';
import { TikTokFeed } from '../components/TikTokFeed';

export const TIKTOK_URL = 'https://www.tiktok.com/@lehoopiq';

export default function VideosPage() {
  return (
    <div className="flex flex-col gap-10">
      <PageHeader title="Videos" subtitle="New NBA videos every day from LeHoopIQ on TikTok. The newest ones show up here on their own." />

      <BlurFade delay={0.04}>
        <Link to="/studio" className="group flex items-center gap-4 rounded-2xl border bg-card p-4 transition-all duration-200 hover:ring-2 hover:ring-border sm:p-5">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted"><ImagePlus className="size-5 text-brand-text" aria-hidden="true" /></span>
          <span className="flex min-w-0 flex-col">
            <span className="font-display text-lg font-semibold">Post Studio</span>
            <span className="text-sm text-muted-foreground">Make ready-to-post images from last night's games, tonight's lines and the best lineups.</span>
          </span>
          <ArrowRight className="ml-auto size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>
      </BlurFade>

      <BlurFade delay={0.08} className="flex flex-col items-center gap-6">
        <TikTokFeed username="lehoopiq" />
        <a
          href={TIKTOK_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-full bg-brand px-5 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-brand-hover"
        >
          Follow @lehoopiq on TikTok
          <ArrowUpRight className="size-4" aria-hidden="true" />
          <span className="sr-only">(opens TikTok in a new tab)</span>
        </a>
      </BlurFade>
    </div>
  );
}
