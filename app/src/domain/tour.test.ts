import { beforeEach, describe, expect, it } from 'vitest';
import { GUEST_STEPS, MEMBER_STEPS, TOUR_VERSION, markTourSeen, sheetPlacement, stepsFor, tourAction, tourSeen } from './tour';

describe('Wann die Tour kommt', () => {
  it('angemeldet: neues Gerät startet, Update bietet an', () => {
    expect(tourAction(true, null, 0)).toBe('start');
    expect(tourAction(true, '1.2.0', 0)).toBe('offer');
    expect(tourAction(true, '', 0)).toBe('offer');
    expect(tourAction(true, null, TOUR_VERSION)).toBeNull();
  });

  it('ohne Konto nur auf einem neuen Gerät', () => {
    expect(tourAction(false, null, 0)).toBe('start');
    expect(tourAction(false, '1.2.0', 0)).toBeNull();
    expect(tourAction(false, null, TOUR_VERSION)).toBeNull();
  });
});

describe('Gesehen merken', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    globalThis.localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    } as Storage;
  });

  it('je Art getrennt', () => {
    expect(tourSeen('member')).toBe(0);
    markTourSeen('member');
    expect(tourSeen('member')).toBe(TOUR_VERSION);
    expect(tourSeen('guest')).toBe(0);
  });

  it('ohne Speicher keine Tour', () => {
    globalThis.localStorage = {
      getItem: () => {
        throw new Error('gesperrt');
      },
    } as unknown as Storage;
    expect(tourAction(true, null, tourSeen('member'))).toBeNull();
  });
});

describe('Schritte', () => {
  it('angemeldet sieben, ohne Konto drei', () => {
    expect(MEMBER_STEPS).toHaveLength(7);
    expect(stepsFor('guest')).toBe(GUEST_STEPS);
    expect(MEMBER_STEPS.map((s) => s.at)).toEqual([null, 'match', 'termine', 'turnier', 'rangliste', 'profil', null]);
  });

  it('Karte weicht dem Ziel aus, Tab-Leiste bleibt sichtbar', () => {
    const vh = 800;
    expect(sheetPlacement(null, vh, 200, 84)).toBe('bottom');
    expect(sheetPlacement({ x: 0, y: 150, w: 300, h: 56 }, vh, 200, 84)).toBe('bottom');
    expect(sheetPlacement({ x: 0, y: 500, w: 300, h: 56 }, vh, 200, 84)).toBe('top');
    expect(sheetPlacement({ x: 0, y: 740, w: 60, h: 50 }, vh, 200, 84)).toBe('bottom');
  });
});
