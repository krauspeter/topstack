import {
  BOOSTER_STEPS,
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
}: {
  value: FormatChoice;
  onChange(choice: FormatChoice): void;
  choices?: readonly FormatChoice[];
  disabled?: boolean;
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
