/** Lebenspunkte-Kurve eines Spiels aus dem Ereignisprotokoll (Phase 5, AP-10), ohne React. */
import type { GameEvent } from './lifeEvents';

export interface CurvePoint {
  /** Millisekunden seit Spielbeginn. */
  t: number;
  a: number;
  b: number;
}

export interface Curve {
  points: CurvePoint[];
  /** Spieldauer in ms (bis zum Spielende oder zur letzten Änderung). */
  duration: number;
  min: number;
  max: number;
}

const time = (e: GameEvent) => Date.parse(e.clientTs);

/**
 * Stand nach jeder wirksamen Änderung; rückgängig gemachte zählen nicht (wie `lifeTotals`).
 * Beginnt bei `startingLife` für beide zum Spielstart.
 */
export function lifeCurve(events: readonly GameEvent[], gameId: string, a: string, b: string, startingLife = 20): Curve {
  const mine = events.filter((e) => e.gameId === gameId);
  const undone = new Set(mine.filter((e) => e.type === 'undo').map((e) => e.undoOf));
  const sorted = [...mine].sort((x, y) => time(x) - time(y) || x.seq - y.seq);
  const startEvent = sorted.find((e) => e.type === 'game_start') ?? sorted[0];
  const start = startEvent ? time(startEvent) : 0;
  const life = { a: startingLife, b: startingLife };
  const points: CurvePoint[] = [{ t: 0, a: life.a, b: life.b }];
  let end = 0;
  for (const e of sorted) {
    const t = Math.max(0, time(e) - start);
    if (e.type === 'life' && !undone.has(e.id) && (e.playerId === a || e.playerId === b)) {
      if (e.playerId === a) life.a += e.delta ?? 0;
      else life.b += e.delta ?? 0;
      points.push({ t, a: life.a, b: life.b });
      end = Math.max(end, t);
    }
    if (e.type === 'game_end') end = Math.max(end, t);
  }
  const values = points.flatMap((p) => [p.a, p.b]);
  return { points, duration: end, min: Math.min(0, ...values), max: Math.max(startingLife, ...values) };
}

/** Treppenlinie: Lebenspunkte springen, sie gleiten nicht. */
export function stepPath(points: readonly CurvePoint[], key: 'a' | 'b', x: (t: number) => number, y: (v: number) => number, endT: number): string {
  if (points.length === 0) return '';
  let d = `M${x(points[0].t).toFixed(1)} ${y(points[0][key]).toFixed(1)}`;
  for (const p of points.slice(1)) {
    d += ` H${x(p.t).toFixed(1)} V${y(p[key]).toFixed(1)}`;
  }
  return d + ` H${x(endT).toFixed(1)}`;
}

/** Stand zu einem Zeitpunkt (für das Antippen der Kurve). */
export function at(points: readonly CurvePoint[], t: number): CurvePoint {
  let last = points[0];
  for (const p of points) {
    if (p.t > t) break;
    last = p;
  }
  return { ...last, t };
}

/** „8:40 min“ */
export function clock(ms: number): string {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`;
}

/** Drei bis vier runde Werte für die Achse, immer mit 0 und dem Startleben. */
export function lifeTicks(min: number, max: number): number[] {
  const step = max - min <= 12 ? 4 : max - min <= 30 ? 10 : 20;
  const ticks = new Set<number>([0, max]);
  for (let v = Math.ceil(min / step) * step; v < max; v += step) ticks.add(v);
  return [...ticks].sort((p, q) => q - p);
}
