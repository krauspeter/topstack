import { describe, expect, it } from 'vitest';
import { filterQuery } from './Leaderboard';

describe('filterQuery', () => {
  it('lässt leere Filter weg', () => {
    expect(filterQuery('', '', '')).toBe('');
    expect(filterQuery('s1', '', '')).toBe('?season=s1');
    expect(filterQuery('', '2027-01-01', '2027-03-31')).toBe('?from=2027-01-01&to=2027-03-31');
  });
});

describe('filterQuery mit Turnierart', () => {
  it('hängt die Turnierart an, „Alle“ fehlt in der URL', () => {
    expect(filterQuery('', '', '', '')).toBe('');
    expect(filterQuery('', '', '', 'sealed')).toBe('?format=sealed');
    expect(filterQuery('s1', '2027-01-01', '', 'draft')).toBe('?season=s1&from=2027-01-01&format=draft');
  });
});
