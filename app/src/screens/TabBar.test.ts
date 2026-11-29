import { describe, expect, it } from 'vitest';
import { tabFor } from './TabBar';

describe('Tab-Leiste (Phase 6, AP-1)', () => {
  it('ordnet Adressen den Reitern zu', () => {
    expect(tabFor('/')).toBe('start');
    expect(tabFor('/termine')).toBe('termine');
    expect(tabFor('/turnier')).toBe('turnier');
    expect(tabFor('/turnier/abc')).toBe('turnier');
    expect(tabFor('/rangliste')).toBe('rangliste');
    expect(tabFor('/profil')).toBe('profil');
    expect(tabFor('/gruppe/g1')).toBe('profil');
  });

  it('lässt Tisch-Modus, Zuschauer-Link und Anmeldung ohne Leiste', () => {
    expect(tabFor('/turnier/abc/tisch')).toBeNull();
    expect(tabFor('/zuschauen/x')).toBeNull();
    expect(tabFor('/anmelden')).toBeNull();
    expect(tabFor('/gast/x')).toBeNull();
  });
});
