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

/** Zeit für den Deckbau beim Sealed in Minuten (Festlegung 22.11.2026, Stufen vom 09.12.2026). */
export const BUILD_MINUTES_DEFAULT = 45;
export const BUILD_STEPS = [30, 45, 60] as const;

/** Felder für den Server beim Anlegen eines Turniers; Booster und Deckbau-Zeit nur beim Sealed. */
export function formatBody(
  choice: FormatChoice,
  boosters: number = BOOSTERS_DEFAULT,
  buildMinutes: number = BUILD_MINUTES_DEFAULT,
): {
  format: TournamentFormat;
  variant?: TournamentVariant;
  boosters?: number;
  build_minutes?: number;
} {
  if (choice === "sealed") return { format: "sealed", boosters, build_minutes: buildMinutes };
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

/** Kurzer Satz unter der Auswahl der Turnierart. */
export const CHOICE_HINT: Record<FormatChoice, string> = {
  draft: "Booster werden am Tisch weitergegeben.",
  cube: "Draft aus eurem eigenen Cube.",
  sealed: "Jeder öffnet eigene Booster und baut daraus ein Deck.",
};

type Kind = {
  set_code: string;
  format?: TournamentFormat | null;
  variant?: TournamentVariant | null;
};

/** Titel eines Turniers: „DSK“ beim Draft, „DSK-Sealed“, „Cube: Peters Cube“ (Phase 7, AP-3). */
export function tournamentTitle(t: Kind): string {
  const choice = choiceOf(t.format, t.variant);
  if (choice === "sealed") return `${t.set_code}-Sealed`;
  if (choice === "cube") return `Cube: ${t.set_code}`;
  return t.set_code;
}

/** Turnier mit Art in einem Satz: „DSK-Draft“, „DSK-Sealed“, „Cube-Draft Peters Cube“. */
export function tournamentKind(t: Kind): string {
  const choice = choiceOf(t.format, t.variant);
  if (choice === "sealed") return `${t.set_code}-Sealed`;
  if (choice === "cube") return `Cube-Draft ${t.set_code}`;
  return `${t.set_code}-Draft`;
}

/** Sealed: Booster und Deckbau-Zeit, z. B. „6 Booster pro Spieler · 45 min Deckbau“. */
export function sealedLine(
  settings:
    | { boosters: number | null; build_minutes: number | null }
    | null
    | undefined,
): string {
  const boosters = settings?.boosters ?? BOOSTERS_DEFAULT;
  const minutes = settings?.build_minutes ?? BUILD_MINUTES_DEFAULT;
  return `${boosters} Booster pro Spieler · ${minutes} min Deckbau`;
}

/**
 * Restzeit des Deckbaus in Millisekunden, nie negativ; `null`, solange er nicht läuft.
 * Alle Handys rechnen aus derselben Startzeit des Servers, deshalb sehen alle denselben Countdown.
 */
export function buildRemaining(
  settings:
    | { build_minutes: number | null; build_started_at: string | null }
    | null
    | undefined,
  now: number,
): number | null {
  if (!settings?.build_started_at) return null;
  const start = Date.parse(settings.build_started_at);
  if (Number.isNaN(start)) return null;
  const total = (settings.build_minutes ?? BUILD_MINUTES_DEFAULT) * 60_000;
  return Math.max(0, start + total - now);
}

/** Countdown als „38:12“, über eine Stunde „1:05:00“; angefangene Sekunden zählen voll. */
export function countdownText(ms: number): string {
  const total = Math.ceil(Math.max(0, ms) / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const ss = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}
