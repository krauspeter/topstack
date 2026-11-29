import { describe, expect, it } from 'vitest';
import { at, clock, lifeCurve, lifeTicks, stepPath } from './lifeCurve';
import type { GameEvent } from './lifeEvents';

let seq = 0;
const ev = (type: GameEvent['type'], s: number, extra: Partial<GameEvent> = {}): GameEvent => ({
  id: `e${++seq}`,
  gameId: 'g1',
  playerId: null,
  type,
  deviceId: 'd1',
  seq,
  clientTs: new Date(Date.UTC(2026, 11, 27, 19, 0, s)).toISOString(),
  source: 'app',
  ...extra,
});

describe('Lebenspunkte-Kurve (AP-10)', () => {
  it('folgt den Änderungen, ohne rückgängig gemachte', () => {
    const hit = ev('life', 30, { playerId: 'B', delta: -5 });
    const events = [
      ev('game_start', 0, { playerId: 'A' }),
      ev('life', 10, { playerId: 'A', delta: -3 }),
      hit,
      ev('undo', 31, { undoOf: hit.id }),
      ev('life', 40, { playerId: 'B', delta: -4 }),
      ev('life', 50, { playerId: 'A', delta: 2, gameId: 'anderes' }),
      ev('game_end', 70, { playerId: 'A', reason: 'concede' }),
    ];
    const c = lifeCurve(events, 'g1', 'A', 'B');
    expect(c.points.map((p) => [p.t / 1000, p.a, p.b])).toEqual([
      [0, 20, 20],
      [10, 17, 20],
      [40, 17, 16],
    ]);
    expect(c.duration).toBe(70_000);
    expect([c.min, c.max]).toEqual([0, 20]);
    expect(at(c.points, 25_000)).toEqual({ t: 25_000, a: 17, b: 20 });
  });

  it('zeichnet Treppen und runde Achsenwerte', () => {
    const d = stepPath(
      [
        { t: 0, a: 20, b: 20 },
        { t: 10, a: 15, b: 20 },
      ],
      'a',
      (t) => t,
      (v) => v,
      30,
    );
    expect(d).toBe('M0.0 20.0 H10.0 V15.0 H30.0');
    expect(lifeTicks(0, 20)).toEqual([20, 10, 0]);
    expect(lifeTicks(-3, 24)).toEqual([24, 20, 10, 0]);
    expect(clock(520_000)).toBe('8:40 min');
  });
});
