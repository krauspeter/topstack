import { describe, expect, it } from 'vitest';
import { fileName, pickAwards, presetSvg, subtitle } from './shareImage';

const award = (kind: string, name: string) => ({ kind, player_id: name, display_name: name, details: {} });

describe('Teilen-Bild (AP-10)', () => {
  it('nimmt höchstens vier Awards, die schönsten zuerst', () => {
    const picked = pickAwards([
      award('unbeaten', 'Dana'),
      award('marathon', 'Ben'),
      award('marathon', 'Eli'),
      award('unlucky', 'Chris'),
      award('phoenix', 'Dana'),
      award('player_of_the_night', 'Eli'),
    ]);
    expect(picked.map((p) => [p.kind, p.who])).toEqual([
      ['player_of_the_night', 'Eli'],
      ['phoenix', 'Dana'],
      ['unbeaten', 'Dana'],
      ['marathon', 'Ben und Eli'],
    ]);
  });

  it('schreibt Untertitel und Dateinamen', () => {
    const entry = (status: string) => ({ status }) as never;
    const t = { held_on: '2026-12-27', set_code: 'DSK', entries: [entry('accepted'), entry('accepted'), entry('declined')], rounds: [{}, {}] as never[] };
    expect(subtitle(t)).toBe('27.12.2026 · 2 Spieler · 2 Runden');
    expect(fileName(t)).toBe('topstack-dsk-2026-12-27.png');
    expect(fileName({ set_code: 'Mirrodin Besieged!', held_on: '2027-01-02' })).toBe('topstack-mirrodin-besieged-2027-01-02.png');
  });

  it('löst ein Wesen aus dem Sprite', () => {
    const sprite = '<svg><defs><symbol id="eule" viewBox="0 0 64 64"><path class="av-f" d="M1 1"/></symbol></defs></svg>';
    const svg = presetSvg(sprite, 'eule', '#6aa9e0');
    expect(svg).toContain('<path class="av-f" d="M1 1"/>');
    expect(svg).toContain('color="#6aa9e0"');
    expect(presetSvg(sprite, 'drache', '#fff')).toBeNull();
  });
});
