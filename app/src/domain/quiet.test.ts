import { describe, expect, it } from 'vitest';
import { dndHintSeen, dndHintWanted, dndSteps, hideDndHint, platformOf } from './quiet';

describe('Ruhe im Match (AP-13)', () => {
  it('erkennt das Gerät und zeigt dessen Anleitung zuerst', () => {
    expect(platformOf('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')).toBe('iphone');
    expect(platformOf('Mozilla/5.0 (Linux; Android 14; Pixel 7)')).toBe('android');
    expect(platformOf('Mozilla/5.0 (Windows NT 10.0)')).toBe('other');
    expect(dndSteps('iphone')[0].device).toBe('iPhone');
    expect(dndSteps('android')[0].device).toBe('Android');
  });

  it('einmal pro Match und „Nicht mehr zeigen“', () => {
    const data = new Map<string, string>();
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    expect(dndHintWanted('m1', storage)).toBe(true);
    dndHintSeen('m1', storage);
    expect(dndHintWanted('m1', storage)).toBe(false);
    expect(dndHintWanted('m2', storage)).toBe(true);
    hideDndHint(storage);
    expect(dndHintWanted('m2', storage)).toBe(false);
    expect(dndHintWanted('m3', null)).toBe(true);
    const broken = {
      getItem: () => {
        throw new Error('gesperrt');
      },
    };
    expect(dndHintWanted('m1', broken)).toBe(true);
  });
});
