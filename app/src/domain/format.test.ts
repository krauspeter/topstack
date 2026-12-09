import { describe, expect, it } from "vitest";
import {
  BOOSTER_STEPS,
  BUILD_STEPS,
  buildRemaining,
  countdownText,
  sealedLine,
  tournamentKind,
  tournamentTitle,
  choiceOf,
  formatBody,
  nameLabel,
  nightKind,
} from "./format";

describe("Turnierart (Phase 7, AP-5)", () => {
  it("liest Turnierart und Variante, ohne Angabe Draft", () => {
    expect(choiceOf(undefined, undefined)).toBe("draft");
    expect(choiceOf(null)).toBe("draft");
    expect(choiceOf("draft", "cube")).toBe("cube");
    expect(choiceOf("sealed")).toBe("sealed");
  });

  it("baut die Felder für den Server", () => {
    expect(formatBody("draft")).toEqual({ format: "draft" });
    expect(formatBody("cube")).toEqual({ format: "draft", variant: "cube" });
    expect(formatBody("sealed")).toEqual({ format: "sealed", boosters: 6, build_minutes: 45 });
    expect(formatBody("sealed", 5, 30)).toEqual({ format: "sealed", boosters: 5, build_minutes: 30 });
    expect(BOOSTER_STEPS).toEqual([4, 5, 6, 7, 8]);
  });

  it("nennt den Cube-Namen statt des Sets", () => {
    expect(nameLabel("cube")).toMatch(/Cubes/);
    expect(nameLabel("draft")).toMatch(/Drafts/);
  });

  it("zeigt einen Sealed-Abend statt nur des Sets", () => {
    expect(nightKind({ set_code: "DSK", format: "sealed" })).toBe(
      "Sealed-Abend · DSK",
    );
    expect(nightKind({ set_code: null, format: "sealed" })).toBe(
      "Sealed-Abend",
    );
    expect(nightKind({ set_code: "DSK", format: null })).toBe("Set DSK");
    expect(nightKind({ set_code: "DSK" })).toBe("Set DSK");
    expect(nightKind({ set_code: null })).toBeNull();
  });
});

describe("Sealed und Cube in der App (Phase 7, AP-3)", () => {
  it("nennt das Turnier nach seiner Art", () => {
    expect(tournamentTitle({ set_code: "DSK" })).toBe("DSK");
    expect(tournamentTitle({ set_code: "DSK", format: "sealed" })).toBe("DSK-Sealed");
    expect(tournamentTitle({ set_code: "Peters Cube", format: "draft", variant: "cube" })).toBe("Cube: Peters Cube");
    expect(tournamentKind({ set_code: "DSK" })).toBe("DSK-Draft");
    expect(tournamentKind({ set_code: "DSK", format: "sealed" })).toBe("DSK-Sealed");
    expect(tournamentKind({ set_code: "Peters Cube", variant: "cube" })).toBe("Cube-Draft Peters Cube");
  });

  it("zeigt Booster und Deckbau-Zeit, ohne Angabe die Standards", () => {
    expect(sealedLine({ boosters: 5, build_minutes: 30 })).toBe("5 Booster pro Spieler · 30 min Deckbau");
    expect(sealedLine(undefined)).toBe("6 Booster pro Spieler · 45 min Deckbau");
    expect(BUILD_STEPS).toEqual([30, 45, 60]);
  });

  it("rechnet die Restzeit aus der Startzeit des Servers", () => {
    const start = Date.parse("2026-12-27T19:00:00Z");
    const s = { build_minutes: 45, build_started_at: "2026-12-27T19:00:00Z" };
    expect(buildRemaining({ build_minutes: 45, build_started_at: null }, start)).toBeNull();
    expect(buildRemaining(undefined, start)).toBeNull();
    expect(buildRemaining(s, start)).toBe(45 * 60_000);
    expect(buildRemaining(s, start + 6 * 60_000 + 48_000)).toBe(38 * 60_000 + 12_000);
    expect(buildRemaining(s, start + 50 * 60_000)).toBe(0);
    // ohne Minuten gilt der Standard von 45
    expect(buildRemaining({ build_minutes: null, build_started_at: s.build_started_at }, start)).toBe(45 * 60_000);
  });

  it("schreibt den Countdown als Minuten und Sekunden", () => {
    expect(countdownText(38 * 60_000 + 12_000)).toBe("38:12");
    expect(countdownText(45 * 60_000)).toBe("45:00");
    expect(countdownText(500)).toBe("0:01");
    expect(countdownText(0)).toBe("0:00");
    expect(countdownText(-5)).toBe("0:00");
    expect(countdownText(65 * 60_000)).toBe("1:05:00");
  });
});
