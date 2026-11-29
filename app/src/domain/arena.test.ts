import { describe, expect, it } from 'vitest';
import { clockText, duelText, remaining, tickerText } from './arena';

describe('Arena (AP-11)', () => {
  it('rechnet Restzeit und Uhr', () => {
    const start = '2026-12-27T19:00:00Z';
    expect(remaining(start, 50, Date.parse('2026-12-27T19:43:48Z'))).toBe(372_000);
    expect(remaining(null, 50, 0)).toBeNull();
    expect(remaining(start, null, 0)).toBeNull();
    expect(clockText(372_000)).toBe('6:12');
    expect(clockText(3_725_000)).toBe('1:02:05');
    expect(clockText(-190_000)).toBe('+3:10');
  });

  it('beschreibt das Duell', () => {
    expect(duelText({ wins_a: 3, wins_b: 5, draws: 0 }, 'Anna', 'Dana')).toBe('Dana führt 5:3');
    expect(duelText({ wins_a: 2, wins_b: 2, draws: 1 }, 'Anna', 'Dana')).toBe('2:2 im Duell (1 unentschieden)');
    expect(duelText({ wins_a: 0, wins_b: 0, draws: 0 }, 'Anna', 'Dana')).toBe('Erstes Duell');
  });

  it('schreibt den Ticker', () => {
    expect(tickerText({ kind: 'phoenix', names: ['Anna'], details: { life: 4 }, possible: true })).toEqual({
      lead: 'Phönix möglich:',
      who: 'Anna',
      rest: 'steht bei 4',
    });
    expect(tickerText({ kind: 'unbeaten', names: ['A', 'B', 'C', 'D', 'E'], details: {}, possible: false }).who).toBe('A, B, C und 2 weitere');
    expect(tickerText({ kind: 'hammer', names: ['Eli'], details: { amount: 9 }, possible: false }).rest).toBe('9 auf einen Schlag');
  });
});
