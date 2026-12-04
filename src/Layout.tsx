import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { Loading } from './components/kit';
import Dock from './components/Dock';
import FlickeringGrid from './components/FlickeringGrid';

export default function Layout() {
  return (
    <div className="relative min-h-dvh bg-background text-foreground">
      <div className="absolute inset-x-0 top-0 h-[100px] overflow-hidden">
        <FlickeringGrid />
      </div>
      <main className="relative z-10 mx-auto max-w-3xl px-5 pb-32 pt-12 sm:px-6 sm:pt-24">
        <Suspense fallback={<Loading label="Loading…" />}>
          <Outlet />
        </Suspense>
      </main>
      <Dock />
    </div>
  );
}
