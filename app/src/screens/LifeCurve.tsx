import { type PointerEvent, useMemo, useState } from 'react';
import { type Curve, at, clock, lifeTicks, stepPath } from '../domain/lifeCurve';

const W = 320;
const H = 170;
const PAD = { left: 28, right: 22, top: 14, bottom: 26 };

/** Linienfarbe aus den Deckfarben: erste Manafarbe, sonst Blau bzw. Rot wie im Tracker. */
export function lineColor(colors: string | undefined, index: 0 | 1): string {
  const c = (colors ?? '').toLowerCase().split('').find((x) => 'wubrg'.includes(x));
  return c ? `var(--mana-${c})` : index === 0 ? 'var(--mana-u)' : 'var(--mana-r)';
}

/**
 * Lebenspunkte-Kurve eines Spiels (Phase 5, AP-10): Treppenlinie je Spieler, der zweite
 * gestrichelt, Namen in der Legende, Endwerte am rechten Rand. Antippen zeigt Zeit und Stand.
 */
export function LifeCurve({
  curve,
  names,
  colors,
  title,
}: {
  curve: Curve;
  names: [string, string];
  colors: [string, string];
  title?: string;
}) {
  const [cursor, setCursor] = useState<number | null>(null);
  const span = Math.max(curve.duration, 1);
  const x = (t: number) => PAD.left + (t / span) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + ((curve.max - v) / (curve.max - curve.min || 1)) * (H - PAD.top - PAD.bottom);
  const ticks = useMemo(() => lifeTicks(curve.min, curve.max), [curve.min, curve.max]);
  const last = curve.points[curve.points.length - 1];
  const hover = cursor === null ? null : at(curve.points, cursor);
  const summary = `${names[0]} endet mit ${last.a}, ${names[1]} mit ${last.b} Leben nach ${clock(curve.duration)}`;

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const t = ((px - PAD.left) / (W - PAD.left - PAD.right)) * span;
    setCursor(Math.min(span, Math.max(0, t)));
  };

  return (
    <figure className="life-curve" aria-label={title ?? 'Lebenspunkte-Verlauf'}>
      {title && <figcaption className="muted small">{title}</figcaption>}
      <div className="curve-legend">
        <span>
          <i style={{ borderTopColor: colors[0] }} />
          {names[0]}
        </span>
        <span>
          <i className="dashed" style={{ borderTopColor: colors[1] }} />
          {names[1]}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={summary}
        onPointerDown={move}
        onPointerMove={(e) => (e.buttons || e.pointerType === 'mouse') && move(e)}
        onPointerLeave={() => setCursor(null)}
      >
        {ticks.map((v) => (
          <g key={v}>
            <line className={v === 0 ? 'curve-zero' : 'curve-grid'} x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} />
            <text className="curve-axis" x={PAD.left - 6} y={y(v) + 3} textAnchor="end">
              {v}
            </text>
          </g>
        ))}
        <text className="curve-axis" x={PAD.left} y={H - 8}>
          0 min
        </text>
        <text className="curve-axis" x={W - PAD.right} y={H - 8} textAnchor="end">
          {clock(curve.duration)}
        </text>
        <path className="curve-line" style={{ stroke: colors[0] }} d={stepPath(curve.points, 'a', x, y, span)} />
        <path className="curve-line dashed" style={{ stroke: colors[1] }} d={stepPath(curve.points, 'b', x, y, span)} />
        <text className="curve-end" x={W - PAD.right + 3} y={y(last.a) + 4}>
          {last.a}
        </text>
        <text className="curve-end" x={W - PAD.right + 3} y={y(last.b) + (last.a === last.b ? 14 : 4)}>
          {last.b}
        </text>
        {hover && (
          <g>
            <line className="curve-cross" x1={x(hover.t)} x2={x(hover.t)} y1={PAD.top} y2={H - PAD.bottom} />
            <circle className="curve-dot" cx={x(hover.t)} cy={y(hover.a)} r={4} style={{ fill: colors[0] }} />
            <circle className="curve-dot" cx={x(hover.t)} cy={y(hover.b)} r={4} style={{ fill: colors[1] }} />
          </g>
        )}
      </svg>
      <p className="curve-tip small" aria-live="polite">
        {hover ? `${clock(hover.t)} · ${names[0]} ${hover.a} · ${names[1]} ${hover.b}` : 'Antippen zeigt den Stand zu jedem Zeitpunkt.'}
      </p>
    </figure>
  );
}
