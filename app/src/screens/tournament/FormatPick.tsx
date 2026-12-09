import {
  BOOSTER_STEPS,
  BUILD_STEPS,
  CHOICE_HINT,
  CHOICE_LABEL,
  type FormatChoice,
} from "../../domain/format";

/**
 * Auswahl der Turnierart als kleine Segment-Leiste (Phase 7, AP-5, Design „Spielbrett“).
 * `choices` bestimmt, was angeboten wird: am Spieleabend Draft und Sealed, beim Turnier auch Cube.
 */
export function FormatPick({
  value,
  onChange,
  choices = ["draft", "sealed"],
  disabled = false,
  hint = false,
}: {
  value: FormatChoice;
  onChange(choice: FormatChoice): void;
  choices?: readonly FormatChoice[];
  disabled?: boolean;
  /** Kurzen Satz zur gewählten Art zeigen (beim Turnierstart). */
  hint?: boolean;
}) {
  return (
    <div className="field">
      <span>Turnierart</span>
      <div className="segmented" role="group" aria-label="Turnierart">
        {choices.map((c) => (
          <button
            key={c}
            type="button"
            className={value === c ? "on" : undefined}
            aria-pressed={value === c}
            disabled={disabled}
            onClick={() => onChange(c)}
          >
            {CHOICE_LABEL[c]}
          </button>
        ))}
      </div>
      {hint && <small className="muted">{CHOICE_HINT[value]}</small>}
    </div>
  );
}

/** Zeit für den Deckbau beim Sealed: 30, 45 oder 60 Minuten (Entscheidung vom 09.12.2026). */
export function BuildPick({
  value,
  onChange,
}: {
  value: number;
  onChange(n: number): void;
}) {
  return (
    <div className="field">
      <span>Zeit für den Deckbau</span>
      <div className="segmented" role="group" aria-label="Zeit für den Deckbau">
        {BUILD_STEPS.map((n) => (
          <button
            key={n}
            type="button"
            className={value === n ? "on" : undefined}
            aria-pressed={value === n}
            onClick={() => onChange(n)}
          >
            {n} min
          </button>
        ))}
      </div>
    </div>
  );
}

/** Booster pro Spieler beim Sealed, 4 bis 8 (S5). */
export function BoosterPick({
  value,
  onChange,
}: {
  value: number;
  onChange(n: number): void;
}) {
  return (
    <div className="field">
      <span>Booster pro Spieler</span>
      <div className="segmented" role="group" aria-label="Booster pro Spieler">
        {BOOSTER_STEPS.map((n) => (
          <button
            key={n}
            type="button"
            className={value === n ? "on" : undefined}
            aria-pressed={value === n}
            onClick={() => onChange(n)}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}
