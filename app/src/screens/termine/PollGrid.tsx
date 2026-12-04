import type { Poll, PollAnswer } from '../../api/types';
import { ANSWER_LABEL, ANSWER_SIGN, clock, cycle, dayMonth, gridRows, weekday, when, yesCounts } from '../../domain/poll';

/** Eine Zelle im Raster: Zeichen plus Farbe, nie nur Farbe. */
export function Cell({ answer }: { answer?: PollAnswer }) {
  if (!answer) return <span className="cell empty">·</span>;
  return (
    <span className={`cell ${answer}`} title={ANSWER_LABEL[answer]}>
      {ANSWER_SIGN[answer]}
    </span>
  );
}

/**
 * Raster wie bekannte Terminplaner (Entwurf A): Zeilen sind Leute, Spalten Termine, die eigene
 * Zeile oben. Ein Tippen schaltet Ja → Vielleicht → Nein. Für Mitglieder und Gäste gleich.
 */
export function PollGrid({
  poll,
  draft,
  onChange,
  onRemoveGuest,
}: {
  poll: Poll;
  draft: Record<string, PollAnswer>;
  onChange(d: Record<string, PollAnswer>): void;
  /** Nur für Ersteller und Admins: Gast-Zeile löschen, z. B. wenn jemand doppelt abgestimmt hat. */
  onRemoveGuest?(voter: { id: string; name: string }): void;
}) {
  const rows = gridRows(poll);
  const yes = yesCounts(poll, draft);
  return (
    <div className="poll-grid" role="region" aria-label="Abstimmung" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">Name</span>
            </th>
            {poll.options.map((o) => (
              <th key={o.id} scope="col" className={o.id === poll.suggestion ? 'best' : undefined}>
                {weekday(o.starts_at)}
                <small>{dayMonth(o.starts_at)}</small>
                <small>{clock(o.starts_at)}</small>
                {o.id === poll.suggestion && <span className="sr-only"> (Vorschlag)</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={r.me ? 'me' : undefined}>
              <th scope="row">
                {r.name}
                {r.guest && <small className="muted"> Gast</small>}
                {r.guest && onRemoveGuest && (
                  <button type="button" className="guest-remove" aria-label={`Stimme von ${r.name} (Gast) löschen`} onClick={() => onRemoveGuest({ id: r.id, name: r.name })}>
                    ✕
                  </button>
                )}
              </th>
              {poll.options.map((o) => {
                if (!r.me || !poll.can_vote) return <td key={o.id}>{<Cell answer={r.me ? draft[o.id] : r.answers[o.id]} />}</td>;
                const a = draft[o.id];
                return (
                  <td key={o.id}>
                    <button
                      type="button"
                      className="cell-btn"
                      aria-label={`${when(o.starts_at)}: ${a ? ANSWER_LABEL[a] : 'keine Antwort'}`}
                      onClick={() => onChange({ ...draft, [o.id]: cycle(a) })}
                    >
                      <Cell answer={a} />
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
          <tr className="sum">
            <th scope="row">Ja</th>
            {poll.options.map((o) => (
              <td key={o.id}>{yes[o.id]}</td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
