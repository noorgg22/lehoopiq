import { useEffect, useRef } from 'react';

const CELL = 4; // 2px square + 2px gap, the same as the portfolio
const MAX_OPACITY = 0.3;
const FLICKER_CHANCE = 0.3;
const FRAME_MS = 80;

/** Flickering dot background, adapted from Magic UI's FlickeringGrid (MIT). */
export default function FlickeringGrid() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !parent || !ctx) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let squares = new Float32Array(0);
    let rows = 0;
    let dpr = 1;
    let visible = false;
    let frame = 0;
    let last = 0;

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = getComputedStyle(document.body).color;
      for (let i = 0; i < squares.length; i++) {
        ctx.globalAlpha = squares[i];
        ctx.fillRect(Math.floor(i / rows) * CELL * dpr, (i % rows) * CELL * dpr, 2 * dpr, 2 * dpr);
      }
    };

    const resize = () => {
      dpr = window.devicePixelRatio || 1;
      const { clientWidth: w, clientHeight: h } = parent;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      rows = Math.max(1, Math.floor(h / CELL));
      squares = Float32Array.from({ length: Math.ceil(w / CELL) * rows }, () => Math.random() * MAX_OPACITY);
      draw();
    };

    const tick = (time: number) => {
      if (!visible) return;
      const elapsed = time - last;
      if (elapsed >= FRAME_MS) {
        const chance = FLICKER_CHANCE * Math.min(elapsed / 1000, 0.2);
        for (let i = 0; i < squares.length; i++) {
          if (Math.random() < chance) squares[i] = Math.random() * MAX_OPACITY;
        }
        last = time;
        draw();
      }
      frame = requestAnimationFrame(tick);
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(parent);

    const themeObserver = new MutationObserver(draw);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    const viewObserver = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      visible = entry.isIntersecting;
      if (visible && !reduced) frame = requestAnimationFrame(tick);
    });
    viewObserver.observe(canvas);

    return () => {
      visible = false;
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      themeObserver.disconnect();
      viewObserver.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
      style={{
        maskImage: 'linear-gradient(to bottom, black, transparent)',
        WebkitMaskImage: 'linear-gradient(to bottom, black, transparent)',
      }}
    />
  );
}
