import { describe, expect, it } from 'vitest';
import { ratesByColor } from './colorRates';

describe('ratesByColor', () => {
  it('verteilt Kombinationen auf ihre Einzelfarben, beste Quote zuerst', () => {
    const rates = ratesByColor([
      { key: 'UR', wins: 3, draws: 0, losses: 1 },
      { key: 'R', wins: 0, draws: 1, losses: 1 },
      { key: 'C', wins: 5, draws: 0, losses: 0 },
    ]);
    expect(rates).toEqual([
      { color: 'U', matches: 4, wins: 3, rate: 75 },
      { color: 'R', matches: 6, wins: 3, rate: 50 },
    ]);
  });

  it('ohne Bilanzen leer', () => {
    expect(ratesByColor([])).toEqual([]);
  });
});
