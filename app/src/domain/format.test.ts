import { describe, expect, it } from "vitest";
import {
  BOOSTER_STEPS,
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
    expect(formatBody("sealed")).toEqual({ format: "sealed", boosters: 6 });
    expect(formatBody("sealed", 5)).toEqual({ format: "sealed", boosters: 5 });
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
