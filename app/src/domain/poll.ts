/**
 * Terminumfrage in der App (Phase 6, AP-3): Anzeige von Terminen, das Raster zum Abstimmen
 * und was sich gegenüber dem gespeicherten Stand geändert hat. Ohne React, damit testbar.
 * Den Vorschlag der App berechnet der Server (`domain/poll.py`).
 */
import type { GameNight, Poll, PollAnswer } from '../api/types';

export const MAX_OPTIONS = 10;
export const MIN_YES = 4;

const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] as const;
const MONTHS = ['Jan', 'Feb', 'März', 'Apr', 'Mai', 'Juni', 'Juli', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'] as const;

const two = (n: number) => String(n).padStart(2, '0');

/** „Fr“ */
export function weekday(iso: string): string {
  return WEEKDAYS[new Date(iso).getDay()];
}

/** „09.01.“ */
export function dayMonth(iso: string): string {
  const d = new Date(iso);
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}.`;
}

/** „19:00“ */
export function clock(iso: string): string {
  const d = new Date(iso);
  return `${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** „Dez“ für das Kalenderblatt. */
export function monthShort(iso: string): string {
  return MONTHS[new Date(iso).getMonth()];
}

/** „Fr 09.01. · 19:00“, mit Ende „Fr 09.01. · 19:00–23:00“. */
export function when(startsAt: string, endsAt?: string | null): string {
  const end = endsAt ? `–${clock(endsAt)}` : '';
  return `${weekday(startsAt)} ${dayMonth(startsAt)} · ${clock(startsAt)}${end}`;
}

/** Datum und Uhrzeit aus Formularfeldern (Ortszeit des Handys) als ISO-Zeitpunkt. */
export function fromInputs(date: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const d = new Date(`${date}T${time}`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Umkehrung für das Bearbeiten: `{date: "2027-01-09", time: "19:00"}` in Ortszeit. */
export function toInputs(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  return { date: `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, time: clock(iso) };
}

/** Ende am selben Abend; liegt die Uhrzeit vor dem Beginn, ist der nächste Tag gemeint. */
export function endFrom(startIso: string, endTime: string): string | null {
  if (!endTime) return null;
  const { date } = toInputs(startIso);
  const end = fromInputs(date, endTime);
  if (!end) return null;
  const e = new Date(end);
  if (e <= new Date(startIso)) e.setDate(e.getDate() + 1);
  return e.toISOString();
}

/** Ein Tippen im Raster: leer → Ja → Vielleicht → Nein → Ja. */
export function cycle(answer: PollAnswer | undefined | null): PollAnswer {
  if (answer === 'yes') return 'maybe';
  if (answer === 'maybe') return 'no';
  return 'yes';
}

export const ANSWER_SIGN: Record<PollAnswer, string> = { yes: '✓', maybe: '?', no: '✕' };
export const ANSWER_LABEL: Record<PollAnswer, string> = { yes: 'Ja', maybe: 'Vielleicht', no: 'Nein' };

/** Eigene gespeicherte Antworten je Termin. */
export function myAnswers(poll: Poll): Record<string, PollAnswer> {
  const out: Record<string, PollAnswer> = {};
  for (const o of poll.options) if (o.my_answer) out[o.id] = o.my_answer;
  return out;
}

/** Was im Entwurf anders ist als gespeichert: nur das geht an den Server. */
export function changed(saved: Record<string, PollAnswer>, draft: Record<string, PollAnswer>): Record<string, PollAnswer> {
  const out: Record<string, PollAnswer> = {};
  for (const [id, a] of Object.entries(draft)) if (saved[id] !== a) out[id] = a;
  return out;
}

/** Hat die Person noch gar nicht abgestimmt, obwohl sie könnte? Grund für den Punkt am Reiter. */
export function needsMyVote(poll: Poll): boolean {
  return poll.can_vote && poll.options.every((o) => o.my_answer === null);
}

/** Zeilen fürs Raster: die eigene oben (auch ohne Stimme), dann die anderen in Reihenfolge der Stimme. */
export function gridRows(poll: Poll): { id: string; name: string; me: boolean; guest: boolean; answers: Record<string, PollAnswer> }[] {
  const mine = poll.voters.find((v) => v.is_me);
  const rows = poll.voters.filter((v) => !v.is_me).map((v) => ({ id: v.id, name: v.name, me: false, guest: v.is_guest, answers: v.answers }));
  if (!poll.can_vote && !mine) return rows;
  return [{ id: mine?.id ?? 'me', name: 'Du', me: true, guest: false, answers: mine?.answers ?? {} }, ...rows];
}

/** Ja-Stimmen je Termin, mit dem eigenen Entwurf statt dem gespeicherten Stand. */
export function yesCounts(poll: Poll, draft: Record<string, PollAnswer>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const o of poll.options) {
    const before = o.my_answer === 'yes' ? 1 : 0;
    const now = draft[o.id] === 'yes' ? 1 : 0;
    out[o.id] = o.yes - before + now;
  }
  return out;
}

export const STATUS_LABEL: Record<Poll['status'], string> = {
  open: 'offen',
  closed: 'Frist vorbei',
  fixed: 'festgelegt',
  cancelled: 'abgesagt',
};

/** Kurzer Hinweis an der Umfrage in der Übersicht. */
export function badge(poll: Poll): { text: string; hot: boolean } {
  if (needsMyVote(poll)) return { text: 'Deine Stimme fehlt', hot: true };
  if (poll.status === 'open') return { text: 'abgestimmt', hot: false };
  if (poll.status === 'closed' && poll.can_manage) return { text: 'Termin festlegen', hot: true };
  return { text: STATUS_LABEL[poll.status], hot: false };
}

/** Teilnehmerzahl der Gruppe für „4 von 7 haben abgestimmt“. */
export function votedCount(poll: Poll): { voted: number; total: number } {
  const voted = poll.voters.filter((v) => Object.keys(v.answers).length > 0).length;
  return { voted, total: voted + poll.missing.length };
}

/** Wer beim „Turnier vorbereiten“ (AP-6) mitkommt; genauso entscheidet der Server (`services/nights.py`). */
export function takeover(night: GameNight): { accepted: string[]; invited: string[]; left: string[] } {
  const guests = new Set(night.guests);
  return {
    accepted: night.yes,
    invited: night.maybe.filter((n) => !guests.has(n)),
    left: night.maybe.filter((n) => guests.has(n)),
  };
}

/** Set-Vorschlag als Name des Drafts: nur erlaubte Zeichen, höchstens 20. */
export function draftName(set: string | null): string {
  return (set ?? '')
    .replace(/[^\p{L}\p{N}_ .,'&:+-]/gu, '')
    .slice(0, 20)
    .trim();
}

/** Das Turnier des Abends, das gerade zählt: offen vor beendet, abgebrochene nie. */
export function nightTournament(night: GameNight): GameNight['tournaments'][number] | null {
  const valid = night.tournaments.filter((t) => t.status !== 'cancelled');
  return valid.find((t) => t.status !== 'finished') ?? valid[valid.length - 1] ?? null;
}

/** Umfragen aller Gruppen: was auf mich wartet zuerst, dann nach dem frühesten Termin (T20). */
export function sortPolls(polls: readonly Poll[]): Poll[] {
  const first = (p: Poll) => p.options.reduce((min, o) => Math.min(min, Date.parse(o.starts_at)), Infinity);
  return [...polls].sort((a, b) => Number(badge(b).hot) - Number(badge(a).hot) || first(a) - first(b));
}

/** Spieleabende aller Gruppen: kommende früheste zuerst, vergangene und abgesagte neueste zuerst. */
export function splitNights(nights: readonly GameNight[]): { upcoming: GameNight[]; past: GameNight[] } {
  const time = (n: GameNight) => Date.parse(n.starts_at);
  return {
    upcoming: nights.filter((n) => n.status === 'planned').sort((a, b) => time(a) - time(b)),
    past: nights.filter((n) => n.status !== 'planned').sort((a, b) => time(b) - time(a)),
  };
}

interface GroupLike {
  id: string;
  name: string;
  role: string;
  archived?: boolean;
}

/** Gruppenname zur Anzeige; mit nur einer Gruppe `null`, dann gibt es nichts zu unterscheiden. */
export function groupLabel(groups: readonly GroupLike[], id: string): string | null {
  if (groups.length < 2) return null;
  return groups.find((g) => g.id === id)?.name ?? null;
}

/** Gruppen, in denen man eine Umfrage starten darf. */
export function pollGroups<G extends GroupLike>(groups: readonly G[]): G[] {
  return groups.filter((g) => g.role !== 'viewer' && !g.archived);
}
