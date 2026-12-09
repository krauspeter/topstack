import type { TournamentFormat, TournamentVariant } from "../api/types";

/**
 * Turnierart zum Auswählen (Phase 7, ADR-0025): Cube ist für den Server ein Draft mit
 * `variant = 'cube'`, in der App aber eine eigene Wahl.
 */
export type FormatChoice = "draft" | "cube" | "sealed";

/** Booster pro Spieler beim Sealed (S5). */
export const BOOSTERS_MIN = 4;
export const BOOSTERS_MAX = 8;
export const BOOSTERS_DEFAULT = 6;
export const BOOSTER_STEPS = Array.from(
  { length: BOOSTERS_MAX - BOOSTERS_MIN + 1 },
  (_, i) => BOOSTERS_MIN + i,
);

export const CHOICE_LABEL: Record<FormatChoice, string> = {
  draft: "Draft",
  cube: "Cube",
  sealed: "Sealed",
};

/** Wahl aus Turnierart und Variante; ohne Angabe Draft (alte Server, alte Abende). */
export function choiceOf(
  format?: TournamentFormat | null,
  variant?: TournamentVariant | null,
): FormatChoice {
  if (format === "sealed") return "sealed";
  return variant === "cube" ? "cube" : "draft";
}

/** Felder für den Server beim Anlegen eines Turniers; Booster nur beim Sealed. */
export function formatBody(
  choice: FormatChoice,
  boosters: number = BOOSTERS_DEFAULT,
): {
  format: TournamentFormat;
  variant?: TournamentVariant;
  boosters?: number;
} {
  if (choice === "sealed") return { format: "sealed", boosters };
  if (choice === "cube") return { format: "draft", variant: "cube" };
  return { format: "draft" };
}

/** Beschriftung des Namensfelds: Cube-Name statt Set. */
export function nameLabel(choice: FormatChoice): string {
  if (choice === "cube") return "Name des Cubes, z. B. Peters Cube";
  if (choice === "sealed") return "Set, z. B. DSK oder Foundations";
  return "Name des Drafts, z. B. Mirrodin oder DSK";
}

/** Set und Turnierart eines Spieleabends (AP-5): „Sealed-Abend · DSK“, „Set DSK“ oder `null`. */
export function nightKind(night: {
  set_code: string | null;
  format?: TournamentFormat | null;
}): string | null {
  if (night.format === "sealed")
    return night.set_code ? `Sealed-Abend · ${night.set_code}` : "Sealed-Abend";
  return night.set_code ? `Set ${night.set_code}` : null;
}
