import { describe, expect, it } from 'vitest';
import type { Poll, PollOption } from '../api/types';
import { badge, changed, cycle, endFrom, fromInputs, gridRows, needsMyVote, toInputs, votedCount, when, yesCounts } from './poll';

const at = (y: number, m: number, d: number, h: number, min = 0) => new Date(y, m - 1, d, h, min).toISOString();

const option = (id: string, extra: Partial<PollOption> = {}): PollOption => ({
  id,
  starts_at: at(2027, 1, 9, 19),
  ends_at: null,
  location: null,
  proposed_by: 'Anna',
  yes: 0,
  maybe: 0,
  no: 0,
  score: 0,
  my_answer: null,
  ...extra,
});

const poll = (extra: Partial<Poll> = {}): Poll => ({
  id: 'p1',
  group_id: 'g1',
  title: 'Draftabend Januar',
  note: null,
  deadline: null,
  ask_set: false,
  status: 'open',
  created_by: 'Anna',
  created_at: at(2026, 12, 1, 10),
  can_vote: true,
  can_manage: false,
  options: [option('a'), option('b', { starts_at: at(2027, 1, 10, 18) })],
  voters: [],
  sets: [],
  missing: ['Ben', 'Du'],
  suggestion: null,
  too_few: true,
  best_set: null,
  chosen_option: null,
  game_night_id: null,
  ...extra,
});

describe('Terminanzeige', () => {
  it('Wochentag, Datum und Zeit', () => {
    expect(when(at(2027, 1, 9, 19))).toBe('Sa 09.01. · 19:00');
    expect(when(at(2027, 1, 8, 19), at(2027, 1, 8, 23, 30))).toBe('Fr 08.01. · 19:00–23:30');
  });

  it('Formularfelder hin und zurück', () => {
    const iso = fromInputs('2027-01-09', '19:00');
    expect(iso).toBe(at(2027, 1, 9, 19));
    expect(toInputs(iso!)).toEqual({ date: '2027-01-09', time: '19:00' });
    expect(fromInputs('', '19:00')).toBeNull();
    expect(fromInputs('2027-01-09', '7 Uhr')).toBeNull();
  });

  it('Ende nach Mitternacht gehört zum nächsten Tag', () => {
    expect(endFrom(at(2027, 1, 9, 19), '23:00')).toBe(at(2027, 1, 9, 23));
    expect(endFrom(at(2027, 1, 9, 19), '01:00')).toBe(at(2027, 1, 10, 1));
    expect(endFrom(at(2027, 1, 9, 19), '')).toBeNull();
  });
});

describe('Abstimmen im Raster', () => {
  it('Tippen schaltet Ja, Vielleicht, Nein', () => {
    expect(cycle(undefined)).toBe('yes');
    expect(cycle('yes')).toBe('maybe');
    expect(cycle('maybe')).toBe('no');
    expect(cycle('no')).toBe('yes');
  });

  it('nur Geändertes geht an den Server', () => {
    expect(changed({ a: 'yes', b: 'no' }, { a: 'yes', b: 'maybe', c: 'yes' })).toEqual({ b: 'maybe', c: 'yes' });
  });

  it('eigene Zeile steht oben, auch ohne Stimme', () => {
    const p = poll({
      voters: [
        { id: 'v1', name: 'Anna', is_guest: false, is_me: false, answers: { a: 'yes' }, set_id: null },
        { id: 'v2', name: 'Ben', is_guest: false, is_me: true, answers: { a: 'no' }, set_id: null },
      ],
    });
    expect(gridRows(p).map((r) => r.name)).toEqual(['Du', 'Anna']);
    expect(gridRows(poll()).map((r) => r.name)).toEqual(['Du']);
    expect(gridRows(poll({ can_vote: false }))).toEqual([]);
  });

  it('Ja-Summe zählt den eigenen Entwurf', () => {
    const p = poll({ options: [option('a', { yes: 2, my_answer: 'yes' }), option('b', { yes: 1 })] });
    expect(yesCounts(p, { a: 'no', b: 'yes' })).toEqual({ a: 1, b: 2 });
  });
});

describe('Übersicht', () => {
  it('Punkt am Reiter, solange die eigene Stimme fehlt', () => {
    expect(needsMyVote(poll())).toBe(true);
    expect(needsMyVote(poll({ options: [option('a', { my_answer: 'no' })] }))).toBe(false);
    expect(needsMyVote(poll({ can_vote: false }))).toBe(false);
  });

  it('Hinweis an der Umfrage', () => {
    expect(badge(poll())).toEqual({ text: 'Deine Stimme fehlt', hot: true });
    expect(badge(poll({ status: 'closed', can_vote: false, can_manage: true }))).toEqual({ text: 'Termin festlegen', hot: true });
    expect(badge(poll({ status: 'fixed', can_vote: false })).text).toBe('festgelegt');
  });

  it('wie viele abgestimmt haben', () => {
    const p = poll({ voters: [{ id: 'v', name: 'Anna', is_guest: false, is_me: false, answers: { a: 'yes' }, set_id: null }] });
    expect(votedCount(p)).toEqual({ voted: 1, total: 3 });
  });
});
