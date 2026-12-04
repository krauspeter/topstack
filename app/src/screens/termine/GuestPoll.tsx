import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError, api, errorText } from '../../api/client';
import type { Poll, PollAnswer, PublicPoll } from '../../api/types';
import { STATUS_LABEL, changed, clock, dayMonth, myAnswers, weekday, when } from '../../domain/poll';
import { guestKey, guestPollKey } from '../../domain/share';
import { PollGrid } from './PollGrid';

interface Props {
  code: string;
  onMember(pollId: string): void;
  onLogin(): void;
}

function readToken(code: string): string | null {
  try {
    return window.localStorage.getItem(guestKey(code));
  } catch {
    return null;
  }
}

function storeToken(code: string, token: string, pollId: string): void {
  try {
    window.localStorage.setItem(guestKey(code), token);
    // auch nach der Umfrage-ID, damit die Stimme nach dem Anmelden ins Konto wandert
    window.localStorage.setItem(guestPollKey(pollId), token);
  } catch {
    // Speicher gesperrt: Die Stimme zählt trotzdem, ändern geht dann nur nicht mehr
  }
}

/**
 * Umfrage über den Link für alle (Phase 6, AP-4, T4/T11): Gäste stimmen ohne Konto mit Namen
 * im selben Raster ab. Mitglieder der Gruppe landen in ihrer Umfrage.
 */
export function GuestPoll({ code, onMember, onLogin }: Props) {
  const [data, setData] = useState<PublicPoll | null>(null);
  const [draft, setDraft] = useState<Record<string, PollAnswer>>({});
  const [mySet, setMySet] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [token, setToken] = useState<string | null>(() => readToken(code));
  const [error, setError] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  // Gastname ähnelt einem Mitglied: erst fragen, ob es nicht doch das Mitglied ist
  const [similar, setSimilar] = useState<string | null>(null);

  const take = useCallback((p: Poll) => {
    setData((d) => (d ? { ...d, poll: p } : d));
    setDraft(myAnswers(p));
    setMySet(p.sets.find((s) => s.mine)?.id ?? null);
  }, []);

  useEffect(() => {
    let active = true;
    const stored = readToken(code);
    api<PublicPoll>(`/public/polls/${encodeURIComponent(code)}`, { headers: stored ? { 'X-Gast-Token': stored } : {} })
      .then((d) => {
        if (!active) return;
        if (d.member_poll_id) {
          // Vorher als Gast abgestimmt und jetzt angemeldet: Die Umfrage übernimmt die Stimme
          if (stored) storeToken(code, stored, d.member_poll_id);
          onMember(d.member_poll_id);
          return;
        }
        setData(d);
        if (d.poll) {
          setDraft(myAnswers(d.poll));
          setMySet(d.poll.sets.find((s) => s.mine)?.id ?? null);
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 404) setGone(true);
        else setError(errorText(err));
      });
    return () => {
      active = false;
    };
  }, [code, onMember]);

  if (gone) {
    return (
      <main className="page center">
        <section className="card">
          <h2>Umfrage nicht gefunden</h2>
          <p>Der Link stimmt nicht oder die Umfrage wurde gelöscht. Frag in eurer Gruppe nach dem aktuellen Link.</p>
        </section>
      </main>
    );
  }

  const poll = data?.poll;
  if (!poll) {
    return (
      <main className="page center">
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

  const known = poll.voters.some((v) => v.is_me);
  const diff = changed(myAnswers(poll), draft);
  const savedSet = poll.sets.find((s) => s.mine)?.id ?? null;
  const dirty = Object.keys(diff).length > 0 || mySet !== savedSet;
  const chosen = poll.options.find((o) => o.id === poll.chosen_option);

  const send = async (notMember: boolean) => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const r = await api<{ token: string | null; poll: Poll }>(`/public/polls/${encodeURIComponent(code)}/vote`, {
        method: 'PUT',
        headers: token ? { 'X-Gast-Token': token } : {},
        body: {
          name: known ? undefined : name.trim(),
          answers: diff,
          set_id: mySet !== savedSet ? mySet : undefined,
          not_member: notMember || undefined,
        },
      });
      if (r.token) {
        storeToken(code, r.token, r.poll.id);
        setToken(r.token);
      }
      setSimilar(null);
      take(r.poll);
      setSaved(true);
    } catch (err) {
      if (err instanceof ApiError && err.extra.code === 'similar_member' && err.extra.names?.[0]) setSimilar(err.extra.names[0]);
      else setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    void send(false);
  };

  return (
    <main className="page poll guest">
      <header className="stack guest-head">
        <span className="muted small">TopStack · {data.group_name}</span>
        <h2>{poll.title}</h2>
        <p className="muted small">
          {poll.created_by && `Von ${poll.created_by}`}
          {poll.deadline && ` · bis ${weekday(poll.deadline)} ${dayMonth(poll.deadline)} ${clock(poll.deadline)}`}
          {poll.status !== 'open' && ` · ${STATUS_LABEL[poll.status]}`}
        </p>
      </header>
      {poll.note && <p className="poll-note">{poll.note}</p>}

      {poll.can_vote && !known && (
        <section className="card left member-hint">
          <span>
            <strong>Bist du in der Gruppe?</strong> Dann melde dich an und stimme mit deinem Konto ab, sonst stehst du zweimal in der Liste.
          </span>
          <button className="btn" onClick={onLogin}>
            Anmelden
          </button>
        </section>
      )}

      {chosen && (
        <section className="card left">
          <strong>Der Termin steht: {when(chosen.starts_at, chosen.ends_at)}</strong>
          {chosen.location && <span className="muted">{chosen.location}</span>}
          <a className="btn" href={`/api/v1/public/polls/${encodeURIComponent(code)}/termin.ics`} download="spieleabend.ics">
            In den Kalender
          </a>
        </section>
      )}
      {poll.status === 'cancelled' && <p className="warn">Diese Umfrage ist abgesagt.</p>}

      {poll.can_vote && !known && <p className="muted small">Tippe in der Zeile „Du“ auf die Termine: einmal Ja, zweimal Vielleicht, dreimal Nein.</p>}
      <PollGrid
        poll={poll}
        draft={draft}
        onChange={(d) => {
          setSaved(false);
          setDraft(d);
        }}
      />
      <p className="muted small legend">✓ Ja · ? Vielleicht · ✕ Nein</p>

      {poll.can_vote && (
        <form className="stack" onSubmit={save}>
          {poll.ask_set && poll.sets.length > 0 && (
            <div className="field">
              <span>Welches Set?</span>
              <div className="chips-select" role="group" aria-label="Set wählen">
                {poll.sets.map((s) => (
                  <button key={s.id} type="button" className={mySet === s.id ? 'chip on' : 'chip'} aria-pressed={mySet === s.id} onClick={() => setMySet(s.id)}>
                    {s.name} · {s.votes}
                  </button>
                ))}
              </div>
            </div>
          )}
          {!known && (
            <label className="field">
              <span>Dein Name</span>
              <input
                value={name}
                onChange={(e) => {
                  setSimilar(null);
                  setName(e.target.value);
                }}
                maxLength={40}
                autoComplete="given-name"
                required
              />
            </label>
          )}
          {similar && (
            <section className="card left similar-member" role="alert">
              <p>
                <strong>Bist du {similar}?</strong> Dann melde dich an, sonst zählt deine Stimme doppelt.
              </p>
              <div className="row">
                <button type="button" className="btn primary" onClick={onLogin}>
                  Anmelden
                </button>
                <button type="button" className="btn ghost" disabled={busy} onClick={() => void send(true)}>
                  Nein, ich bin Gast
                </button>
              </div>
            </section>
          )}
          {error && (
            <p className="warn" role="alert">
              {error}
            </p>
          )}
          {saved && !dirty && (
            <p className="ok small" role="status">
              Deine Stimme ist gespeichert. Auf diesem Gerät kannst du sie später ändern.
            </p>
          )}
          <button className={similar ? 'btn big' : 'btn primary big'} type="submit" disabled={busy || !dirty || (!known && !name.trim()) || similar !== null}>
            Stimme speichern
          </button>
        </form>
      )}

      {(known || !poll.can_vote) && (
        <p className="muted small center-text">
          Mitglied der Gruppe?{' '}
          <button className="btn ghost inline" onClick={onLogin}>
            Melde dich an
          </button>
        </p>
      )}
    </main>
  );
}
