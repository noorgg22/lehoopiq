import { ImageResponse } from '@vercel/og';

/**
 * Link preview image (1200x630) for iMessage, WhatsApp, X and others.
 *   /api/og?title=...&subtitle=...&kicker=...&image=<espncdn url>&accent=%23007AC1
 * `image` must be an ESPN CDN image (team logo or headshot); `accent` a hex color.
 */
const el = (type, style, children) => ({ type, props: { style, children } });

export default async function handler(req, res) {
  const { searchParams } = new URL(req.url, 'https://lehoopiq.vercel.app');
  const clip = (v, n) => (v ?? '').slice(0, n);
  const title = clip(searchParams.get('title'), 80) || 'LeHoopIQ';
  const subtitle = clip(searchParams.get('subtitle'), 140) || 'NBA analytics: our own game lines, lineups, shot charts and every box score';
  const kicker = clip(searchParams.get('kicker'), 60);
  const imageParam = searchParams.get('image') ?? '';
  const image = /^https:\/\/a\.espncdn\.com\//.test(imageParam) ? imageParam : null;
  const accentParam = searchParams.get('accent') ?? '';
  const accent = /^#[0-9a-f]{6}$/i.test(accentParam) ? accentParam : '#0B7A57';
  const round = /headshots/.test(imageParam);

  const response = new ImageResponse(
    el('div', {
      display: 'flex', width: '100%', height: '100%', padding: '64px 72px', color: '#fff',
      fontFamily: 'system-ui, sans-serif',
      background: `radial-gradient(circle at 100% 0%, ${accent} 0%, #0b0c0f 70%)`,
    }, [
      el('div', { display: 'flex', flexDirection: 'column', justifyContent: 'space-between', flex: 1, minWidth: 0 }, [
        el('div', { display: 'flex', alignItems: 'center', gap: 16, fontSize: 30, fontWeight: 700 }, [
          el('div', { width: 18, height: 18, borderRadius: 9, background: '#4CC79C' }, ''),
          'LeHoopIQ',
        ]),
        el('div', { display: 'flex', flexDirection: 'column', gap: 18 }, [
          ...(kicker ? [el('div', { fontSize: 26, letterSpacing: 4, textTransform: 'uppercase', color: 'rgba(255,255,255,0.7)' }, kicker)] : []),
          el('div', { fontSize: title.length > 24 ? 68 : 84, fontWeight: 800, lineHeight: 1.02, letterSpacing: -2 }, title),
          el('div', { fontSize: 32, lineHeight: 1.3, color: 'rgba(255,255,255,0.8)', maxWidth: image ? 640 : 980 }, subtitle),
        ]),
        el('div', { fontSize: 24, color: 'rgba(255,255,255,0.55)' }, 'lehoopiq.vercel.app'),
      ]),
      ...(image ? [el('div', { display: 'flex', alignItems: 'center', justifyContent: 'center', width: 400, marginLeft: 24 }, [
        { type: 'img', props: { src: image, width: round ? 360 : 340, height: round ? 262 : 340, style: round ? { borderRadius: 24, objectFit: 'cover' } : { objectFit: 'contain' } } },
      ])] : []),
    ]),
    { width: 1200, height: 630 },
  );

  const buffer = Buffer.from(await response.arrayBuffer());
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800');
  return res.status(200).send(buffer);
}
