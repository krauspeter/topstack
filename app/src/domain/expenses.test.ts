import { describe, expect, it } from 'vitest';
import type { Expense, Expenses } from '../api/types';
import {
  type Draft,
  body,
  canSpread,
  draftFrom,
  euro,
  fieldText,
  guestKey,
  mySummary,
  newDraft,
  parseHundredths,
  personName,
  preview,
  problem,
  signed,
  sortedTransfers,
  splitText,
  spreadRest,
  toggle,
  withSplit,
} from './expenses';

const person = (key: string, name: string, attending = true, balance_cents = 0) => ({ key, name, is_guest: key.startsWith('g:'), attending, balance_cents });

const overview = (extra: Partial<Expenses> = {}): Expenses => ({
  game_night_id: 'n',
  me: 'p:a',
  can_add: true,
  total_cents: 0,
  people: [person('p:a', 'Anna'), person('p:b', 'Ben'), person('p:c', 'Chris', false), person('g:Gustav', 'Gustav')],
  expenses: [],
  transfers: [],
  settlements: [],
  ...extra,
});

const draft = (extra: Partial<Draft> = {}): Draft => ({ payer: 'p:a', kind: 'food', amount: '10', note: '', split: 'equal', values: { 'p:a': '', 'p:b': '', 'p:c': '' }, ...extra });

describe('Beträge', () => {
  it('liest Komma und Punkt', () => {
    expect(['24,80', '24.8', '24', ' 24,80 € ', '0,05'].map(parseHundredths)).toEqual([2480, 2480, 2400, 2480, 5]);
    expect(['', 'abc', '1,234', '-5', '1.000,50'].map(parseHundredths)).toEqual([null, null, null, null, null]);
  });

  it('zeigt sie auf Deutsch', () => {
    expect([euro(2480), euro(-5), signed(2480), signed(0)]).toEqual(['24,80 €', '−0,05 €', '+24,80 €', '0,00 €']);
    expect([fieldText(980), fieldText(5000), fieldText(5)]).toEqual(['9,80', '50', '0,05']);
  });
});

describe('Entwurf', () => {
  it('neu: ich habe bezahlt, Anwesende sind dabei', () => {
    const d = newDraft(overview());
    expect(d.payer).toBe('p:a');
    expect(Object.keys(d.values)).toEqual(['p:a', 'p:b', 'g:Gustav']);
    expect(Object.keys(newDraft(overview({ people: [person('p:a', 'Anna', false)] })).values)).toEqual(['p:a']);
  });

  it('bearbeiten holt die Eingaben zurück', () => {
    const e = { payer: 'p:b', kind: 'food', amount_cents: 1000, note: 'Pizza', split: 'exact', shares: [{ person: 'p:a', value: 980, amount_cents: 980 }, { person: 'p:b', value: 20, amount_cents: 20 }] } as unknown as Expense;
    expect(draftFrom(e)).toEqual({ payer: 'p:b', kind: 'food', amount: '10', note: 'Pizza', split: 'exact', values: { 'p:a': '9,80', 'p:b': '0,20' } });
    const shares = { ...e, split: 'shares', shares: [{ person: 'p:a', value: 2, amount_cents: 1000 }] } as Expense;
    expect(draftFrom(shares).values).toEqual({ 'p:a': '2' });
  });

  it('Personen an- und abwählen, Aufteilung wechseln', () => {
    const d = toggle(draft(), 'p:b');
    expect(Object.keys(d.values)).toEqual(['p:a', 'p:c']);
    expect(withSplit(draft({ split: 'exact', values: { 'p:a': '5' } }), 'percent')).toMatchObject({ split: 'percent', values: { 'p:a': '' } });
  });
});

describe('Aufteilung (TC-194)', () => {
  it('gleich: Vorschau auf den Cent', () => {
    expect(Object.values(preview(draft())).sort()).toEqual([333, 333, 334]);
    expect(problem(draft())).toBeNull();
  });

  it('feste Beträge zeigen, was fehlt, und verteilen den Rest', () => {
    const d = draft({ split: 'exact', values: { 'p:a': '4', 'p:b': '3,50', 'p:c': '' } });
    expect(problem(d)).toBe('Es fehlen noch 2,50 €.');
    expect(canSpread(d)).toBe(true);
    const full = spreadRest(d);
    expect(problem(full)).toBeNull();
    expect(full.values).toEqual({ 'p:a': '4,84', 'p:b': '4,33', 'p:c': '0,83' });
    const more = draft({ split: 'exact', values: { 'p:a': '12' } });
    expect(problem(more)).toBe('2,00 € zu viel.');
    expect(canSpread(more)).toBe(false);
  });

  it('Anteile: leer zählt einmal, 0 zahlt nichts', () => {
    const d = draft({ split: 'shares', values: { 'p:a': '2', 'p:b': '', 'p:c': '0' } });
    expect(preview(d)).toEqual({ 'p:a': 667, 'p:b': 333, 'p:c': 0 });
    expect(problem(d)).toBeNull();
    expect(problem(draft({ split: 'shares', values: { 'p:a': '0' } }))).toContain('Anteil');
  });

  it('Prozent müssen 100 ergeben', () => {
    const d = draft({ split: 'percent', values: { 'p:a': '50', 'p:b': '33,3' } });
    expect(problem(d)).toBe('Es fehlen noch 16,70 %.');
    expect(preview(d)).toEqual({ 'p:a': 500, 'p:b': 333 });
    expect(problem(spreadRest(d))).toBeNull();
  });

  it('meldet fehlende Eingaben', () => {
    expect(problem(draft({ amount: '' }))).toBe('Trag den Betrag ein.');
    expect(problem(draft({ amount: '0' }))).toContain('10.000');
    expect(problem(draft({ values: {} }))).toContain('mindestens eine Person');
    expect(problem(draft({ split: 'exact', values: { 'p:a': 'zehn' } }))).toContain('nicht lesbar');
  });

  it('Anfrage an den Server', () => {
    expect(body(draft({ note: ' Pizza ' }))).toMatchObject({ amount_cents: 1000, note: 'Pizza', shares: [{ person: 'p:a' }, { person: 'p:b' }, { person: 'p:c' }] });
    expect(body(draft({ split: 'percent', values: { 'p:a': '100' } })).shares).toEqual([{ person: 'p:a', value: 10000 }]);
  });
});

describe('Übersicht', () => {
  it('mein Saldo', () => {
    const e = [{}] as Expense[];
    const with_ = (cents: number) => overview({ expenses: e, people: [person('p:a', 'Anna', true, cents)] });
    expect(mySummary(overview()).text).toBe('Noch keine Ausgaben');
    expect(mySummary(with_(-1750))).toEqual({ text: 'Du schuldest', cents: -1750 });
    expect(mySummary(with_(500)).text).toBe('Du bekommst');
    expect(mySummary(with_(0)).text).toContain('ausgeglichen');
  });

  it('meine Überweisungen zuerst, Namen und Gäste', () => {
    const t = (from_person: string, to_person: string) => ({ from_person, to_person, amount_cents: 1, can_settle: true, paypal_url: null });
    const o = overview({ transfers: [t('p:b', 'p:c'), t('p:b', 'p:a'), t('p:a', 'p:c')] });
    expect(sortedTransfers(o).map((x) => x.from_person + x.to_person)).toEqual(['p:ap:c', 'p:bp:a', 'p:bp:c']);
    expect([personName(o, 'p:a'), personName(o, 'p:b'), personName(o, 'g:Neu')]).toEqual(['Du', 'Ben', 'Neu']);
    expect([guestKey(o, ' heidi  b '), guestKey(o, 'BEN'), guestKey(o, '  ')]).toEqual(['g:heidi b', 'p:b', null]);
  });

  it('Text je Posten', () => {
    const e = (split: string, n: number) => ({ split, shares: Array.from({ length: n }, () => ({ amount_cents: 1 })) }) as unknown as Expense;
    expect([splitText(e('equal', 4)), splitText(e('equal', 1)), splitText(e('exact', 2))]).toEqual(['gleich auf 4', 'für eine Person', 'feste Beträge']);
  });
});
