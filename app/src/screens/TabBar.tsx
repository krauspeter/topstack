import type { ReactNode } from 'react';

export type Tab = 'start' | 'termine' | 'turnier' | 'rangliste' | 'profil';

const ICON = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

const TABS: { id: Tab; path: string; label: string; icon: ReactNode }[] = [
  {
    id: 'start',
    path: '/',
    label: 'Start',
    icon: (
      <>
        <path d="M3 10.5 12 3l9 7.5" />
        <path d="M5 9.5V21h14V9.5" />
        <path d="M10 21v-6h4v6" />
      </>
    ),
  },
  {
    id: 'termine',
    path: '/termine',
    label: 'Termine',
    icon: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M3 10h18M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2" />
      </>
    ),
  },
  {
    id: 'turnier',
    path: '/turnier',
    label: 'Turnier',
    icon: <path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M10 14h4v4h-4zM7 21h10" />,
  },
  { id: 'rangliste', path: '/rangliste', label: 'Rangliste', icon: <path d="M5 20V10M12 20V4M19 20v-7" /> },
  {
    id: 'profil',
    path: '/profil',
    label: 'Profil',
    icon: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 8 0 0 1 16 0" />
      </>
    ),
  },
];

/** Welcher Reiter zu einer Adresse gehört; `null` = Seite ohne Leiste. */
export function tabFor(pathname: string): Tab | null {
  if (pathname === '/') return 'start';
  if (pathname === '/termine' || pathname.startsWith('/termine/')) return 'termine';
  if (pathname.endsWith('/tisch')) return null;
  if (pathname === '/turnier' || pathname.startsWith('/turnier/')) return 'turnier';
  if (pathname === '/rangliste') return 'rangliste';
  if (pathname === '/profil' || pathname.startsWith('/gruppe/') || pathname === '/feedback') return 'profil';
  return null;
}

/**
 * Untere Tab-Leiste (Phase 6, AP-1, ADR-0020, Entwurf A): fünf gleiche Reiter mit Symbol und
 * Text. Der aktive ist hell mit Strich; Gold bleibt beim nächsten Schritt der Seite.
 */
export function TabBar({ active, dots = [], onGo }: { active: Tab; dots?: Tab[]; onGo(path: string): void }) {
  return (
    <nav className="tabbar" aria-label="Hauptnavigation">
      {TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          className={t.id === active ? 'tab on' : 'tab'}
          aria-current={t.id === active ? 'page' : undefined}
          onClick={() => onGo(t.path)}
          data-tour={t.id}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" {...ICON}>
            {t.icon}
          </svg>
          {t.label}
          {dots.includes(t.id) && <i className="tab-dot" aria-label="neu" />}
        </button>
      ))}
    </nav>
  );
}
