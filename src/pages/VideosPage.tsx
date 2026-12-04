import { ArrowUpRight } from 'lucide-react';
import { BlurFade, PageHeader } from '../components/kit';
import { TikTokFeed } from '../components/TikTokFeed';

export const TIKTOK_URL = 'https://www.tiktok.com/@lehoopiq';

export default function VideosPage() {
  return (
    <div className="flex flex-col gap-10">
      <PageHeader title="Videos" subtitle="New NBA videos every day from LeHoopIQ on TikTok. The newest ones show up here on their own." />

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
