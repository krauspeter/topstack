import { describe, expect, it } from 'vitest';
import { awardReason, coinColor, groupAwards, minutes, names } from './awards';

const award = (kind: string, name: string, details: Record<string, unknown> = {}) => ({ kind, player_id: name, display_name: name, details });

describe('Awards (AP-9)', () => {
  it('begründet jeden Award kurz', () => {
    expect(awardReason(award('phoenix', 'Dana', { low: 3 }))).toBe('von 3 Leben zurück');
    expect(awardReason(award('unbeaten', 'Dana', { matches: 3 }))).toBe('3 Matches ohne Niederlage');
    expect(awardReason(award('blitz', 'Anna', { seconds: 372, against: 'Chris' }))).toBe('6:12 min gegen Chris');
    expect(awardReason(award('marathon', 'Ben', { seconds: 2460, with: 'Eli' }))).toBe('41 min');
    expect(awardReason(award('hammer', 'Eli', { amount: 14, victim: 'Ben' }))).toBe('14 auf einen Schlag gegen Ben');
    expect(awardReason(award('unlucky', 'Chris', { rolls: 4 }))).toBe('0 von 4 Würfen');
    expect(awardReason(award('rainbow', 'Anna', { colors: 'WUBR' }))).toBe('W U B R');
    expect(minutes(65)).toBe('1:05 min');
  });

  it('fasst Gewinner desselben Awards zusammen', () => {
    const grouped = groupAwards([award('phoenix', 'Dana'), award('marathon', 'Ben'), award('marathon', 'Eli')]);
    expect(grouped.map((g) => [g.kind, g.winners.length])).toEqual([
      ['phoenix', 1],
      ['marathon', 2],
    ]);
    expect(names(['Ben', 'Eli'])).toBe('Ben und Eli');
    expect(names(['Anna', 'Ben', 'Eli'])).toBe('Anna, Ben und Eli');
  });

  it('nimmt die erste Manafarbe des Decks, sonst Gold', () => {
    expect(coinColor('RG')).toBe('r');
    expect(coinColor('')).toBe('gold');
    expect(coinColor(null)).toBe('gold');
  });
});
