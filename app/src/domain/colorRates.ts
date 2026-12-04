import { MANA, type Mana } from './colors';

export interface ColorRate {
  color: Mana;
  /** Matches mit dieser Farbe im Deck. */
  matches: number;
  wins: number;
  /** Siegquote in Prozent, ganzzahlig gerundet. */
  rate: number;
}

/**
 * Siegquote je Einzelfarbe aus den Bilanzen je Farbkombination: Eine Kombination wie „UR“ zählt
 * für Blau und für Rot. Farblos („C“) fällt weg. Beste Quote zuerst, bei Gleichstand mehr Matches.
 */
export function ratesByColor(records: readonly { key: string; wins: number; draws: number; losses: number }[]): ColorRate[] {
  return MANA.map((color) => {
    const own = records.filter((r) => r.key.includes(color));
    const matches = own.reduce((n, r) => n + r.wins + r.draws + r.losses, 0);
    const wins = own.reduce((n, r) => n + r.wins, 0);
    return { color, matches, wins, rate: matches ? Math.round((100 * wins) / matches) : 0 };
  })
    .filter((c) => c.matches > 0)
    .sort((a, b) => b.rate - a.rate || b.matches - a.matches);
}
