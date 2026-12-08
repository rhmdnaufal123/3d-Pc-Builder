// Minimal monochrome line icons (24×24 grid, 1.75px stroke, currentColor).

const P: Record<string, string> = {
  menu: 'M4 7h16M4 12h16M4 17h16',
  back: 'M15 5l-7 7 7 7',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  circle: 'M12 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14',
  power: 'M12 3.5v8M7.05 6.5a7.5 7.5 0 1 0 9.9 0',
  panel: 'M6 3.5h12v17H6zM9.5 7v10',
  undo: 'M9 14L4.5 9.5 9 5M4.5 9.5H14a5.5 5.5 0 0 1 0 11h-3',
  redo: 'M15 14l4.5-4.5L15 5M19.5 9.5H10a5.5 5.5 0 0 0 0 11h3',
  camera: 'M3.5 8.5h3l1.5-2.5h8l1.5 2.5h3v11h-17zM12 10.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7',
  video: 'M3.5 7h11v10h-11zM14.5 10.5l6-3.5v10l-6-3.5',
  wind: 'M3 9h11a3 3 0 1 0-3-3M3 15h15a3 3 0 1 1-3 3M3 12h8',
  bolt: 'M13 3L5 13.5h6L10 21l8-10.5h-6z',
  folder: 'M3.5 6.5h6l2 2.5h9v10h-17z',
  box: 'M3.5 7.5L12 3.5l8.5 4v9L12 20.5l-8.5-4zM3.5 7.5L12 11.5l8.5-4M12 11.5v9',
  flag: 'M5.5 21V4M5.5 4.5h12l-2.5 4 2.5 4h-12',
  cog: 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1',
  cart: 'M3 4h2.5l2.2 10.5h10.3L20.5 7H6.4M9 19.5a1 1 0 1 0 0 .01M17 19.5a1 1 0 1 0 0 .01',
  chart: 'M4 20h16M6.5 20v-6M11 20V9M15.5 20v-9M20 20V5',
  image: 'M3.5 5h17v14h-17zM3.5 15.5l5-4.5 4 3.5 3-2.5 5 4M15.5 8.5a1 1 0 1 0 0 .01',
  briefcase: 'M3.5 7.5h17v12h-17zM9 7.5V5h6v2.5M3.5 12.5h17',
  parts: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  info: 'M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17M12 11v5.5M12 7.8v.4',
  list: 'M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5l1 1 1.5-2M4.5 12l1 1 1.5-2M4.5 17.5l1 1 1.5-2',
  plug: 'M9 3.5v5M15 3.5v5M6.5 8.5h11v3a5.5 5.5 0 0 1-11 0zM12 17v4',
  light: 'M12 3.5a6 6 0 0 0-3.5 10.9V17h7v-2.6A6 6 0 0 0 12 3.5M9.5 20.5h5',
  thermo: 'M10 4.5a2 2 0 0 1 4 0v9.3a4 4 0 1 1-4 0zM12 10v6',
  grip: 'M9 6v.01M15 6v.01M9 12v.01M15 12v.01M9 18v.01M15 18v.01',
  lock: 'M6 11h12v9.5H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  play: 'M7.5 5v14l11-7z',
  moon: 'M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10',
  wrench: 'M14.5 4a5 5 0 0 0-4.6 6.8L3.5 17.2v3.3h3.3l6.4-6.4A5 5 0 0 0 20 9.5l-3 3-3.5-3.5 3-3a5 5 0 0 0-2-2',
  wallet: 'M3.5 6.5h15v3M3.5 6.5v12h17v-9h-17M16 14v.01',
  tag: 'M3.5 12.5V4h8.5l8.5 8.5-8 8zM8 8v.01',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z',
  trophy: 'M7.5 4h9v5a4.5 4.5 0 0 1-9 0zM7.5 6H4.5a3 3 0 0 0 3 4M16.5 6h3a3 3 0 0 1-3 4M12 13.5V17M8.5 20.5h7M9.5 17h5v3.5h-5z',
  arrowUp: 'M12 19V5M6 11l6-6 6 6',
  arrowDown: 'M12 5v14M6 13l6 6 6-6',
  arrowRight: 'M5 12h14M13 6l6 6-6 6',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  share: 'M12 15V3.5M7.5 8L12 3.5 16.5 8M5 12.5v8h14v-8',
  download: 'M12 3.5V15M7.5 10.5L12 15l4.5-4.5M5 20.5h14',
  eye: 'M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5',
};

export type IconName = keyof typeof P;

export function Icon({ name, size = 18, className, title }: { name: IconName; size?: number; className?: string; title?: string }) {
  return (
    <svg
      className={`ico ${className ?? ''}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
    >
      {title && <title>{title}</title>}
      <path d={P[name]} />
    </svg>
  );
}

/** Achievement id → icon. */
export const ACH_ICON: Record<string, IconName> = {
  'first-install': 'wrench',
  'first-post': 'bolt',
  'first-boot': 'power',
  'paste-pro': 'circle',
  'cable-master': 'plug',
  'cool-runner': 'thermo',
  meltdown: 'thermo',
  brownout: 'plug',
  flash: 'download',
  benchmarker: 'chart',
  'fps-4k60': 'video',
  whisper: 'wind',
  photographer: 'camera',
  'rgb-artist': 'light',
  'first-order': 'box',
  'five-star': 'star',
  'ten-orders': 'briefcase',
  'reputation-80': 'trophy',
  'big-build': 'tag',
  'challenge-3star': 'trophy',
  importer: 'folder',
};

/** App logo: a minimal PC-case outline with one fan, in the accent colour. */
export function Logo({ size = 48, spin = false }: { size?: number; spin?: boolean }) {
  return (
    <svg className={`logo ${spin ? 'spin' : ''}`} width={size} height={size} viewBox="0 0 48 48" fill="none" stroke="var(--accent)" strokeWidth={2.2} strokeLinecap="round" aria-hidden>
      <rect x="14" y="8" width="20" height="32" rx="3" />
      <line x1="19" y1="14" x2="29" y2="14" />
      <circle cx="24" cy="28" r="6" className="logo-fan" />
    </svg>
  );
}
