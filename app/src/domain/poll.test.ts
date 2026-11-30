import { describe, expect, it } from 'vitest';
import type { GameNight, Poll, PollOption } from '../api/types';
import { badge, changed, cycle, draftName, endFrom, fromInputs, gridRows, groupLabel, needsMyVote, nightTournament, pollGroups, sortPolls, splitNights, takeover, toInputs, votedCount, when, yesCounts } from './poll';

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

describe('Turnier vorbereiten (TC-193)', () => {
  const night = (extra: Partial<GameNight>) => ({ yes: [], maybe: [], no: [], guests: [], tournaments: [], ...extra }) as unknown as GameNight;

  it('Ja ist dabei, Vielleicht wird eingeladen, Gäste mit Vielleicht nicht', () => {
    const n = night({ yes: ['Anna', 'Gustav'], maybe: ['Ben', 'Gerda'], guests: ['Gustav', 'Gerda'] });
    expect(takeover(n)).toEqual({ accepted: ['Anna', 'Gustav'], invited: ['Ben'], left: ['Gerda'] });
  });

  it('Set wird zum erlaubten Namen', () => {
    expect(draftName('MKM')).toBe('MKM');
    expect(draftName('Mörder/Karlov (neu)')).toBe('MörderKarlov neu');
    expect(draftName('Ein sehr langer Set-Vorschlag')).toBe('Ein sehr langer Set-');
    expect(draftName(null)).toBe('');
  });

  it('offenes Turnier vor beendetem, abgebrochene zählen nicht', () => {
    const t = (id: string, status: string) => ({ id, set_code: 'MKM', status }) as GameNight['tournaments'][number];
    expect(nightTournament(night({ tournaments: [t('a', 'finished'), t('b', 'running')] }))?.id).toBe('b');
    expect(nightTournament(night({ tournaments: [t('a', 'finished')] }))?.id).toBe('a');
    expect(nightTournament(night({ tournaments: [t('a', 'cancelled')] }))).toBeNull();
  });
});

describe('Mehrere Gruppen (TC-200)', () => {
  it('Umfragen: Wartendes zuerst, dann nach frühestem Termin', () => {
    const voted = (id: string, day: number) => poll({ id, options: [option('x', { starts_at: at(2027, 1, day, 19), my_answer: 'yes' })] });
    const waiting = poll({ id: 'w', options: [option('x', { starts_at: at(2027, 1, 30, 19) })] });
    expect(sortPolls([voted('b', 20), voted('a', 5), waiting]).map((p) => p.id)).toEqual(['w', 'a', 'b']);
  });

  it('Abende: kommende aufsteigend, vergangene absteigend', () => {
    const n = (id: string, day: number, status: string) => ({ id, starts_at: at(2027, 1, day, 19), status }) as GameNight;
    const { upcoming, past } = splitNights([n('c', 9, 'planned'), n('a', 2, 'past'), n('d', 5, 'planned'), n('b', 3, 'cancelled')]);
    expect(upcoming.map((x) => x.id)).toEqual(['d', 'c']);
    expect(past.map((x) => x.id)).toEqual(['b', 'a']);
  });

  it('Gruppenname erst ab zwei Gruppen, starten nur mit Spielrecht', () => {
    const g = (id: string, role = 'member', archived = false) => ({ id, name: `Gruppe ${id}`, role, archived });
    expect(groupLabel([g('a')], 'a')).toBeNull();
    expect(groupLabel([g('a'), g('b')], 'b')).toBe('Gruppe b');
    expect(pollGroups([g('a'), g('b', 'viewer'), g('c', 'admin', true)]).map((x) => x.id)).toEqual(['a']);
  });
});
