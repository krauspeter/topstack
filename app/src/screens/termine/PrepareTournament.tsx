import { type FormEvent, useState } from 'react';
import { api, errorText } from '../../api/client';
import type { GameNight, Tournament } from '../../api/types';
import { BOOSTERS_DEFAULT, BUILD_MINUTES_DEFAULT, choiceOf, type FormatChoice, formatBody, nameLabel } from '../../domain/format';
import { draftName, takeover } from '../../domain/poll';
import { BoosterPick, BuildPick, FormatPick } from '../tournament/FormatPick';
import { type RuleDraft, TournamentRulesForm } from '../tournament/TournamentRulesForm';

/**
 * Turnier aus dem Spieleabend (Phase 6, AP-6, T4): Set vorbelegt, Zusagen sind dabei, Mitglieder
 * mit „Vielleicht“ werden eingeladen. Wer vorbereitet, spielt mit. Die Turnierart kommt vom
 * Abend (Phase 7, AP-5) und lässt sich hier noch ändern, auch auf Cube.
 */
export function PrepareTournament({ night, onDone, onCancel }: { night: GameNight; onDone(tournamentId: string): void; onCancel(): void }) {
  const [name, setName] = useState(() => draftName(night.set_code));
  const [format, setFormat] = useState<FormatChoice>(() => choiceOf(night.format));
  const [boosters, setBoosters] = useState(BOOSTERS_DEFAULT);
  const [buildMinutes, setBuildMinutes] = useState(BUILD_MINUTES_DEFAULT);
  const [rules, setRules] = useState<Partial<RuleDraft>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const who = takeover(night);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = { set_code: name.trim(), ...formatBody(format, boosters, buildMinutes), ...(Object.keys(rules).length > 0 ? { rules } : {}) };
      const t = await api<Tournament>(`/game-nights/${night.id}/tournament`, { method: 'POST', body });
      onDone(t.id);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <form className="card left stack" onSubmit={submit} aria-label="Turnier vorbereiten">
      <strong>Turnier vorbereiten</strong>
      <FormatPick value={format} onChange={setFormat} choices={['draft', 'cube', 'sealed']} />
      <label className="field">
        <span>{nameLabel(format)}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={20} autoComplete="off" />
      </label>
      {format === 'sealed' && (
        <>
          <BoosterPick value={boosters} onChange={setBoosters} />
          <BuildPick value={buildMinutes} onChange={setBuildMinutes} />
        </>
      )}
      <p className="small">
        <strong>Dabei:</strong> {who.accepted.length > 0 ? who.accepted.join(', ') : 'bisher niemand'}
      </p>
      {who.invited.length > 0 && (
        <p className="small">
          <strong>Wird eingeladen:</strong> {who.invited.join(', ')}
        </p>
      )}
      {who.left.length > 0 && <p className="muted small">Gäste mit „Vielleicht“ kommen nicht mit: {who.left.join(', ')}. Hol sie am Abend über den Gäste-Link dazu.</p>}
      <p className="muted small">Du spielst mit. Bis {format === 'sealed' ? 'zum Deckbau' : 'zur Auslosung'} kannst du Teilnehmer ergänzen und entfernen.</p>
      <TournamentRulesForm groupId={night.group_id} onChange={setRules} />
      {error && (
        <p className="warn small" role="alert">
          {error}
        </p>
      )}
      <button className="btn primary big" type="submit" disabled={busy || name.trim().length < 2}>
        {format === 'sealed' ? 'Sealed anlegen' : 'Turnier anlegen'}
      </button>
      <button className="btn ghost" type="button" onClick={onCancel}>
        Abbrechen
      </button>
    </form>
  );
}
