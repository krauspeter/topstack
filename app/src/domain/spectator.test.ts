import { describe, expect, it } from 'vitest';
import { castMessage, castOutcome, tokenFromPath, validUntil } from './spectator';

describe('Zuschauer-Link (AP-7)', () => {
  it('nennt heute, morgen oder das Datum', () => {
    const now = new Date(2026, 11, 27, 20, 0);
    expect(validUntil(new Date(2026, 11, 28, 6, 0).toISOString(), now)).toBe('bis morgen 06:00');
    expect(validUntil(new Date(2026, 11, 28, 6, 0).toISOString(), new Date(2026, 11, 28, 1, 30))).toBe('bis heute 06:00');
    expect(validUntil(new Date(2026, 11, 30, 6, 0).toISOString(), now)).toBe('bis 30.12. 06:00');
  });

  it('liest den Token aus der Adresse', () => {
    expect(tokenFromPath('/zuschauen/a%2Db')).toBe('a-b');
  });
});

describe('Auf Fernseher zeigen (AP-7)', () => {
  const err = (name: string) => Object.assign(new Error(name), { name });

  it('ordnet die Fehler von Chrome ein', () => {
    expect(castOutcome(err('NotFoundError'))).toBe('none');
    expect(castOutcome(err('NotAllowedError'))).toBe('aborted');
    expect(castOutcome(err('AbortError'))).toBe('aborted');
    expect(castOutcome(err('NotSupportedError'))).toBe('unsupported');
    expect(castOutcome({ name: 'NotFoundError' })).toBe('none');
    expect(castOutcome('kaputt')).toBe('unsupported');
  });

  it('sagt, was zu tun ist', () => {
    expect(castMessage('none', false)).toContain('Kein Fernseher gefunden');
    expect(castMessage('unsupported', true)).toContain('installierte App');
    expect(castMessage('unsupported', false)).toContain('Dieser Browser');
  });
});
