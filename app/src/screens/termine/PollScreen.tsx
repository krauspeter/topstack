import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError, api, errorText } from '../../api/client';
import { guestPollKey, pollText, reminderText } from '../../domain/share';
import { type FormatChoice } from '../../domain/format';
import { FormatPick } from '../tournament/FormatPick';
import { PollGrid } from './PollGrid';
import { ShareRow } from './ShareRow';
import type { GameNight, GroupMembership, Poll, PollAnswer } from '../../api/types';
import {
  MAX_OPTIONS,
  MIN_YES,
  STATUS_LABEL,
  changed,
  clock,
  dayMonth,
  fromInputs,
  groupLabel,
  myAnswers,
  weekday,
  when,
} from '../../domain/poll';

interface Props {
  id: string;
  groups: readonly GroupMembership[];
  onBack(): void;
  onNight(id: string): void;
}

/**
 * Abstimmen als Raster (Phase 6, AP-3, Entwurf A): Zeilen sind Leute, Spalten Termine, die
 * eigene Zeile oben. Ein Tippen schaltet Ja → Vielleicht → Nein, „Stimme speichern“ schickt ab.
 */
export function PollScreen({ id, groups, onBack, onNight }: Props) {
  const [poll, setPoll] = useState<Poll | null>(null);
  const [draft, setDraft] = useState<Record<string, PollAnswer>>({});
  const [mySet, setMySet] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [adding, setAdding] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareKind, setShareKind] = useState<'invite' | 'reminder'>('invite');
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null);
  const [adopted, setAdopted] = useState(false);

  const take = useCallback((p: Poll) => {
    setPoll(p);
    setDraft(myAnswers(p));
    setMySet(p.sets.find((s) => s.mine)?.id ?? null);
  }, []);

  useEffect(() => {
    let active = true;
    const guestToken = readGuestToken(id);
    api<Poll>(`/polls/${id}`)
      .then(async (p) => {
        if (!active) return;
        take(p);
        // Auf diesem Gerät schon als Gast abgestimmt? Dann die Stimme ins Konto übernehmen.
        if (!guestToken || !p.can_vote || !p.voters.some((v) => v.is_guest)) return;
        try {
          const merged = await api<Poll>(`/polls/${id}/adopt-guest`, { method: 'POST', headers: { 'X-Gast-Token': guestToken } });
          forgetGuestToken(id);
          if (!active) return;
          if (merged.voters.filter((v) => v.is_guest).length < p.voters.filter((v) => v.is_guest).length) setAdopted(true);
          take(merged);
        } catch (err) {
          // Ohne Netz später nochmal; bei einer Antwort des Servers ist der Token erledigt
          if (err instanceof ApiError) forgetGuestToken(id);
        }
      })
      .catch((err: unknown) => active && setError(errorText(err)));
    return () => {
      active = false;
    };
  }, [id, take]);

  // Link für alle (AP-4): einmal holen, damit „In WhatsApp teilen“ ohne Warten öffnet
  const canShare = poll !== null && poll.status !== 'cancelled' && (poll.can_vote || poll.can_manage || poll.status === 'fixed');
  useEffect(() => {
    if (!canShare) return;
    let active = true;
    api<{ url: string }>(`/polls/${id}/share-link`, { method: 'POST' })
      .then((l) => active && setShareUrl(l.url))
      .catch(() => active && setShareUrl(null));
    return () => {
      active = false;
    };
  }, [id, canShare]);

  if (!poll) {
    return (
      <main className="page">
        <header className="title-bar">
          <button className="btn ghost" onClick={onBack}>
            ‹ Zurück
          </button>
          <h2>Umfrage</h2>
        </header>
        {error ? (
          <p className="warn" role="alert">
            {error}
          </p>
        ) : (
          <p className="muted">Lade Umfrage …</p>
        )}
      </main>
    );
  }

  const groupName = groupLabel(groups, poll.group_id);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await fn();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const diff = changed(myAnswers(poll), draft);
  const savedSet = poll.sets.find((s) => s.mine)?.id ?? null;
  const dirty = Object.keys(diff).length > 0 || mySet !== savedSet;
  const save = () =>
    run(async () => {
      take(await api<Poll>(`/polls/${poll.id}/vote`, { method: 'PUT', body: { answers: diff, set_id: mySet !== savedSet ? mySet : undefined } }));
      setSaved(true);
    });

  const hasVoted = Object.keys(myAnswers(poll)).length > 0;
  const fixable = poll.can_manage && (poll.status === 'open' || poll.status === 'closed');
  // Gold genau einmal: erst die eigene Stimme, danach für Ersteller und Admins „Termin festlegen“
  const goldSave = poll.can_vote && (dirty || !hasVoted);

  return (
    <main className="page poll">
      <header className="title-bar">
        <button className="btn ghost" onClick={onBack}>
          ‹ Zurück
        </button>
        <div className="title">
          <h2>{poll.title}</h2>
          {groupName && <span className="muted small">{groupName}</span>}
          {poll.status !== 'open' && <span className="pill">{STATUS_LABEL[poll.status]}</span>}
        </div>
      </header>
      <p className="muted small">
        {poll.created_by && `Von ${poll.created_by}`}
        {poll.deadline && ` · bis ${weekday(poll.deadline)} ${dayMonth(poll.deadline)} ${clock(poll.deadline)}`}
        {poll.can_vote && ' · Tippe auf deine Zeile'}
      </p>
      {poll.note && <p className="poll-note">{poll.note}</p>}

      {poll.status === 'fixed' && poll.game_night_id && (
        <section className="card left">
          <strong>Der Termin steht fest.</strong>
          <button className="btn primary" onClick={() => onNight(poll.game_night_id!)}>
            Zum Spieleabend
          </button>
        </section>
      )}

      {adopted && (
        <p className="ok small" role="status">
          Deine Stimme als Gast ist jetzt in deinem Konto, die Gast-Zeile ist weg.
        </p>
      )}
      <PollGrid
        poll={poll}
        draft={draft}
        onChange={(d) => {
          setSaved(false);
          setDraft(d);
        }}
        onRemoveGuest={poll.can_manage && poll.status !== 'cancelled' ? setRemoving : undefined}
      />
      <p className="muted small legend">
        ✓ Ja · ? Vielleicht · ✕ Nein
        {poll.missing.length > 0 && ` · Noch offen: ${poll.missing.join(', ')}`}
      </p>
      {removing && (
        <section className="card left" aria-label="Gast-Stimme löschen">
          <p>
            Stimme von <strong>{removing.name}</strong> (Gast) löschen? Das geht nicht rückgängig.
          </p>
          <div className="row">
            <button
              className="btn danger"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  take(await api<Poll>(`/polls/${poll.id}/voters/${removing.id}`, { method: 'DELETE' }));
                  setRemoving(null);
                })
              }
            >
              Stimme löschen
            </button>
            <button className="btn ghost" onClick={() => setRemoving(null)}>
              Behalten
            </button>
          </div>
        </section>
      )}

      <details className="option-details">
        <summary className="muted small">Termine im Detail</summary>
        <ul className="member-list">
          {poll.options.map((o) => (
            <li key={o.id}>
              <span>
                <strong>{when(o.starts_at, o.ends_at)}</strong>
                <span className="muted small">
                  {' '}
                  {[o.location, o.proposed_by && `vorgeschlagen von ${o.proposed_by}`].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className="muted small">
                {o.yes} Ja · {o.maybe} vielleicht · {o.no} Nein
              </span>
            </li>
          ))}
        </ul>
      </details>

      {poll.ask_set && <SetQuestion poll={poll} mySet={mySet} onPick={setMySet} onAdded={take} disabled={!poll.can_vote} />}

      {poll.can_vote && poll.options.length < MAX_OPTIONS && (adding ? <AddOption pollId={poll.id} onDone={(p) => { take(p); setAdding(false); }} onCancel={() => setAdding(false)} /> : (
        <button className="btn" onClick={() => setAdding(true)}>
          + Termin vorschlagen
        </button>
      ))}

      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}
      {saved && !dirty && <p className="ok small" role="status">Deine Stimme ist gespeichert.</p>}

      {poll.can_vote && (
        <button className={goldSave ? 'btn primary big' : 'btn big'} disabled={busy || !dirty} onClick={() => void save()}>
          Stimme speichern
        </button>
      )}
      {fixable && (
        <button className={goldSave ? 'btn big' : 'btn primary big'} disabled={busy || dirty} onClick={() => setFixing(true)}>
          Termin festlegen
        </button>
      )}
      {fixable &&
        (confirmCancel ? (
          <section className="card left">
            <p>Umfrage wirklich absagen? Abstimmen geht danach nicht mehr.</p>
            <div className="row">
              <button className="btn danger" disabled={busy} onClick={() => void run(async () => { await api(`/polls/${poll.id}`, { method: 'DELETE' }); take(await api<Poll>(`/polls/${poll.id}`)); setConfirmCancel(false); })}>
                Umfrage absagen
              </button>
              <button className="btn ghost" onClick={() => setConfirmCancel(false)}>
                Behalten
              </button>
            </div>
          </section>
        ) : (
          <button className="btn ghost" onClick={() => setConfirmCancel(true)}>
            Umfrage absagen
          </button>
        ))}

      {shareUrl && (poll.status === 'open' || poll.status === 'closed') && (
        <section className="stack share">
          <h3 className="sec-title">Teilen</h3>
          {poll.missing.length > 0 && (
            <div className="segmented" role="group" aria-label="Was teilen">
              <button className={shareKind === 'invite' ? 'on' : undefined} aria-pressed={shareKind === 'invite'} onClick={() => setShareKind('invite')}>
                Umfrage
              </button>
              <button className={shareKind === 'reminder' ? 'on' : undefined} aria-pressed={shareKind === 'reminder'} onClick={() => setShareKind('reminder')}>
                Erinnerung
              </button>
            </div>
          )}
          <ShareRow text={shareKind === 'reminder' && poll.missing.length > 0 ? reminderText(poll, shareUrl, groupName) : pollText(poll, shareUrl, groupName)} />
          <p className="muted small">Wer den Link hat, sieht die Umfrage und kann auch ohne Konto mit seinem Namen abstimmen.</p>
        </section>
      )}

      {fixing && <FixSheet poll={poll} onClose={() => setFixing(false)} onFixed={(n) => onNight(n.id)} />}
    </main>
  );
}

function readGuestToken(pollId: string): string | null {
  try {
    return window.localStorage.getItem(guestPollKey(pollId));
  } catch {
    return null;
  }
}

function forgetGuestToken(pollId: string): void {
  try {
    window.localStorage.removeItem(guestPollKey(pollId));
  } catch {
    // Speicher gesperrt: dann gibt es auch keinen Token
  }
}

function SetQuestion({ poll, mySet, onPick, onAdded, disabled }: { poll: Poll; mySet: string | null; onPick(id: string): void; onAdded(p: Poll): void; disabled: boolean }) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const add = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const p = await api<Poll>(`/polls/${poll.id}/sets`, { method: 'POST', body: { name: name.trim() } });
      onAdded(p);
      const added = p.sets.find((s) => s.name.toLowerCase() === name.trim().toLowerCase());
      if (added) onPick(added.id);
      setName('');
    } catch (err) {
      setError(errorText(err));
    }
  };
  return (
    <section className="stack">
      <h3 className="sec-title">Welches Set?</h3>
      <div className="chips-select" role="group" aria-label="Set wählen">
        {poll.sets.map((s) => (
          <button key={s.id} type="button" className={mySet === s.id ? 'chip on' : 'chip'} aria-pressed={mySet === s.id} disabled={disabled} onClick={() => onPick(s.id)}>
            {s.name} · {s.votes}
          </button>
        ))}
      </div>
      {!disabled && (
        <form className="row" onSubmit={add}>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Anderes Set vorschlagen" aria-label="Set vorschlagen" autoComplete="off" />
          <button className="btn" type="submit" disabled={!name.trim()}>
            Vorschlagen
          </button>
        </form>
      )}
      {error && (
        <p className="warn small" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function AddOption({ pollId, onDone, onCancel }: { pollId: string; onDone(p: Poll): void; onCancel(): void }) {
  const [date, setDate] = useState('');
  const [time, setTime] = useState('19:00');
  const [location, setLocation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const starts_at = fromInputs(date, time);
    if (!starts_at) {
      setError('Datum und Uhrzeit fehlen.');
      return;
    }
    try {
      onDone(await api<Poll>(`/polls/${pollId}/options`, { method: 'POST', body: { starts_at, location: location.trim() || null } }));
    } catch (err) {
      setError(errorText(err));
    }
  };
  return (
    <form className="card left stack" onSubmit={submit}>
      <strong>Termin vorschlagen</strong>
      <div className="or-grid">
        <label className="field">
          <span>Datum</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Neuer Termin Datum" />
        </label>
        <label className="field">
          <span>Beginn</span>
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Neuer Termin Beginn" />
        </label>
      </div>
      <label className="field">
        <span>Ort (optional)</span>
        <input value={location} onChange={(e) => setLocation(e.target.value)} maxLength={80} />
      </label>
      {error && (
        <p className="warn small" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button className="btn" type="submit">
          Termin hinzufügen
        </button>
        <button className="btn ghost" type="button" onClick={onCancel}>
          Abbrechen
        </button>
      </div>
    </form>
  );
}

/** Festlegen (Ersteller und Admins): Vorschlag der App vorausgewählt, Warnung unter 4 Zusagen. */
function FixSheet({ poll, onClose, onFixed }: { poll: Poll; onClose(): void; onFixed(n: GameNight): void }) {
  const [choice, setChoice] = useState(poll.suggestion ?? poll.options[0]?.id);
  const best = poll.sets.find((s) => s.id === poll.best_set)?.name ?? null;
  const [setName, setSetName] = useState<string | null>(best);
  const [format, setFormat] = useState<FormatChoice>('draft');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = poll.options.find((o) => o.id === choice);
  const ranked = [...poll.options].sort((a, b) => b.score - a.score || a.starts_at.localeCompare(b.starts_at));

  const fix = async () => {
    if (!chosen) return;
    setBusy(true);
    setError(null);
    try {
      onFixed(await api<GameNight>(`/polls/${poll.id}/fix`, { method: 'POST', body: { option_id: chosen.id, set_code: setName, format } }));
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Termin festlegen" onClick={onClose}>
      <section className="sheet left fix-sheet" onClick={(e) => e.stopPropagation()}>
        <h2>Termin festlegen</h2>
        <div className="stack" role="radiogroup" aria-label="Termin">
          {ranked.map((o) => (
            <label key={o.id} className={o.id === choice ? 'choice on' : 'choice'}>
              <input type="radio" name="fix" checked={o.id === choice} onChange={() => setChoice(o.id)} />
              <span>
                <strong>{when(o.starts_at, o.ends_at)}</strong>
                {o.id === poll.suggestion && <span className="suggest"> Vorschlag</span>}
                <br />
                <small className="muted">
                  {o.yes} Ja, {o.maybe} vielleicht{o.location && ` · ${o.location}`}
                </small>
              </span>
            </label>
          ))}
        </div>
        {chosen && chosen.yes < MIN_YES && (
          <p className="warn-box" role="alert">
            Nur {chosen.yes} sichere {chosen.yes === 1 ? 'Zusage' : 'Zusagen'}. Für {format === 'sealed' ? 'ein Sealed' : 'einen Draft'} braucht ihr mindestens {MIN_YES}. Trotzdem festlegen?
          </p>
        )}
        {poll.ask_set && poll.sets.length > 0 && (
          <div className="field">
            <span>Set</span>
            <div className="chips-select">
              {poll.sets.map((s) => (
                <button key={s.id} type="button" className={setName === s.name ? 'chip on' : 'chip'} aria-pressed={setName === s.name} onClick={() => setSetName(s.name)}>
                  {s.name} · {s.votes}
                </button>
              ))}
            </div>
          </div>
        )}
        <FormatPick value={format} onChange={setFormat} />
        {error && (
          <p className="warn" role="alert">
            {error}
          </p>
        )}
        <button className="btn primary big" disabled={busy || !chosen} onClick={() => void fix()}>
          {chosen ? `${weekday(chosen.starts_at)} ${dayMonth(chosen.starts_at)} festlegen` : 'Festlegen'}
        </button>
        <button className="btn ghost" onClick={onClose}>
          Abbrechen
        </button>
      </section>
    </div>
  );
}
