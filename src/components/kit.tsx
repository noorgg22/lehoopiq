import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

export function BlurFade({ children, delay = 0, className = '' }: {
  children: ReactNode; delay?: number; className?: string;
}) {
  return (
    <div className={`blur-fade ${className}`} style={{ animationDelay: `${0.04 + delay}s` }}>
      {children}
    </div>
  );
}

/** Title block for every page except Today. */
export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <BlurFade>
      <header className="flex flex-col gap-3">
        <Link to="/" className="flex w-fit items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
          <img src="/logo.png" alt="" className="size-6 rounded-full border object-cover" />
          LeHoopIQ
        </Link>
        <h1 className="text-4xl font-bold sm:text-5xl">{title}</h1>
        {subtitle && <p className="text-pretty text-muted-foreground md:text-lg">{subtitle}</p>}
      </header>
    </BlurFade>
  );
}

export function BackButton() {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={() => navigate(-1)}
      className="inline-flex w-fit items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-medium transition-colors hover:bg-muted"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Back
    </button>
  );
}

/** Section heading with a green label between two fading lines. */
export function PillHeading({ pill, title, subtitle }: { pill: string; title: string; subtitle?: string }) {
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <div className="flex w-full items-center">
        <div className="h-px flex-1 bg-gradient-to-r from-transparent to-border" />
        <span className="rounded-xl border bg-brand px-4 py-1 text-sm font-medium text-white">{pill}</span>
        <div className="h-px flex-1 bg-gradient-to-l from-transparent to-border" />
      </div>
      <h2 className="text-3xl font-bold sm:text-4xl">{title}</h2>
      {subtitle && <p className="text-balance text-muted-foreground md:text-lg">{subtitle}</p>}
    </div>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-xl border bg-card ${className}`}>{children}</div>;
}

export function Tabs<T extends string>({ label, tabs, value, onChange }: {
  label: string;
  tabs: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  // Keep the chosen tab visible when the row scrolls sideways on phones.
  useEffect(() => {
    const el = row.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    const box = row.current;
    if (el && box && box.scrollWidth > box.clientWidth) box.scrollTo({ left: el.offsetLeft - 16, behavior: 'smooth' });
  }, [value]);
  return (
    // One swipeable row on phones (with a fade hinting at more), wrapping on wider screens.
    <div
      ref={row}
      role="group"
      aria-label={label}
      className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] sm:flex-wrap sm:overflow-visible sm:pb-0 [&::-webkit-scrollbar]:hidden max-sm:[mask-image:linear-gradient(90deg,#000_85%,transparent)]"
    >
      {tabs.map(tab => (
        <button
          key={tab.value}
          type="button"
          aria-pressed={tab.value === value}
          onClick={() => onChange(tab.value)}
          className={`shrink-0 whitespace-nowrap rounded-full border px-4 py-1.5 text-sm font-medium transition-colors ${
            tab.value === value
              ? 'border-brand bg-brand text-white hover:bg-brand-hover'
              : 'hover:bg-muted'
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

/** Image that tries each source in turn, then shows a plain placeholder. */
export function Photo({ sources, alt, className = '' }: {
  sources: (string | null | undefined)[]; alt: string; className?: string;
}) {
  const usable = sources.filter((s): s is string => Boolean(s));
  const key = usable.join('|');
  const [failed, setFailed] = useState({ key, count: 0 });
  const index = failed.key === key ? failed.count : 0;
  const src = usable[index];

  if (!src) {
    return (
      <div role="img" aria-label={alt} className={`flex shrink-0 items-end justify-center overflow-hidden border bg-muted ${className}`}>
        <svg viewBox="0 0 72 72" aria-hidden="true" className="h-full w-full text-muted-foreground opacity-40" fill="currentColor">
          <circle cx="36" cy="28" r="13" />
          <ellipse cx="36" cy="64" rx="23" ry="18" />
        </svg>
      </div>
    );
  }

  return (
    <img
      key={src}
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed({ key, count: index + 1 })}
      className={`shrink-0 border bg-muted object-cover object-top ${className}`}
    />
  );
}

export function Loading({ label = 'Loading...' }: { label?: string }) {
  return (
    <div role="status" className="flex flex-col items-center gap-3 py-12 text-sm text-muted-foreground">
      <span aria-hidden="true" className="size-6 animate-spin rounded-full border-2 border-t-brand-text" />
      {label}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl border px-6 py-10 text-center text-sm text-muted-foreground">{children}</p>
  );
}

/** Thin bar used for comparing values. */
export function Bar({ percent, color = 'var(--brand-text)', strong = true, reverse = false }: {
  percent: number; color?: string; strong?: boolean; reverse?: boolean;
}) {
  return (
    <div className={`flex h-1.5 w-full overflow-hidden rounded-full bg-muted ${reverse ? 'justify-end' : ''}`}>
      <div
        className="h-full rounded-full transition-[width] duration-500"
        style={{
          width: `${Math.min(100, Math.max(0, percent || 0))}%`,
          background: strong ? color : 'var(--muted-foreground)',
          opacity: strong ? 1 : 0.4,
        }}
      />
    </div>
  );
}
