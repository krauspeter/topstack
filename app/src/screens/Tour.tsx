import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type Box, type TourKind, markTourSeen, sheetPlacement, stepsFor } from '../domain/tour';

/** Abstand der Karte vom unteren Rand: über der Tab-Leiste. */
const BOTTOM_GAP = 84;

function measure(at: string | null): Box | null {
  if (!at) return null;
  const el = document.querySelector(`[data-tour="${at}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

/**
 * Tour „Lichtkegel“ (Entwurf A, 03.12.2026): Die App wird dunkel, der erklärte Knopf bleibt
 * hell mit goldenem Rahmen, der Text steht in einer Karte. Die App ist währenddessen gesperrt.
 */
export function Tour({ kind, onClose }: { kind: TourKind; onClose(): void }) {
  const steps = stepsFor(kind);
  const [i, setI] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [place, setPlace] = useState<'top' | 'bottom'>('bottom');
  const sheet = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const step = steps[i];
  const last = i === steps.length - 1;

  const finish = useCallback(() => {
    markTourSeen(kind);
    onClose();
  }, [kind, onClose]);

  // Ziel messen; nach Scrollen, Drehen oder Größenänderung neu
  useLayoutEffect(() => {
    const update = () => {
      const el = step.at ? document.querySelector(`[data-tour="${step.at}"]`) : null;
      if (el && 'scrollIntoView' in el) {
        const r = el.getBoundingClientRect();
        if (r.top < 0 || r.bottom > window.innerHeight - BOTTOM_GAP) el.scrollIntoView({ block: 'center' });
      }
      const b = measure(step.at);
      setBox(b);
      setPlace(sheetPlacement(b, window.innerHeight, sheet.current?.offsetHeight ?? 180, BOTTOM_GAP));
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [step.at]);

  useEffect(() => next.current?.focus(), [i]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish();
      else if (e.key === 'ArrowRight') setI((n) => Math.min(steps.length - 1, n + 1));
      else if (e.key === 'ArrowLeft') setI((n) => Math.max(0, n - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finish, steps.length]);

  const pad = 6;
  return (
    <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text">
      {/* Fängt alle Klicks ab, damit niemand mitten in der Tour die Seite wechselt */}
      <div className="tour-block" aria-hidden="true" />
      <div
        className={box ? 'tour-spot' : 'tour-spot none'}
        aria-hidden="true"
        style={box ? { left: box.x - pad, top: box.y - pad, width: box.w + pad * 2, height: box.h + pad * 2 } : undefined}
      />
      <div ref={sheet} className={`tour-sheet ${place}`}>
        <span className="muted small">
          {i + 1} von {steps.length}
        </span>
        <h2 id="tour-title">{step.title}</h2>
        <p id="tour-text">{step.text}</p>
        <div className="tour-actions">
          {i === 0 ? (
            <button className="btn ghost" onClick={finish}>
              Überspringen
            </button>
          ) : (
            <button className="btn ghost" onClick={() => setI(i - 1)}>
              Zurück
            </button>
          )}
          <button ref={next} className="btn primary" onClick={() => (last ? finish() : setI(i + 1))}>
            {last ? 'Los geht’s' : 'Weiter'}
          </button>
        </div>
        {i > 0 && !last && (
          <button className="btn ghost tour-skip small" onClick={finish}>
            Tour beenden
          </button>
        )}
      </div>
    </div>
  );
}

/** Einmal beim Update: „Neu: Ausgaben teilen und eine Tour“ statt „Was ist neu“. */
export function TourOffer({ onStart, onLater }: { onStart(): void; onLater(): void }) {
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="tour-offer-title">
      <div className="sheet tour-offer">
        <h2 id="tour-offer-title">Neu: Ausgaben teilen und eine Tour</h2>
        <p className="muted">Am Spieleabend tragt ihr Booster, Pizza und Getränke ein, TopStack rechnet aus, wer wem was zahlt. Und weil vieles neu ist: eine kurze Tour durch die App.</p>
        <button className="btn primary big" onClick={onStart}>
          Tour starten
        </button>
        <button className="btn ghost" onClick={onLater}>
          Später
        </button>
        <p className="muted small">Die Tour findest du jederzeit im Profil.</p>
      </div>
    </div>
  );
}
