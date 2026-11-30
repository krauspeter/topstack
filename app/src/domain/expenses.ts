/**
 * Ausgaben eines Spieleabends in der App (Phase 6, AP-9): Eingaben lesen, Vorschau der
 * Aufteilung und was noch fehlt. Verbindlich rechnet der Server (`domain/expenses.py`);
 * bei einem Rest kann die Vorschau um einen Cent je Person abweichen, weil er reihum geht.
 */
import type { Expense, ExpenseKind, ExpenseSplit, Expenses } from '../api/types';

export const KINDS: { id: ExpenseKind; label: string; short: string }[] = [
  { id: 'booster', label: 'Booster', short: 'Bo' },
  { id: 'food', label: 'Essen', short: 'Es' },
  { id: 'drinks', label: 'Trinken', short: 'Tr' },
  { id: 'other', label: 'Sonstiges', short: 'So' },
];

export const SPLITS: { id: ExpenseSplit; label: string }[] = [
  { id: 'equal', label: 'Gleich' },
  { id: 'exact', label: 'Beträge' },
  { id: 'shares', label: 'Anteile' },
  { id: 'percent', label: 'Prozent' },
];

export const MAX_CENTS = 1_000_000;
const FULL_PERCENT = 10_000;

/** „24,80 €“, mit Minuszeichen bei negativen Beträgen. */
export function euro(cents: number): string {
  const abs = Math.abs(cents);
  return `${cents < 0 ? '−' : ''}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')} €`;
}

/** Wie `euro`, mit „+“ bei positiven Beträgen. */
export function signed(cents: number): string {
  return cents > 0 ? `+${euro(cents)}` : euro(cents);
}

/** Eingabe mit Komma oder Punkt und höchstens zwei Nachkommastellen, als Hundertstel. */
export function parseHundredths(text: string): number | null {
  const m = text.trim().replace(/\s*[€%]$/, '').match(/^(\d{1,7})(?:[.,](\d{1,2}))?$/);
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0') || 0) : null;
}

/** Hundertstel als Eingabetext: 980 → „9,80“, 5000 → „50“. */
export function fieldText(hundredths: number): string {
  const rest = hundredths % 100;
  return rest === 0 ? String(hundredths / 100) : `${Math.floor(hundredths / 100)},${String(rest).padStart(2, '0')}`;
}

export interface Draft {
  payer: string;
  kind: ExpenseKind;
  amount: string;
  note: string;
  split: ExpenseSplit;
  /** Wer mitzahlt, mit der Eingabe je Person (Cent, Anteile oder Prozent als Text). */
  values: Record<string, string>;
}

/** Neuer Posten: ich habe bezahlt, alle Anwesenden zahlen gleich. */
export function newDraft(o: Expenses): Draft {
  const there = o.people.filter((p) => p.attending).map((p) => p.key);
  const picked = there.length > 0 ? there : o.me ? [o.me] : [];
  return {
    payer: o.me ?? o.people[0]?.key ?? '',
    kind: 'booster',
    amount: '',
    note: '',
    split: 'equal',
    values: Object.fromEntries(picked.map((k) => [k, ''])),
  };
}

export function draftFrom(e: Expense): Draft {
  const text = (v: number | null) => (v === null ? '' : e.split === 'shares' ? String(v) : fieldText(v));
  return {
    payer: e.payer,
    kind: e.kind,
    amount: fieldText(e.amount_cents),
    note: e.note ?? '',
    split: e.split,
    values: Object.fromEntries(e.shares.map((s) => [s.person, text(s.value)])),
  };
}

/** Wert einer Person; leer zählt als 0, bei Anteilen als 1. `null` = nicht lesbar. */
export function value(split: ExpenseSplit, text: string): number | null {
  if (split === 'equal') return 1;
  if (split === 'shares') {
    if (text.trim() === '') return 1;
    return /^\d{1,4}$/.test(text.trim()) && Number(text) <= 1000 ? Number(text) : null;
  }
  return text.trim() === '' ? 0 : parseHundredths(text);
}

/** Andere Aufteilung wählen: gleiche Personen, Eingaben beginnen neu. */
export function withSplit(d: Draft, split: ExpenseSplit): Draft {
  return { ...d, split, values: Object.fromEntries(Object.keys(d.values).map((k) => [k, ''])) };
}

export function toggle(d: Draft, key: string): Draft {
  const values = { ...d.values };
  if (key in values) delete values[key];
  else values[key] = '';
  return { ...d, values };
}

function byWeight(amount: number, weights: Record<string, number>): Record<string, number> {
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  if (total <= 0) return {};
  const keys = Object.keys(weights);
  const out = Object.fromEntries(keys.map((k) => [k, Math.floor((amount * weights[k]) / total)]));
  let rest = amount - Object.values(out).reduce((a, b) => a + b, 0);
  const order = [...keys].sort((a, b) => ((amount * weights[b]) % total) - ((amount * weights[a]) % total));
  for (const k of order) {
    if (rest-- <= 0) break;
    out[k] += 1;
  }
  return out;
}

/** Vorschau in Cent je Person; leer, solange Betrag oder Werte nicht lesbar sind. */
export function preview(d: Draft): Record<string, number> {
  const amount = parseHundredths(d.amount);
  if (!amount) return {};
  const given: Record<string, number> = {};
  for (const [k, text] of Object.entries(d.values)) {
    const v = value(d.split, text);
    if (v === null) return {};
    given[k] = v;
  }
  if (d.split === 'exact') return given;
  if (d.split === 'percent') {
    // Auch vor 100 % zeigen, was der Anteil bedeutet
    return Object.fromEntries(Object.entries(given).map(([k, v]) => [k, Math.round((amount * v) / FULL_PERCENT)]));
  }
  return byWeight(amount, given);
}

/** Was noch nicht passt; `null` = kann eingetragen werden. */
export function problem(d: Draft): string | null {
  const amount = parseHundredths(d.amount);
  if (d.amount.trim() === '') return 'Trag den Betrag ein.';
  if (!amount || amount > MAX_CENTS) return 'Der Betrag muss zwischen 0,01 € und 10.000 € liegen.';
  const values = Object.values(d.values).map((t) => value(d.split, t));
  if (values.length === 0) return 'Wähl mindestens eine Person, die mitzahlt.';
  if (values.some((v) => v === null)) return 'Ein Wert ist nicht lesbar. Schreib zum Beispiel 9,80.';
  const sum = (values as number[]).reduce((a, b) => a + b, 0);
  if (d.split === 'shares' && sum === 0) return 'Mindestens eine Person braucht einen Anteil.';
  if (d.split === 'exact' && sum !== amount) return sum < amount ? `Es fehlen noch ${euro(amount - sum)}.` : `${euro(sum - amount)} zu viel.`;
  if (d.split === 'percent' && sum !== FULL_PERCENT) {
    const diff = fieldText(Math.abs(FULL_PERCENT - sum));
    return sum < FULL_PERCENT ? `Es fehlen noch ${diff} %.` : `${diff} % zu viel.`;
  }
  return null;
}

/** Fehlenden Rest gleichmäßig auf alle Angehakten verteilen (Beträge und Prozent). */
export function spreadRest(d: Draft): Draft {
  const target = d.split === 'percent' ? FULL_PERCENT : parseHundredths(d.amount);
  const given: Record<string, number> = {};
  for (const [k, text] of Object.entries(d.values)) given[k] = value(d.split, text) ?? 0;
  const rest = (target ?? 0) - Object.values(given).reduce((a, b) => a + b, 0);
  const keys = Object.keys(given);
  if (rest <= 0 || keys.length === 0) return d;
  const extra = byWeight(rest, Object.fromEntries(keys.map((k) => [k, 1])));
  return { ...d, values: Object.fromEntries(keys.map((k) => [k, fieldText(given[k] + extra[k])])) };
}

/** Lässt sich der Rest verteilen? */
export function canSpread(d: Draft): boolean {
  return (d.split === 'exact' || d.split === 'percent') && spreadRest(d) !== d && (problem(d)?.startsWith('Es fehlen') ?? false);
}

/** Anfrage an den Server. */
export function body(d: Draft) {
  return {
    payer: d.payer,
    kind: d.kind,
    amount_cents: parseHundredths(d.amount) ?? 0,
    note: d.note.trim() || null,
    split: d.split,
    shares: Object.entries(d.values).map(([person, text]) => (d.split === 'equal' ? { person } : { person, value: value(d.split, text) })),
  };
}

/** Schlüssel für einen neuen Gast; gibt es den Namen schon, dessen Schlüssel. */
export function guestKey(o: Expenses, name: string): string | null {
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!clean) return null;
  return o.people.find((p) => p.name.toLowerCase() === clean.toLowerCase())?.key ?? `g:${clean}`;
}

export function personName(o: Expenses, key: string): string {
  if (key === o.me) return 'Du';
  return o.people.find((p) => p.key === key)?.name ?? key.replace(/^g:/, '');
}

/** Mein Saldo in einem Satz. */
export function mySummary(o: Expenses): { text: string; cents: number } {
  const cents = o.people.find((p) => p.key === o.me)?.balance_cents ?? 0;
  if (o.expenses.length === 0) return { text: 'Noch keine Ausgaben', cents: 0 };
  if (cents < 0) return { text: 'Du schuldest', cents };
  if (cents > 0) return { text: 'Du bekommst', cents };
  return { text: 'Für dich ist alles ausgeglichen', cents: 0 };
}

/** Überweisungen: meine zuerst. */
export function sortedTransfers(o: Expenses): Expenses['transfers'] {
  const mine = (t: Expenses['transfers'][number]) => (t.from_person === o.me ? 0 : t.to_person === o.me ? 1 : 2);
  return [...o.transfers].sort((a, b) => mine(a) - mine(b));
}

/** „gleich auf 4“, „feste Beträge“ … für die Liste der Posten. */
export function splitText(e: Expense): string {
  const n = e.shares.filter((s) => s.amount_cents > 0).length;
  if (e.split === 'equal') return n === 1 ? 'für eine Person' : `gleich auf ${n}`;
  return { exact: 'feste Beträge', shares: 'nach Anteilen', percent: 'nach Prozent' }[e.split];
}
