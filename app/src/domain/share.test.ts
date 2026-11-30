import { describe, expect, it } from 'vitest';
import type { GameNight, Poll } from '../api/types';
import { nightText, pollText, reminderText, whatsappUrl } from './share';

const at = (m: number, d: number, h: number) => new Date(2027, m - 1, d, h).toISOString();

const poll = (extra: Partial<Poll> = {}): Poll =>
  ({
    id: 'p1',
    title: 'Draftabend Januar',
    deadline: at(12, 17, 20),
    options: [at(1, 8, 19), at(1, 9, 18)].map((starts_at, i) => ({ id: `o${i}`, starts_at, ends_at: null })),
    missing: ['Ben', 'Chris'],
    ...extra,
  }) as Poll;

describe('Teilen-Texte (TC-199)', () => {
  it('Umfrage mit Frist, Terminen und Link', () => {
    expect(pollText(poll(), 'https://topstack.win/u/abc')).toBe(
      'Draftabend Januar: bitte bis Fr 17.12. abstimmen, wann du kannst.\n• Fr 08.01. · 19:00\n• Sa 09.01. · 18:00\nhttps://topstack.win/u/abc',
    );
  });

  it('mehr als fünf Termine werden gekürzt', () => {
    const many = poll({ deadline: null, options: [1, 2, 3, 4, 5, 6, 7].map((d) => ({ id: `o${d}`, starts_at: at(1, d, 19), ends_at: null })) as Poll['options'] });
    const text = pollText(many, 'u');
    expect(text).toContain('• und 2 weitere');
    expect(text.startsWith('Draftabend Januar: bitte abstimmen')).toBe(true);
  });

  it('Erinnerung nennt, wer noch fehlt', () => {
    expect(reminderText(poll(), 'u')).toBe('Erinnerung: Draftabend Januar, bitte bis Fr 17.12. abstimmen.\nNoch offen: Ben, Chris.\nu');
    expect(reminderText(poll(), 'u', 'Draft-Runde')).toContain('Erinnerung: Draftabend Januar (Draft-Runde), bitte');
    expect(pollText(poll(), 'u', 'Draft-Runde')).toContain('Draftabend Januar (Draft-Runde): bitte');
    expect(reminderText(poll({ missing: [] }), 'u')).not.toContain('Noch offen');
  });

  it('festgelegter Termin mit Ort und Set', () => {
    const night = { starts_at: at(1, 8, 19), ends_at: null, location: 'bei Ben', set_code: 'MKM' } as GameNight;
    expect(nightText(night, 'Draftabend Januar', 'u')).toBe('Draftabend Januar: Der Termin steht!\nFr 08.01. · 19:00 · bei Ben · Set MKM\nu');
  });

  it('WhatsApp-Adresse kodiert den Text', () => {
    expect(whatsappUrl('a & b\nc')).toBe('https://wa.me/?text=a%20%26%20b%0Ac');
  });
});
