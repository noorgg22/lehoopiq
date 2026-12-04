import { useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { Clapperboard, House, ListOrdered, Moon, Shield, Siren, Sun, Trophy } from 'lucide-react';

const NAV_ITEMS = [
  { to: '/', label: 'Today', icon: House },
  { to: '/standings', label: 'Standings', icon: ListOrdered },
  { to: '/league', label: 'League: ratings, lineups, impact', icon: Trophy },
  { to: '/teams', label: 'Teams & analysis', icon: Shield },
  { to: '/shameless-meter', label: 'Shameless Meter', icon: Siren },
  { to: '/videos', label: 'Videos', icon: Clapperboard },
];

const BASE_SIZE = 40;
const MAX_SIZE = 60;
const REACH = 100;

const ICON_CLASS =
  'dock-icon flex items-center justify-center rounded-full border bg-background hover:bg-muted hover:text-foreground';

function Tooltip({ children }: { children: ReactNode }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute bottom-full left-1/2 mb-3 -translate-x-1/2 whitespace-nowrap rounded-xl bg-primary px-4 py-2 text-sm text-primary-foreground opacity-0 shadow-lg transition-opacity group-has-[:focus-visible]:opacity-100 group-hover:opacity-100 [@media(hover:none)]:hidden"
    >
      {children}
    </span>
  );
}

function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));

  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next ? '#121212' : '#ffffff');
    try {
      localStorage.setItem('theme', next ? 'dark' : 'light');
    } catch {
      // Storage can be blocked. The theme still changes for this visit.
    }
  };

  return (
    <button
      type="button"
      data-dock-icon
      onClick={toggle}
      aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      className={`${ICON_CLASS} text-muted-foreground`}
    >
      {dark ? <Moon aria-hidden="true" /> : <Sun aria-hidden="true" />}
    </button>
  );
}

export default function Dock() {
  const ref = useRef<HTMLDivElement>(null);

  const icons = () => ref.current?.querySelectorAll<HTMLElement>('[data-dock-icon]') ?? [];

  const magnify = (e: MouseEvent) => {
    if (!window.matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) return;
    icons().forEach(icon => {
      const box = icon.getBoundingClientRect();
      const distance = Math.abs(e.clientX - (box.left + box.width / 2));
      const size = BASE_SIZE + (MAX_SIZE - BASE_SIZE) * Math.max(0, 1 - distance / REACH);
      icon.style.setProperty('--dock-size', `${size}px`);
    });
  };

  const reset = () => icons().forEach(icon => icon.style.removeProperty('--dock-size'));

  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-30 flex justify-center px-1.5"
      style={{ bottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}
    >
      <div
        ref={ref}
        onMouseMove={magnify}
        onMouseLeave={reset}
        className="pointer-events-auto flex h-14 items-end gap-1 rounded-full border bg-card p-2 shadow-lg min-[360px]:gap-1.5 min-[390px]:gap-2"
      >
        <nav aria-label="Main" className="flex items-end gap-1 min-[360px]:gap-1.5 min-[390px]:gap-2">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <div key={to} className="group relative">
              <NavLink
                to={to}
                end={to === '/'}
                aria-label={label}
                data-dock-icon
                className={({ isActive }) =>
                  `${ICON_CLASS} ${isActive ? 'border-brand-text text-brand-text' : 'text-muted-foreground'}`
                }
              >
                <Icon aria-hidden="true" />
              </NavLink>
              <Tooltip>{label}</Tooltip>
            </div>
          ))}
        </nav>
        <span aria-hidden="true" className="my-auto h-2/3 w-px bg-border" />
        <div className="group relative">
          <ThemeToggle />
          <Tooltip>Theme</Tooltip>
        </div>
      </div>
    </div>
  );
}
