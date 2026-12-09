import { useEffect, useRef } from 'react';
import type { TournamentSettings } from '../../api/types';
import { BUILD_MINUTES_DEFAULT, buildRemaining, countdownText } from '../../domain/format';
import { buzz, useNow } from '../../hooks';

/** Ring um den Countdown: Umfang bei Radius 45 im 100er-Feld. */
const RING = 2 * Math.PI * 45;
/** Vibration bei Ablauf: lang, kurz, lang (S2). */
const DONE_BUZZ = [400, 150, 400];

/**
 * Großer Countdown des Deckbaus beim Sealed (Phase 7, AP-3, Entwurf A): alle rechnen aus der
 * Startzeit des Servers, bei 0 vibriert das Handy einmal. Der Push kommt zusätzlich vom Server.
 */
export function BuildCountdown({ settings, big = false }: { settings: TournamentSettings | null | undefined; big?: boolean }) {
  const now = useNow(1000);
  const left = buildRemaining(settings, now);
  const minutes = settings?.build_minutes ?? BUILD_MINUTES_DEFAULT;
  // Nur vibrieren, wenn die Zeit hier auf dem Bildschirm abläuft, nicht beim Öffnen danach
  const was = useRef<number | null>(left);
  useEffect(() => {
    if (was.current !== null && was.current > 0 && left === 0) buzz(DONE_BUZZ);
    was.current = left;
  }, [left]);

  if (left === null) return null;
  const share = Math.min(1, left / (minutes * 60_000));
  const over = left === 0;
  const text = countdownText(left);
  return (
    <section
      className={big ? 'build-clock big' : 'build-clock'}
      role="timer"
      aria-label={over ? 'Deckbau-Zeit ist um' : `Deckbau: noch ${text}`}
      data-testid="build-clock"
    >
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="track" cx="50" cy="50" r="45" />
        <circle className="left" cx="50" cy="50" r="45" strokeDasharray={`${share * RING} ${RING}`} transform="rotate(-90 50 50)" />
      </svg>
      <div className="build-clock-text">
        <strong>{text}</strong>
        <span>{over ? 'Zeit ist um' : `von ${minutes} min`}</span>
      </div>
    </section>
  );
}
