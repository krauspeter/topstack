/**
 * Teilen in WhatsApp (Phase 6, AP-4, T11/T12): fertige Texte für Umfrage, Erinnerung und
 * festgelegten Termin. Keine Kopplung an WhatsApp; der Text geht über wa.me oder das Teilen-Menü.
 */
import type { GameNight, Poll } from '../api/types';
import { nightKind } from './format';
import { dayMonth, weekday, when } from './poll';

const MAX_DATES = 5;

function dates(poll: Poll): string {
  const list = poll.options.slice(0, MAX_DATES).map((o) => `• ${when(o.starts_at, o.ends_at)}`);
  if (poll.options.length > MAX_DATES) list.push(`• und ${poll.options.length - MAX_DATES} weitere`);
  return list.join('\n');
}

function until(poll: Poll): string {
  return poll.deadline ? ` bis ${weekday(poll.deadline)} ${dayMonth(poll.deadline)}` : '';
}

/** Titel, bei mehreren Gruppen mit Gruppenname (T20): „Draftabend Januar (Draft-Runde)“. */
const titled = (title: string, group: string | null) => (group ? `${title} (${group})` : title);

/** Neue Umfrage: „Draftabend Januar: bitte bis Fr 19.12. abstimmen“ mit Terminen und Link. */
export function pollText(poll: Poll, url: string, group: string | null = null): string {
  return `${titled(poll.title, group)}: bitte${until(poll)} abstimmen, wann du kannst.\n${dates(poll)}\n${url}`;
}

/** Erinnerung (T12): wer noch fehlt, nur Anzeigenamen. */
export function reminderText(poll: Poll, url: string, group: string | null = null): string {
  const who = poll.missing.length ? `Noch offen: ${poll.missing.join(', ')}.\n` : '';
  return `Erinnerung: ${titled(poll.title, group)}, bitte${until(poll)} abstimmen.\n${who}${url}`;
}

/** Festgelegter Termin. */
export function nightText(night: GameNight, title: string, url: string | null, group: string | null = null): string {
  const extra = [night.location, nightKind(night)].filter(Boolean).join(' · ');
  const lines = [`${titled(title, group)}: Der Termin steht!`, `${when(night.starts_at, night.ends_at)}${extra ? ` · ${extra}` : ''}`];
  if (url) lines.push(url);
  return lines.join('\n');
}

/** Öffnet WhatsApp mit dem Text; man wählt dort den Chat. */
export function whatsappUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** Gast-Token je Umfrage auf diesem Gerät, damit ein Gast seine Stimme ändern kann. */
export const guestKey = (code: string) => `topstack.gast.${code.toLowerCase()}`;

/**
 * Derselbe Token nach der Umfrage-ID: Meldet sich der Gast später auf diesem Gerät an, übernimmt
 * die Umfrage seine Gast-Stimme ins Konto (04.12.2026).
 */
export const guestPollKey = (pollId: string) => `topstack.gastUmfrage.${pollId}`;
