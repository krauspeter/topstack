import { BOOSTERS_PER_PLAYER, passDirection, seatPosition } from '../domain/seating';
import { normalizeColors, type ColorChoice } from '../domain/colors';
import { choiceSurface } from '../theme';

const SIZE = 340;
const C = SIZE / 2;
const SEAT_R = 128;

interface Props {
  /** Namen in Sitzreihenfolge, Platz 1 zuerst. */
  seats: string[];
  booster: number;
  shuffling: boolean;
  onTap(): void;
  /** Booster direkt wählen (Umschalter unter dem Tisch). */
  onBooster?(n: number): void;
  /** Deckfarben je Name, sobald eingetragen. */
  colors?: Record<string, string | null | undefined>;
  /** Eigener Name: Platz mit hellem Ring. */
  me?: string;
}

/** Hintergrund eines Platzes: die ersten beiden Deckfarben hälftig, sonst Fläche. */
function seatFill(colors: string | null | undefined): string[] {
  const c = normalizeColors(colors ?? '');
  if (!c) return [];
  return [...c].slice(0, 2).map((x) => choiceSurface(x as ColorChoice).value);
}

/**
 * Runder Tisch mit Plätzen und Passrichtung je Booster (F-04), lokal und im Turnier.
 * Design „Spielbrett“: Filz in der Mitte, Initialen als Plätze, goldene Pfeile dazwischen.
 */
export function DraftTable({ seats, booster, shuffling, onTap: nextBooster, onBooster, colors = {}, me }: Props) {
  const dir = passDirection(booster);
  const n = seats.length;
  const where = (d: 'left' | 'right') => (d === 'left' ? 'links' : 'rechts');
  return (
    <div className="draft-table">
      <button
        className="table-graphic"
        onClick={nextBooster}
        aria-label={`Booster ${booster}, nach ${where(dir)}. Tippen für den nächsten Booster`}
      >
        <svg viewBox={`-70 -34 ${SIZE + 140} ${SIZE + 68}`} className={shuffling ? 'shuffling' : ''}>
          <defs>
            <radialGradient id="felt" cx="50%" cy="35%" r="65%">
              <stop offset="0" style={{ stopColor: 'var(--surface-2)' }} />
              <stop offset="1" style={{ stopColor: 'var(--tab-bg)' }} />
            </radialGradient>
          </defs>
          <circle cx={C} cy={C} r={92} className="felt" fill="url(#felt)" />
          <text x={C} y={C - 18} className="booster">
            Booster {booster}
          </text>
          <text x={C} y={C + 14} className="direction">
            nach {where(dir)}
          </text>
          {seats.map((_, i) => {
            // Pfeil genau auf der Mitte zwischen Platz i und i+1, zeigt im Uhrzeigersinn (links)
            // oder dagegen (rechts)
            const a = seatPosition(i, n, SEAT_R, C, C);
            const b = seatPosition((i + 1) % n, n, SEAT_R, C, C);
            const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
            const rotate = dir === 'left' ? angle : angle + 180;
            const mx = (a.x + b.x) / 2;
            const my = (a.y + b.y) / 2;
            // etwas zur Mitte gerückt, damit der Pfeil auf dem Tischrand sitzt
            const k = 0.86;
            return (
              <path
                key={`a${i}`}
                d="M -4 -7 L 4 0 L -4 7"
                className="arrow"
                transform={`translate(${C + (mx - C) * k} ${C + (my - C) * k}) rotate(${rotate})`}
              />
            );
          })}
          {seats.map((name, i) => {
            const pos = seatPosition(i, n, SEAT_R, C, C);
            // Name strahlenförmig außen neben dem Platz, damit er weder Tisch noch Pfeile berührt
            const label = seatPosition(i, n, SEAT_R + 40, C, C);
            const dx = label.x - C;
            const anchor = dx > 40 ? 'start' : dx < -40 ? 'end' : 'middle';
            const fill = seatFill(colors[name]);
            const mine = name === me;
            const id = `seat-${i}`;
            return (
              <g key={name} className={mine ? 'seat me' : 'seat'}>
                {fill.length > 0 && (
                  <defs>
                    <linearGradient id={id}>
                      <stop offset="0.5" stopColor={fill[0]} />
                      <stop offset="0.5" stopColor={fill[1] ?? fill[0]} />
                    </linearGradient>
                  </defs>
                )}
                <circle cx={pos.x} cy={pos.y} r={25} className={fill.length ? 'colored' : undefined} fill={fill.length ? `url(#${id})` : undefined} />
                <text x={pos.x} y={pos.y + 1} className="seat-no">
                  {name.slice(0, 1).toLocaleUpperCase('de')}
                </text>
                <text x={label.x} y={label.y} className="seat-name" style={{ textAnchor: anchor }}>
                  {name.length > 10 ? `${name.slice(0, 9)}…` : name}
                </text>
              </g>
            );
          })}
        </svg>
      </button>
      {onBooster && (
        <div className="segmented booster-switch" role="group" aria-label="Booster wählen">
          {Array.from({ length: BOOSTERS_PER_PLAYER }, (_, i) => i + 1).map((b) => (
            <button
              key={b}
              type="button"
              aria-pressed={b === booster}
              className={b === booster ? 'on' : undefined}
              onClick={() => onBooster(b)}
            >
              Booster {b}
              <small>{where(passDirection(b))}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
